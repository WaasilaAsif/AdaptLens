// Adaptive depth for the Explain card (feature B, the IUI part).
//
// Three arms: Simple, Normal, Detailed. Like the adaptation bandit (bandit.ts),
// each arm has a Beta(kept, undone) belief per kind of site, and the card opens
// at the depth whose sampled belief is highest (Thompson sampling).
//
// - Prior: the default depth starts as Beta(6, 1), the others as Beta(1, 2), so
//   a new user gets the default about 93 % of the time (a little exploration),
//   and about three switches to another depth on one kind of site are enough to
//   make that depth the usual one there. The default comes from the
//   stated traits and the current struggle level, so a new user gets a sensible
//   depth before anything is learned.
// - Learning: switching from depth A to depth B in the card counts as "undone"
//   for A and, once an answer at B is read, "kept" for B. Closing the card after
//   reading an answer without switching counts as "kept" for the depth shown.
import type { ExplainDepth, PreferenceCounts, SiteCategory, StoredUserModel, Trait } from '../shared/types';
import { EXPLAIN_DEPTHS } from '../shared/types';
import { sampleBeta, type Random } from './bandit';
import type { StruggleBucket } from './user-model';

/** Head start for the default depth (pseudo-counts of "kept"). */
export const PRIOR_KEPT = 6;

/** Plain names, used on the card and in the dashboard. */
export const DEPTH_NAMES: Record<ExplainDepth, string> = { simple: 'Simple', normal: 'Normal', detailed: 'Detailed' };

/**
 * The depth to start from before anything is learned:
 * - reading difficulty, or struggling right now → Simple (short words, short sentences);
 * - otherwise Normal.
 * Detailed is never a default; it is learned or chosen.
 */
export function defaultDepth(traits: readonly Trait[], bucket: StruggleBucket): ExplainDepth {
  if (traits.includes('reading-difficulty') || bucket === 'struggling') return 'simple';
  return 'normal';
}

/** Prior plus learned counts for one depth on one kind of site. */
export function depthCounts(
  model: StoredUserModel,
  category: SiteCategory,
  depth: ExplainDepth,
  fallback: ExplainDepth,
): PreferenceCounts {
  const prior = depth === fallback ? { kept: PRIOR_KEPT, undone: 1 } : { kept: 1, undone: 2 };
  const learned = model.explainDepth?.[category]?.[depth] ?? { kept: 0, undone: 0 };
  return { kept: prior.kept + learned.kept, undone: prior.undone + learned.undone };
}

export interface DepthChoice {
  depth: ExplainDepth;
  /** Where the choice came from, for the card's small "why" line. */
  basis: 'default' | 'learned';
}

/** Thompson sampling over the three depths. */
export function chooseDepth(
  model: StoredUserModel,
  category: SiteCategory,
  bucket: StruggleBucket,
  random: Random = Math.random,
): DepthChoice {
  const fallback = defaultDepth(model.traits, bucket);
  let best: ExplainDepth = fallback;
  let bestDraw = -1;
  for (const depth of EXPLAIN_DEPTHS) {
    const { kept, undone } = depthCounts(model, category, depth, fallback);
    const draw = sampleBeta(kept, undone, random);
    if (draw > bestDraw) {
      bestDraw = draw;
      best = depth;
    }
  }
  const learned = Object.keys(model.explainDepth?.[category] ?? {}).length > 0;
  return { depth: best, basis: learned ? 'learned' : 'default' };
}

/** One outcome for one depth on one kind of site. Returns a new model; never mutates. */
export function recordDepth(
  model: StoredUserModel,
  category: SiteCategory,
  depth: ExplainDepth,
  outcome: 'kept' | 'undone',
): StoredUserModel {
  const forCategory = model.explainDepth?.[category] ?? {};
  const counts = forCategory[depth] ?? { kept: 0, undone: 0 };
  return {
    ...model,
    explainDepth: {
      ...model.explainDepth,
      [category]: { ...forCategory, [depth]: { ...counts, [outcome]: counts[outcome] + 1 } },
    },
  };
}

/** Expected chance each depth is kept here (prior included), for the dashboard. */
export function depthScores(model: StoredUserModel, category: SiteCategory): Record<ExplainDepth, number> {
  const fallback = defaultDepth(model.traits, 'ok');
  return Object.fromEntries(
    EXPLAIN_DEPTHS.map((depth) => {
      const { kept, undone } = depthCounts(model, category, depth, fallback);
      return [depth, kept / (kept + undone)];
    }),
  ) as Record<ExplainDepth, number>;
}
