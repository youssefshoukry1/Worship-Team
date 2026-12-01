'use client';

import { memo, useEffect, useState } from 'react';
import { Check, Clock, Loader2, Search, UserPlus, X } from 'lucide-react';
import OfflineAvatar from '../components/OfflineAvatar';
import PeoplePager from '../components/PeoplePager';
import usePeoplePage from '../utils/usePeoplePage';
import { profileHref } from '../components/testimonies/testimonyApi';

export default memo(function FriendsSearch({ pageActive, activeTab, token, userId, searchQuery, setSearchQuery,
  showFriendsSearch, setShowFriendsSearch, getUserStatus, pending, perform, router }) {
  const [searchTerm, setSearchTerm] = useState('');
  const discoveryQuery = showFriendsSearch && activeTab !== 'friends'
    ? searchQuery.trim().replace(/^@/, '').trim().toLowerCase() : '';
  const searchMatches = discoveryQuery.length >= 2 && searchTerm === discoveryQuery;
  const searchPage = usePeoplePage(`people-search?q=${encodeURIComponent(searchTerm)}`, token, userId,
    pageActive && searchMatches, false, pageActive && searchMatches);
  const searchResults = searchMatches ? searchPage.items : [];
  const waitingForSearch = discoveryQuery.length >= 2 && (!searchMatches || (!searchPage.ready && !searchPage.error));
  const isSearching = waitingForSearch || (searchMatches && searchPage.loading);
  useEffect(() => {
    if (!pageActive || discoveryQuery.length < 2) return;
    const timer = setTimeout(() => setSearchTerm(discoveryQuery), 300);
    return () => clearTimeout(timer);
  }, [pageActive, discoveryQuery]);

  return (
      <div className="flex items-center justify-between gap-3 mb-6 relative z-30">
        <h1 data-preview-content="friends" className={`${showFriendsSearch ? 'hidden sm:block' : ''} text-lg sm:text-xl font-bold tracking-tight text-white`}>Friends activity</h1>
        <div className="flex items-center justify-end gap-2 sm:gap-3 h-10 flex-1 min-w-0">
          {showFriendsSearch && (
            <div className="relative h-10 flex-1 min-w-0 max-w-[260px] search-fade-in">
              <div className="relative h-10 flex items-center">
                <div className="absolute inset-0 bg-white/5 border border-white/10 rounded-full backdrop-blur-md shadow-inner" />
                <input
                  type="text"
                  autoFocus
                  aria-label="Search friends by username"
                  onKeyDown={event => { if (event.key === 'Escape') { setShowFriendsSearch(false); setSearchQuery(''); } }}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search by @username..."
                  className={`w-full h-full pl-4 ${isSearching ? 'pr-16' : 'pr-8'} py-2 bg-transparent text-sm text-white placeholder-gray-400/70 outline-none relative z-10 font-light tracking-wide`}
                />
                {isSearching && (
                  <Loader2 className="absolute z-20 right-3.5 w-4 h-4 text-[#00C2FF] animate-spin pointer-events-none" />
                )}
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    className={`absolute z-20 ${isSearching ? 'right-9' : 'right-3.5'} p-0.5 rounded-full hover:bg-white/10 text-slate-400 hover:text-white`}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Live Search Results Dropdown / Panel */}
              {discoveryQuery.length >= 2 && (
                <div className="absolute top-full right-0 mt-2 w-[min(360px,calc(100vw-32px))] max-h-[60dvh] overflow-y-auto p-2 rounded-2xl bg-app-panel/95 border border-white/10 backdrop-blur-xl shadow-2xl shadow-black/50 space-y-1.5">
                  <div className="px-3 py-1.5 text-[11px] font-semibold text-slate-400">
                    Search Results
                  </div>
                  {waitingForSearch ? (
                    <p role="status" className="p-4 text-center text-xs text-slate-400">Searching...</p>
                  ) : searchPage.ready && !searchPage.loading && !searchResults.length && !searchPage.error ? (
                    <div className="p-4 text-center text-xs text-slate-400">
                      No users found matching &ldquo;{searchQuery}&rdquo;
                    </div>
                  ) : (
                    searchResults.map((user) => {
                      const status = getUserStatus(user);
                      const isLoading = pending.has(user._id);

                      return (
                        <div
                          key={user._id}
                          className="flex items-center justify-between p-2.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] transition-colors"
                        >
                          <div className="flex items-center gap-3 min-w-0 pr-2">
                            <OfflineAvatar
                              userKey={user._id || user.username}
                              remoteUrl={user.profilePhoto}
                              name={user.Name}
                              className="w-9 h-9 rounded-full bg-gradient-to-tr from-sky-500/30 to-blue-600/30 border border-sky-400/20 flex items-center justify-center font-bold text-xs text-sky-300 uppercase shrink-0 overflow-hidden"
                            />
                            <button type="button" onClick={() => router.push(profileHref(user._id))} className="min-w-0 text-left rounded-lg focus-visible:outline-2 focus-visible:outline-sky-400" aria-label={`Open ${user.Name || 'user'} profile`}>
                              <div className="text-xs sm:text-sm font-semibold text-white truncate">
                                {user.Name}
                              </div>
                              <div className="text-[11px] text-[#00C2FF] truncate">
                                @{user.username || 'user'}
                              </div>
                            </button>
                          </div>

                          <div className="shrink-0">
                            {status === 'self' ? (
                              <span className="text-[11px] text-slate-500 font-medium px-2 py-1">You</span>
                            ) : status === 'friends' ? (
                              <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-1 rounded-lg font-medium">
                                <Check className="w-3 h-3" /> Friends
                              </span>
                            ) : status === 'outgoing' ? (
                              <button
                                onClick={() => perform(user, 'cancel', status)}
                                disabled={isLoading}
                                className="inline-flex items-center gap-1 text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/20 hover:bg-amber-500/20 px-2.5 py-1 rounded-lg font-medium transition-colors"
                              >
                                <Clock className="w-3 h-3" /> Cancel
                              </button>
                            ) : status === 'incoming' ? (
                              <div className="flex items-center gap-1.5">
                                <button
                                  onClick={() => perform(user, 'accept', 'incoming')}
                                  disabled={isLoading}
                                  className="text-[11px] bg-[#00C2FF] text-[#020817] font-semibold px-2.5 py-1 rounded-lg hover:brightness-110 transition-all"
                                >
                                  Accept
                                </button>
                                <button
                                  onClick={() => perform(user, 'cancel', status)}
                                  disabled={isLoading}
                                  className="p-1 rounded-lg bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white transition-colors"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ) : (
                              <button
                                onClick={() => perform(user, 'add', 'none')}
                                disabled={isLoading}
                                className="inline-flex items-center gap-1 text-[11px] bg-[#00C2FF]/15 border border-[#00C2FF]/30 text-[#00C2FF] hover:bg-[#00C2FF] hover:text-[#020817] px-2.5 py-1 rounded-lg font-medium transition-all"
                              >
                                <UserPlus className="w-3.5 h-3.5" /> Add
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                  {searchMatches && !waitingForSearch && <PeoplePager page={searchPage} active={pageActive} />}
                </div>
              )}
            </div>
          )}
          <button type="button" onClick={() => { setShowFriendsSearch(previous => !previous); setSearchQuery(''); }}
            aria-label={showFriendsSearch ? 'Close search' : 'Search friends'} aria-expanded={showFriendsSearch}
            className={`w-10 h-10 shrink-0 flex items-center justify-center rounded-full transition-all duration-300 border backdrop-blur-xl relative overflow-hidden group shadow-lg z-30 ${showFriendsSearch
              ? 'bg-red-500/10 border-red-500/20 text-red-400 rotate-90 scale-90'
              : 'bg-white/5 border-white/20 text-sky-200 hover:bg-white/10 hover:text-white hover:border-sky-400/30 hover:shadow-[0_0_15px_rgba(56,189,248,0.3)]'}`}>
            {showFriendsSearch ? <X className="w-5 h-5" /> : <Search className="w-5 h-5" />}
          </button>
        </div>
      </div>

  );
});
