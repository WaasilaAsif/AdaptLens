// Timeouts and cancellation for slow work (demo-phase guardrails).
//
// Rule: nothing AdaptLens waits for may wait forever. Every await on something
// outside our control (storage, the browser's voice list, a reply from a tab)
// goes through `withTimeout`, and work tied to a card can be cancelled with an
// AbortController when the card closes or the reader presses Esc. On a timeout
// the caller shows a plain fallback line, never an endless spinner.

/** Limits in milliseconds. The AI limits are for M10; no AI runs in this build (feature freeze). */
export const TIMEOUTS = {
  /** On-device AI (M10, not built): first streamed token, and the whole answer. */
  aiFirstTokenMs: 8_000,
  aiTotalMs: 30_000,
  /** Reader view's article extraction. Readability is synchronous, see reader-view.ts. */
  readabilityMs: 2_000,
  /** Read aloud: settings plus the browser's voice list, before reading starts. */
  readAloudStartMs: 3_000,
  /** A reply from the content script in a tab (popup → page). */
  tabReplyMs: 3_000,
  /** One chrome.storage.local read or write, including bigger ones (export, delete). */
  storageMs: 5_000,
} as const;

export class TimeoutError extends Error {
  constructor(what: string, ms: number) {
    super(`${what} took longer than ${ms} ms`);
    this.name = 'TimeoutError';
  }
}

export class CancelledError extends Error {
  constructor(what: string) {
    super(`${what} was cancelled`);
    this.name = 'CancelledError';
  }
}

export const isTimeout = (error: unknown): error is TimeoutError => error instanceof TimeoutError;
export const isCancelled = (error: unknown): error is CancelledError => error instanceof CancelledError;

/**
 * Settles like `promise`, but rejects with TimeoutError after `ms`, or with
 * CancelledError as soon as `signal` aborts. The timer is always cleared, so a
 * finished operation leaves nothing running.
 */
export function withTimeout<T>(promise: Promise<T>, ms: number, what: string, signal?: AbortSignal): Promise<T> {
  if (signal?.aborted) return Promise.reject(new CancelledError(what));
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => finish(() => reject(new CancelledError(what)));
    const timer = setTimeout(() => finish(() => reject(new TimeoutError(what, ms))), ms);
    let settled = false;
    function finish(settle: () => void): void {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      settle();
    }
    signal?.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (value) => finish(() => resolve(value)),
      (error: unknown) => finish(() => reject(error)),
    );
  });
}
