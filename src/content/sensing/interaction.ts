// Interaction signals: scroll-backs, dwell time per visible paragraph, zoom
// changes, text selections, tab switches and cursor idle time.
//
// Two kinds of records are kept in memory (never stored or sent anywhere):
// - events: things that happen at a moment (a scroll-back, a zoom change, …);
// - samples: one per second, saying what was true during that second
//   (tab visible? reader idle? which paragraphs on screen?).
// summariseInteraction() turns the records inside a time window into numbers.
// Records older than the window are dropped, so memory stays small.

export type InteractionEventType = 'scroll-back' | 'zoom' | 'selection' | 'tab-hidden';

export interface InteractionEvent {
  type: InteractionEventType;
  /** Milliseconds since the epoch. */
  t: number;
}

export interface VisibleParagraph {
  id: number;
  words: number;
}

export interface ActivitySample {
  t: number;
  /** How long this sample covers (normally ~1000 ms; longer if timers were throttled). */
  durationMs: number;
  visible: boolean;
  /** No input for IDLE_MS or more. */
  idle: boolean;
  /** No input for AWAY_MS or more: the reader has probably left, so no dwell is counted. */
  away: boolean;
  paragraphs: VisibleParagraph[];
}

export interface InteractionSummary {
  scrollBacksPerMin: number;
  secondsPer100Words: number;
  meanParagraphDwellSec: number;
  zoomChanges: number;
  zoomLevel: number;
  selections: number;
  tabSwitches: number;
  hiddenFraction: number;
  idleFraction: number;
}

export const WINDOW_MS = 60_000;
const SAMPLE_MS = 1000;
const IDLE_MS = 10_000;
const AWAY_MS = 60_000;
/** Paragraphs shorter than this are labels or captions, not reading text. */
const MIN_PARAGRAPH_WORDS = 5;

// ---------------------------------------------------------------------------
// Scroll-backs (pure logic, unit-tested).

export interface ScrollBackState {
  lastY: number;
  /** Lowest point reached since the reader last scrolled down: everything above was seen. */
  peakY: number;
  /** True once the current upward movement has been counted. */
  counted: boolean;
}

export function newScrollBackState(y: number): ScrollBackState {
  return { lastY: y, peakY: y, counted: false };
}

/** Upward travel that counts as going back: at least 150 px or 30 % of the viewport. */
export function scrollBackThreshold(viewportHeight: number): number {
  return Math.max(150, viewportHeight * 0.3);
}

/**
 * Feeds one scroll position. Returns true exactly once per upward movement that
 * travels back over already-seen content by more than the threshold. Small
 * jiggles are ignored, and scrolling down again starts a new episode.
 */
export function updateScrollBack(state: ScrollBackState, y: number, viewportHeight: number): boolean {
  let detected = false;
  if (y > state.lastY) {
    state.peakY = y;
    state.counted = false;
  } else if (y < state.lastY && !state.counted) {
    if (state.peakY - y >= scrollBackThreshold(viewportHeight)) {
      state.counted = true;
      detected = true;
    }
  }
  state.lastY = y;
  return detected;
}

// ---------------------------------------------------------------------------
// Summary over a window (pure logic, unit-tested).

export function summariseInteraction(
  events: InteractionEvent[],
  samples: ActivitySample[],
  now: number,
  zoomLevel: number,
  windowMs = WINDOW_MS,
): InteractionSummary {
  const from = now - windowMs;
  const inWindow = samples.filter((sample) => sample.t > from);
  const count = (type: InteractionEventType) =>
    events.filter((event) => event.type === type && event.t > from).length;

  let totalMs = 0;
  let visibleMs = 0;
  let idleMs = 0;
  const dwellById = new Map<number, number>();
  const wordsById = new Map<number, number>();

  for (const sample of inWindow) {
    totalMs += sample.durationMs;
    if (!sample.visible) continue;
    visibleMs += sample.durationMs;
    if (sample.idle) idleMs += sample.durationMs;
    if (sample.away || sample.paragraphs.length === 0) continue;
    // Attention is shared between the paragraphs on screen during that second.
    const share = sample.durationMs / sample.paragraphs.length;
    for (const paragraph of sample.paragraphs) {
      dwellById.set(paragraph.id, (dwellById.get(paragraph.id) ?? 0) + share);
      wordsById.set(paragraph.id, paragraph.words);
    }
  }

  const dwellMs = [...dwellById.values()].reduce((sum, value) => sum + value, 0);
  const words = [...wordsById.values()].reduce((sum, value) => sum + value, 0);
  const visibleMinutes = visibleMs / 60_000;

  return {
    scrollBacksPerMin: visibleMinutes > 0 ? count('scroll-back') / Math.max(visibleMinutes, 0.25) : 0,
    secondsPer100Words: words > 0 ? (dwellMs / 1000 / words) * 100 : 0,
    meanParagraphDwellSec: dwellById.size > 0 ? dwellMs / 1000 / dwellById.size : 0,
    zoomChanges: count('zoom'),
    zoomLevel,
    selections: count('selection'),
    tabSwitches: count('tab-hidden'),
    hiddenFraction: totalMs > 0 ? (totalMs - visibleMs) / totalMs : 0,
    idleFraction: visibleMs > 0 ? idleMs / visibleMs : 0,
  };
}

// ---------------------------------------------------------------------------
// Live tracking in the page.

const events: InteractionEvent[] = [];
const samples: ActivitySample[] = [];
const scrollStates = new WeakMap<EventTarget, ScrollBackState>();
const paragraphIds = new WeakMap<Element, VisibleParagraph>();
const onScreen = new Set<Element>();

let nextParagraphId = 1;
let lastInputAt = Date.now();
let lastSampleAt = Date.now();
let baselineZoom = 1;
let lastZoom = 1;
let lastPinchScale = 1;
let lastSelectionLength = 0;
let selectionTimer: number | undefined;
let sampleTimer: number | undefined;
let listeners: AbortController | null = null;
let paragraphObserver: IntersectionObserver | null = null;

function record(type: InteractionEventType): void {
  events.push({ type, t: Date.now() });
}

function noteInput(): void {
  lastInputAt = Date.now();
}

function wordCount(text: string): number {
  const trimmed = text.trim();
  return trimmed === '' ? 0 : trimmed.split(/\s+/).length;
}

/** Scroll position of whatever scrolled: the page itself or a large scrolling panel. */
function scrollPosition(target: EventTarget | null): { key: EventTarget; y: number } | null {
  if (target === document || target === null) return { key: document, y: window.scrollY };
  if (target instanceof Element && target.clientHeight > window.innerHeight * 0.5) {
    return { key: target, y: target.scrollTop };
  }
  return null; // small scrolling boxes (menus, code blocks) are not reading
}

function onScroll(event: Event): void {
  noteInput();
  const position = scrollPosition(event.target);
  if (position === null) return;
  let state = scrollStates.get(position.key);
  if (state === undefined) {
    state = newScrollBackState(position.y);
    scrollStates.set(position.key, state);
    return;
  }
  if (updateScrollBack(state, position.y, window.innerHeight)) record('scroll-back');
}

/** Until this time, a zoom change is AdaptLens's own (low-vision mode), not the reader's. */
let ownZoomUntil = 0;
const OWN_ZOOM_WINDOW_MS = 3000;

/**
 * Called just before AdaptLens changes the page zoom. The change that follows
 * becomes the new baseline instead of counting as "the reader zoomed in",
 * which would otherwise look like struggling and feed back into the classifier.
 */
export function ignoreOwnZoomChange(): void {
  ownZoomUntil = Date.now() + OWN_ZOOM_WINDOW_MS;
}

/** Browser zoom changes devicePixelRatio; pinch-zoom changes the visual viewport's scale. */
function checkZoom(): void {
  const zoom = window.devicePixelRatio;
  if (Math.abs(zoom - lastZoom) > 0.01) {
    if (Date.now() < ownZoomUntil) {
      baselineZoom = zoom;
    } else {
      record('zoom');
    }
    lastZoom = zoom;
  }
  const pinch = window.visualViewport?.scale ?? 1;
  if (Math.abs(pinch - lastPinchScale) > 0.05) {
    record('zoom');
    lastPinchScale = pinch;
  }
}

/**
 * Counts a selection once it settles (500 ms without change) and only if it
 * differs from the previous one. Only its length is looked at; the selected
 * text itself is never kept.
 */
function onSelectionChange(): void {
  window.clearTimeout(selectionTimer);
  selectionTimer = window.setTimeout(() => {
    const length = document.getSelection()?.toString().trim().length ?? 0;
    if (length > 0 && length !== lastSelectionLength) record('selection');
    lastSelectionLength = length;
  }, 500);
}

function onVisibilityChange(): void {
  if (document.visibilityState === 'hidden') record('tab-hidden');
}

/** Text blocks that count as reading text. Shared with page analysis. */
export function readingBlocks(root: ParentNode = document): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>('p, li, blockquote, dd, figcaption')].filter(
    (element) => wordCount(element.textContent ?? '') >= MIN_PARAGRAPH_WORDS && !element.closest('[data-adaptlens-hide]'),
  );
}

/** Observes paragraphs that appeared since the last call (SPAs add them over time). */
export function observeNewParagraphs(): void {
  if (paragraphObserver === null) return;
  for (const element of readingBlocks()) {
    if (paragraphIds.has(element)) continue;
    paragraphIds.set(element, { id: nextParagraphId++, words: wordCount(element.textContent ?? '') });
    paragraphObserver.observe(element);
  }
}

/** Paragraphs at least half on screen right now. */
export function visibleParagraphElements(): Element[] {
  return [...onScreen].filter((element) => element.isConnected);
}

function takeSample(): void {
  const now = Date.now();
  const sinceInput = now - lastInputAt;
  const visible = document.visibilityState === 'visible';
  samples.push({
    t: now,
    durationMs: Math.min(now - lastSampleAt, 5000),
    visible,
    idle: sinceInput >= IDLE_MS,
    away: sinceInput >= AWAY_MS,
    paragraphs: visible
      ? visibleParagraphElements().flatMap((element) => paragraphIds.get(element) ?? [])
      : [],
  });
  lastSampleAt = now;
  checkZoom();
  prune(now);
}

function prune(now: number): void {
  const from = now - WINDOW_MS;
  while (samples.length > 0 && samples[0]!.t <= from) samples.shift();
  while (events.length > 0 && events[0]!.t <= from) events.shift();
}

export function startInteractionTracking(): void {
  if (listeners !== null) return;
  listeners = new AbortController();
  const options = { capture: true, passive: true, signal: listeners.signal };

  // capture: true also catches scrolling inside panels, which does not bubble.
  document.addEventListener('scroll', onScroll, options);
  for (const type of ['mousemove', 'mousedown', 'keydown', 'wheel', 'touchstart', 'pointerdown']) {
    document.addEventListener(type, noteInput, options);
  }
  document.addEventListener('selectionchange', onSelectionChange, options);
  document.addEventListener('visibilitychange', onVisibilityChange, options);
  window.addEventListener('resize', checkZoom, options);
  window.visualViewport?.addEventListener('resize', checkZoom, options);

  baselineZoom = lastZoom = window.devicePixelRatio;
  lastPinchScale = window.visualViewport?.scale ?? 1;
  lastInputAt = lastSampleAt = Date.now();

  paragraphObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) onScreen.add(entry.target);
        else onScreen.delete(entry.target);
      }
    },
    { threshold: 0.5 },
  );
  observeNewParagraphs();
  sampleTimer = window.setInterval(takeSample, SAMPLE_MS);
}

export function stopInteractionTracking(): void {
  listeners?.abort();
  listeners = null;
  paragraphObserver?.disconnect();
  paragraphObserver = null;
  onScreen.clear();
  window.clearInterval(sampleTimer);
  window.clearTimeout(selectionTimer);
  events.length = 0;
  samples.length = 0;
}

/** Interaction features over the last minute. */
export function currentInteraction(now = Date.now()): InteractionSummary {
  return summariseInteraction(events, samples, now, window.devicePixelRatio / baselineZoom);
}

/** Milliseconds since the last mouse, key, scroll or touch input. */
export function msSinceInput(): number {
  return Date.now() - lastInputAt;
}
