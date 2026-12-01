'use client';

import { memo } from 'react';
import { UserPlus } from 'lucide-react';
import OfflineAvatar from '../components/OfflineAvatar';
import PeopleRows from '../components/PeopleRows';
import PeoplePager from '../components/PeoplePager';
import { profileHref } from '../components/testimonies/testimonyApi';

export const IncomingRequests = memo(function IncomingRequests({ pageActive, incomingPage, incomingRequests, incomingTotal,
  pending, router, perform, suggestionsLoading, visibleSuggestions, suggestedPage }) {
  return (
    <div className="space-y-6" data-people-section="incoming">
      {/* Incoming Requests */}
      <div>
        <div className="flex items-center gap-2 mb-3 px-1">
          <h2 className="text-xs font-semibold text-slate-400">
            Incoming requests ({incomingTotal})
          </h2>
        </div>

        {incomingRequests.length === 0 && !incomingPage.error ? (
          <div className="p-6 rounded-2xl bg-white/[0.02] border border-white/5 text-center text-xs text-slate-400">
            No pending incoming requests
          </div>
        ) : (
          <PeopleRows items={incomingRequests} active={pageActive}>
            {incomingRequests.map((req, index) => {
              const sender = req.from || {};
              const isLoading = pending.has(sender._id);

              return (
                <div
                  key={req._id || sender._id}
                  data-friend-id={String(sender._id)}
                  data-people-row="" data-pending-page={index >= incomingPage.verifiedCount ? "incoming" : undefined}
                  className="flex items-center justify-between p-3 rounded-2xl bg-white/[0.04] border border-white/10 hover:border-white/20 transition-all"
                >
                  <div className="flex items-center gap-3 min-w-0 pr-3">
                    <OfflineAvatar
                      userKey={sender._id || sender.username}
                      remoteUrl={sender.profilePhoto}
                      name={sender.Name}
                      className="w-10 h-10 rounded-full bg-gradient-to-tr from-sky-500/20 to-blue-600/30 border border-sky-400/20 flex items-center justify-center font-bold text-sm text-sky-300 shrink-0 overflow-hidden"
                    />
                    <button type="button" onClick={() => router.push(profileHref(sender._id))} className="min-w-0 text-left rounded-lg focus-visible:outline-2 focus-visible:outline-sky-400" aria-label={`Open ${sender.Name || 'user'} profile`}>
                      <div className="text-xs sm:text-sm font-semibold text-white truncate">
                        {sender.Name}
                      </div>
                      <div className="text-[11px] text-[#00C2FF] truncate">
                        @{sender.username || 'user'}
                      </div>
                    </button>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => perform(sender, 'accept', 'incoming')}
                      disabled={isLoading}
                      className="px-3 py-1.5 text-xs font-semibold bg-[#00C2FF] text-[#020817] rounded-xl hover:brightness-110 transition-all disabled:opacity-50"
                    >
                      Accept
                    </button>
                    <button
                      onClick={() => perform(sender, 'cancel', 'incoming')}
                      disabled={isLoading}
                      className="px-3 py-1.5 text-xs font-semibold bg-white/5 border border-white/10 text-slate-300 rounded-xl hover:bg-white/10 transition-colors disabled:opacity-50"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              );
            })}
          </PeopleRows>
        )}
      </div>

      <PeoplePager section="incoming" page={incomingPage} active={pageActive} />
      <section aria-label="Suggested friends" data-people-section="suggested">
        <h2 className="text-xs font-semibold text-slate-400 mb-3 px-1">Suggested friends</h2>
        {suggestionsLoading ? <div role="status" className="p-6 text-center text-xs text-slate-400">Finding people...</div>
          : visibleSuggestions.length === 0 && !suggestedPage.error ? <p className="p-6 rounded-2xl bg-white/[0.02] text-center text-xs text-slate-400">No mutual-friend suggestions yet. Use search to find people you know.</p>
          : <PeopleRows items={visibleSuggestions} active={pageActive}>{visibleSuggestions.map(({ user, index }) => (
            <div key={user._id} data-people-row="" data-pending-page={index >= suggestedPage.verifiedCount ? "suggested" : undefined} className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-white/[0.04] border border-white/10">
              <button type="button" onClick={() => router.push(profileHref(user._id))} className="flex items-center gap-3 min-w-0 text-left" aria-label={`Open ${user.Name || user.username} profile`}>
                <OfflineAvatar userKey={user._id || user.username} remoteUrl={user.profilePhoto} name={user.Name} className="w-10 h-10 shrink-0 rounded-full overflow-hidden bg-white/5 flex items-center justify-center text-sky-300" />
                <span className="min-w-0"><span className="block truncate text-xs sm:text-sm font-semibold text-white">{user.Name || user.username}</span><span className="block truncate text-[11px] text-slate-400">@{user.username}</span><span className="block mt-1 text-[11px] text-sky-300/80">{user.mutualFriendCount} mutual {user.mutualFriendCount === 1 ? 'friend' : 'friends'}</span></span>
              </button>
              <button type="button" disabled={pending.has(user._id)} onClick={() => perform(user, 'add', 'none')} className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-500/10 text-sky-300 text-xs font-semibold disabled:opacity-50"><UserPlus className="w-3.5 h-3.5" />Add</button>
            </div>
          ))}</PeopleRows>}
        <PeoplePager section="suggested" page={suggestedPage} active={pageActive} />
      </section>
    </div>
  );
});

export const SentRequests = memo(function SentRequests({ pageActive, outgoingPage, outgoingRequests, outgoingTotal, pending, router, perform }) {
  return (
    <div data-people-section="outgoing">          {/* Outgoing Requests */}
      <div>
        <div className="flex items-center gap-2 mb-3 px-1">
          <h2 className="text-xs font-semibold text-slate-400">
            Sent requests ({outgoingTotal})
          </h2>
        </div>

        {outgoingRequests.length === 0 && !outgoingPage.error ? (
          <div className="p-6 rounded-2xl bg-white/[0.02] border border-white/5 text-center text-xs text-slate-400">
            No pending sent requests
          </div>
        ) : (
          <PeopleRows items={outgoingRequests} active={pageActive}>
            {outgoingRequests.map((req, index) => {
              const target = req.to || {};
              const isLoading = pending.has(target._id);

              return (
                <div
                  key={req._id || target._id}
                  data-people-row="" data-pending-page={index >= outgoingPage.verifiedCount ? "outgoing" : undefined}
                  className="flex items-center justify-between p-3 rounded-2xl bg-white/[0.04] border border-white/10"
                >
                  <div className="flex items-center gap-3 min-w-0 pr-3">
                    <OfflineAvatar
                      userKey={target._id || target.username}
                      remoteUrl={target.profilePhoto}
                      name={target.Name}
                      className="w-10 h-10 rounded-full bg-app-raised border border-white/10 flex items-center justify-center font-bold text-sm text-slate-300 shrink-0 overflow-hidden"
                    />
                    <button type="button" onClick={() => router.push(profileHref(target._id))} className="min-w-0 text-left rounded-lg focus-visible:outline-2 focus-visible:outline-sky-400" aria-label={`Open ${target.Name || 'user'} profile`}>
                      <div className="text-xs sm:text-sm font-semibold text-white truncate">
                        {target.Name}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">
                        @{target.username || 'user'}
                      </div>
                    </button>
                  </div>

                  <button
                    onClick={() => perform(target, 'cancel', 'outgoing')}
                    disabled={isLoading}
                    className="px-3 py-1.5 text-xs font-semibold bg-amber-500/10 border border-amber-500/20 text-amber-300 rounded-xl hover:bg-amber-500/20 transition-colors disabled:opacity-50"
                  >
                    Cancel Request
                  </button>
                </div>
              );
            })}
          </PeopleRows>
        )}
      </div><PeoplePager section="outgoing" page={outgoingPage} active={pageActive} /></div>
  );
});
