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

export interface LetterFile {
  words: Record<string, Sense[]>;
  /** Irregular forms → base form (ran → run, mice → mouse). */
  irregular: Record<string, string>;
}

export interface Definition {
  /** The dictionary form that was found, e.g. "mitigate" for "mitigated". */
  word: string;
  senses: Sense[];
}

export const POS_NAMES: Record<string, string> = { n: 'noun', v: 'verb', adj: 'adjective', adv: 'adverb' };

/**
 * Looks a selection up. `load` returns the file for one letter (cached by the
 * caller). Tries the word, its irregular base form, then endings taken off.
 */
export async function lookUp(selection: string, load: (letter: string) => Promise<LetterFile | null>): Promise<Definition | null> {
  for (const form of lookupForms(selection)) {
    const file = await load(form.charAt(0));
    if (file === null) continue;
    const senses = file.words[form];
    if (senses) return { word: form.replace(/_/g, ' '), senses };
    const base = file.irregular[form];
    if (base) {
      const baseFile = base.charAt(0) === form.charAt(0) ? file : await load(base.charAt(0));
      const baseSenses = baseFile?.words[base];
      if (baseSenses) return { word: base.replace(/_/g, ' '), senses: baseSenses };
    }
  }
  return null;
}

/** Checks a letter file's shape before trusting it (it is ours, but a damaged install should not crash the card). */
export function isLetterFile(value: unknown): value is LetterFile {
  if (typeof value !== 'object' || value === null) return false;
  const file = value as Record<string, unknown>;
  return typeof file.words === 'object' && file.words !== null && typeof file.irregular === 'object' && file.irregular !== null;
}
