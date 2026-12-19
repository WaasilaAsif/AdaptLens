// Low-vision magnification as real browser zoom (M7). See src/content/page-zoom.ts
// for why browser zoom rather than CSS zoom. Used by the service worker.

/**
 * Low-vision magnification as real browser zoom, for this tab only
 * ("per-tab" scope; Chrome resets it when the tab navigates, and the new
 * page's content script asks again). The tab's own zoom is remembered in
 * session storage (memory only, cleared when the browser closes) and put back
 * with null. No permission is needed.
 */
export async function setPageZoom(tabId: number | undefined, percent: number | null): Promise<boolean> {
  if (tabId === undefined) return false;
  const key = `zoomBefore:${tabId}`;
  try {
    if (percent === null) {
      const saved = (await chrome.storage.session.get(key))[key] as number | undefined;
      await releaseZoom(tabId, saved);
      await chrome.storage.session.remove(key);
    } else {
      if ((await chrome.storage.session.get(key))[key] === undefined) {
        await chrome.storage.session.set({ [key]: await chrome.tabs.getZoom(tabId) });
      }
      await chrome.tabs.setZoomSettings(tabId, { mode: 'automatic', scope: 'per-tab' });
      await chrome.tabs.setZoom(tabId, percent / 100);
    }
    return true;
  } catch (error) {
    console.warn('AdaptLens: browser zoom not available for this tab; using CSS zoom instead', error);
    return false;
  }
}

/**
 * Puts a tab's zoom back (its remembered value, or 0 = Chrome's default) while
 * still per-tab, so no site-wide zoom setting is touched, then returns the tab
 * to Chrome's normal per-site zoom handling.
 */
export async function releaseZoom(tabId: number, before: number | undefined): Promise<void> {
  await chrome.tabs.setZoom(tabId, before ?? 0);
  await chrome.tabs.setZoomSettings(tabId, { mode: 'automatic', scope: 'per-origin' });
}

/** A closed tab needs no zoom record. */
export async function forgetZoom(tabId: number): Promise<void> {
  await chrome.storage.session.remove(`zoomBefore:${tabId}`);
}

/**
 * Runs every time the service worker starts. Zoom AdaptLens set is recorded in
 * session storage, which survives the worker being stopped and restarted but
 * is cleared when AdaptLens is updated or reloaded. So a tab on per-tab zoom
 * with no record was magnified by a previous copy of AdaptLens whose page
 * script could not give the zoom back: release it.
 */
export async function releaseOrphanedZoom(): Promise<void> {
  const tabs = await chrome.tabs.query({});
  await Promise.all(
    tabs.map(async (tab) => {
      if (tab.id === undefined) return;
      const key = `zoomBefore:${tab.id}`;
      try {
        const settings = await chrome.tabs.getZoomSettings(tab.id);
        if (settings.scope !== 'per-tab') return;
        // Read the record *after* the scope: setPageZoom writes it before switching
        // to per-tab, so a magnification starting right now is never undone here.
        if ((await chrome.storage.session.get(key))[key] !== undefined) return;
        await releaseZoom(tab.id, undefined);
      } catch {
        // Tabs Chrome does not let extensions zoom (e.g. chrome:// pages).
      }
    }),
  );
}

