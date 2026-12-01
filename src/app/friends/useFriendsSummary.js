import { useEffect, useState } from 'react';
import { PEOPLE_PAGES_INVALIDATED } from '../utils/peoplePageCache';
import { getApiBaseUrl } from '../utils/apiBase';
import { fetchTabJson, friendsSummaryKey, readTabResource } from '../utils/tabRequests';

const API_URL = getApiBaseUrl();
const EMPTY_TOTALS = {};

export default function useFriendsSummary(pageActive, activeTab, isLogin, user_id, actions) {
  const [summary, setTotals] = useState(null);
  const totals = summary?.key === friendsSummaryKey(isLogin, user_id) ? summary.result : EMPTY_TOTALS;
  useEffect(() => {
    if (!pageActive || !isLogin || !user_id) return;
    const key = friendsSummaryKey(isLogin, user_id);
    let sequence = 0, deferred = false;
    const refresh = async () => {
      if (document.visibilityState !== 'visible' || !navigator.onLine) return;
      if (actions.snapshot().size) { deferred = true; return; }
      deferred = false;
      const current = ++sequence;
      try {
        const result = await readTabResource(key, signal => fetchTabJson(`${API_URL}/users/friends-summary`, isLogin, signal));
        if (current !== sequence) return;
        if (actions.snapshot().size) deferred = true;
        else setTotals({ key, result });
      } catch { /* Keep saved counts while offline or when superseded. */ }
    };
    const pushed = event => {
      const change = event.detail?.friendChange;
      if (change) setTotals(previous => {
        if (previous?.key !== key) return previous;
        const result = { ...previous.result };
        for (const kind of ['incoming', 'outgoing', 'friends']) {
          if (Number.isFinite(result[kind])) result[kind] = Math.max(0, result[kind] + Number(change.after === kind) - Number(change.before === kind));
        }
        return { key, result };
      });
      void refresh();
    };
    const unsubscribe = actions.subscribe(() => {
      if (deferred && !actions.snapshot().size) void refresh();
    });
    void refresh();
    window.addEventListener(PEOPLE_PAGES_INVALIDATED, pushed);
    window.addEventListener('online', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      ++sequence;
      unsubscribe();
      window.removeEventListener(PEOPLE_PAGES_INVALIDATED, pushed);
      window.removeEventListener('online', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [pageActive, activeTab, isLogin, user_id, actions]);
  return totals;
}
