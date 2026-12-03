import { useEffect, useRef } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { showToast } from '../components/ToastContainer';
import { getApiBaseUrl } from '../utils/apiBase';

export const LIVE_SESSIONS_PAUSED = 'LIVE_SESSIONS_PAUSED';

export function showLiveSessionPaused(t) {
  showToast({ message: t('liveSessionsPaused'), duration: 4200 });
}

export function useLiveSessionPanelToggle(open, setOpen, managingActiveSession) {
  const { t } = useLanguage();
  const pending = useRef(null);
  useEffect(() => () => {
    pending.current?.abort();
    pending.current = null;
  }, []);

  return async () => {
    if (open || managingActiveSession) {
      setOpen(current => !current);
      return;
    }
    if (pending.current) return;
    const request = new AbortController();
    pending.current = request;
    const timeout = setTimeout(() => request.abort(), 8000);
    try {
      const response = await fetch(getApiBaseUrl() + '/presentation/availability', {
        cache: 'no-store', signal: request.signal,
      });
      if (!response.ok) throw new Error('Live Session availability request failed');
      const { paused } = await response.json();
      if (request.signal.aborted) return;
      if (paused === true) showLiveSessionPaused(t);
      else if (paused === false) setOpen(() => true);
      else throw new Error('Invalid Live Session availability');
    } catch {
      if (pending.current === request) showToast({ message: t('liveSessionsCheckFailed'), type: 'error', duration: 3500 });
    } finally {
      clearTimeout(timeout);
      if (pending.current === request) pending.current = null;
    }
  };
}
