import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import shippedWeights from '../../ml/weights.json' with { type: 'json' };
import { FEATURE_NAMES, type RawFeatures } from '../../src/shared/feature-schema';
import {
  Classifier,
  PAGE_FEATURES,
  linearScore,
  shippedClassifier,
  sigmoid,
  validateWeights,
} from '../../src/intelligence/classifier';

/** A calm reader on an easy, clean page. */
const EASY: RawFeatures = {
  scrollBacksPerMin: 0, secondsPer100Words: 25, meanParagraphDwellSec: 8, zoomChanges: 0, zoomLevel: 1,
  selections: 0, tabSwitches: 0, hiddenFraction: 0, idleFraction: 0.1, textDensity: 4,
  avgLineLengthChars: 65, fleschPage: 70, fleschSection: 70, distractions: 1,
};
/** Re-reading, slow, selecting, on a dense academic page with clutter. */
const HARD: RawFeatures = {
  ...EASY, scrollBacksPerMin: 4, secondsPer100Words: 80, meanParagraphDwellSec: 30, selections: 2,
  textDensity: 9, avgLineLengthChars: 160, fleschPage: 10, fleschSection: 0, distractions: 8,
};

describe('logistic maths', () => {
  it('sigmoid maps scores to probabilities', () => {
    expect(sigmoid(0)).toBe(0.5);
    expect(sigmoid(2)).toBeCloseTo(0.881, 3);
    expect(sigmoid(-2)).toBeCloseTo(0.119, 3);
    expect(sigmoid(1000)).toBe(1);
    expect(sigmoid(-1000)).toBe(0);
  });

  it('score is bias plus the weighted sum', () => {
    expect(linearScore({ featureNames: ['zoomLevel', 'selections'], weights: [2, -1], bias: 0.5 }, [1, 0.5])).toBe(2);
  });
});

describe('weights file', () => {
  it('the shipped weights are valid and cover every feature in order', () => {
    const weights = validateWeights(shippedWeights);
    expect(weights.struggle.featureNames).toEqual([...FEATURE_NAMES]);
    expect(weights.page.featureNames).toEqual([...PAGE_FEATURES]);
  });

  it('rejects broken or mismatched files', () => {
    const copy = () => structuredClone(shippedWeights) as unknown as Record<string, any>;
    const wrongVersion = copy();
    wrongVersion.featureVersion = 99;
    expect(() => validateWeights(wrongVersion)).toThrow(/feature version/);
    const short = copy();
    short.struggle.weights.pop();
    expect(() => validateWeights(short)).toThrow(/weights for/);
    const unknown = copy();
    unknown.page.featureNames[0] = 'scrollBacksPerMin';
    expect(() => validateWeights(unknown)).toThrow(/unknown feature/);
    const nan = copy();
    nan.struggle.bias = null;
    expect(() => validateWeights(nan)).toThrow(/finite/);
    expect(() => validateWeights({})).toThrow(/not an AdaptLens/);
  });

  it('ml/train.py uses the same feature list as the extension', () => {
    const script = readFileSync('ml/train.py', 'utf8');
    const names = [...script.matchAll(/"([A-Za-z0-9]+)"/g)].map((match) => match[1]);
    const start = names.indexOf(FEATURE_NAMES[0]);
    expect(names.slice(start, start + FEATURE_NAMES.length)).toEqual([...FEATURE_NAMES]);
  });
});

describe('shipped classifier', () => {
  const classifier = shippedClassifier();

  it('rates a struggling reader far above a calm one', () => {
    expect(classifier.struggle(EASY)).toBeLessThan(0.3);
    expect(classifier.struggle(HARD)).toBeGreaterThan(0.8);
  });

  it('more scroll-backs never lower the probability (sign check)', () => {
    let previous = 0;
    for (const scrollBacksPerMin of [0, 1, 2, 4, 6]) {
      const p = classifier.struggle({ ...EASY, scrollBacksPerMin });
      expect(p).toBeGreaterThanOrEqual(previous);
      previous = p;
    }
  });

  it('predicts page difficulty from page measures alone', () => {
    expect(classifier.pageDifficulty(EASY)).toBeLessThan(0.4);
    expect(classifier.pageDifficulty(HARD)).toBeGreaterThan(0.8);
    // Reading behaviour does not change the page guess.
    expect(classifier.pageDifficulty({ ...EASY, scrollBacksPerMin: 6 })).toBe(classifier.pageDifficulty(EASY));
  });

  it('works with any valid weights file', () => {
    const flat = new Classifier(validateWeights({
      ...shippedWeights,
      struggle: { ...shippedWeights.struggle, weights: FEATURE_NAMES.map(() => 0), bias: 0 },
    }));
    expect(flat.struggle(HARD)).toBe(0.5);
  });
});
