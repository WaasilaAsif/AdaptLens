// Which pages AdaptLens can run on. Used by the popup to explain why it cannot
// help on a page, instead of just showing toggles that do nothing.

/** Browser-internal pages where Chrome never runs extension content scripts. */
const BROWSER_PAGE = /^(chrome|chrome-extension|chrome-untrusted|chrome-search|edge|about|devtools|view-source|data|javascript):/i;

/** The Chrome Web Store also blocks extensions from changing its pages. */
const WEB_STORE = /^https:\/\/(chromewebstore\.google\.com|chrome\.google\.com\/webstore)/i;

export type PageAccess = 'browser-page' | 'file' | 'normal';

/**
 * How AdaptLens relates to a tab's URL. An unknown URL (undefined) counts as
 * normal: the content-script ping then decides whether it is really running.
 */
export function pageAccess(url: string | undefined): PageAccess {
  if (url === undefined) return 'normal';
  if (BROWSER_PAGE.test(url) || WEB_STORE.test(url)) return 'browser-page';
  if (url.startsWith('file:')) return 'file';
  return 'normal';
}
