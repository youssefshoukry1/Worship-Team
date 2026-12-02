'use client';

import { getApiBaseUrl } from '../utils/apiBase';
import { navigateDocumentFallback } from '../utils/appNavigation';
import { prayerNotificationHref } from '../utils/prayerNotificationNavigation';
import { friendNotificationHref } from '../utils/friendNotificationNavigation';
import { markFriendsCacheDirty } from '../utils/friendsCache';
import { testimonyNotificationHref } from '../utils/testimonyNotificationNavigation';
import { waitForNativeLaunch } from '../utils/nativeLaunch';

let isInitialized = false;
let isInitializing = false;
let retryTimer;
let retryCount = 0;
let notificationActionListener;

const API_URL = getApiBaseUrl();

/**
 * Syncs the current FCM registration token with the backend for the logged-in user
 */
export async function syncFcmTokenWithBackend(fcmToken) {
    if (typeof window === 'undefined') return;
    await waitForNativeLaunch();
    const token = localStorage.getItem('user_Taspe7_Token');
    let tokenToSync = fcmToken || localStorage.getItem('taspe7_fcm_token');
    if (!token) return;

    try {
        const core = await import('@capacitor/core');
        if (core.Capacitor.getPlatform() === 'ios') {
            // Read Firebase's actual token, never send Capacitor's default APNs token to FCM.
            if (!core.Capacitor.isPluginAvailable?.('PrayerNotifications')) return false;
            const native = core.registerPlugin('PrayerNotifications');
            const registration = await native.getFcmToken();
            tokenToSync = registration.token;
            if (typeof tokenToSync !== 'string' || !tokenToSync) throw new Error('FCM token is not ready');
            localStorage.setItem('taspe7_fcm_token', tokenToSync);
        }
        if (!tokenToSync) return;
        const androidAvatar = core.Capacitor.getPlatform() === 'android'
            && Boolean(core.Capacitor.isPluginAvailable?.('PrayerNotifications'));
        let androidFriendAvatar = false;
        let androidTestimonyAvatar = false;
        let androidPrayerReplyAvatar = false;
        if (androidAvatar) {
            try {
                const capabilities = await core.registerPlugin('PrayerNotifications').getCapabilities();
                androidFriendAvatar = capabilities.friendAvatar === true;
                androidTestimonyAvatar = capabilities.testimonyAvatar === true;
                androidPrayerReplyAvatar = capabilities.prayerReplyAvatar === true;
            } catch { /* Older APKs receive standard FCM friend alerts. */ }
        }
        const response = await fetch(`${API_URL}/users/fcm-token`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`
            },
            body: JSON.stringify({ fcmToken: tokenToSync, androidAvatar, androidFriendAvatar, androidTestimonyAvatar, androidPrayerReplyAvatar })
        });
        if (!response.ok) throw new Error(`Token registration failed: HTTP ${response.status}`);
        clearTimeout(retryTimer);
        retryCount = 0;
        console.log('[Push] Token synced with backend');
        return true;
    } catch (err) {
        console.warn('[Push] Failed to sync token with backend:', err);
        if (retryCount < 3) {
            clearTimeout(retryTimer);
            retryCount++;
            retryTimer = setTimeout(() => syncFcmTokenWithBackend(), 15000 * retryCount);
        }
        return false;
    }
}

/**
 * Initializes native push notifications, creates Android notification channel & registers listeners
 */
export async function initPushNotifications() {
    if (isInitialized || isInitializing) return;
    isInitializing = true;
    const listenerHandles = [];

    try {
        const { Capacitor } = await import('@capacitor/core');
        if (!Capacitor.isNativePlatform()) return;

        const { PushNotifications } = await import('@capacitor/push-notifications');

        // iOS retains taps received during launch. Consume them immediately;
        // permission checks and APNs/FCM registration must not block navigation.
        // Keep this listener across permission retries to avoid handling a tap twice.
        if (!notificationActionListener) {
            notificationActionListener = await PushNotifications.addListener('pushNotificationActionPerformed', (action) => {
                if (action.actionId === 'dismiss' || typeof window === 'undefined') return;
                const data = action.notification?.data;
                const testimonyHref = testimonyNotificationHref(data);
                if (testimonyHref) {
                    const open = new CustomEvent('taspe7:open-testimony', { detail: { href: testimonyHref }, cancelable: true });
                    if (window.dispatchEvent(open)) navigateDocumentFallback(testimonyHref);
                    return;
                }
                const friendHref = friendNotificationHref(data);
                if (friendHref) {
                    markFriendsCacheDirty(localStorage.getItem('user_Taspe7_ID'));
                    const open = new CustomEvent('taspe7:open-friends', {
                        detail: { href: friendHref }, cancelable: true,
                    });
                    if (window.dispatchEvent(open)) navigateDocumentFallback(friendHref);
                    return;
                }
                const prayerHref = prayerNotificationHref(data);
                if (data?.type === 'PRAY_REPLY_LOVED') {
                    window.dispatchEvent(new CustomEvent('taspe7:prayer-reply-love', { detail: { shareId: data.shareId } }));
                }
                if (prayerHref) {
                    const open = new CustomEvent('taspe7:open-prayer', {
                        detail: { href: prayerHref, notificationId: action.notification.id }, cancelable: true,
                    });
                    if (window.dispatchEvent(open)) navigateDocumentFallback(prayerHref);
                    else if (data.type !== 'PRAY_REPLY_LOVED') window.dispatchEvent(new CustomEvent('taspe7:prayer-push', { detail: { type: data.type } }));
                } else if (typeof data?.url === 'string' && data.url.startsWith('/') && !data.url.startsWith('//')) {
                    navigateDocumentFallback(data.url);
                }
            });
        }

        await waitForNativeLaunch();
        // Android high-importance notification channel for prayer & reply banners with avatars
        if (Capacitor.getPlatform() === 'android') {
            await PushNotifications.createChannel({
                id: 'prays_channel',
                name: 'Wasla activity',
                description: 'Prayers, replies, friend requests and note reactions',
                importance: 5,
                visibility: 1,
                sound: 'default',
                vibration: true,
            });
        }

        // Request permissions
        let permStatus = await PushNotifications.checkPermissions();
        if (permStatus.receive === 'prompt') {
            permStatus = await PushNotifications.requestPermissions();
        }

        if (permStatus.receive !== 'granted') {
            console.warn('[Push] Permission not granted');
            return;
        }

        // Listen for token registration
        listenerHandles.push(await PushNotifications.addListener('registration', async (token) => {
            console.log('[Push] Device token registered');
            if (typeof window !== 'undefined') {
                localStorage.setItem('taspe7_fcm_token', token.value);
            }
            await syncFcmTokenWithBackend(token.value);
        }));

        listenerHandles.push(await PushNotifications.addListener('registrationError', (error) => {
            console.error('[Push] Registration error:', error);
        }));

        // Handle foreground notifications
        listenerHandles.push(await PushNotifications.addListener('pushNotificationReceived', (notification) => {
            if (testimonyNotificationHref(notification.data)) {
                const title = notification.data.title ? `${notification.data.title} loved your note` : notification.title || 'A friend loved your note';
                window.dispatchEvent(new CustomEvent('taspe7:testimony-push', { detail: { ...notification.data, title } }));
            }
            if (friendNotificationHref(notification.data)) {
                markFriendsCacheDirty(localStorage.getItem('user_Taspe7_ID'));
                window.dispatchEvent(new Event('taspe7:friends-push'));
            }
            if (notification.data?.type === 'PRAY_REPLY_LOVED') {
                window.dispatchEvent(new CustomEvent('taspe7:prayer-reply-love', { detail: { shareId: notification.data.shareId } }));
            }
            if (['PRAY_SHARED', 'PRAY_CONFIRMED', 'PRAY_DELETED'].includes(notification.data?.type)) {
                window.dispatchEvent(new CustomEvent('taspe7:prayer-push', { detail: { type: notification.data.type } }));
            }
        }));

        await PushNotifications.register();
        const resync = () => {
            if (document.visibilityState === 'visible') syncFcmTokenWithBackend();
        };
        window.addEventListener('online', resync);
        document.addEventListener('visibilitychange', resync);
        isInitialized = true;
    } catch (error) {
        console.error('[Push] Initialization failed:', error);
        await Promise.all(listenerHandles.map(handle => handle.remove()));
    } finally {
        isInitializing = false;
    }
}
