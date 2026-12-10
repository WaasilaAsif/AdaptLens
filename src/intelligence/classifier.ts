// Struggle classifier and page-difficulty predictor: logistic regression.
//
// Logistic regression in plain words: every feature gets a weight saying how
// much it points towards "struggling" (positive) or away from it (negative).
// Multiply each normalised feature (0–1) by its weight, add them up and add a
// bias: that is the "score" (log-odds). The sigmoid 1 / (1 + e^−score) squashes
// any score into a probability between 0 and 1: score 0 → 0.5, +2 → 0.88,
// −2 → 0.12. Training (ml/train.py) picks the weights that best separate the
// "hard" and "not hard" answers from labelling mode. Inference here is just
// one dot product, so it costs nothing to run every 5 seconds.
//
// The weights ship inside the extension (ml/weights.json), never downloaded.
import shippedWeights from '../../ml/weights.json' with { type: 'json' };
import { FEATURE_NAMES, FEATURE_VERSION, normaliseFeature, type FeatureName, type RawFeatures } from '../shared/feature-schema';

export interface LinearModel {
  featureNames: FeatureName[];
  weights: number[];
  bias: number;
}

export interface WeightsFile {
  format: 'adaptlens-weights';
  formatVersion: 1;
  source: string;
  featureVersion: number;
  struggle: LinearModel;
  page: LinearModel;
  metrics: unknown;
}

/** The four features that are known as soon as a page loads (no reading needed). */
export const PAGE_FEATURES: readonly FeatureName[] = ['textDensity', 'avgLineLengthChars', 'fleschPage', 'distractions'];

export function sigmoid(score: number): number {
  // Written two ways so that very large |score| cannot overflow Math.exp.
  if (score >= 0) return 1 / (1 + Math.exp(-score));
  const e = Math.exp(score);
  return e / (1 + e);
}

/** bias + Σ weight × value. */
export function linearScore(model: LinearModel, values: readonly number[]): number {
  return model.weights.reduce((sum, weight, index) => sum + weight * (values[index] ?? 0), model.bias);
}

function checkModel(name: string, model: LinearModel, allowed: readonly FeatureName[]): void {
  if (model.weights.length !== model.featureNames.length) {
    throw new Error(`${name}: ${model.weights.length} weights for ${model.featureNames.length} features`);
  }
  for (const feature of model.featureNames) {
    if (!allowed.includes(feature)) throw new Error(`${name}: unknown feature "${feature}"`);
  }
  if (![...model.weights, model.bias].every(Number.isFinite)) throw new Error(`${name}: weights must be finite numbers`);
}

/**
 * Checks a weights file before use, so a bad training run fails loudly in the
 * tests instead of giving silent nonsense in the browser.
 */
export function validateWeights(file: unknown): WeightsFile {
  const weights = file as WeightsFile;
  if (weights?.format !== 'adaptlens-weights' || weights.formatVersion !== 1) throw new Error('not an AdaptLens weights file');
  if (weights.featureVersion !== FEATURE_VERSION) {
    throw new Error(`weights are for feature version ${weights.featureVersion}, the extension uses ${FEATURE_VERSION}`);
  }
  checkModel('struggle', weights.struggle, FEATURE_NAMES);
  checkModel('page', weights.page, PAGE_FEATURES);
  return weights;
}

export class Classifier {
  constructor(readonly weights: WeightsFile) {}

  /** Probability (0–1) that the reader is struggling, from a full feature vector. */
  struggle(raw: RawFeatures): number {
    const { struggle } = this.weights;
    return sigmoid(linearScore(struggle, struggle.featureNames.map((name) => normaliseFeature(name, raw[name]))));
  }

  /**
   * How hard the page looks before any reading (0–1), from page measures only.
   * Used on load: a hard-looking page can be adapted before the reader struggles.
   */
  pageDifficulty(raw: Pick<RawFeatures, (typeof PAGE_FEATURES)[number]>): number {
    const { page } = this.weights;
    return sigmoid(
      linearScore(page, page.featureNames.map((name) => normaliseFeature(name, (raw as RawFeatures)[name]))),
    );
  }
}

let shipped: Classifier | null = null;

/** The classifier with the weights bundled in the extension. */
export function shippedClassifier(): Classifier {
  shipped ??= new Classifier(validateWeights(shippedWeights));
  return shipped;
}

/**
 * The features that pushed a struggle prediction up the most: weight ×
 * normalised value, largest first, positive only. Used to explain decisions
 * ("because you scrolled back often") — the "why" comes from the model itself.
 */
export function topContributors(classifier: Classifier, raw: RawFeatures, count = 2): FeatureName[] {
  const { struggle } = classifier.weights;
  return struggle.featureNames
    .map((name, index) => ({ name, contribution: (struggle.weights[index] ?? 0) * normaliseFeature(name, raw[name]) }))
    .filter((entry) => entry.contribution > 0.15)
    .sort((a, b) => b.contribution - a.contribution)
    .slice(0, count)
    .map((entry) => entry.name);
}
