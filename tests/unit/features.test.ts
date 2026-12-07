import { describe, expect, it } from 'vitest';
import { FEATURE_NAMES, FEATURE_SPECS, normaliseAll, normaliseFeature } from '../../src/shared/feature-schema';
import { NEUTRAL_FLESCH, buildFeatureVector } from '../../src/content/sensing/features';
import type { InteractionSummary } from '../../src/content/sensing/interaction';

const INTERACTION: InteractionSummary = {
  scrollBacksPerMin: 3,
  secondsPer100Words: 30,
  meanParagraphDwellSec: 12,
  zoomChanges: 0,
  zoomLevel: 1,
  selections: 1,
  tabSwitches: 0,
  hiddenFraction: 0,
  idleFraction: 0.2,
};

describe('feature schema', () => {
  it('has a range for every feature and a sensible min < max', () => {
    for (const name of FEATURE_NAMES) {
      expect(FEATURE_SPECS[name].max).toBeGreaterThan(FEATURE_SPECS[name].min);
    }
  });

  it('normalises to 0–1, clamping outliers and mapping bad numbers to 0', () => {
    expect(normaliseFeature('scrollBacksPerMin', 3)).toBeCloseTo(0.5);
    expect(normaliseFeature('scrollBacksPerMin', 100)).toBe(1);
    expect(normaliseFeature('scrollBacksPerMin', -5)).toBe(0);
    expect(normaliseFeature('zoomLevel', 2)).toBeCloseTo(0.5);
    expect(normaliseFeature('fleschPage', Number.NaN)).toBe(0);
    expect(normaliseFeature('fleschPage', Number.POSITIVE_INFINITY)).toBe(0);
  });
});

describe('buildFeatureVector', () => {
  const page = { textDensity: 6, avgLineLengthChars: 120, fleschPage: 40, distractions: 4 };

  it('combines interaction and page measures in FEATURE_NAMES order', () => {
    const vector = buildFeatureVector(INTERACTION, page, 30, 250, 123);
    expect(vector.t).toBe(123);
    expect(vector.visibleWords).toBe(250);
    expect(Object.keys(vector.raw).sort()).toEqual([...FEATURE_NAMES].sort());
    expect(vector.normalised).toHaveLength(FEATURE_NAMES.length);
    expect(vector.normalised).toEqual(normaliseAll(vector.raw));
    expect(vector.raw.fleschSection).toBe(30);
    for (const value of vector.normalised) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(1);
    }
  });

  it('falls back to the page score, then to a neutral score, when there is too little text', () => {
    expect(buildFeatureVector(INTERACTION, page, Number.NaN, 0, 0).raw.fleschSection).toBe(40);
    const noText = buildFeatureVector(INTERACTION, { ...page, fleschPage: Number.NaN }, Number.NaN, 0, 0);
    expect(noText.raw.fleschPage).toBe(NEUTRAL_FLESCH);
    expect(noText.raw.fleschSection).toBe(NEUTRAL_FLESCH);
  });
});
