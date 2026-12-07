// The feature vector's definition: names, order, units and normalisation ranges.
// Shared by the content script (which builds vectors), the dashboard (export)
// and, through the exported JSON, ml/train.py. Change FEATURE_VERSION whenever
// the list or a range changes, so old pilot data is not mixed with new.

export const FEATURE_VERSION = 1;

export const FEATURE_NAMES = [
  'scrollBacksPerMin',
  'secondsPer100Words',
  'meanParagraphDwellSec',
  'zoomChanges',
  'zoomLevel',
  'selections',
  'tabSwitches',
  'hiddenFraction',
  'idleFraction',
  'textDensity',
  'avgLineLengthChars',
  'fleschPage',
  'fleschSection',
  'distractions',
] as const;

export type FeatureName = (typeof FEATURE_NAMES)[number];
export type RawFeatures = Record<FeatureName, number>;

export interface FeatureSpec {
  /** Raw values at or below min map to 0, at or above max to 1, linearly in between. */
  min: number;
  max: number;
  unit: string;
  description: string;
}

/**
 * Fixed ranges (not learned from data) so a vector means the same thing on
 * every device and before any training. Values outside are clamped.
 */
export const FEATURE_SPECS: Record<FeatureName, FeatureSpec> = {
  scrollBacksPerMin: { min: 0, max: 6, unit: 'per min', description: 'Scrolling back up over text already read, per minute of visible time' },
  secondsPer100Words: { min: 0, max: 120, unit: 's', description: 'Time spent per 100 words of visible text (typical reading ≈ 25–30 s)' },
  meanParagraphDwellSec: { min: 0, max: 60, unit: 's', description: 'Average time a paragraph stayed on screen while the reader was present' },
  zoomChanges: { min: 0, max: 3, unit: 'count', description: 'Browser zoom or pinch-zoom changes in the window' },
  zoomLevel: { min: 1, max: 3, unit: '×', description: 'Current browser zoom relative to when the page loaded' },
  selections: { min: 0, max: 5, unit: 'count', description: 'Text selections in the window (length only; text is never stored)' },
  tabSwitches: { min: 0, max: 5, unit: 'count', description: 'Times the tab was hidden (switched away) in the window' },
  hiddenFraction: { min: 0, max: 1, unit: 'fraction', description: 'Share of the window the tab was hidden' },
  idleFraction: { min: 0, max: 1, unit: 'fraction', description: 'Share of visible time with no mouse, key or scroll input for 10 s or more' },
  textDensity: { min: 0, max: 15, unit: 'chars/1000px²', description: 'Characters per screen area of text blocks (small, tight text is denser)' },
  avgLineLengthChars: { min: 0, max: 200, unit: 'chars', description: 'Average characters per rendered line (comfortable ≈ 50–75)' },
  fleschPage: { min: 0, max: 100, unit: 'score', description: 'Flesch Reading Ease of the page text (higher = easier)' },
  fleschSection: { min: 0, max: 100, unit: 'score', description: 'Flesch Reading Ease of the paragraphs on screen now' },
  distractions: { min: 0, max: 20, unit: 'count', description: 'Visible ads, sidebars, floating elements, playing media and animations' },
};

export function normaliseFeature(name: FeatureName, value: number): number {
  const { min, max } = FEATURE_SPECS[name];
  if (!Number.isFinite(value)) return 0;
  const clamped = Math.min(max, Math.max(min, value));
  return (clamped - min) / (max - min);
}

/** Normalised values in FEATURE_NAMES order: the vector the classifier (M4) reads. */
export function normaliseAll(raw: RawFeatures): number[] {
  return FEATURE_NAMES.map((name) => normaliseFeature(name, raw[name]));
}
