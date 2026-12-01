'use client';

import { memo, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Loader2, LockKeyhole, Plus, RefreshCw } from 'lucide-react';
import { UserContext } from '../../context/User_Context';
import NoteRailCards from './NoteRailCards';
import TestimonyCard from './TestimonyCard';
import TestimonyComposer from './TestimonyComposer';
import TestimonyReader from './TestimonyReader';
import { NOTE_ACTIVE_MESSAGE, testimonyRequest } from './testimonyApi';
import { showToast } from '../ToastContainer';
import styles from './testimonies.module.css';
import { useTestimonyFeedState, useTestimonyStores } from './TestimonyFeedProvider';
import { useTabPageActive } from '../TabPageActivity';
import { useLanguage } from '../../context/LanguageContext';

const EMPTY_PROFILE = { items: [], loading: false };

function Board({ token, userId, username, profilePhoto, profileUserId, onProfileLoad, profileAccess, manageProfile }) {
  const { t } = useLanguage();
  const pageActive = useTabPageActive();
  const isFeed = !profileUserId;
  const ownProfile = String(profileUserId) === String(userId);
  const shared = useTestimonyStores();
  const feedStore = shared?.store;
  const feedState = useTestimonyFeedState(isFeed ? feedStore : null, pageActive);
  const isSharedFeed = isFeed && Boolean(feedStore);
  const profileStore = shared?.profiles;
  const subscribeProfile = useCallback(listener => profileUserId ? profileStore.subscribe(profileUserId, listener) : () => {}, [profileStore, profileUserId]);
  const profileSnapshot = useCallback(() => profileUserId ? profileStore.getSnapshot(profileUserId) : EMPTY_PROFILE, [profileStore, profileUserId]);
  const profile = useSyncExternalStore(subscribeProfile, profileSnapshot, profileSnapshot);
  const data = isSharedFeed ? feedState : profile;
  const { loading, loadingMore, error } = data;
  const [notice, setNotice] = useState('');
  const [modal, setModal] = useState(null);
  const [localNow, setNow] = useState(Date.now);
  const [displayNow, setDisplayNow] = useState(Date.now);
  useEffect(() => {
    if (!pageActive) return;
    const refresh = () => { if (document.visibilityState === 'visible') setDisplayNow(Date.now()); };
    const initial = setTimeout(refresh, 0);
    const timer = setInterval(refresh, 60000);
    document.addEventListener('visibilitychange', refresh);
    return () => { clearTimeout(initial); clearInterval(timer); document.removeEventListener('visibilitychange', refresh); };
  }, [pageActive]);
  const now = isSharedFeed ? feedState.now : localNow;
  const opener = useRef(null);
  const notificationRequest = useRef(null);
  const load = useCallback((cursor = null) => {
    if (isSharedFeed) return cursor ? feedStore.loadMore() : feedStore.sync();
    return cursor ? profileStore.loadMore(profileUserId) : profileStore.ensure(profileUserId, { force: true });
  }, [isSharedFeed, feedStore, profileStore, profileUserId]);
  useEffect(() => {
    if (manageProfile && profileUserId) void profileStore.ensure(profileUserId);
  }, [manageProfile, profileStore, profileUserId]);
  useEffect(() => {
    if (!profileUserId) return;
    if (profile.ready) onProfileLoad?.(profile);
  }, [profile, profileUserId, onProfileLoad]);

  useEffect(() => {
    if (!pageActive) return;
    const received = event => {
      if (String(event.detail?.authorId) !== String(userId) || document.visibilityState !== 'visible') return;
      if (event.detail.title) setNotice(event.detail.title);
      if (isSharedFeed && !event.detail.testimonyId) load();
    };
    window.addEventListener('taspe7:testimony-push', received);
    return () => window.removeEventListener('taspe7:testimony-push', received);
  }, [load, userId, isSharedFeed, pageActive]);

  useEffect(() => {
    if (!pageActive || !userId || (!isFeed && !ownProfile)) return;
    const boardPath = isFeed ? '/friends' : '/normal_UserProfile';
    const targetsBoard = url => url.pathname.replace(/\/(?:index\.html)?$/, '') === boardPath;
    const openNote = async id => {
      if (!/^[a-f\d]{24}$/i.test(id || '')) return;
      notificationRequest.current?.abort();
      const controller = new AbortController();
      notificationRequest.current = controller;
      try {
        const feedNote = isFeed && feedStore?.getSnapshot().items.find(item =>
          item._id === id && String(item.author._id) === String(userId));
        const cached = feedNote || await profileStore.readCachedNote(userId, id);
        if (controller.signal.aborted) return;
        if (cached) {
          opener.current = null;
          setModal({ type: 'read', id, linkedItem: cached });
          return;
        }
        const result = await testimonyRequest(token, `/own/${id}`, { signal: controller.signal });
        if (!controller.signal.aborted) { opener.current = null; setModal({ type: 'read', id, linkedItem: result.item }); }
      } catch (error) { if (!controller.signal.aborted) setNotice(error.message); }
    };
    const current = new URL(window.location.href);
    if (targetsBoard(current)) openNote(current.searchParams.get('note'));
    const deleted = event => {
      if (event.detail?.action === 'deleted') setModal(previous => previous?.id === event.detail.id ? null : previous);
    };
    window.addEventListener('taspe7:testimony-live', deleted);
    window.addEventListener('taspe7:testimonies-changed', deleted);
    const fromPush = event => {
      const destination = new URL(event.detail?.href || '/', window.location.href);
      if (!targetsBoard(destination)) return;
      const id = destination.searchParams.get('note');
      if (!/^[a-f\d]{24}$/i.test(id || '')) return;
      event.preventDefault(); openNote(id);
    };
    window.addEventListener('taspe7:open-testimony', fromPush);
    return () => {
      notificationRequest.current?.abort();
      window.removeEventListener('taspe7:open-testimony', fromPush);
      window.removeEventListener('taspe7:testimony-live', deleted);
      window.removeEventListener('taspe7:testimonies-changed', deleted);
    };
  }, [pageActive, ownProfile, isFeed, token, profileStore, feedStore, userId]);

  useEffect(() => {
    if (isSharedFeed) return;
    // Wake once at the next expiry; expiry never needs a network request.
    const upcoming = [...(isFeed ? data.items.map(item => new Date(item.feedExpiresAt).getTime()) : []), new Date(data.publishing?.nextPublishAt).getTime()].filter(expiry => expiry > now);
    if (!upcoming.length) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.max(0, Math.min(...upcoming) - Date.now()) + 10);
    return () => clearTimeout(timer);
  }, [data.items, data.publishing, isFeed, now, isSharedFeed]);

  const publishing = data.publishing;
  const canPublish = !loading && !!publishing && (publishing.unlimited || publishing.canPublish || (publishing.nextPublishAt && new Date(publishing.nextPublishAt).getTime() <= now));
  const restricted = profileAccess === false || data.canViewTestimonies === false;
  const visibleItems = restricted ? [] : isFeed && !isSharedFeed ? data.items.filter(item => new Date(item.feedExpiresAt).getTime() > now) : data.items;
  const reading = !restricted && modal?.type === 'read' ? data.items.find(item => item._id === modal.id) || modal.linkedItem : null;
  const author = { _id: userId, Name: (ownProfile && data.user?.Name) || username || 'You', username,
    profilePhoto: profilePhoto || (ownProfile ? data.user?.profilePhoto : null) };
  const reactToNote = useCallback((id, reaction) => {
    feedStore?.updateReaction(id, reaction);
    profileStore?.updateReaction(id, reaction);
    setModal(previous => previous?.linkedItem?._id === id ? { ...previous, linkedItem: { ...previous.linkedItem, ...reaction } } : previous);
  }, [feedStore, profileStore]);
  const close = useCallback((saved = false) => {
    setModal(null);
    if (saved) setNotice('Shared with your friends.');
    requestAnimationFrame(() => { if (opener.current?.isConnected) opener.current.focus({ preventScroll: true }); });
  }, []);
  const create = event => {
    if (!canPublish) {
      if (publishing?.canPublish === false) showToast({ message: NOTE_ACTIVE_MESSAGE, type: 'info' });
      return;
    }
    opener.current = event.currentTarget;
    opener.current.focus({ preventScroll: true });
    setNotice(''); setModal({ type: 'compose' });
  };

  const [rail, setRail] = useState(null);
  const feedPosition = useRef({ id: null, offset: 0 });
  const readPosition = useCallback(() => isFeed ? feedPosition.current : profileStore.railPosition(profileUserId),
    [isFeed, profileStore, profileUserId]);
  const savePosition = useCallback((id, offset) => {
    const position = readPosition();
    position.id = id;
    position.offset = offset;
  }, [readPosition]);
  const read = useCallback((item, trigger) => {
    feedStore?.markSeen(item._id, item);
    opener.current = trigger;
    trigger.focus({ preventScroll: true });
    setModal({ type: 'read', id: item._id });
  }, [feedStore]);
  const renderCard = (item, index) => <TestimonyCard key={item._id} item={item} index={index} isFeed={isFeed} now={displayNow}
    unread={isFeed && String(item.author._id) !== String(userId) && !feedStore?.isSeen(item._id)} hideAuthor={!isFeed && ownProfile} onRead={read}
    measure={isFeed || pageActive} />;
  const windowed = !isFeed || visibleItems.length > 12;

  return <>
    <section className={styles.board} aria-label={isFeed ? 'Friends highlights' : 'Profile testimony highlights'}>
      {restricted ? <div className={styles.lockedTestimonies}><LockKeyhole size={18} /><div><strong>Shared with friends</strong><p>Become friends to read each other’s testimonies.</p></div></div> : <div ref={windowed ? setRail : undefined} data-page-swipe={ownProfile ? 'at-edge' : undefined} data-loaded-notes={visibleItems.length} className={styles.noteRail} data-testid="testimony-cards">
        {(isFeed || ownProfile) && <div className={styles.miniCard}>
          <button type="button" className={styles.createNote} disabled={loading || !publishing} aria-disabled={!canPublish} onClick={create} aria-label={t('shareYourTestimony')} title={canPublish ? t('shareYourTestimony') : publishing?.canPublish === false ? NOTE_ACTIVE_MESSAGE : 'Checking availability…'}><Plus size={24} strokeWidth={1.4} /><span className={styles.noteLines} aria-hidden="true" /></button>
          <span className={styles.createCaption}>{publishing?.canPublish === false && !canPublish ? t('noteActive') : t('shareANote')}</span>
        </div>}
        {loading && !data.items.length ? <div className={styles.loadingNotes} aria-label="Loading testimonies" role="status"><span /><span /></div>
          : windowed ? <NoteRailCards rail={rail} items={visibleItems} leading={isFeed || ownProfile}
            readPosition={readPosition} savePosition={savePosition}
            active={pageActive} renderCard={renderCard} /> : visibleItems.map(renderCard)}
        {!loading && !error && !visibleItems.length && !isFeed && !ownProfile && <p className={styles.emptyNotes}>No shared testimonies yet.</p>}
        {(!error || ownProfile) && data.nextCursor && <button type="button" className={styles.moreNotes} disabled={loading || loadingMore} onClick={() => load(data.nextCursor)}>{loadingMore ? <Loader2 size={17} className={styles.spin} /> : <Plus size={17} />}<span>More</span></button>}
      </div>}
      {notice && <p className={styles.successNotice} role="status">{notice}</p>}
      {error && <div className={styles.boardError} role="alert"><span>{error}</span><button type="button" className={styles.retryButton} aria-label="Try again" onClick={() => load()}><RefreshCw size={13} /></button></div>}
    </section>
    {modal?.type === 'compose' && <TestimonyComposer key={modal.editing?._id || 'new'} token={token} userId={userId} author={author} editing={modal.editing} onClose={close} />}
    {reading && <TestimonyReader key={reading._id} item={reading} isFeed={isFeed} now={displayNow} userId={userId} token={token} onReaction={reactToNote} onClose={close} onEdit={item => setModal({ type: 'compose', editing: item })} />}
  </>;
}

export default memo(function TestimonyBoard({ profileUserId, onProfileLoad, profileAccess, manageProfile = true }) {
  const { isLogin, user_id, username, profilePhoto, profilePhotoPreview } = useContext(UserContext);
  if (!isLogin || !user_id) return null;
  return <Board key={`${user_id}:${isLogin}:${profileUserId || 'feed'}`} token={isLogin} userId={user_id} username={username} profilePhoto={profilePhotoPreview || profilePhoto} profileUserId={profileUserId} onProfileLoad={onProfileLoad} profileAccess={profileAccess} manageProfile={manageProfile} />;
});
