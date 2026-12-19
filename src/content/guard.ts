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
// 4. Demo phase: every action the reader starts (a button, a shortcut, a
//    message from the popup) runs inside `guarded`. If it throws, the error is
//    logged here, the page is put back the way it was, and the reader sees one
//    calm line instead of a half-open card or a stuck overlay.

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

/** One entry of the in-page error log. */
export interface LoggedError {
  at: number;
  message: string;
  detail: string;
}

/** Entries kept per page; older ones are dropped. */
export const MAX_LOGGED_ERRORS = 50;
const errorLog: LoggedError[] = [];

/** The errors logged on this page so far, oldest first (for debugging and tests). */
export function recentErrors(): readonly LoggedError[] {
  return errorLog;
}

/**
 * Logs a failed save, message or action: kept in the page's error log and
 * written to the console. Silent once the extension is gone: an orphaned
 * script cannot save anything, and the page is being restored anyway.
 */
export function reportError(message: string, error: unknown): void {
  if (!extensionAlive()) return;
  errorLog.push({ at: Date.now(), message, detail: error instanceof Error ? error.message : String(error) });
  if (errorLog.length > MAX_LOGGED_ERRORS) errorLog.shift();
  console.error(`AdaptLens: ${message}`, error);
}

/** What the reader sees when an action fails: plain, calm, one line. */
export const CALM_FAILURE = "Couldn't do that on this page.";

/**
 * Shows CALM_FAILURE on the page. Set by the content script (ui/notice.ts), so
 * this file stays free of UI code; unit tests leave it as a no-op.
 */
export const failureHooks: { tell: (text: string) => void } = { tell: () => undefined };

/**
 * Wraps one action the reader started. If it throws (or its promise rejects):
 * 1. the error goes to the error log (reportError),
 * 2. `restore` runs to put the page back (undo, close the card, stop speech),
 * 3. the reader is told CALM_FAILURE (unless `quiet`).
 * A failing `restore` is logged too, never thrown, so one fault cannot cause
 * another. Returns `undefined` when the action failed.
 */
export function guarded<A extends unknown[], R>(
  label: string,
  action: (...args: A) => R,
  restore: () => void = () => undefined,
  options: { quiet?: boolean } = {},
): (...args: A) => R | undefined {
  const fail = (error: unknown) => {
    reportError(`${label} failed`, error);
    try {
      restore();
    } catch (restoreError) {
      reportError(`${label}: restoring the page failed`, restoreError);
    }
    if (!options.quiet) failureHooks.tell(CALM_FAILURE);
  };
  return (...args: A) => {
    try {
      const result = action(...args);
      if (result instanceof Promise) {
        // Async actions: the same handling when the promise rejects.
        return result.catch((error: unknown) => {
          fail(error);
          return undefined;
        }) as R;
      }
      return result;
    } catch (error) {
      fail(error);
      return undefined;
    }
  };
}

/**
 * Removes the AdaptLens card (shadow host) that contains `element`. Used as the
 * restore step of a failing button, so a fault never leaves a half-open card.
 */
export function closeCardOf(element: Element): void {
  const root = element.getRootNode();
  if (typeof ShadowRoot !== 'undefined' && root instanceof ShadowRoot && root.host.isConnected) root.host.remove();
}

/** A click handler that runs inside `guarded` and closes its card if it fails. */
export function onSafeClick(element: HTMLElement, label: string, onClick: () => void, restore?: () => void): void {
  element.addEventListener(
    'click',
    guarded(`"${label}" button`, onClick, () => {
      restore?.();
      closeCardOf(element);
    }),
  );
}

/** Runs `step` and logs instead of throwing. For clean-up code that must go on to the next step. */
export function safely(label: string, step: () => void): void {
  try {
    step();
  } catch (error) {
    reportError(label, error);
  }
}
