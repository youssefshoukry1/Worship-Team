'use client';
// Before changing Friends notes, read ./README.md for cache and lifecycle rules.
import { IncomingRequests, SentRequests } from './FriendRequestSections';
import MyFriendsSection from './MyFriendsSection';
import FriendsSearch from './FriendsSearch';
import useFriendNotification from './useFriendNotification';
import useFriendsSummary from './useFriendsSummary';
import PageSkeleton from '../components/PageSkeleton';

import { useState, useMemo, useEffect, useLayoutEffect, useContext, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { UserContext } from '../context/User_Context';
import { useTabPageActive, useTabViewMemory } from '../components/TabPageActivity';
import { showToast } from '../components/ToastContainer';
import FriendPhotoViewer from '../components/FriendPhotoViewer';
import { cacheAvatarsInBackground } from '../utils/avatarStorage';
import usePeoplePage from '../utils/usePeoplePage';
import useLocalFriends, { useFriendMembership } from '../utils/friendDirectory/useLocalFriends';
import { useFriendActions } from '../utils/useFriendActions';
import { projectRequestRows } from '../utils/friendRequestRows';
import { normalizeFriendSearch } from '../utils/friendDirectory/store';

import TestimonyBoard from '../components/testimonies/TestimonyBoard';

const EMPTY_ROWS = [];

export default function FriendsPage() {
  const pageActive = useTabPageActive();
  const router = useRouter();
  const { isLogin, user_id } = useContext(UserContext);

  const view = useTabViewMemory();
  const [activeTab, setActiveTab] = useState(() => view?.get('friendsTab') || 'requests');
  useLayoutEffect(() => { view?.set('friendsTab', activeTab); }, [view, activeTab]);
  const [searchQuery, setSearchQuery] = useState('');
  const [showFriendsSearch, setShowFriendsSearch] = useState(false);
  const requestsVisible = pageActive && activeTab === 'requests';
  const sentVisible = pageActive && activeTab === 'sent';
  const myFriends = activeTab === 'friends';
  const discovering = pageActive && !myFriends && showFriendsSearch;
  const needsRelationships = activeTab === 'requests' || (!myFriends && showFriendsSearch);
  const needsOutgoing = activeTab === 'sent' || needsRelationships;
  const incomingPage = usePeoplePage('friend-requests?kind=incoming', isLogin, user_id, requestsVisible, true, requestsVisible || discovering);
  const outgoingPage = usePeoplePage('friend-requests?kind=outgoing', isLogin, user_id, sentVisible, true, sentVisible || discovering);
  const friendsPage = useLocalFriends(isLogin, user_id, myFriends ? searchQuery : '', pageActive && myFriends,
    { readList: myFriends, observe: pageActive });
  const suggestedPage = usePeoplePage('friend-suggestions', isLogin, user_id, requestsVisible, true, requestsVisible);
  const membership = useFriendMembership(isLogin, user_id, requestsVisible || discovering);
  const { pending, actions } = useFriendActions(isLogin, user_id, pageActive);
  const setIncomingRequests = incomingPage.setItems;
  const { setItems: setFriends, reveal: revealFriend, contains: containsFriend } = friendsPage;
  const incomingRequests = useMemo(() => needsRelationships ? [...pending.values()].reduce((rows, change) =>
    projectRequestRows(rows, 'incoming', change), incomingPage.items) : EMPTY_ROWS, [needsRelationships, incomingPage.items, pending]);
  const outgoingRequests = useMemo(() => needsOutgoing ? [...pending.values()].reduce((rows, change) =>
    projectRequestRows(rows, 'outgoing', change), outgoingPage.items) : EMPTY_ROWS, [needsOutgoing, outgoingPage.items, pending]);
  const friends = useMemo(() => {
    if (!myFriends) return EMPTY_ROWS;
    if (!pending.size) return friendsPage.items;
    const rows = friendsPage.items.filter(person => pending.get(person._id)?.before !== 'friends');
    const terms = normalizeFriendSearch(searchQuery).replace(/^@/, '').split(/\s+/).filter(Boolean);
    for (const { person, after } of pending.values()) {
      if (after === 'friends' && !rows.some(row => row._id === person._id)
        && terms.every(term => normalizeFriendSearch(`${person.Name} ${person.username}`).includes(term))) rows.push(person);
    }
    return rows;
  }, [myFriends, friendsPage.items, pending, searchQuery]);
  const suggestions = suggestedPage.items, suggestionsLoading = suggestedPage.loading && !suggestedPage.ready;
  const currentPage = activeTab === 'requests' ? incomingPage : activeTab === 'sent' ? outgoingPage : friendsPage;
  const loading = !currentPage.ready && !currentPage.error;
  const totals = useFriendsSummary(pageActive, activeTab, isLogin, user_id, actions);
  const projectedCount = (kind, total) => Math.max(0, [...pending.values()].reduce(
    (count, change) => count + Number(change.after === kind) - Number(change.before === kind), total));
  const incomingTotal = projectedCount('incoming', totals.incoming ?? incomingPage.total ?? 0);
  const outgoingTotal = projectedCount('outgoing', totals.outgoing ?? outgoingPage.total ?? 0);
  const savedFriendsTotal = friendsPage.complete ? friendsPage.total : (friendsPage.knownTotal || totals.friends || 0);
  const friendsTotal = Math.max(0, [...pending.values()].reduce((count, change) => {
    if (change.after === 'friends' && !containsFriend(change.person._id)) return count + 1;
    if (change.before === 'friends' && containsFriend(change.person._id)) return count - 1;
    return count;
  }, savedFriendsTotal));
  const [selectedPhoto, setSelectedPhoto] = useState(null);
  const closePhoto = useCallback(() => setSelectedPhoto(null), []);

  const { pageRoot, notificationTarget, targetMessage, markRevealed } = useFriendNotification({
    pageActive, isLogin, user_id, activeTab, setActiveTab, setSearchQuery, setShowFriendsSearch, closePhoto,
    incomingRequests, friends, loading, currentPage, pending, revealFriend, setFriends, setIncomingRequests,
  });

  useEffect(() => {
    if (requestsVisible) cacheAvatarsInBackground(incomingPage.items.map(request => request.from));
  }, [requestsVisible, incomingPage.items]);
  useEffect(() => {
    if (sentVisible) cacheAvatarsInBackground(outgoingPage.items.map(request => request.to));
  }, [sentVisible, outgoingPage.items]);
  const requestStatuses = useMemo(() => {
    const statuses = new Map();
    if (!needsRelationships) return statuses;
    for (const { from } of incomingRequests) statuses.set(from?._id || from, 'incoming');
    for (const { to } of outgoingRequests) statuses.set(to?._id || to, 'outgoing');
    return statuses;
  }, [needsRelationships, incomingRequests, outgoingRequests]);
  const getUserStatus = useCallback(person => {
    if (person._id === user_id) return 'self';
    return pending.get(person._id)?.after
      ?? (membership.contains(person._id) ? 'friends' : requestStatuses.get(person._id))
      ?? person.relationship ?? 'none';
  }, [pending, membership, requestStatuses, user_id]);
  const visibleSuggestions = useMemo(() => {
    if (activeTab !== 'requests') return EMPTY_ROWS;
    return suggestions.flatMap((user, index) => getUserStatus(user) === 'none' ? [{ user, index }] : []);
  }, [activeTab, suggestions, getUserStatus]);

  const perform = useCallback(async (person, action, before) => {
    try {
      const after = await actions.run(person, action, before);
      if (!after) return;
      const message = after === 'friends' ? `You are now friends with @${person.username}`
        : after === 'outgoing' ? `Request sent to @${person.username}`
        : action === 'remove' ? `Removed @${person.username} from friends` : 'Request cancelled';
      showToast({ message, type: after === 'none' ? 'info' : 'success' });
    } catch (error) { showToast({ message: error.message, type: 'error' }); }
  }, [actions]);

  return (
    <div ref={pageRoot} className="app-page min-h-screen text-slate-100 pb-28 pt-4 px-4 sm:px-6 max-w-2xl mx-auto transition-colors duration-150">
      {targetMessage && activeTab === notificationTarget?.tab && <p role="status" className="mb-3 text-sm text-slate-400">{targetMessage}</p>}
      <FriendsSearch pageActive={pageActive} activeTab={activeTab} token={isLogin} userId={user_id}
        searchQuery={searchQuery} setSearchQuery={setSearchQuery} showFriendsSearch={showFriendsSearch}
        setShowFriendsSearch={setShowFriendsSearch} getUserStatus={getUserStatus} pending={pending} perform={perform} router={router} />

      <TestimonyBoard />

      <div className="max-w-2xl mx-auto mt-4">
      {/* Tabs */}
      <div className="flex border-b border-white/10 mb-6 gap-2">
        <button
          onClick={() => setActiveTab('requests')}
          className={`relative pb-3 px-3 text-xs sm:text-sm font-semibold transition-colors flex items-center gap-2 ${
            activeTab === 'requests' ? 'text-[#00C2FF]' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <span>Requests</span>
          {incomingTotal > 0 && (
            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-[#00C2FF] text-[#020817]">
              {incomingTotal}
            </span>
          )}
          {activeTab === 'requests' && (
            <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#00C2FF] rounded-full" />
          )}
        </button>

        <button
          onClick={() => setActiveTab('friends')}
          className={`relative pb-3 px-3 text-xs sm:text-sm font-semibold transition-colors flex items-center gap-2 ${
            activeTab === 'friends' ? 'text-[#00C2FF]' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <span>My Friends</span>
          {activeTab === 'friends' && (
            <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#00C2FF] rounded-full" />
          )}
        </button>
        <button type="button" onClick={() => setActiveTab('sent')}
          className={`relative pb-3 px-3 text-xs sm:text-sm font-semibold transition-colors flex items-center gap-2 ${activeTab === 'sent' ? 'text-[#00C2FF]' : 'text-slate-400 hover:text-slate-200'}`}>
          <span>Sent</span>{outgoingTotal > 0 && <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-white/10 text-slate-300">{outgoingTotal}</span>}
          {activeTab === 'sent' && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#00C2FF] rounded-full" />}
        </button>
      </div>

      {/* Content Area */}
      {loading ? (
        <PageSkeleton variant="friends" compact />
      ) : activeTab === 'requests' ? (
        <IncomingRequests pageActive={pageActive} incomingPage={incomingPage} incomingRequests={incomingRequests} incomingTotal={incomingTotal}
          pending={pending} router={router} perform={perform} suggestionsLoading={suggestionsLoading}
          visibleSuggestions={visibleSuggestions} suggestedPage={suggestedPage} />
      ) : activeTab === 'sent' ? (
        <SentRequests pageActive={pageActive} outgoingPage={outgoingPage} outgoingRequests={outgoingRequests}
          outgoingTotal={outgoingTotal} pending={pending} router={router} perform={perform} />
      ) : (
        <MyFriendsSection pageActive={pageActive} friendsTotal={friendsTotal} friendsPage={friendsPage} searchQuery={searchQuery}
          friends={friends} target={notificationTarget?.tab === 'friends' && !targetMessage ? notificationTarget : null}
          markRevealed={markRevealed} pending={pending} setSelectedPhoto={setSelectedPhoto} userId={user_id} router={router} perform={perform} />
      )}
      </div>
      <FriendPhotoViewer
        photo={selectedPhoto}
        onClose={closePhoto}
        onExpand={() => setSelectedPhoto((photo) => photo ? { ...photo, fullScreen: true } : null)}
      />
    </div>
  );
}
