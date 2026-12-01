'use client';

import { memo } from 'react';
import { Users, UserMinus } from 'lucide-react';
import FriendWindow from './FriendWindow';
import FriendDirectoryStatus from '../components/FriendDirectoryStatus';
import PeoplePager from '../components/PeoplePager';
import OfflineAvatar from '../components/OfflineAvatar';
import { profileHref } from '../components/testimonies/testimonyApi';

export default memo(function MyFriendsSection({ pageActive, friendsTotal, friendsPage, searchQuery, friends, target,
  markRevealed, pending, setSelectedPhoto, userId, router, perform }) {
  return (
    <div>
      <p className="mb-3 px-1 text-xs text-slate-400">{friendsTotal} {friendsTotal === 1 ? 'friend' : 'friends'}</p>
      <FriendDirectoryStatus page={friendsPage} />
      {friends.length === 0 && !friendsPage.error ? (
        <div className="p-10 rounded-2xl bg-white/[0.02] border border-white/5 text-center space-y-2">
          <Users className="w-8 h-8 text-slate-500 mx-auto" />
          <div className="text-sm font-semibold text-white">{searchQuery.trim() ? (friendsPage.complete ? 'No matching friends' : 'No match in saved friends') : friendsPage.complete ? 'No friends yet' : 'No saved friends yet'}</div>
          <p className="text-xs text-slate-400 max-w-xs mx-auto">
            To find someone new, search by @username in Requests.
          </p>
        </div>
      ) : (
        <FriendWindow rows={friends} total={Math.max(friends.length, friendsPage.matchedTotal)} active={pageActive}
          target={target} onReveal={markRevealed}>
          {friend => {
            const isLoading = pending.has(friend._id);

            return (
              <div
                key={friend._id}
                data-friend-id={String(friend._id)}
                className="flex items-center justify-between p-3 rounded-2xl bg-white/[0.04] border border-white/10 hover:border-white/20 transition-all"
              >
                <div className="flex items-center gap-3 min-w-0 pr-3">
                  <button
                    type="button"
                    disabled={!friend.profilePhoto}
                    aria-label={`View ${friend.Name || 'friend'} profile picture`}
                    className="shrink-0 rounded-full focus-visible:outline-2 focus-visible:outline-[#00C2FF]"
                    onClick={(event) => {
                      const image = event.currentTarget.querySelector('img');
                      if (!image?.complete || !image.naturalWidth) return;
                      // Reuse the already loaded (and potentially offline) avatar.
                      setSelectedPhoto({ name: friend.Name, src: image.currentSrc || image.src, fullScreen: false });
                    }}
                  >
                    <OfflineAvatar
                      userKey={friend._id || friend.username}
                      remoteUrl={friend.profilePhoto}
                      name={friend.Name}
                      className="w-10 h-10 rounded-full bg-gradient-to-tr from-[#00C2FF]/20 to-blue-600/30 border border-[#00C2FF]/30 flex items-center justify-center font-bold text-sm text-[#00C2FF] shrink-0 overflow-hidden"
                    />
                  </button>
                  <button type="button" onClick={event => {
                    const offset = event.currentTarget.closest('[data-friend-id]').getBoundingClientRect().top;
                    window.history.replaceState({ ...window.history.state, friendsReturn: { owner: userId, id: friend._id, offset, query: searchQuery } }, '');
                    router.push(profileHref(friend._id));
                  }} className="min-w-0 text-left rounded-lg focus-visible:outline-2 focus-visible:outline-sky-400" aria-label={`Open ${friend.Name || 'friend'} profile`}>
                    <div className="text-xs sm:text-sm font-semibold text-white truncate hover:text-sky-300 transition-colors">
                      {friend.Name}
                    </div>
                    <div className="text-[11px] text-[#00C2FF] truncate">
                      @{friend.username || 'user'}
                    </div>
                  </button>
                </div>

                <button
                  onClick={() => perform(friend, 'remove', 'friends')}
                  disabled={isLoading}
                  className="p-2 rounded-xl bg-white/5 hover:bg-rose-500/15 border border-white/10 hover:border-rose-500/30 text-slate-400 hover:text-rose-400 transition-colors disabled:opacity-50"
                  title="Remove Friend"
                >
                  <UserMinus className="w-4 h-4" />
                </button>
              </div>
            );
          }}
        </FriendWindow>
      )}
      <PeoplePager page={friendsPage} active={pageActive} />
    </div>
  );
});
