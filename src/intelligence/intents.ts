// Typed requests (feature C): which action a sentence like "this is too
// cluttered" asks for. The model is trained by ml/train_intents.py (TF-IDF over
// words, word pairs and 2–4-letter pieces, then multinomial logistic
// regression) and exported to ml/intents/model.json; this file repeats the
// same arithmetic, so the browser gives the same probabilities as Python
// (checked by a unit test on fixed phrases). Pure, no DOM.

import { COMMAND_ACTIONS, INTENT_NAMES, type CommandAction, type IntentName } from '../shared/types';

export { COMMAND_ACTIONS, INTENT_NAMES, type CommandAction, type IntentName };

/** Where an intent came from: the classifier, an exact action name (command palette), or a "Did you mean…?" pick. */
export type IntentSource = 'typed' | 'command' | 'choice';

/** Every input becomes one of these, and goes through the engine and the controller. */
export interface Intent {
  action: CommandAction;
  /** For a command naming one adaptation ("Reading ruler"): which one. */
  /** `off`: switch the named adaptation (or reading aloud) off, e.g. "turn off focus mode". */
  params?: { adaptation?: string; off?: boolean };
  confidence: number;
  source: IntentSource;
}

interface Block {
  name: string;
  analyzer: 'word' | 'char_wb';
  ngram: [number, number];
  terms: string[];
  idf: number[];
}

export interface IntentModel {
  format: 1;
  intents: string[];
  blocks: Block[];
  coef: number[][];
  intercept: number[];
  checks?: { text: string; probabilities: number[] }[];
}

/** Words of two or more letters or digits, as scikit-learn's default token pattern (\b\w\w+\b). */
const TOKEN = /[\p{L}\p{N}_]{2,}/gu;

function wordGrams(text: string, low: number, high: number): string[] {
  const tokens = text.match(TOKEN) ?? [];
  const grams: string[] = [];
  for (let n = low; n <= high; n++) {
    for (let i = 0; i + n <= tokens.length; i++) grams.push(tokens.slice(i, i + n).join(' '));
  }
  return grams;
}

/** scikit-learn's char_wb: letter pieces inside each word, padded with a space at both ends. */
function charGrams(text: string, low: number, high: number): string[] {
  const grams: string[] = [];
  for (const raw of text.replace(/\s\s+/g, ' ').split(/\s+/)) {
    if (raw === '') continue;
    const word = [...` ${raw} `]; // by code point, like Python
    for (let n = low; n <= high; n++) {
      let offset = 0;
      grams.push(word.slice(offset, offset + n).join(''));
      while (offset + n < word.length) {
        offset += 1;
        grams.push(word.slice(offset, offset + n).join(''));
      }
      if (offset === 0) break;
    }
  }
  return grams;
}

interface Prepared {
  model: IntentModel;
  indexes: Map<string, number>[];
  offsets: number[];
}

const prepared = new WeakMap<IntentModel, Prepared>();

function prepare(model: IntentModel): Prepared {
  let ready = prepared.get(model);
  if (!ready) {
    const indexes = model.blocks.map((block) => new Map(block.terms.map((term, i) => [term, i])));
    const offsets: number[] = [];
    let total = 0;
    for (const block of model.blocks) {
      offsets.push(total);
      total += block.terms.length;
    }
    ready = { model, indexes, offsets };
    prepared.set(model, ready);
  }
  return ready;
}

/** Probability of each intent (in `model.intents` order) for one text. */
export function intentProbabilities(model: IntentModel, text: string): number[] {
  const { indexes, offsets } = prepare(model);
  const lowered = text.toLowerCase();
  // Sparse features: index → value, each block scaled to length 1.
  const features = new Map<number, number>();
  model.blocks.forEach((block, b) => {
    const [low, high] = block.ngram;
    const grams = block.analyzer === 'char_wb' ? charGrams(lowered, low, high) : wordGrams(lowered, low, high);
    const counts = new Map<number, number>();
    const index = indexes[b]!;
    for (const gram of grams) {
      const i = index.get(gram);
      if (i !== undefined) counts.set(i, (counts.get(i) ?? 0) + 1);
    }
    let norm = 0;
    const values: [number, number][] = [];
    for (const [i, count] of counts) {
      const value = count * (block.idf[i] ?? 0);
      values.push([i, value]);
      norm += value * value;
    }
    norm = Math.sqrt(norm);
    for (const [i, value] of values) features.set(offsets[b]! + i, norm > 0 ? value / norm : 0);
  });
  const scores = model.coef.map((row, k) => {
    let score = model.intercept[k] ?? 0;
    for (const [i, value] of features) score += (row[i] ?? 0) * value;
    return score;
  });
  const top = Math.max(...scores);
  const exps = scores.map((score) => Math.exp(score - top));
  const sum = exps.reduce((a, b) => a + b, 0);
  return exps.map((value) => value / sum);
}

export interface Ranked {
  action: CommandAction;
  probability: number;
}

/** Intents ranked by probability, most likely first. Unknown intent names in the model are skipped. */
export function rankIntents(model: IntentModel, text: string): Ranked[] {
  const probabilities = intentProbabilities(model, text);
  return model.intents
    .map((name, i) => ({ action: name as CommandAction, probability: probabilities[i] ?? 0 }))
    .filter((entry) => (COMMAND_ACTIONS as readonly string[]).includes(entry.action))
    .sort((a, b) => b.probability - a.probability);
}

/**
 * Sure enough to act straight away: the top intent has at least this
 * probability. Below it, AdaptLens asks "Did you mean…?" with the top three.
 * With 11 intents, chance is 0.09; 0.5 means the model clearly prefers one.
 */
export const ACT_AT = 0.5;

export type Reading = { kind: 'act'; intent: Intent } | { kind: 'ask'; options: Ranked[] } | { kind: 'empty' };

/** What to do with typed text: act on a clear intent, or ask with the three most likely. */
export function readRequest(model: IntentModel, text: string): Reading {
  if (text.trim().length < 2) return { kind: 'empty' };
  const ranked = rankIntents(model, text);
  const top = ranked[0];
  if (!top) return { kind: 'empty' };
  if (top.probability >= ACT_AT) return { kind: 'act', intent: { action: top.action, confidence: top.probability, source: 'typed' } };
  return { kind: 'ask', options: ranked.slice(0, 3) };
}

/** Checks the shape of a model file before trusting it. */
export function isIntentModel(value: unknown): value is IntentModel {
  if (typeof value !== 'object' || value === null) return false;
  const model = value as Record<string, unknown>;
  if (model.format !== 1 || !Array.isArray(model.intents) || !Array.isArray(model.blocks) || !Array.isArray(model.coef) || !Array.isArray(model.intercept)) return false;
  const width = (model.blocks as Block[]).reduce((sum, block) => sum + (Array.isArray(block?.terms) ? block.terms.length : Number.NaN), 0);
  return (
    Number.isFinite(width) &&
    model.coef.length === model.intents.length &&
    model.intercept.length === model.intents.length &&
    (model.coef as unknown[]).every((row) => Array.isArray(row) && row.length === width)
  );
}
