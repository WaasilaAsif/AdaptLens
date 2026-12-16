// Defensive checks for the content script (M7 hardening).
//
// 1. Only HTML documents are adapted. Content scripts on <all_urls> also run
//    on SVG and XML files, where there is no <body> and no text to read.
// 2. When AdaptLens is updated, reloaded or removed, scripts already running
//    in open tabs are cut off from the extension ("orphaned"): every chrome.*
//    call then throws "Extension context invalidated". Those scripts must
//    undo their changes and stop quietly instead of throwing every 5 s.
// 3. A part that keeps failing on an unusual page is switched off after a few
//    tries, so one odd page cannot fill the console with errors.

/** True for documents AdaptLens can adapt: HTML (including text files Chrome shows as HTML) with a body. */
export function isAdaptableDocument(doc: Document): boolean {
  return doc.documentElement instanceof HTMLHtmlElement && doc.body !== null;
}

/** False once this script has been cut off from the extension (updated, reloaded or removed). */
export function extensionAlive(): boolean {
  try {
    return typeof chrome !== 'undefined' && Boolean(chrome.runtime?.id);
  } catch {
    return false;
  }
}

/** Failures in a row before a repeating task is stopped. */
export const MAX_FAILURES = 3;

/**
 * Wraps a task that runs again and again (every 5 s). Errors are counted; a
 * success resets the count. After MAX_FAILURES in a row `onGiveUp` runs once
 * and the task does nothing from then on.
 */
export function failSafe<A extends unknown[]>(
  label: string,
  task: (...args: A) => void,
  onGiveUp: (error: unknown) => void,
): (...args: A) => void {
  let failures = 0;
  let stopped = false;
  return (...args: A) => {
    if (stopped) return;
    try {
      task(...args);
      failures = 0;
    } catch (error) {
      failures += 1;
      if (failures >= MAX_FAILURES) {
        stopped = true;
        onGiveUp(error);
      } else {
        console.warn(`AdaptLens: ${label} failed (${failures}/${MAX_FAILURES})`, error);
      }
    }
  };
}

/**
 * Logs a failed save or message. Silent once the extension is gone: an
 * orphaned script cannot save anything, and the page is being restored anyway.
 */
export function reportError(message: string, error: unknown): void {
  if (extensionAlive()) console.error(`AdaptLens: ${message}`, error);
}
