// Hard-parts map on one page (feature A): finds the paragraphs that are hard
// to read, draws them on the rail (map.ts), scrolls there on request, notices
// when a section has been read, and tells the engine when the reader is about
// to reach one (hardPartAhead), so it may offer help early.
//
// Started by the content script while AdaptLens runs on the page. Scoring
// happens in idle time and is cached per paragraph, so it never holds up the
// page; positions are re-measured only when the layout changes.
import { readingBlocks } from '../../content/sensing/interaction';
import { ensureStyle, removeStyle } from '../../content/interventions/dom';
import { safely } from '../../content/guard';
import { flagOn } from '../../shared/flags';
import { pageMarkColours } from '../../content/ui/theme';
import { groupRuns, pickHard, reasonText, scoreParagraph, textStats, type ReasonId, type TextStats } from './score';
import { announce, hideMap, isMapShown, renderMap, type MarkView } from './map';

/** One hard section on this page. */
export interface HardSection {
  /** The first paragraph of this hard stretch (where "go there" scrolls to). */
  element: HTMLElement;
  /** Every paragraph in it: hard paragraphs that follow each other form one part. */
  elements: HTMLElement[];
  /** Document position in px (top of page = 0), measured after the last layout change. */
  top: number;
  bottom: number;
  score: number;
  reasons: ReasonId[];
  why: string;
  words: number;
  /** Time it has been on screen, and whether that counts as read. */
  seenMs: number;
  read: boolean;
}

/** A hard section the reader is about to reach (for the engine). */
export interface HardAhead {
  score: number;
  why: string;
}

/** A section counts as read after this long on screen: about 100 ms a word (skimming pace), 3–15 s. */
export function readAfterMs(words: number): number {
  return Math.min(15_000, Math.max(3_000, words * 100));
}

/** How often the read state is updated. Reads only scroll position and cached numbers: no layout. */
const READ_TICK_MS = 1000;
/** Wait for the layout to settle (resizes, SPA re-renders) before measuring again. */
const REMEASURE_DELAY_MS = 300;
const FLASH = 'adaptlens-hard-part';
const FLASH_MS = 1500;

let running = false;
/** "Restore this page" hides the rail until the page is reloaded. */
let hiddenUntilReload = false;
let sections: HardSection[] = [];
let blockCount = -1;
let pageDifficulty: () => number | null = () => null;
let readTimer: number | undefined;
let measureTimer: number | undefined;
let idleHandle: number | undefined;
let flashTimer: number | undefined;
let lastTickAt = 0;
let lastCountCheck = 0;
let listeners: AbortController | null = null;
const changeListeners = new Set<(list: readonly HardSection[]) => void>();
/** Text statistics per paragraph, recomputed only when its text changes. */
const statsCache = new WeakMap<Element, { length: number; stats: TextStats | null }>();
/** The last scoring time in ms (performance.measure), for the report and the feature panel. */
let lastScoringMs: number | null = null;

function cachedStats(element: Element): TextStats | null {
  const text = element.textContent ?? '';
  const cached = statsCache.get(element);
  if (cached && cached.length === text.length) return cached.stats;
  const stats = textStats(text);
  statsCache.set(element, { length: text.length, stats });
  return stats;
}

/** Characters per 1000 px² of this paragraph's box (NaN without a layout). */
function densityOf(rect: DOMRect, chars: number): number {
  const area = rect.width * rect.height;
  return area > 0 ? (chars / area) * 1000 : Number.NaN;
}

/**
 * Scores every paragraph and keeps the hard ones. Layout is read once per
 * paragraph (getBoundingClientRect) and nothing is written in between, so the
 * browser lays the page out at most once.
 */
export function measure(): void {
  if (!running || hiddenUntilReload || !flagOn('hard-parts')) return;
  performance.mark('adaptlens-hard-parts-start');
  const blocks = readingBlocks(document);
  blockCount = blocks.length;
  const previous = new Map(sections.map((section) => [section.element, section]));
  const difficulty = pageDifficulty();
  const candidates: { element: HTMLElement; stats: TextStats; rect: DOMRect; score: number; reasons: ReasonId[] }[] = [];
  for (const element of blocks) {
    const stats = cachedStats(element);
    if (stats === null) continue;
    const rect = element.getBoundingClientRect();
    if (rect.height === 0) continue; // not shown
    const chars = (element.textContent ?? '').trim().length;
    const { score, reasons } = scoreParagraph(stats, densityOf(rect, chars), difficulty);
    candidates.push({ element, stats, rect, score, reasons });
  }
  const scrollY = window.scrollY;
  const hard = pickHard(candidates.map((candidate) => candidate.score));
  sections = groupRuns(hard).map((run) => {
    const parts = run.map((index) => candidates[index]!);
    const first = parts[0]!;
    // The hardest paragraph of the stretch speaks for it (its score and reasons).
    const hardest = parts.reduce((a, b) => (b.score > a.score ? b : a));
    const before = previous.get(first.element);
    return {
      element: first.element,
      elements: parts.map((part) => part.element),
      top: first.rect.top + scrollY,
      bottom: parts.at(-1)!.rect.bottom + scrollY,
      score: hardest.score,
      reasons: hardest.reasons,
      why: reasonText(hardest.reasons),
      words: parts.reduce((sum, part) => sum + part.stats.words, 0),
      seenMs: before?.seenMs ?? 0,
      read: before?.read ?? false,
    };
  });
  performance.mark('adaptlens-hard-parts-end');
  lastScoringMs = performance.measure('adaptlens:hard-parts-score', 'adaptlens-hard-parts-start', 'adaptlens-hard-parts-end').duration;
  draw();
}

function pageHeight(): number {
  return Math.max(document.documentElement.scrollHeight, document.body?.scrollHeight ?? 0, 1);
}

function draw(): void {
  if (!running || hiddenUntilReload || !flagOn('hard-parts')) {
    hideMap();
    return;
  }
  const height = pageHeight();
  const marks: MarkView[] = sections.map((section) => ({
    from: section.top / height,
    to: section.bottom / height,
    why: section.why,
    read: section.read,
  }));
  renderMap(marks, { onGo: goToHardPart });
  for (const listener of changeListeners) listener(sections);
}

/** Takes the reader to a hard section: scrolls it near the top, tints it briefly, and says where they are. */
export function goToHardPart(index: number): void {
  const section = sections[index];
  if (!section?.element.isConnected) return;
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  // A little room above it, so a sticky header does not cover its first line.
  const top = Math.max(0, section.element.getBoundingClientRect().top + window.scrollY - 80);
  window.scrollTo({ top, behavior: reduce ? 'auto' : 'smooth' });
  flash(section.elements);
  announce(`Moved to hard part ${index + 1} of ${sections.length}: ${section.why}.`);
}

/**
 * Tints the section for a moment with the CSS Custom Highlight API, so the
 * eye finds it after the jump. Nothing in the page's DOM changes.
 */
function flash(elements: readonly HTMLElement[]): void {
  if (typeof CSS === 'undefined' || !('highlights' in CSS) || typeof Highlight === 'undefined') return;
  clearFlash();
  const range = document.createRange();
  range.setStartBefore(elements[0]!);
  range.setEndAfter(elements.at(-1)!);
  // Light enough that dark text keeps at least 4.5:1 on top.
  ensureStyle('hard-parts', `::highlight(${FLASH}) { background-color: ${pageMarkColours().lensTint}; }`);
  CSS.highlights.set(FLASH, new Highlight(range));
  flashTimer = window.setTimeout(clearFlash, FLASH_MS);
}

function clearFlash(): void {
  window.clearTimeout(flashTimer);
  flashTimer = undefined;
  if (typeof CSS !== 'undefined' && 'highlights' in CSS) CSS.highlights.delete(FLASH);
  removeStyle('hard-parts');
}

/**
 * Once a second: time each hard section spends at least half on screen (or
 * filling the screen). Enough time and it counts as read, and its mark turns
 * grey. Uses only scroll position and the cached section positions.
 */
function tick(): void {
  const now = performance.now();
  const elapsed = Math.min(now - lastTickAt, 2 * READ_TICK_MS);
  lastTickAt = now;
  if (document.visibilityState !== 'visible' || sections.length === 0) return;
  const viewTop = window.scrollY;
  const viewBottom = viewTop + window.innerHeight;
  let changed = false;
  for (const section of sections) {
    if (section.read) continue;
    const shown = Math.min(section.bottom, viewBottom) - Math.max(section.top, viewTop);
    const height = section.bottom - section.top;
    if (shown >= Math.min(height / 2, window.innerHeight / 2)) {
      section.seenMs += elapsed;
      if (section.seenMs >= readAfterMs(section.words)) {
        section.read = true;
        changed = true;
      }
    }
  }
  if (changed) draw();
  // Single-page apps add paragraphs over time: score again when the count changes.
  if (now - lastCountCheck > 5000) {
    lastCountCheck = now;
    if (readingBlocks(document).length !== blockCount) remeasureSoon();
  }
}

/**
 * The nearest unread hard section that starts in the lower part of the screen
 * or within one more screen below it: the reader is about to get there. Null
 * when there is none. Called by the engine every 5 s; reads no layout.
 */
export function hardPartAhead(): HardAhead | null {
  if (!running || hiddenUntilReload || !flagOn('hard-parts')) return null;
  const viewTop = window.scrollY;
  const from = viewTop + window.innerHeight * 0.6;
  const to = viewTop + window.innerHeight * 2;
  const next = sections.find((section) => !section.read && section.top >= from && section.top <= to);
  return next ? { score: next.score, why: next.why } : null;
}

/** Measures again once the layout has settled (resize, adaptation, new content). */
export function remeasureSoon(): void {
  if (!running) return;
  window.clearTimeout(measureTimer);
  measureTimer = window.setTimeout(() => safely('measuring the hard parts', measure), REMEASURE_DELAY_MS);
}

export interface HardPartsOptions {
  /** The page-difficulty prediction (M4), read whenever the page is scored. */
  pageDifficulty: () => number | null;
}

export function startHardParts(options: HardPartsOptions): void {
  if (running || !flagOn('hard-parts')) return;
  running = true;
  pageDifficulty = options.pageDifficulty;
  listeners = new AbortController();
  window.addEventListener('resize', remeasureSoon, { passive: true, signal: listeners.signal });
  lastTickAt = performance.now();
  readTimer = window.setInterval(() => safely('updating the hard parts', tick), READ_TICK_MS);
  // First scoring when the browser is idle, so it never delays the page.
  const first = () => safely('measuring the hard parts', measure);
  if (typeof requestIdleCallback === 'function') idleHandle = requestIdleCallback(first, { timeout: 2000 });
  else measureTimer = window.setTimeout(first, 0);
}

export function stopHardParts(): void {
  running = false;
  listeners?.abort();
  listeners = null;
  window.clearInterval(readTimer);
  window.clearTimeout(measureTimer);
  if (idleHandle !== undefined && typeof cancelIdleCallback === 'function') cancelIdleCallback(idleHandle);
  readTimer = measureTimer = idleHandle = undefined;
  sections = [];
  blockCount = -1;
  clearFlash();
  hideMap();
  for (const listener of changeListeners) listener(sections);
}

/** "Restore this page": the rail goes until the page is reloaded. */
export function hideHardPartsUntilReload(): void {
  hiddenUntilReload = true;
  sections = [];
  clearFlash();
  hideMap();
  for (const listener of changeListeners) listener(sections);
}

/** The flag changed (Developer section). */
export function applyHardPartsFlag(options: HardPartsOptions, active: boolean): void {
  if (flagOn('hard-parts') && active) startHardParts(options);
  else stopHardParts();
}

export function hardSections(): readonly HardSection[] {
  return sections;
}

export function onHardPartsChanged(listener: (list: readonly HardSection[]) => void): () => void {
  changeListeners.add(listener);
  return () => changeListeners.delete(listener);
}

export function lastHardPartsScoringMs(): number | null {
  return lastScoringMs;
}

export function isHardPartsMapShown(): boolean {
  return isMapShown();
}

