// The user model: everything AdaptLens believes about this user.
//
// 1. Traits: what the user told us in onboarding (stored).
// 2. Learned preferences: for each context (site category × struggle bucket)
//    and adaptation, how often it was kept or undone (stored; updated by the
//    engine on accept / undo). Read together with the cold-start prior from
//    rules.ts. Also: blocked adaptations and the options the user prefers.
// 3. Current state: how much the user seems to struggle right now on this tab
//    (memory only; it describes the moment, not the person).
import type {
  ActingBucket,
  ContextKey,
  IntentName,
  InterventionId,
  InterventionOptions,
  PreferenceCounts,
  SiteCategory,
  StoredUserModel,
  Trait,
} from '../shared/types';
import { priorFor, struggleThreshold } from './rules';

// ---------------------------------------------------------------------------
// Learned preferences, per context = (site category, struggle bucket).

export function contextKey(category: SiteCategory, bucket: ActingBucket): ContextKey {
  return `${category}/${bucket}`;
}

/** Prior pseudo-counts plus real outcomes: the full evidence for one adaptation in one context. */
export function preferenceCounts(
  model: StoredUserModel,
  category: SiteCategory,
  bucket: ActingBucket,
  id: InterventionId,
): PreferenceCounts {
  const prior = priorFor(model.traits, category, id);
  const learned = model.preferences[contextKey(category, bucket)]?.[id] ?? { kept: 0, undone: 0 };
  return { kept: prior.kept + learned.kept, undone: prior.undone + learned.undone };
}

/**
 * Expected chance the user keeps this adaptation here: kept ÷ (kept + undone),
 * the mean of a Beta(kept, undone) distribution. 0.5 means "no idea yet".
 * The bandit (bandit.ts) samples from the same Beta instead of taking its mean.
 */
export function preferenceScore(
  model: StoredUserModel,
  category: SiteCategory,
  bucket: ActingBucket,
  id: InterventionId,
): number {
  const { kept, undone } = preferenceCounts(model, category, bucket, id);
  return kept / (kept + undone);
}

/** Records one outcome (kept or undone). Returns a new model; never mutates. */
export function recordOutcome(
  model: StoredUserModel,
  category: SiteCategory,
  bucket: ActingBucket,
  id: InterventionId,
  outcome: 'kept' | 'undone',
): StoredUserModel {
  const key = contextKey(category, bucket);
  const current = model.preferences[key]?.[id] ?? { kept: 0, undone: 0 };
  return {
    ...model,
    preferences: {
      ...model.preferences,
      [key]: { ...model.preferences[key], [id]: { ...current, [outcome]: current[outcome] + 1 } },
    },
  };
}

/** One outcome of a typed request (feature C): kept or undone, for this intent. */
export function recordIntentOutcome(
  model: StoredUserModel,
  intent: IntentName,
  id: InterventionId,
  outcome: 'kept' | 'undone',
): StoredUserModel {
  const current = model.intentPrefs?.[intent]?.[id] ?? { kept: 0, undone: 0 };
  return {
    ...model,
    intentPrefs: { ...model.intentPrefs, [intent]: { ...model.intentPrefs?.[intent], [id]: { ...current, [outcome]: current[outcome] + 1 } } },
  };
}

/** "Don't do this again": never offer this adaptation on this kind of site. */
export function blockAdaptation(model: StoredUserModel, category: SiteCategory, id: InterventionId): StoredUserModel {
  const current = model.blocked[category] ?? [];
  if (current.includes(id)) return model;
  return { ...model, blocked: { ...model.blocked, [category]: [...current, id] } };
}

/** Undoes a block from the dashboard. */
export function unblockAdaptation(model: StoredUserModel, category: SiteCategory, id: InterventionId): StoredUserModel {
  const rest = (model.blocked[category] ?? []).filter((blocked) => blocked !== id);
  const blocked = { ...model.blocked };
  if (rest.length > 0) blocked[category] = rest;
  else delete blocked[category];
  return { ...model, blocked };
}

/** Forgets the options remembered for one adaptation (dashboard). */
export function forgetOptions(model: StoredUserModel, id: InterventionId): StoredUserModel {
  const options = { ...model.options };
  delete options[id];
  return { ...model, options };
}

export function isBlocked(model: StoredUserModel, category: SiteCategory, id: InterventionId): boolean {
  return model.blocked[category]?.includes(id) ?? false;
}

/** Remembers the options the user chose, so AdaptLens uses them when it applies this adaptation itself. */
export function rememberOptions<K extends InterventionId>(
  model: StoredUserModel,
  id: K,
  options: InterventionOptions[K],
): StoredUserModel {
  return { ...model, options: { ...model.options, [id]: options } };
}

// ---------------------------------------------------------------------------
// Current state (per tab, in memory).

export type StruggleBucket = 'ok' | 'maybe' | 'struggling';

export interface StruggleState {
  /** Smoothed probability that the user is struggling now (0–1). */
  probability: number;
  /** The latest unsmoothed prediction, for the debug panel. */
  lastRaw: number;
  bucket: StruggleBucket;
  /** How many predictions have been folded in (0 = no evidence yet). */
  updates: number;
}

export const INITIAL_STATE: StruggleState = { probability: 0, lastRaw: 0, bucket: 'ok', updates: 0 };

/**
 * Weight of the newest prediction in the running average. 0.3 with a vector
 * every 5 s means a sudden change shows fully after about 15–20 s, and one odd
 * vector moves the average by at most 0.3 of its jump.
 */
export const SMOOTHING = 0.3;
/** Gap between switching on and off, so the state does not flicker near a threshold. */
export const HYSTERESIS = 0.15;
/** Below this the user is fine; between this and the struggle threshold, "maybe". */
export const MAYBE_FROM = 0.4;

/**
 * Folds one new prediction into the state. Exponential moving average:
 * new = old + SMOOTHING × (prediction − old). The first prediction is taken as is.
 * Buckets use hysteresis: entering "struggling" needs p ≥ threshold, but
 * leaving it needs p to fall below threshold − HYSTERESIS.
 */
export function updateStruggleState(
  state: StruggleState,
  prediction: number,
  traits: readonly Trait[],
): StruggleState {
  const probability = state.updates === 0 ? prediction : state.probability + SMOOTHING * (prediction - state.probability);
  const threshold = struggleThreshold(traits);
  let bucket: StruggleBucket;
  if (state.bucket === 'struggling' && probability >= threshold - HYSTERESIS) bucket = 'struggling';
  else if (probability >= threshold) bucket = 'struggling';
  else if (probability >= MAYBE_FROM) bucket = 'maybe';
  else bucket = 'ok';
  return { probability, lastRaw: prediction, bucket, updates: state.updates + 1 };
}
