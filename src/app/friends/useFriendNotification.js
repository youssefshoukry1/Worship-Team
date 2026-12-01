import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { getApiBaseUrl } from '../utils/apiBase';
import { readFriendNotificationTarget } from '../utils/friendNotificationNavigation';

const API_URL = getApiBaseUrl();

export default function useFriendNotification({ pageActive, isLogin, user_id, activeTab, setActiveTab, setSearchQuery,
  setShowFriendsSearch, closePhoto, incomingRequests, friends, loading, currentPage, pending, revealFriend,
  setFriends, setIncomingRequests }) {
  const [notificationTarget, setNotificationTarget] = useState(null);
  const pageRoot = useRef(null);
  const lastNotificationSearch = useRef(null);
  const [targetMessage, setTargetMessage] = useState('');
  const notificationScrolledRef = useRef(false);
  const markRevealed = useCallback(() => {
    notificationScrolledRef.current = true;
    setNotificationTarget(null);
  }, []);
  useLayoutEffect(() => {
    if (!pageActive) return;
    const open = (target) => {
      if (!target) return;
      setTargetMessage('');
      notificationScrolledRef.current = false;
      setNotificationTarget(target);
      setActiveTab(target.tab);
      setSearchQuery('');
      closePhoto();
    };
    const saved = window.history.state?.friendsReturn;
    if (saved && saved.owner === user_id) {
      window.history.replaceState({ ...window.history.state, friendsReturn: null }, '');
      open({ tab: 'friends', actorId: saved.id, offset: saved.offset });
      setSearchQuery(saved.query);
      setShowFriendsSearch(Boolean(saved.query));
      lastNotificationSearch.current = window.location.search;
    } else if (lastNotificationSearch.current !== window.location.search) {
      lastNotificationSearch.current = window.location.search;
      open(readFriendNotificationTarget(window.location.search));
    }
    const handleOpen = (event) => {
      const href = event.detail?.href;
      if (!href) return;
      const target = readFriendNotificationTarget(new URL(href, window.location.origin).search);
      if (!target) return;
      event.preventDefault();
      open(target);
      window.dispatchEvent(new CustomEvent('taspe7:friends-push', { detail: { notesHandled: true } }));
    };
    window.addEventListener('taspe7:open-friends', handleOpen);
    return () => window.removeEventListener('taspe7:open-friends', handleOpen);
  }, [pageActive, user_id, setActiveTab, setSearchQuery, setShowFriendsSearch, closePhoto]);

  useLayoutEffect(() => {
    if (!pageActive || !notificationTarget?.actorId || notificationScrolledRef.current || activeTab !== notificationTarget.tab) return;
    if (activeTab === 'friends') return;
    const row = pageRoot.current?.querySelector(`[data-friend-id="${CSS.escape(notificationTarget.actorId)}"]`);
    if (row) {
      notificationScrolledRef.current = true;
      row.scrollIntoView({ behavior: 'instant', block: 'center' });
    }
  }, [pageActive, notificationTarget, activeTab, incomingRequests, friends, loading]);

  // Notification targets can be outside the downloaded pages. Fetch just that row.
  useEffect(() => {
    const target = notificationTarget?.actorId;
    if (!pageActive || activeTab !== notificationTarget?.tab || !target || pending.has(target) || currentPage.loading || !currentPage.ready || notificationScrolledRef.current) return;
    const isFriends = notificationTarget.tab === 'friends';
    const rows = isFriends ? friends : incomingRequests;
    if (rows.some(row => String(isFriends ? row._id : row.from?._id) === target)) return;
    if (isFriends && revealFriend(target)) return;
    const unavailable = message => { notificationScrolledRef.current = true; setTargetMessage(message); };
    if (!navigator.onLine) { unavailable('This person is unavailable in your saved list.'); return; }
    const controller = new AbortController();
    const path = isFriends ? 'friends' : 'friend-requests?kind=incoming';
    fetch(`${API_URL}/users/${path}${path.includes('?') ? '&' : '?'}target=${encodeURIComponent(target)}`, { signal: controller.signal, headers: { Authorization: `Bearer ${isLogin}` } })
      .then(response => response.ok ? response.json() : null).then(result => {
        if (!controller.signal.aborted && result?.items?.length) {
          const update = isFriends ? setFriends : setIncomingRequests;
          update(previous => [...previous, ...result.items.filter(item => !previous.some(old => old._id === item._id))]);
        } else if (!controller.signal.aborted) unavailable(result ? 'This person is no longer in this list.' : 'Could not open this person.');
      }).catch(() => { if (!controller.signal.aborted) unavailable('Could not open this person.'); });
    return () => controller.abort();
  }, [pageActive, activeTab, pending, notificationTarget, currentPage.loading, currentPage.ready, friends, incomingRequests, isLogin, setFriends, setIncomingRequests, revealFriend]);
  return { pageRoot, notificationTarget, targetMessage, markRevealed };
}
