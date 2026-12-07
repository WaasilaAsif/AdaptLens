// Builds the feature vector every 5 seconds from the interaction signals (last
// 60 s) and the page analysis. The vector is what the classifier (M4) reads and
// what labelling mode stores. Names, ranges and order: shared/feature-schema.ts.
import {
  FEATURE_NAMES,
  normaliseAll,
  type RawFeatures,
} from '../../shared/feature-schema';
import {
  currentInteraction,
  observeNewParagraphs,
  startInteractionTracking,
  stopInteractionTracking,
  visibleParagraphElements,
  type InteractionSummary,
} from './interaction';
import { analysePage, analyseSection, type PageAnalysis } from './page-analysis';

export const VECTOR_INTERVAL_MS = 5000;
/** Page analysis is slower (it measures layout), so it is refreshed less often. */
const PAGE_ANALYSIS_EVERY_MS = 30_000;
/**
 * Used when a page has too little English text for a Flesch score: 60 is
 * "plain English", so an unknown score neither suggests nor rules out struggle.
 */
export const NEUTRAL_FLESCH = 60;

export interface FeatureVector {
  t: number;
  raw: RawFeatures;
  /** Values in 0–1, in FEATURE_NAMES order. */
  normalised: number[];
  /** Words of reading text on screen when the vector was built (0 = nothing to read). */
  visibleWords: number;
}

/** Combines the parts into one vector. Pure, unit-tested. */
export function buildFeatureVector(
  interaction: InteractionSummary,
  page: PageAnalysis,
  sectionFlesch: number,
  visibleWords: number,
  now: number,
): FeatureVector {
  const fleschPage = Number.isFinite(page.fleschPage) ? page.fleschPage : NEUTRAL_FLESCH;
  const raw: RawFeatures = {
    ...interaction,
    textDensity: page.textDensity,
    avgLineLengthChars: page.avgLineLengthChars,
    fleschPage,
    // Too few words on screen for a score: fall back to the whole page's.
    fleschSection: Number.isFinite(sectionFlesch) ? sectionFlesch : fleschPage,
    distractions: page.distractions,
  };
  return { t: now, raw, normalised: normaliseAll(raw), visibleWords };
}

let vectorTimer: number | undefined;
let latest: FeatureVector | null = null;
let page: PageAnalysis | null = null;
let pageAnalysedAt = 0;
const vectorListeners = new Set<(vector: FeatureVector) => void>();

/** Builds a vector from the current state of the page right now. */
export function computeVectorNow(): FeatureVector {
  const now = Date.now();
  observeNewParagraphs();
  if (page === null || now - pageAnalysedAt >= PAGE_ANALYSIS_EVERY_MS) {
    page = analysePage(document);
    pageAnalysedAt = now;
  }
  const onScreen = visibleParagraphElements();
  const visibleWords = onScreen.reduce(
    (sum, element) => sum + (element.textContent ?? '').trim().split(/\s+/).length,
    0,
  );
  latest = buildFeatureVector(currentInteraction(now), page, analyseSection(onScreen), visibleWords, now);
  return latest;
}

/** The most recent vector, or null before the first one. */
export function latestVector(): FeatureVector | null {
  return latest;
}

/** Re-measures the page on the next vector (e.g. after an adaptation changed the layout). */
export function invalidatePageAnalysis(): void {
  page = null;
}

export function onFeatureVector(listener: (vector: FeatureVector) => void): () => void {
  vectorListeners.add(listener);
  return () => vectorListeners.delete(listener);
}

export function startSensing(): void {
  if (vectorTimer !== undefined) return;
  startInteractionTracking();
  vectorTimer = window.setInterval(() => {
    const vector = computeVectorNow();
    for (const listener of vectorListeners) listener(vector);
  }, VECTOR_INTERVAL_MS);
}

export function stopSensing(): void {
  window.clearInterval(vectorTimer);
  vectorTimer = undefined;
  stopInteractionTracking();
  latest = null;
}

export { FEATURE_NAMES };
