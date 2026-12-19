// Layer 1 of the Explain card: short definitions from WordNet 3.1 (Princeton
// University; licence in public/wordnet/WORDNET-LICENSE.txt), built by
// scripts/build-wordnet.py into one file per first letter.
//
// The lookup runs in the service worker, not on the page: it reads the letter
// file the first time it is needed (a file inside the extension, no network),
// so parsing it never blocks the page and the content script loads none of it
// at startup.
import { lookupForms } from './text';

/** One definition: part of speech and a one-line gloss. */
export type Sense = [pos: string, gloss: string];

/**
 * One letter's words, as scripts/build-wordnet.py writes them: the words in
 * sorted order and, at the same index, their senses as one string
 * ("pos<TAB>gloss" lines). Parsing this builds a few flat arrays of strings
 * instead of tens of thousands of small objects, and a word is found by binary
 * search (see decisions.md, "Word list format").
 */
export interface LetterFile {
  format: 'sorted';
  words: string[];
  senses: string[];
  /** Irregular forms (sorted) and, at the same index, their base forms (ran → run). */
  forms: string[];
  bases: string[];
}

export interface Definition {
  /** The dictionary form that was found, e.g. "mitigate" for "mitigated". */
  word: string;
  senses: Sense[];
}

export const POS_NAMES: Record<string, string> = { n: 'noun', v: 'verb', adj: 'adjective', adv: 'adverb' };

/** Index of `key` in a sorted array, or -1. Compares by code unit, like the build script's sort. */
export function binarySearch(sorted: readonly string[], key: string): number {
  let low = 0;
  let high = sorted.length - 1;
  while (low <= high) {
    const middle = (low + high) >>> 1;
    const found = sorted[middle] as string;
    if (found === key) return middle;
    if (found < key) low = middle + 1;
    else high = middle - 1;
  }
  return -1;
}

function sensesOf(file: LetterFile, word: string): Sense[] | null {
  const index = binarySearch(file.words, word);
  const text = index < 0 ? undefined : file.senses[index];
  if (text === undefined) return null;
  return text.split('\n').map((line) => {
    const tab = line.indexOf('\t');
    return [line.slice(0, tab), line.slice(tab + 1)];
  });
}

/**
 * Looks a selection up. `load` returns the file for one letter (cached by the
 * caller). Tries the word, its irregular base form, then endings taken off.
 */
export async function lookUp(selection: string, load: (letter: string) => Promise<LetterFile | null>): Promise<Definition | null> {
  for (const form of lookupForms(selection)) {
    const file = await load(form.charAt(0));
    if (file === null) continue;
    const senses = sensesOf(file, form);
    if (senses) return { word: form.replace(/_/g, ' '), senses };
    const formIndex = binarySearch(file.forms, form);
    const base = formIndex < 0 ? undefined : file.bases[formIndex];
    if (base) {
      const baseFile = base.charAt(0) === form.charAt(0) ? file : await load(base.charAt(0));
      const baseSenses = baseFile ? sensesOf(baseFile, base) : null;
      if (baseSenses) return { word: base.replace(/_/g, ' '), senses: baseSenses };
    }
  }
  return null;
}

const isStrings = (value: unknown): value is string[] => Array.isArray(value) && value.every((item) => typeof item === 'string');

/** Checks a letter file's shape before trusting it (it is ours, but a damaged install should not crash the card). */
export function isLetterFile(value: unknown): value is LetterFile {
  if (typeof value !== 'object' || value === null) return false;
  const file = value as Record<string, unknown>;
  return (
    file.format === 'sorted' &&
    isStrings(file.words) && isStrings(file.senses) && file.words.length === file.senses.length &&
    isStrings(file.forms) && isStrings(file.bases) && file.forms.length === file.bases.length
  );
}

/**
 * A small least-recently-used cache: a lookup reads one or two letter files,
 * and a reader tends to look up words from a few letters at a time. Keeps at
 * most `limit` files (each 50–740 kB of text), so memory stays bounded.
 */
export class LetterCache<T> {
  private readonly entries = new Map<string, T>();
  constructor(private readonly limit: number) {}
  get(key: string, make: () => T): T {
    const hit = this.entries.get(key);
    if (hit !== undefined) {
      this.entries.delete(key);
      this.entries.set(key, hit);
      return hit;
    }
    const value = make();
    this.entries.set(key, value);
    while (this.entries.size > this.limit) {
      const oldest = this.entries.keys().next().value as string;
      this.entries.delete(oldest);
    }
    return value;
  }
  get size(): number {
    return this.entries.size;
  }
}
