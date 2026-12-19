// Cold-start rules: what AdaptLens assumes before it has learned anything.
//
// A new user has no history, so learned preferences would all be equal and the
// first suggestions would be random. Instead, the stated traits give each
// adaptation a head start, written as "pseudo-counts": imagined past outcomes
// that are added to the real ones. With prior {kept: 3, undone: 1} the
// adaptation starts as if it had been kept 3 times and undone once (score 0.75
// against a neutral 0.5). Real outcomes soon outweigh these few imagined ones,
// so a wrong rule corrects itself after a handful of undos.
import type {
  InterventionId,
  PreferenceCounts,
  ProfileOptions,
  SiteCategory,
  Trait,
} from '../shared/types';
import { INTERVENTION_IDS } from '../shared/types';
import { PROFILE_PRESETS } from '../shared/defaults';

/** Neutral prior: one imagined "kept" and one "undone" (Beta(1, 1), a flat prior). */
const NEUTRAL: PreferenceCounts = { kept: 1, undone: 1 };

/**
 * Extra imagined "kept" outcomes per trait. The values are small on purpose
 * (2–4): enough to rank the likely-helpful adaptation first, little enough to
 * be overruled by 3–5 real undos. Sources for each link are in decisions.md.
 */
const TRAIT_BOOSTS: Record<Trait, Partial<Record<InterventionId, number>>> = {
  // Spacing, fonts and shorter lines help readers with dyslexia; the ruler
  // helps keep the line; reader view removes layout noise.
  'reading-difficulty': { 'reading-profile': 3, 'reading-ruler': 2, 'reader-view': 1 },
  // Clutter and moving content pull attention away: focus mode first.
  attention: { 'focus-mode': 3, 'reader-view': 2, 'reading-ruler': 1 },
  // Contrast and magnification first; bigger spacing helps too.
  'low-vision': { 'low-vision': 4, 'reading-profile': 1 },
  // Glare, bright backgrounds and motion are common migraine triggers.
  'light-sensitivity': { migraine: 4, 'focus-mode': 1 },
};

/**
 * Small per-category nudges that hold for everyone: news pages carry the most
 * ads and pop-ups; reader view often breaks docs (code, tables, navigation)
 * and forums (threads are not one article).
 */
const CATEGORY_NUDGES: Record<SiteCategory, Partial<Record<InterventionId, Partial<PreferenceCounts>>>> = {
  news: { 'focus-mode': { kept: 1 }, 'reader-view': { kept: 1 } },
  docs: { 'reader-view': { undone: 1 } },
  forum: { 'reader-view': { undone: 2 } },
  other: {},
};

/** The cold-start pseudo-counts for one adaptation in one site category. */
export function priorFor(traits: readonly Trait[], category: SiteCategory, id: InterventionId): PreferenceCounts {
  let kept = NEUTRAL.kept;
  let undone = NEUTRAL.undone;
  for (const trait of traits) kept += TRAIT_BOOSTS[trait][id] ?? 0;
  const nudge = CATEGORY_NUDGES[category][id];
  kept += nudge?.kept ?? 0;
  undone += nudge?.undone ?? 0;
  return { kept, undone };
}

/** Priors for every adaptation in a category (for the dashboard and tests). */
export function priorsFor(traits: readonly Trait[], category: SiteCategory): Record<InterventionId, PreferenceCounts> {
  return Object.fromEntries(INTERVENTION_IDS.map((id) => [id, priorFor(traits, category, id)])) as Record<
    InterventionId,
    PreferenceCounts
  >;
}

/** The reading-profile preset to use when AdaptLens (not the user) switches it on. */
export function defaultProfileFor(traits: readonly Trait[]): ProfileOptions {
  if (traits.includes('reading-difficulty')) return PROFILE_PRESETS['dyslexia-friendly'];
  if (traits.includes('low-vision')) return PROFILE_PRESETS.spacious;
  return PROFILE_PRESETS.comfortable;
}

/**
 * Struggle probability at which the state counts as "struggling". Users who
 * said reading is hard for them get help a little earlier (0.6 instead of 0.65):
 * a missed struggle costs them more than an unneeded suggestion.
 */
export function struggleThreshold(traits: readonly Trait[]): number {
  return traits.length > 0 ? 0.6 : 0.65;
}
