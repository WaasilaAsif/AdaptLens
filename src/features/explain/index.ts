// Explain this (feature B), the part that loads with the content script.
//
// Kept small on purpose: it only listens for Alt+Shift+E and the keyboard
// command, offers the toolbar button, and warms the model up in idle time. The
// card itself (card.ts) is loaded with a dynamic import() the first time it is
// opened, so pages where nobody presses Explain pay nothing for it.
import { flagOn } from '../../shared/flags';
import { sendToBackground } from '../../shared/messages';
import { guarded, reportError, safely } from '../../content/guard';
import { selectedRange } from '../read-aloud';
import { showNotice } from '../../content/ui/notice';
import { hideToolbar } from '../annotations/toolbar';
import type { ExplainContext } from './card';

let running = false;
let listeners: AbortController | null = null;
let context: () => ExplainContext['situation'] = () => ({ category: 'other', bucket: 'ok' });
let card: typeof import('./card') | null = null;
let warmTimer: number | undefined;
let warmed = false;

/** Warm-up waits until the page has settled, then runs in idle time. */
const WARM_AFTER_MS = 3000;

export interface ExplainOptions {
  /** Kind of site and current struggle level, for the default depth. */
  situation: () => ExplainContext['situation'];
}

/** True when the selection toolbar should offer Explain. */
export function explainAvailable(): boolean {
  return running && flagOn('explain');
}

/**
 * Opens the Explain card for the current selection (toolbar, Alt+Shift+E, the
 * command). Gives visible feedback at once: the card shell appears before the
 * module for its contents has even finished loading on a first open.
 */
export const explainSelection = guarded('opening Explain', explainSelectionUnsafe, closeExplain);

async function explainSelectionUnsafe(): Promise<boolean> {
  if (!explainAvailable()) return false;
  const range = selectedRange();
  if (range === null) {
    showNotice('Select a word or a passage first, then press Explain.');
    return false;
  }
  performance.mark('adaptlens:explain-open');
  hideToolbar(); // the card takes its place next to the selection
  card ??= await import('./card');
  card.openCard(range, { situation: context() });
  return true;
}

/** "Restore this page" and Esc: close the card and cancel any answer. */
export function closeExplain(): void {
  card?.closeCard();
}

export function isExplainOpen(): boolean {
  return card?.isCardOpen() ?? false;
}

function onKeyDown(event: KeyboardEvent): void {
  // Alt+Shift+E: no clash with Alt+Shift+A (cards), H (highlight), R (read aloud), Z (restore) or Chrome's I/T.
  if (!event.altKey || !event.shiftKey || event.ctrlKey || event.metaKey || event.code !== 'KeyE') return;
  if (!explainAvailable()) return;
  event.preventDefault();
  event.stopPropagation();
  void explainSelection();
}

/**
 * Idle-time warm-up, once per page, 3 s after start: loads Gemini Nano into
 * memory (so the first answer starts fast) and the card's code. Never at
 * content-script startup, and never a model download.
 */
function scheduleWarmUp(): void {
  if (warmed || !flagOn('explain')) return;
  window.clearTimeout(warmTimer);
  warmTimer = window.setTimeout(() => {
    const run = () => {
      if (!running || warmed || !flagOn('explain')) return;
      warmed = true;
      // Fetch the card's code now too (15 kB), so the first Explain opens within 100 ms.
      import('./card')
        .then((module) => {
          card ??= module;
        })
        .catch((error: unknown) => reportError('could not load the Explain card', error));
      sendToBackground({ type: 'AI_WARM_UP' }).catch((error: unknown) => reportError('could not warm up on-device AI', error));
    };
    if ('requestIdleCallback' in window) window.requestIdleCallback(run, { timeout: 5000 });
    else run();
  }, WARM_AFTER_MS);
}

export function startExplain(options: ExplainOptions): void {
  if (running) return;
  running = true;
  context = options.situation;
  listeners = new AbortController();
  document.addEventListener('keydown', guarded('explain shortcut', onKeyDown, closeExplain), { signal: listeners.signal, capture: true });
  scheduleWarmUp();
}

export function stopExplain(): void {
  if (!running) return;
  running = false;
  listeners?.abort();
  listeners = null;
  window.clearTimeout(warmTimer);
  safely('closing the Explain card', closeExplain);
}

/** The flag changed (Developer section): close the card when switched off, warm up when switched on. */
export function applyExplainFlag(): void {
  if (!flagOn('explain')) safely('closing the Explain card', closeExplain);
  else if (running) scheduleWarmUp();
}
