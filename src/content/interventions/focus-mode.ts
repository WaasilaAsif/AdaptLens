// Focus mode: hides sidebars, ads and floating overlays, stops sticky headers
// from following the scroll, and pauses autoplaying media. Optional timed session.
//
// Elements are only *marked* with data attributes; one stylesheet hides or
// unsticks marked elements. Undo removes the marks, so nothing is deleted.
import { DEFAULT_OPTIONS } from '../../shared/defaults';
import type { FocusOptions } from '../../shared/types';
import { clamp, notifyInterventionsChanged, type Intervention } from './contract';
import {
  clearMarker,
  clearRootFlag,
  ensureShadowRoot,
  ensureStyle,
  getShadowHost,
  isOwnNode,
  removeShadowHost,
  removeStyle,
  setRootFlag,
} from './dom';
import { registerFonts, UI_FONT } from './fonts';
import { onSafeClick } from '../guard';
import { TOKENS_CSS } from '../ui/ui-kit';
import { timeAnnouncement } from '../../features/study/notes';

const KEY = 'focus';
const HIDE = 'data-adaptlens-hide';
const UNSTICK = 'data-adaptlens-unstick';
const PAUSED = 'data-adaptlens-paused';
const WIDEN = 'data-adaptlens-widen';
const TIMER_HOST = 'focus-timer';
/** Root flag while the countdown shows, so other AdaptLens cards sit above it. */
const TIMER_FLAG = 'focus-timer';

/** How far up from the main text to look for the layout row that held the sidebars. */
const MAX_WIDEN_DEPTH = 6;

/** Most elements checked for fixed/sticky position per pass, to bound the cost on huge pages. */
const MAX_POSITION_CHECKS = 5000;

// The widened column fills the space the sidebars left (grid or flex rows) and is
// centred, so the text does not sit in a narrow strip on the left.
const CSS = `[${HIDE}] { display: none !important; }
[${UNSTICK}] { position: static !important; }
[${WIDEN}] { grid-column: 1 / -1 !important; flex: 1 1 auto !important; width: auto !important;
  max-width: 64rem !important; margin-inline: auto !important; box-sizing: border-box !important; }`;

let current: FocusOptions | null = null;

// ---------------------------------------------------------------------------
// Detection. Exported for unit tests.

/**
 * The element holding the page's main text. Focus mode never hides it or any
 * of its ancestors. Uses <main>/<article> when present; otherwise the element
 * with the most paragraph text directly inside it.
 */
export function findMainContent(doc: Document): Element | null {
  const landmark = doc.querySelector('main, [role="main"]') ?? doc.querySelector('article');
  if (landmark !== null) return landmark;

  const textByParent = new Map<Element, number>();
  for (const paragraph of doc.querySelectorAll('p')) {
    const parent = paragraph.parentElement;
    if (parent === null) continue;
    textByParent.set(parent, (textByParent.get(parent) ?? 0) + (paragraph.textContent?.length ?? 0));
  }
  let best: Element | null = null;
  let bestLength = 0;
  for (const [element, length] of textByParent) {
    if (length > bestLength) {
      best = element;
      bestLength = length;
    }
  }
  return best;
}

const AD_WORDS = /^(ad|ads|advert|adverts|advertisement|advertising|sponsor|sponsored)$/i;
const AD_FRAME_SOURCES = /doubleclick|googlesyndication|adservice|amazon-adsystem|adnxs/i;

/** True if any part of a class or id like "ad-slot" or "sidebar_ad" is an ad word. */
function hasAdName(element: Element): boolean {
  const names = [...element.classList, element.id];
  return names.some((name) => name.split(/[-_]/).some((part) => AD_WORDS.test(part)));
}

export function isAd(element: Element): boolean {
  if (element.hasAttribute('data-ad') || element.hasAttribute('data-ad-slot')) return true;
  if (element.matches('ins.adsbygoogle')) return true;
  if (element instanceof HTMLIFrameElement && AD_FRAME_SOURCES.test(element.src)) return true;
  if (/advert/i.test(element.getAttribute('aria-label') ?? '')) return true;
  return hasAdName(element);
}

export function findAds(doc: Document): Element[] {
  const candidates = doc.body?.querySelectorAll('[class], [id], [data-ad], [data-ad-slot], iframe') ?? [];
  return [...candidates].filter(isAd);
}

export function findSidebars(doc: Document, main: Element | null): Element[] {
  const candidates = doc.body?.querySelectorAll(
    'aside, [role="complementary"], [class*="sidebar" i], [id*="sidebar" i]',
  ) ?? [];
  // An <aside> inside the article is usually a note that belongs to the text, so keep it.
  return [...candidates].filter((element) => main === null || !main.contains(element));
}

function isTopHeader(element: Element): boolean {
  if (element.matches('header, [role="banner"]')) return true;
  const rect = element.getBoundingClientRect();
  return rect.top <= 10 && rect.width >= window.innerWidth * 0.5 && rect.height < window.innerHeight * 0.3;
}

function coversMostOfViewport(element: Element): boolean {
  const rect = element.getBoundingClientRect();
  return rect.width * rect.height >= window.innerWidth * window.innerHeight * 0.5;
}

export type PositionedAction = 'hide' | 'unstick';

export interface PositionedElement {
  element: Element;
  action: PositionedAction;
  /** The element's own position value: 'fixed' or 'sticky'. */
  position: string;
}

/**
 * Elements that stay on screen while scrolling (position fixed or sticky) and
 * what focus mode does with each:
 * - top headers: unstick (or hide, if the user chose that);
 * - other sticky elements (e.g. sticky table headers, tables of contents): unstick;
 * - other fixed elements (chat widgets, promos, cookie bars): hide, unless they
 *   cover most of the screen, which usually means they are the app itself.
 */
export function findPositioned(
  doc: Document,
  options: FocusOptions,
): PositionedElement[] {
  const results: PositionedElement[] = [];
  const all = doc.body?.querySelectorAll('*') ?? [];
  const limit = Math.min(all.length, MAX_POSITION_CHECKS);

  for (let index = 0; index < limit; index++) {
    const element = all[index]!;
    // Once unstuck, our own CSS makes the element look static, so the marker
    // remembers its original position (needed when the header option changes).
    const position = element.getAttribute(UNSTICK) || getComputedStyle(element).position;
    if (position !== 'fixed' && position !== 'sticky') continue;

    if (isTopHeader(element)) {
      results.push({ element, position, action: options.hideStickyHeaders ? 'hide' : 'unstick' });
    } else if (position === 'sticky') {
      results.push({ element, position, action: 'unstick' });
    } else if (!coversMostOfViewport(element)) {
      results.push({ element, position, action: 'hide' });
    }
  }
  return results;
}

// ---------------------------------------------------------------------------
// Marking.

function canHide(element: Element, main: Element | null): boolean {
  if (element === document.body || element === document.documentElement) return false;
  if (isOwnNode(element)) return false;
  // Hiding the main text, or anything that contains it, would defeat the point.
  return main === null || !element.contains(main);
}

function mark(element: Element, attribute: string, other: string, value = ''): void {
  if (element.getAttribute(attribute) !== value) element.setAttribute(attribute, value);
  // Switching between "unstick" and "hide" for headers when the option changes.
  if (element.hasAttribute(other)) element.removeAttribute(other);
}

/**
 * Pauses media that autoplays. The autoplay attribute itself is left alone:
 * pausing before playback starts is enough to stop autoplay, and keeping the
 * attribute means undo leaves the markup exactly as it was.
 */
function pauseAutoplay(): void {
  for (const media of document.querySelectorAll<HTMLMediaElement>('video[autoplay], audio[autoplay]')) {
    if (media.hasAttribute(PAUSED)) continue;
    media.setAttribute(PAUSED, '');
    try {
      media.pause();
    } catch {
      // Some environments (jsdom in tests) do not implement media playback.
    }
  }
}

function markClutter(options: FocusOptions): void {
  const main = findMainContent(document);
  for (const element of [...findSidebars(document, main), ...findAds(document)]) {
    if (canHide(element, main)) mark(element, HIDE, UNSTICK);
  }
  for (const { element, action, position } of findPositioned(document, options)) {
    if (!canHide(element, main)) continue;
    if (action === 'hide') mark(element, HIDE, UNSTICK);
    else mark(element, UNSTICK, HIDE, position);
  }
  pauseAutoplay();
  widenMainColumn(main);
}

/**
 * Hiding sidebars leaves their grid or flex tracks empty, and the article keeps
 * its narrow column. Find the element on the article's path whose siblings were
 * hidden (the article's column in the layout row) and let it take the row.
 * Pages where nothing next to the article was hidden are left as they are.
 */
export function findColumnToWiden(main: Element | null): Element | null {
  let element = main;
  for (let depth = 0; element !== null && depth < MAX_WIDEN_DEPTH; depth++) {
    const parent: Element | null = element.parentElement;
    if (parent === null || parent === document.documentElement) return null;
    const current = element;
    if ([...parent.children].some((sibling) => sibling !== current && sibling.hasAttribute(HIDE))) return current;
    element = parent;
  }
  return null;
}

function widenMainColumn(main: Element | null): void {
  const column = findColumnToWiden(main);
  for (const element of document.querySelectorAll(`[${WIDEN}]`)) {
    if (element !== column) element.removeAttribute(WIDEN);
  }
  if (column !== null && !column.hasAttribute(WIDEN)) column.setAttribute(WIDEN, '');
}

// ---------------------------------------------------------------------------
// Timed focus session: a small countdown in a shadow root with a Stop button.

let sessionTimer: number | undefined;
/** End time of the running countdown; 0 = none. */
let sessionEndsAt = 0;
/** A study task (feature E) whose timer this is: shown on the card, with a Done button. */
export interface SessionTask {
  text: string;
  onDone: () => void;
}
let sessionTask: SessionTask | null = null;

/** Shows the study task on the countdown card ("Task: Read chapter 3" and Done), or the usual card. */
export function setSessionTask(task: SessionTask | null): void {
  const same = task?.text === sessionTask?.text;
  sessionTask = task;
  const shadow = getShadowHost(TIMER_HOST)?.shadowRoot;
  if (!shadow) return;
  const label = shadow.querySelector<HTMLElement>('.label');
  if (label) label.textContent = sessionTask ? `Task: ${sessionTask.text}` : 'Focus session';
  if (!same) renderDone(shadow);
}

function renderDone(shadow: ShadowRoot): void {
  shadow.querySelector('.done')?.remove();
  if (!sessionTask) return;
  const done = document.createElement('button');
  done.type = 'button';
  done.className = 'done';
  done.textContent = 'Done';
  done.setAttribute('aria-label', `Done: ${sessionTask.text}`);
  done.dataset.testid = 'task-done';
  const onDone = sessionTask.onDone;
  onSafeClick(done, 'Task done', onDone);
  shadow.querySelector('.stop')!.before(done);
}

const TIMER_CSS = TOKENS_CSS + `
.timer { position: fixed; right: 16px; bottom: 16px; z-index: 2147483647;
  display: flex; align-items: center; gap: 12px; padding: 8px 8px 8px 10px;
  font: 15px/1.3 ${UI_FONT}; color: var(--ink); background: var(--surface);
  border: 1px solid var(--rule); border-radius: 8px; box-shadow: var(--shadow); }
svg { width: 36px; height: 36px; flex: none; transform: rotate(-90deg); }
.track { stroke: var(--lens-soft-hover); }
.left { stroke: var(--lens); transition: stroke-dashoffset 1s linear; }
.text { display: grid; }
.label { font-size: 12px; color: var(--muted); max-width: 22ch; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.time { font-size: 18px; font-weight: 700; font-variant-numeric: tabular-nums; }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.buttons { display: flex; gap: 6px; }
button { font-size: 14px; padding: 8px 12px; }
@media (prefers-reduced-motion: reduce) { .left { transition: none; } }`;

const RING = 2 * Math.PI * 15;

function formatRemaining(milliseconds: number): string {
  const totalSeconds = Math.max(0, Math.round(milliseconds / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

function formatMinutes(milliseconds: number): string {
  const minutes = Math.max(1, Math.round(milliseconds / 60_000));
  return minutes === 1 ? '1 minute' : `${minutes} minutes`;
}

function stopSession(): void {
  window.clearInterval(sessionTimer);
  sessionTimer = undefined;
  sessionEndsAt = 0;
  removeShadowHost(TIMER_HOST);
  clearRootFlag(TIMER_FLAG);
}

function startSession(endsAt: number, minutes: number): void {
  stopSession();
  sessionEndsAt = endsAt;
  registerFonts();
  setRootFlag(TIMER_FLAG);

  const shadow = ensureShadowRoot(TIMER_HOST);
  shadow.innerHTML = `<style>${TIMER_CSS}</style>
<div class="timer al">
  <svg viewBox="0 0 36 36" aria-hidden="true">
    <circle class="track" cx="18" cy="18" r="15" fill="none" stroke-width="4"></circle>
    <circle class="left" cx="18" cy="18" r="15" fill="none" stroke-width="4" stroke-linecap="round"
      stroke-dasharray="${RING}"></circle>
  </svg>
  <div class="text">
    <span class="label"></span>
    <span class="time" role="timer" aria-label="Time left"></span>
  </div>
  <span class="sr" aria-live="polite" data-testid="timer-announce"></span>
  <div class="buttons"><button type="button" class="stop">Stop focus session</button></div>
</div>`;
  shadow.querySelector<HTMLElement>('.label')!.textContent = sessionTask ? `Task: ${sessionTask.text}` : 'Focus session';
  renderDone(shadow);
  const announce = shadow.querySelector<HTMLElement>('.sr')!;
  const display = shadow.querySelector<HTMLElement>('.time')!;
  const ring = shadow.querySelector<SVGCircleElement>('.left')!;
  // If ending fails, focus mode is still removed from this page (no stuck timer).
  onSafeClick(shadow.querySelector('.stop')!, 'Stop focus session', endFocus, () => focusMode.undo());
  const total = Math.max(1, minutes) * 60_000;
  // Screen readers hear the timer start and a few milestones, politely, never every second.
  let previous = endsAt - Date.now();
  window.setTimeout(() => {
    announce.textContent = `${sessionTask ? sessionTask.text : 'Focus session'}: timer started, ${formatMinutes(previous)} left.`;
  }, 100);

  const tick = () => {
    const remaining = endsAt - Date.now();
    const said = timeAnnouncement(previous, remaining);
    if (said) announce.textContent = said;
    previous = remaining;
    // Screen readers and tests read "Focus: 14:59 left"; sighted users see the ring and the time.
    display.textContent = `Focus: ${formatRemaining(remaining)} left`;
    ring.style.strokeDashoffset = String(RING * (1 - Math.min(1, Math.max(0, remaining) / total)));
    if (remaining <= 0) endFocus();
  };
  tick();
  sessionTimer = window.setInterval(tick, 1000);
}

/**
 * Ends focus mode from inside (Stop button or timer). The content script then
 * removes it from the saved adaptations, which ends it in every other tab too.
 */
function endFocus(): void {
  focusMode.undo();
  notifyInterventionsChanged('focus-mode');
}

// ---------------------------------------------------------------------------

function normalise(options: FocusOptions): FocusOptions {
  return {
    hideStickyHeaders: options.hideStickyHeaders,
    sessionMinutes: Math.round(clamp(options.sessionMinutes, 0, 180)),
    sessionEndsAt: Number.isFinite(options.sessionEndsAt) ? Math.max(0, options.sessionEndsAt) : 0,
  };
}

export const focusMode: Intervention<FocusOptions> = {
  id: 'focus-mode',
  defaults: DEFAULT_OPTIONS['focus-mode'],
  changesText: false,

  apply(options) {
    current = normalise(options);
    setRootFlag(KEY);
    ensureStyle(KEY, CSS);
    markClutter(current);
    // Restart the countdown only when the end time changed. If the end time has
    // already passed (e.g. no tab was open when it ran out), the first tick ends
    // focus mode straight away, before the page is painted.
    if (current.sessionEndsAt === 0) stopSession();
    else if (current.sessionEndsAt !== sessionEndsAt) startSession(current.sessionEndsAt, current.sessionMinutes);
    return { ok: true };
  },

  undo() {
    current = null;
    stopSession();
    clearMarker(HIDE);
    clearMarker(UNSTICK);
    // Paused media stay paused: resuming something the user did not start would be surprising.
    clearMarker(PAUSED);
    clearMarker(WIDEN);
    removeStyle(KEY);
    clearRootFlag(KEY);
  },

  isActive: () => current !== null,
  currentOptions: () => current,

  refresh() {
    if (current === null) return;
    setRootFlag(KEY);
    ensureStyle(KEY, CSS);
    markClutter(current);
  },
};
