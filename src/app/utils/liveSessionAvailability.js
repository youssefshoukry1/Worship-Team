import { showToast } from '../components/ToastContainer';

export const LIVE_SESSIONS_PAUSED = 'LIVE_SESSIONS_PAUSED';

export function showLiveSessionPaused(t) {
  showToast({ message: t('liveSessionsPaused'), duration: 4200 });
}
