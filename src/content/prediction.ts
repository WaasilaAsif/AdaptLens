// Runs the M4 intelligence on this tab: site category once per page, page
// difficulty when the page is first measured, and the struggle state on every
// feature vector. M5's controller reads currentPrediction() to decide what to do.
import { shippedClassifier } from '../intelligence/classifier';
import { detectCategory, type CategoryResult } from '../intelligence/site-category';
import { INITIAL_STATE, updateStruggleState, type StruggleState } from '../intelligence/user-model';
import { getUserModel, onUserModelChanged } from '../shared/storage';
import type { Trait } from '../shared/types';
import type { FeatureVector } from './sensing/features';

export interface Prediction {
  category: CategoryResult;
  /** How hard the page looks from its layout and text alone (0–1); null before the first vector. */
  pageDifficulty: number | null;
  struggle: StruggleState;
  /** "hand-set prior" or "trained" (from ml/weights.json). */
  modelSource: string;
}

let traits: Trait[] = [];
let prediction: Prediction | null = null;
let pageHref = '';
const listeners = new Set<(prediction: Prediction) => void>();

export async function startPrediction(): Promise<void> {
  traits = (await getUserModel()).traits;
  onUserModelChanged((model) => {
    traits = model.traits;
  });
  prediction = {
    category: detectCategory(document, location),
    pageDifficulty: null,
    struggle: INITIAL_STATE,
    modelSource: shippedClassifier().weights.source,
  };
  pageHref = location.href;
}

/**
 * The "on load" guess: called once the page has been measured, before any
 * reading has happened, so only the page-level prediction is made.
 */
export function predictPageOnLoad(vector: FeatureVector): void {
  if (prediction === null || prediction.pageDifficulty !== null) return;
  prediction = { ...prediction, pageDifficulty: shippedClassifier().pageDifficulty(vector.raw) };
  for (const listener of listeners) listener(prediction);
}

/** Feeds one feature vector through the classifier. */
export function onVector(vector: FeatureVector): Prediction | null {
  if (prediction === null) return null;
  // Single-page apps change the address without a page load: that is a new page.
  if (location.href !== pageHref) {
    pageHref = location.href;
    resetPagePrediction();
  }
  const classifier = shippedClassifier();
  // Page difficulty is fixed per page load: it is the "before you read" guess.
  const pageDifficulty = prediction.pageDifficulty ?? classifier.pageDifficulty(vector.raw);
  // With no text on screen there is nothing to struggle with: keep the state as it was.
  const struggle =
    vector.visibleWords > 0 ? updateStruggleState(prediction.struggle, classifier.struggle(vector.raw), traits) : prediction.struggle;
  prediction = { ...prediction, pageDifficulty, struggle };
  for (const listener of listeners) listener(prediction);
  return prediction;
}

/** A single-page app moved to another view: start the page-level guesses again. */
function resetPagePrediction(): void {
  if (prediction === null) return;
  prediction = { ...prediction, category: detectCategory(document, location), pageDifficulty: null, struggle: INITIAL_STATE };
}

export function currentPrediction(): Prediction | null {
  return prediction;
}

export function onPrediction(listener: (prediction: Prediction) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
