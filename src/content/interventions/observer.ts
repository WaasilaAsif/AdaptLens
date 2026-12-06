// Single-page apps rebuild parts of the page without a reload, which can bring
// back sidebars and ads or even drop our stylesheets. This MutationObserver
// re-applies the active interventions after the page changes its own DOM.
import { isOwnNode } from './dom';

/** At most one refresh per this many milliseconds; a final one runs after a burst ends. */
const THROTTLE_MS = 300;

let observer: MutationObserver | null = null;
let lastRun = 0;
let pending: number | undefined;

/**
 * Only element additions/removals matter. Attribute changes are ignored, so our
 * own data-adaptlens-* markers can never trigger a refresh loop. Additions of
 * our own nodes are ignored too; removals always count (the page may have
 * deleted one of our stylesheets).
 */
function isPageChange(record: MutationRecord): boolean {
  if (record.removedNodes.length > 0) return true;
  return [...record.addedNodes].some((node) => node instanceof Element && !isOwnNode(node));
}

function schedule(refresh: () => void): void {
  const sinceLast = Date.now() - lastRun;
  if (sinceLast >= THROTTLE_MS) {
    // Run straight away (inside the observer callback, before the browser paints),
    // so re-rendered clutter never flashes on screen.
    lastRun = Date.now();
    refresh();
    return;
  }
  if (pending !== undefined) return;
  pending = window.setTimeout(() => {
    pending = undefined;
    lastRun = Date.now();
    refresh();
  }, THROTTLE_MS - sinceLast);
}

export function startObserver(refresh: () => void): void {
  if (observer !== null) return;
  observer = new MutationObserver((records) => {
    if (records.some(isPageChange)) schedule(refresh);
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
}

export function stopObserver(): void {
  observer?.disconnect();
  observer = null;
  window.clearTimeout(pending);
  pending = undefined;
  // A fresh start refreshes immediately on the first change.
  lastRun = 0;
}

export function isObserving(): boolean {
  return observer !== null;
}
