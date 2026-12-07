// Page analysis: how hard the page looks to read, from the page alone.
// - text density: characters per screen area of the text blocks;
// - average line length: characters per rendered line;
// - Flesch Reading Ease of the whole text and of the paragraphs on screen;
// - number of visible distracting elements.
// The layout-based measures need a real browser; the text measures are pure.
import { findAds, findMainContent, findPositioned, findSidebars } from '../interventions/focus-mode';
import { readingBlocks } from './interaction';

export interface PageAnalysis {
  textDensity: number;
  avgLineLengthChars: number;
  fleschPage: number;
  distractions: number;
}

/** Flesch is only meaningful with enough text; below this the score is reported as unknown. */
const MIN_WORDS_FOR_FLESCH = 30;
/** Enough text for a stable score while keeping analysis fast on huge pages. */
const MAX_WORDS_FOR_FLESCH = 3000;

// ---------------------------------------------------------------------------
// Readability (pure, unit-tested).

/**
 * Estimates English syllables: count groups of vowels, drop a silent final "e",
 * count "-le" endings ("ta-ble"). Accurate to about ±1 per word, which is
 * enough because Flesch averages over many words.
 */
export function countSyllables(word: string): number {
  let letters = word.toLowerCase().replace(/[^a-z]/g, '');
  if (letters.length === 0) return 0;
  if (letters.length <= 3) return 1;
  letters = letters.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '');
  letters = letters.replace(/^y/, '');
  const groups = letters.match(/[aeiouy]{1,2}/g);
  return Math.max(1, groups?.length ?? 1);
}

export function splitWords(text: string): string[] {
  return text.match(/[A-Za-z][A-Za-z'-]*/g) ?? [];
}

export function countSentences(text: string): number {
  const sentences = text.split(/[.!?]+(?:\s|$)/).filter((part) => part.trim().length > 0);
  return Math.max(1, sentences.length);
}

/**
 * Flesch Reading Ease = 206.835 − 1.015 × (words / sentences) − 84.6 × (syllables / words).
 * Long sentences and long words lower the score. Roughly: 90–100 very easy,
 * 60–70 plain English, 0–30 very difficult (academic). Returns null when there
 * are too few words to say anything. Only valid for English text.
 */
export function fleschReadingEase(text: string): number | null {
  const allWords = splitWords(text);
  const words = allWords.slice(0, MAX_WORDS_FOR_FLESCH);
  if (words.length < MIN_WORDS_FOR_FLESCH) return null;
  // Sentences are counted on the whole text and scaled to the words kept.
  const sentences = Math.max(1, Math.round((countSentences(text) / allWords.length) * words.length));
  const syllables = words.reduce((sum, word) => sum + countSyllables(word), 0);
  return 206.835 - 1.015 * (words.length / sentences) - 84.6 * (syllables / words.length);
}

// ---------------------------------------------------------------------------
// Layout measures.

export interface BlockBox {
  chars: number;
  width: number;
  height: number;
  lineHeight: number;
}

function lineHeightPx(style: CSSStyleDeclaration): number {
  const lineHeight = Number.parseFloat(style.lineHeight);
  // "normal" parses to NaN; browsers use about 1.2 × the font size.
  return Number.isNaN(lineHeight) ? (Number.parseFloat(style.fontSize) || 16) * 1.2 : lineHeight;
}

function measureBlocks(blocks: HTMLElement[]): BlockBox[] {
  return blocks.map((element) => {
    const rect = element.getBoundingClientRect();
    return {
      chars: (element.textContent ?? '').trim().length,
      width: rect.width,
      height: rect.height,
      lineHeight: lineHeightPx(getComputedStyle(element)),
    };
  });
}

/** Characters per 1000 px² of text-block area. Pure, unit-tested. */
export function textDensityOf(boxes: BlockBox[]): number {
  const laidOut = boxes.filter((box) => box.width > 0 && box.height > 0);
  const area = laidOut.reduce((sum, box) => sum + box.width * box.height, 0);
  const chars = laidOut.reduce((sum, box) => sum + box.chars, 0);
  return area > 0 ? (chars / area) * 1000 : 0;
}

/** Average characters per rendered line, weighted by each block's length. Pure, unit-tested. */
export function avgLineLengthOf(boxes: BlockBox[]): number {
  let weighted = 0;
  let chars = 0;
  for (const box of boxes) {
    if (box.height <= 0 || box.lineHeight <= 0 || box.chars === 0) continue;
    const lines = Math.max(1, Math.round(box.height / box.lineHeight));
    weighted += (box.chars / lines) * box.chars;
    chars += box.chars;
  }
  return chars > 0 ? weighted / chars : 0;
}

// ---------------------------------------------------------------------------
// Distractions.

/** Visible to the user: not hidden by focus mode, not display:none / visibility:hidden. */
function isShown(element: Element): boolean {
  if (element.closest('[data-adaptlens-hide]')) return false;
  const style = getComputedStyle(element);
  return style.display !== 'none' && style.visibility !== 'hidden';
}

function runningAnimations(doc: Document): number {
  if (typeof doc.getAnimations !== 'function') return 0;
  // Capped: one spinner with many animated parts should not dominate the count.
  return Math.min(5, doc.getAnimations().filter((animation) => animation.playState === 'running').length);
}

/**
 * Visible ads, sidebars, elements that stay on screen while scrolling, playing
 * videos and running animations. Uses the same detectors as focus mode, so
 * turning focus mode on lowers this number (that is intended: features describe
 * the page as the reader sees it now).
 */
export function countDistractions(doc: Document): number {
  const main = findMainContent(doc);
  const elements = new Set<Element>([...findAds(doc), ...findSidebars(doc, main)]);
  for (const { element } of findPositioned(doc, { hideStickyHeaders: false, sessionMinutes: 0, sessionEndsAt: 0 })) {
    if (!element.hasAttribute('data-adaptlens-unstick')) elements.add(element);
  }
  for (const media of doc.querySelectorAll<HTMLMediaElement>('video, audio')) {
    if (!media.paused) elements.add(media);
  }
  for (const element of doc.querySelectorAll('marquee, blink')) elements.add(element);

  const shown = [...elements].filter(isShown);
  // An ad inside a counted sidebar is one distraction, not two.
  const outermost = shown.filter((element) => !shown.some((other) => other !== element && other.contains(element)));
  return outermost.length + runningAnimations(doc);
}

// ---------------------------------------------------------------------------

export function analysePage(doc: Document = document): PageAnalysis {
  const blocks = readingBlocks(doc).filter(isShown);
  const boxes = measureBlocks(blocks);
  const text = blocks.map((block) => block.textContent ?? '').join(' ');
  return {
    textDensity: textDensityOf(boxes),
    avgLineLengthChars: avgLineLengthOf(boxes),
    fleschPage: fleschReadingEase(text) ?? Number.NaN,
    distractions: countDistractions(doc),
  };
}

/** Flesch score of just the given paragraphs (the ones on screen), or NaN if too little text. */
export function analyseSection(paragraphs: Element[]): number {
  const text = paragraphs.map((paragraph) => paragraph.textContent ?? '').join(' ');
  return fleschReadingEase(text) ?? Number.NaN;
}
