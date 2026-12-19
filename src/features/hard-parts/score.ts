// Hard-parts map, part 1: how hard each paragraph is to read (pure, unit-tested).
//
// Every paragraph gets a difficulty score from 0 (easy) to 1 (hard), built
// from the same signals the page analysis already uses (M3), but per paragraph
// instead of per page:
//   - sentence length: words per sentence (the first half of Flesch);
//   - word length: syllables per word (the second half of Flesch);
//   - long words: the share of words with three or more syllables;
//   - packing: characters per screen area (small, tight text is harder).
// Each one is scaled to 0–1 between an "easy" and a "hard" value, and the
// score is a weighted sum. The page-difficulty prediction (M4) adds a little,
// because the same paragraph is harder on a page that is hard as a whole.
//
// Why not just Flesch? Flesch mixes sentence and word length into one number,
// so it cannot say *why* a paragraph is hard. Keeping the parts apart gives the
// reason shown on hover ("long sentences, long words") for free.
import { countSyllables, splitWords } from '../../content/sensing/page-analysis';

/** Shorter paragraphs say too little to score (headings, captions, one-liners). */
export const MIN_WORDS = 25;
/** Enough words for a stable score; keeps scoring fast on very long paragraphs. */
export const MAX_WORDS = 400;
/** A paragraph is hard only above this score... */
export const HARD_AT = 0.55;
/** ...and only if it is among the hardest share of this page (see pickHard). */
export const HARDEST_SHARE = 0.4;
/** Fewer scored paragraphs than this: not enough text for a map. */
export const MIN_PARAGRAPHS = 3;
/** More marks than this would cover the rail and mean nothing. */
export const MAX_MARKS = 12;

export interface TextStats {
  words: number;
  wordsPerSentence: number;
  syllablesPerWord: number;
  /** Share of words with three or more syllables (0–1). */
  longWordShare: number;
}

export type ReasonId = 'sentences' | 'words' | 'packed';

/** Plain words for each reason, shown on hover and read by screen readers. */
export const REASON_TEXT: Record<ReasonId, string> = {
  sentences: 'long sentences',
  words: 'long words',
  packed: 'tightly packed text',
};

export interface ParagraphScore {
  /** 0 = easy, 1 = hard. */
  score: number;
  /** The parts that made it hard, strongest first (at most two). */
  reasons: ReasonId[];
}

/**
 * Sentences are split at . ! ? followed by a space or the end. A paragraph
 * without any is one sentence. Pure.
 */
function sentenceCount(text: string): number {
  return Math.max(1, text.split(/[.!?]+(?:\s|$)/).filter((part) => /[A-Za-z]/.test(part)).length);
}

/** Word and sentence statistics of one paragraph, or null if it is too short to judge. */
export function textStats(text: string): TextStats | null {
  const all = splitWords(text);
  if (all.length < MIN_WORDS) return null;
  const words = all.slice(0, MAX_WORDS);
  // Sentences are counted on the whole text and scaled to the words kept.
  const sentences = Math.max(1, (sentenceCount(text) / all.length) * words.length);
  let syllables = 0;
  let long = 0;
  for (const word of words) {
    const count = countSyllables(word);
    syllables += count;
    if (count >= 3) long += 1;
  }
  return {
    words: all.length,
    wordsPerSentence: words.length / sentences,
    syllablesPerWord: syllables / words.length,
    longWordShare: long / words.length,
  };
}

/** Scales value to 0–1 between easy and hard, clamped. */
export function scale(value: number, easy: number, hard: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, (value - easy) / (hard - easy)));
}

// The easy/hard ends, from readability guidance:
// - 15 words per sentence reads easily; 35+ is academic (plain-language guides
//   aim for 15–20);
// - 1.4 syllables per word is everyday English; 1.8 is technical prose;
// - about 10 % three-syllable words is normal; 30 % is dense;
// - 4 characters per 1000 px² is 16 px text with normal spacing; 9 is small,
//   tight text (the page analysis measures the same unit).
const RANGES = {
  sentences: [15, 35],
  syllables: [1.4, 1.8],
  longWords: [0.1, 0.3],
  packed: [4, 9],
} as const;

/** Weights of the text parts; they add up to 1. Sentence length matters most for comprehension. */
const WEIGHTS = { sentences: 0.4, syllables: 0.25, longWords: 0.15, packed: 0.2 } as const;
/** How much the whole page's difficulty counts towards each paragraph. */
export const PAGE_WEIGHT = 0.2;
/** A part counts as a reason once it is at least this far towards "hard". */
const REASON_AT = 0.5;

/**
 * Difficulty of one paragraph. `density` is characters per 1000 px² (NaN if
 * it has no layout), `pageDifficulty` the M4 on-load guess (null if not known
 * yet: then the text alone decides).
 */
export function scoreParagraph(stats: TextStats, density: number, pageDifficulty: number | null): ParagraphScore {
  const parts = {
    sentences: scale(stats.wordsPerSentence, ...RANGES.sentences),
    syllables: scale(stats.syllablesPerWord, ...RANGES.syllables),
    longWords: scale(stats.longWordShare, ...RANGES.longWords),
    packed: scale(density, ...RANGES.packed),
  };
  const text =
    WEIGHTS.sentences * parts.sentences +
    WEIGHTS.syllables * parts.syllables +
    WEIGHTS.longWords * parts.longWords +
    WEIGHTS.packed * parts.packed;
  const score = pageDifficulty === null ? text : (1 - PAGE_WEIGHT) * text + PAGE_WEIGHT * pageDifficulty;

  // Word length and long words are two views of the same thing for the reader.
  const candidates: [ReasonId, number][] = [
    ['sentences', parts.sentences],
    ['words', Math.max(parts.syllables, parts.longWords)],
    ['packed', parts.packed],
  ];
  const reasons = candidates
    .filter(([, value]) => value >= REASON_AT)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([id]) => id);
  return { score: Math.min(1, Math.max(0, score)), reasons };
}

/**
 * Which paragraphs are hard: above HARD_AT and among the hardest 40 % of the
 * page, at most MAX_MARKS (the hardest win). Returns indexes in page order.
 *
 * Why both rules: the fixed floor keeps an easy page free of marks; the share
 * keeps a page that is hard all the way through (like the dense sample) from
 * lighting up everywhere, which would tell the reader nothing. Then the map
 * points at the hardest parts *of this page*.
 */
export function pickHard(scores: readonly number[]): number[] {
  if (scores.length < MIN_PARAGRAPHS) return [];
  const allowed = Math.min(MAX_MARKS, Math.ceil(scores.length * HARDEST_SHARE));
  return scores
    .map((score, index) => ({ score, index }))
    .filter(({ score }) => score >= HARD_AT)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, allowed)
    .map(({ index }) => index)
    .sort((a, b) => a - b);
}

/**
 * Groups hard paragraphs that follow each other on the page into one part:
 * [2, 3, 4, 9] → [[2, 3, 4], [9]]. Two dense paragraphs in a row are one hard
 * stretch for the reader, and one mark on the rail. Indexes must be sorted.
 */
export function groupRuns(indexes: readonly number[]): number[][] {
  const runs: number[][] = [];
  for (const index of indexes) {
    const last = runs.at(-1);
    if (last && last.at(-1) === index - 1) last.push(index);
    else runs.push([index]);
  }
  return runs;
}

/** "long sentences and long words" */
export function reasonText(reasons: readonly ReasonId[]): string {
  const words = reasons.map((id) => REASON_TEXT[id]);
  if (words.length === 0) return 'dense text';
  return words.length === 1 ? words[0]! : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;
}
