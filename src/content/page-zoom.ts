// Page magnification for low-vision mode (M7).
//
// Browser zoom (chrome.tabs.setZoom, done by the service worker) is used rather
// than CSS `zoom`: with browser zoom the page sees a narrower window, so its
// own responsive layout kicks in and text wraps without sideways scrolling.
// CSS zoom enlarges the desktop layout as it is; the real-site check found it
// adds sideways scrolling on GOV.UK, NHS, MDN, GitHub and the Guardian.
// The zoom is per tab (other tabs of the same site keep their zoom) and is
// handed back to Chrome's normal per-site zoom when low-vision mode ends.
// If the service worker cannot be reached, CSS zoom is the fallback.
import { sendToBackground } from '../shared/messages';
import { ignoreOwnZoomChange } from './sensing/interaction';
import { ensureStyle, removeStyle } from './interventions/dom';

const FALLBACK_KEY = 'lowvision-zoom';

/** The latest request; a late reply to an older one must not add the fallback after Off. */
let wanted: number | null = null;

/** Builds the CSS fallback (used only if browser zoom fails). Exported for unit tests. */
export function buildZoomFallbackCss(percent: number): string {
  return `html[data-adaptlens-lowvision]:root { zoom: ${percent / 100} !important; }`;
}

/** Magnifies this tab to `percent`, or gives zoom back to the user with null. */
export function setPageZoom(percent: number | null): void {
  // AdaptLens's own zoom is not the reader zooming in: keep it out of the "zoom" signal.
  ignoreOwnZoomChange();
  wanted = percent;
  removeStyle(FALLBACK_KEY);
  const fallBack = () => {
    if (percent !== null && wanted === percent) ensureStyle(FALLBACK_KEY, buildZoomFallbackCss(percent));
  };
  let request: Promise<{ ok: boolean }>;
  try {
    request = sendToBackground({ type: 'SET_PAGE_ZOOM', percent });
  } catch {
    request = Promise.resolve({ ok: false }); // no extension context (unit tests, orphaned script)
  }
  request
    .then((reply) => {
      if (!reply?.ok) fallBack();
    })
    .catch(fallBack);
}
