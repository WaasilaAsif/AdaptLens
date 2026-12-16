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
  isOwnNode,
  removeShadowHost,
  removeStyle,
  setRootFlag,
} from './dom';

const KEY = 'focus';
const HIDE = 'data-adaptlens-hide';
const UNSTICK = 'data-adaptlens-unstick';
const PAUSED = 'data-adaptlens-paused';
const TIMER_HOST = 'focus-timer';

/** Most elements checked for fixed/sticky position per pass, to bound the cost on huge pages. */
const MAX_POSITION_CHECKS = 5000;

const CSS = `[${HIDE}] { display: none !important; }
[${UNSTICK}] { position: static !important; }`;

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
}

// ---------------------------------------------------------------------------
// Timed focus session: a small countdown in a shadow root with a Stop button.

let sessionTimer: number | undefined;
/** End time of the running countdown; 0 = none. */
let sessionEndsAt = 0;

const TIMER_CSS = `
.pill { position: fixed; left: 16px; bottom: 16px; z-index: 2147483647;
  display: flex; gap: 12px; align-items: center; padding: 8px 12px; border-radius: 999px;
  background: #1b1b1f; color: #ffffff; font: 14px/1.4 system-ui, sans-serif;
  box-shadow: 0 2px 8px rgba(0,0,0,.3); }
button { font: inherit; color: #1b1b1f; background: #ffffff; border: 0; border-radius: 999px;
  padding: 4px 10px; cursor: pointer; }
button:focus-visible { outline: 3px solid #ffb4ab; outline-offset: 2px; }`;

function formatRemaining(milliseconds: number): string {
  const totalSeconds = Math.max(0, Math.round(milliseconds / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

function stopSession(): void {
  window.clearInterval(sessionTimer);
  sessionTimer = undefined;
  sessionEndsAt = 0;
  removeShadowHost(TIMER_HOST);
}

function startSession(endsAt: number): void {
  stopSession();
  sessionEndsAt = endsAt;

  const shadow = ensureShadowRoot(TIMER_HOST);
  shadow.innerHTML = `<style>${TIMER_CSS}</style>
<div class="pill">
  <span role="timer" aria-label="Focus session time left"></span>
  <button type="button">Stop focus session</button>
</div>`;
  const display = shadow.querySelector('span')!;
  shadow.querySelector('button')!.addEventListener('click', () => endFocus());

  const tick = () => {
    const remaining = endsAt - Date.now();
    display.textContent = `Focus: ${formatRemaining(remaining)} left`;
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
    else if (current.sessionEndsAt !== sessionEndsAt) startSession(current.sessionEndsAt);
    return { ok: true };
  },

  undo() {
    current = null;
    stopSession();
    clearMarker(HIDE);
    clearMarker(UNSTICK);
    // Paused media stay paused: resuming something the user did not start would be surprising.
    clearMarker(PAUSED);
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
