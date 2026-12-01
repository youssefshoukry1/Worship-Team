'use client';

import { Suspense, useCallback, useContext, useEffect, useLayoutEffect, useState, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { isProfilePath, openProfileView, profileScrollPosition, profileView, returnFromSettings } from '../utils/profileNavigation';
import PageSkeleton from '../components/PageSkeleton';
import { journal, watchBibleChanges } from '../utils/bibleChanges';
import { showToast } from '../components/ToastContainer';
import { useOfflineAvatar } from '../hooks/useOfflineAvatar';
import { removeCachedAvatar } from '../utils/avatarStorage';
import TestimonyBoard from '../components/testimonies/TestimonyBoard';
import { useProfileNotesStore } from '../components/testimonies/TestimonyFeedProvider';
import ProfileLayout from '../components/profile/ProfileLayout';
import ProfileHeaderCard from '../components/profile/ProfileHeaderCard';
import ProfileStats from '../components/profile/ProfileStats';
import { Camera, Edit3, Loader2, Trash2, User } from 'lucide-react';
import VisitorProfile from './VisitorProfile';
import { ProfileAvatar, ProfilePhotoViewer } from './ProfilePortrait';
import ProfileError from './ProfileError';
import { UserContext } from '../context/User_Context';
import { useTabPageActive } from '../components/TabPageActivity';
import { getApiBaseUrl } from '../utils/apiBase';
import { useLanguage } from "../context/LanguageContext";
import { readProfileSummary, refreshProfileSummary, saveProfileSummary } from '../utils/profileSummary';
import { invalidateProfile, readCachedProfile, writeCachedProfile } from '../utils/profileCache';

import ProfileOwnerMenu from './ProfileOwnerMenu';
import ProfileSettingsSkeleton, { ProfileEditorSkeleton } from './ProfileSettingsSkeleton';
import { createDeferredFeature } from '../components/DeferredFeature';

const ProfileBibleSettings = createDeferredFeature(() => import('./ProfileBibleSettings'), 'Bible settings', { inline: true });
const ProfileBibleCollection = createDeferredFeature(() => import('./ProfileBibleCollection'), 'Bible records', { inline: true });
const ProfilePhotoCropper = createDeferredFeature(() => import('./ProfilePhotoCropper'), 'photo editor');
const ProfileIdentityEditor = createDeferredFeature(() => import('./ProfileIdentityEditor'), 'profile editor');

const API_URL = getApiBaseUrl();

// On a direct owner-menu launch the summary can travel while React hydrates.
// The mounted menu joins the same account-scoped request.
if (typeof window !== 'undefined' && isProfilePath(location.pathname) && !location.hash && !location.search) {
    try {
        const owner = localStorage.getItem('user_Taspe7_ID');
        const token = localStorage.getItem('user_Taspe7_Token');
        if (owner && token && localStorage.getItem('user_Taspe7_Username') && navigator.onLine) {
            void refreshProfileSummary(API_URL, token, owner).catch(() => {});
        }
    } catch { /* The mounted menu also handles unavailable storage and offline startup. */ }
}

const titleCase = (value) => {
    if (!value) return 'N/A';
    return value
        .trim()
        .toLowerCase()
        .split(' ')
        .filter(Boolean)
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(' ');
};

/* --- UI COMPONENTS --- */

function Badge({ icon: Icon, label, value, classes = "text-slate-200 bg-white/5 border-white/10" }) {
    return (
        <div className={`px-3 py-2 rounded-xl border flex items-center gap-2 ${classes}`}>
            <Icon className="w-3.5 h-3.5 opacity-70" />
            <div className="flex flex-col">
                <span className="text-[9px] uppercase tracking-wider opacity-60 leading-[1]">{label}</span>
                <span className="text-xs sm:text-sm font-semibold leading-[1.2] mt-0.5">{value}</span>
            </div>
        </div>
    );
}

function ProfileRoute() {
    const params = useSearchParams();
    const { user_id, isLogin } = useContext(UserContext);
    const requestedId = params.get('user');
    if (requestedId !== null && !/^[a-f\d]{24}$/i.test(requestedId)) {
        return <ProfileLayout><div data-preview-content="profile" className="py-12 text-center text-slate-300"><h1 className="mb-3 text-xl font-semibold text-white">Profile unavailable</h1><Link href="/friends" className="text-sky-300">Back to friends</Link></div></ProfileLayout>;
    }
    if (!user_id || !isLogin) return <PageSkeleton variant="profile" fullPage />;
    const targetId = requestedId?.toLowerCase();
    const profileUserId = targetId || user_id;
    return String(profileUserId).toLowerCase() === String(user_id).toLowerCase()
        ? <OwnerProfile key={user_id} profileUserId={user_id} />
        : <VisitorProfile key={`${user_id}:${profileUserId}`} profileUserId={profileUserId} />;
}

export default function NormalUserProfilePage() {
    return <Suspense fallback={<PageSkeleton variant="profile" fullPage />}><ProfileRoute /></Suspense>;
}

function OwnerProfile({ profileUserId }) {
    const pageActive = useTabPageActive();
    const { user_id, isLogin, profilePhoto, setProfilePhoto, profilePhotoPreview, clearProfilePhotoPreview, isUploadingProfilePhoto, uploadProfilePhoto } = useContext(UserContext);
    const { t } = useLanguage();
    const profileNotes = useProfileNotesStore();
    const [profile, setProfile] = useState(() => readProfileSummary(user_id));
    const [friendCount, setFriendCount] = useState(() => {
        const saved = profileNotes.getSnapshot(profileUserId);
        return saved.ready ? saved.stats?.friends ?? null : null;
    });
    const readFriendCount = useCallback(data => setFriendCount(data.stats?.friends ?? null), []);
    const [loading, setLoading] = useState(() => !profile);
    const [error, setError] = useState(null);
    const { src: cachedProfileAvatarSrc, markFailed: markProfileAvatarFailed } = useOfflineAvatar(profileUserId, profilePhoto);
    const profileAvatarSrc = profilePhotoPreview || cachedProfileAvatarSrc;

    useEffect(() => {
        setProfile(previous => previous && previous.user?.profilePhoto !== profilePhoto
            ? { ...previous, user: { ...previous.user, profilePhoto } }
            : previous);
    }, [profilePhoto]);
    const [currentView, setCurrentView] = useState('menu');

    const needsDetails = currentView === 'notes' || currentView === 'highlights';
    const [collectionCache] = useState(() => new Map());

    const [localCounts, setLocalCounts] = useState({});
    useEffect(() => {
        if (!isLogin) return;
        let live = true;
        const revisions = {};
        const check = async kind => {
            const revision = revisions[kind] = (revisions[kind] || 0) + 1;
            const value = await journal.summary(journal.scope(API_URL, user_id, kind));
            if (!live || revision !== revisions[kind]) return;
            setLocalCounts(previous => {
                const current = previous[kind];
                if (current?.count === value?.count && current?.version === value?.version &&
                    current?.pending === value?.pending) return previous;
                return { ...previous, [kind]: value };
            });
        };
        const menuActive = pageActive && currentView === 'menu';
        if (menuActive) {
            for (const kind of ['notes', 'highlights']) check(kind).catch(console.warn);
        }
        const unsubscribe = watchBibleChanges(event => {
            if (event.owner !== user_id || event.api !== API_URL) return;
            if (!pageActive || currentView !== event.kind) collectionCache.get(event.kind)?.invalidate();
            if (!menuActive) return;
            check(event.kind).catch(console.warn);
            if (event.version != null || event.reconcile || event.rejected) {
                refreshProfileSummary(API_URL, isLogin, user_id).then(data => { if (live) setProfile(data); }).catch(() => {});
            }
        });
        return () => { live = false; unsubscribe(); };
    }, [user_id, isLogin, currentView, pageActive, collectionCache]);

    const menuCount = kind => {
        const local = localCounts[kind];
        if (local?.pending) return '…';
        if (Number.isInteger(local?.count) && local.version >= (profile?.versions?.[kind] || 0)) return local.count;
        return profile?.counts?.[kind] ?? '—';
    };

    const navigateToView = view => {
        openProfileView(view);
        setCurrentView(view);
    };
    useLayoutEffect(() => {
        if (!pageActive) return;
        const sync = () => setCurrentView(profileView());
        sync();
        window.addEventListener('popstate', sync);
        window.addEventListener('hashchange', sync);
        return () => {
            window.removeEventListener('popstate', sync);
            window.removeEventListener('hashchange', sync);
        };
    }, [pageActive]);

    useLayoutEffect(() => {
        if (!pageActive || !isProfilePath(location.pathname)
            || currentView !== profileView()) return;
        if (needsDetails) return;
        const top = profileScrollPosition();
        if (currentView !== 'menu' || top != null) window.scrollTo({ top: top ?? 0, behavior: 'instant' });
    }, [currentView, pageActive, needsDetails]);

    const [isProcessingPhoto, setIsProcessingPhoto] = useState(false);
    const isUploadingPhoto = isProcessingPhoto || isUploadingProfilePhoto;
    const fileInputRef = useRef(null);

    const [isViewingPhoto, setIsViewingPhoto] = useState(false);
    const [photoToCrop, setPhotoToCrop] = useState(null);
    const [editModal, setEditModal] = useState(null);

    const updateHeader = modifier => {
        invalidateProfile(API_URL, isLogin);
        const updated = modifier(profile);
        if (updated) {
            setProfile(updated);
            saveProfileSummary(user_id, updated);
        }
        readCachedProfile(user_id).then(cached => {
            if (cached) return writeCachedProfile(user_id, modifier(cached));
        }).catch(console.error);
    };

    // Object URLs avoid copying large camera photos into base64 strings.
    useEffect(() => {
        return () => {
            if (photoToCrop) URL.revokeObjectURL(photoToCrop);
        };
    }, [photoToCrop]);

    const handleFileSelect = (e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file || isUploadingPhoto) return;
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
            showToast({ message: 'Please choose a JPEG, PNG, or WebP photo', type: 'error' });
            return;
        }
        // The upload limit applies to the compressed image, not the camera original.
        if (file.size > 25 * 1024 * 1024) {
            showToast({ message: 'File is too large (max 25MB)', type: 'error' });
            return;
        }
        setPhotoToCrop(URL.createObjectURL(file));
    };

    const handlePhotoRemove = async () => {
        if (isUploadingPhoto) return;
        if (!window.confirm('Are you sure you want to remove your profile photo?')) return;
        setIsProcessingPhoto(true);
        try {
            const res = await fetch(`${API_URL}/users/profile-photo`, {
                method: 'DELETE',
                headers: { Authorization: `Bearer ${isLogin}` }
            });
            if (!res.ok) throw new Error('Failed to remove photo');
            
            try {
                await removeCachedAvatar(user_id, profilePhoto);
            } catch (cacheError) {
                console.warn('Profile photo cache cleanup failed:', cacheError);
            }
            clearProfilePhotoPreview();
            setProfilePhoto(null);
            updateHeader(prev => prev ? { ...prev, user: { ...prev.user, profilePhoto: null } } : prev);
            localStorage.removeItem("user_Taspe7_ProfilePhoto");
            showToast({ message: 'Profile photo removed', type: 'success' });
        } catch (error) {
            console.error('Photo remove error:', error);
            showToast({ message: error.message || 'Removal failed', type: 'error' });
        } finally {
            setIsProcessingPhoto(false);
        }
    };

    useEffect(() => {
        if (!isLogin || !user_id) {
            setError('Please log in first');
            setLoading(false);
            return;
        }

        if (!pageActive || currentView !== 'menu' || profileView() !== 'menu') return;
        let active = true;
        const refresh = async () => {
            try {
                const summary = await refreshProfileSummary(API_URL, isLogin, user_id);
                if (active) { setProfile(summary); setError(null); }
            } catch (error) {
                if (!active || error.name === 'AbortError') return;
                if (!readProfileSummary(user_id)) {
                    // Upgrade offline users with an older cached header on first use.
                    const legacy = await readCachedProfile(user_id);
                    if (!active) return;
                    if (legacy?.user) {
                        const { _id, Name, username, role, global_role, profilePhoto } = legacy.user;
                        const summary = { user: { _id, Name, username, role, global_role, profilePhoto } };
                        setProfile(summary);
                        saveProfileSummary(user_id, summary);
                    } else setError(error.message);
                }
            } finally {
                if (active) setLoading(false);
            }
        };
        refresh();
        window.addEventListener('focus', refresh);
        window.addEventListener('online', refresh);
        return () => {
            active = false;
            window.removeEventListener('focus', refresh);
            window.removeEventListener('online', refresh);
        };
    }, [isLogin, user_id, pageActive, currentView]);

    if (!needsDetails && error && !profile) return <ProfileError error={error} />;

    return (
        <ProfileLayout menu={currentView === 'menu'}>

                {currentView === 'menu' ? (
                    <>
                        {/* --- HEADER PROFILE CARD --- */}
                        {loading ? <div aria-hidden="true" className="app-card mb-6 rounded-[2rem] border p-5 sm:mb-8 sm:p-8">
                            <div className="flex items-center gap-3 sm:gap-6">
                                <div className="size-20 shrink-0 rounded-full bg-slate-400/10 sm:size-28" />
                                <div className="space-y-2"><div className="h-5 w-28 rounded bg-slate-400/10" /><div className="h-3 w-20 rounded bg-slate-400/10" /></div>
                            </div>
                            <div className="mt-8 hidden h-11 max-[480px]:block" />
                        </div> : <ProfileHeaderCard
                            user={profile?.user}
                            onEditName={() => setEditModal('name')}
                            onEditUsername={() => setEditModal('username')}
                            avatar={
                                    <div className="relative shrink-0">
                                        <ProfileAvatar src={profileAvatarSrc} name={profile?.user?.Name} onError={markProfileAvatarFailed}
                                            onClick={() => profileAvatarSrc ? setIsViewingPhoto(true) : fileInputRef.current?.click()} />
                                        <button
                                            onClick={() => fileInputRef.current?.click()}
                                            disabled={isUploadingPhoto}
                                            className="absolute bottom-0 right-0 translate-x-1 translate-y-1 w-7 h-7 sm:w-9 sm:h-9 bg-app-panel rounded-full flex items-center justify-center border-2 border-sky-500/30 shadow-lg hover:bg-app-raised transition-colors"
                                            title={t('changePhoto')}
                                        >
                                            {isUploadingPhoto ? <Loader2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-sky-400 animate-spin" /> : <Camera className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-sky-400" />}
                                        </button>

                                        <input 
                                            type="file" 
                                            ref={fileInputRef} 
                                            className="hidden" 
                                            accept="image/jpeg, image/png, image/webp" 
                                            onChange={handleFileSelect} 
                                        />
                                    </div>

                            }
                            stats={friendCount !== null ? <ProfileStats stats={{ friends: friendCount }} isOwner
                                roleBadge={profile?.user?.role && !['USER', 'USERS'].includes(profile.user.role.toUpperCase()) ? <Badge icon={User} label={t('role')} value={profile.user.role.toUpperCase() === 'PROGRAMER' ? t('roleProgrammer') : titleCase(profile.user.role)} classes="bg-sky-500/5 text-sky-200 border-sky-500/10" /> : null} profileUserId={profile?.user?._id} token={isLogin} userId={user_id} /> : <div aria-hidden="true" className="h-11 max-[480px]:mt-5" />}
                        />}

                        <TestimonyBoard profileUserId={profileUserId} onProfileLoad={readFriendCount} />

                        {/* --- SETTINGS GROUPS (CHATGPT STYLE) --- */}
                        <ProfileOwnerMenu profile={profile} loading={loading} pageActive={pageActive} menuCount={menuCount} navigateToView={navigateToView} />
                    </>
                ) : (
                    <div data-preview-content="profile">
                        {needsDetails ? <ProfileBibleCollection key={currentView} kind={currentView}
                            userId={user_id} token={isLogin} pageActive={pageActive} collectionCache={collectionCache} loadingFallback={<ProfileSettingsSkeleton view={currentView} />} onLoadClose={returnFromSettings} />
                            : <ProfileBibleSettings userId={user_id} token={isLogin} pageActive={pageActive}
                                loadingFallback={<ProfileSettingsSkeleton view="bible-settings" />} onLoadClose={returnFromSettings} />}
                    </div>
                )}
            {isViewingPhoto && profileAvatarSrc && <ProfilePhotoViewer src={profileAvatarSrc} onError={markProfileAvatarFailed}
                onClose={() => setIsViewingPhoto(false)}>
                <div className="flex items-center gap-4">
                                <button
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        fileInputRef.current?.click();
                                    }}
                                    className="p-2 text-white hover:bg-white/10 rounded-full transition-colors"
                                    title="Change Photo"
                                    disabled={isUploadingPhoto}
                                >
                                    <Edit3 className="w-5 h-5" />
                                </button>
                                <button
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        setIsViewingPhoto(false);
                                        handlePhotoRemove();
                                    }}
                                    className="p-2 text-rose-500 hover:bg-white/10 rounded-full transition-colors"
                                    title="Remove Photo"
                                    disabled={isUploadingPhoto}
                                >
                                    <Trash2 className="w-5 h-5" />
                                </button>
                            </div>
            </ProfilePhotoViewer>}
            {photoToCrop && <ProfilePhotoCropper photoToCrop={photoToCrop} uploadProfilePhoto={uploadProfilePhoto}
                loadingFallback={<ProfileEditorSkeleton label={t('changePhoto')} photo onClose={() => setPhotoToCrop(null)} />}
                uploading={isUploadingProfilePhoto} onClose={() => setPhotoToCrop(null)} onLoadClose={() => setPhotoToCrop(null)}
                onUploaded={() => setIsViewingPhoto(false)} />}
            {editModal && <ProfileIdentityEditor editType={editModal} profile={profile} updateHeader={updateHeader}
                loadingFallback={<ProfileEditorSkeleton label={t(editModal === 'name' ? 'editName' : 'editUsername')} onClose={() => setEditModal(null)} />}
                initialValue={(editModal === 'name' ? profile?.user?.Name : profile?.user?.username) || ''}
                onClose={() => setEditModal(null)} onLoadClose={() => setEditModal(null)} />}
        </ProfileLayout>
    );
}
