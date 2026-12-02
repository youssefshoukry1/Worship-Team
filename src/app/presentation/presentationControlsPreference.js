export const PRESENTATION_CONTROLS_COLLAPSED_KEY = 'taspe7_presentation_controls_collapsed';

export function readPresentationControlsCollapsed() {
  try {
    return typeof window !== 'undefined' && localStorage.getItem(PRESENTATION_CONTROLS_COLLAPSED_KEY) === 'true';
  } catch {
    return false;
  }
}
