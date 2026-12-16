// Adaptation engine: a contextual bandit with Thompson sampling.
//
// The problem: when the reader struggles, which adaptation should AdaptLens
// offer? Each adaptation is an "arm" of a slot machine. Pulling it (offering
// it) pays off when the user keeps it, and fails when they undo it. We want to
// mostly offer what works for this user (exploit) while still occasionally
// trying the others, because early counts can mislead (explore).
//
// Thompson sampling in plain words: for every arm we keep a belief about its
// keep-rate, written as Beta(kept, undone): a curve over 0–1 that is wide when
// we have few outcomes and narrow when we have many. Each time we must choose,
// we draw ONE random keep-rate from each arm's curve and pick the highest draw.
// An arm with a good record usually draws high and is picked; an arm we know
// little about has a wide curve, so it sometimes draws high and gets tried. As
// outcomes come in, the curves narrow and the choice settles on what works.
//
// "Contextual": beliefs are kept per context (site category × struggle bucket),
// so focus mode can win on news while the reading profile wins on docs.
// The counts are prior pseudo-counts (rules.ts) plus learned outcomes
// (user-model.ts), so a new user starts from sensible guesses.
import type { ActingBucket, InterventionId, SiteCategory, StoredUserModel } from '../shared/types';
import { INTERVENTION_IDS } from '../shared/types';
import { isBlocked, preferenceCounts } from './user-model';

/** A source of uniform random numbers in [0, 1). Math.random in the browser; seeded in tests. */
export type Random = () => number;

/** Mulberry32: tiny seeded generator, so tests are repeatable. */
export function seededRandom(seed: number): Random {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Standard normal sample (Box–Muller). */
function normal(random: Random): number {
  const u = Math.max(random(), Number.MIN_VALUE);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * random());
}

/**
 * Gamma(shape, 1) sample (Marsaglia & Tsang, 2000). For shape < 1 it uses
 * Gamma(shape + 1) × U^(1/shape). Only needed to build Beta samples.
 */
export function sampleGamma(shape: number, random: Random): number {
  // A bad shape (NaN, 0, negative, Infinity) would make the loop below never
  // return and freeze the tab; counts are sanitised on load, this is the last line.
  if (!Number.isFinite(shape) || shape <= 0) shape = 1;
  if (shape < 1) return sampleGamma(shape + 1, random) * Math.pow(Math.max(random(), Number.MIN_VALUE), 1 / shape);
  const d = shape - 1 / 3;
  const c = 1 / Math.sqrt(9 * d);
  for (;;) {
    let x: number;
    let v: number;
    do {
      x = normal(random);
      v = 1 + c * x;
    } while (v <= 0);
    v = v * v * v;
    const u = random();
    if (u < 1 - 0.0331 * x ** 4) return d * v;
    if (Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
  }
}

/** Beta(a, b) sample: X / (X + Y) with X ~ Gamma(a), Y ~ Gamma(b). */
export function sampleBeta(a: number, b: number, random: Random): number {
  const x = sampleGamma(a, random);
  const y = sampleGamma(b, random);
  return x / (x + y);
}

export interface ArmChoice {
  id: InterventionId;
  /** The random keep-rate drawn for this arm (what won the draw). */
  sample: number;
  /** The arm's average keep-rate, kept ÷ (kept + undone): used by the controller as expected benefit. */
  expected: number;
  kept: number;
  undone: number;
}

export interface BanditContext {
  category: SiteCategory;
  bucket: ActingBucket;
  /** Adaptations already on this page (nothing to offer there). */
  active: readonly InterventionId[];
}

/** The arms that may be offered here: not already on, not blocked by "Don't do this again". */
export function eligibleArms(model: StoredUserModel, context: BanditContext): InterventionId[] {
  return INTERVENTION_IDS.filter((id) => !context.active.includes(id) && !isBlocked(model, context.category, id));
}

/** One Thompson-sampling draw. Returns null when no arm is eligible. */
export function chooseArm(model: StoredUserModel, context: BanditContext, random: Random = Math.random): ArmChoice | null {
  let best: ArmChoice | null = null;
  for (const id of eligibleArms(model, context)) {
    const { kept, undone } = preferenceCounts(model, context.category, context.bucket, id);
    const sample = sampleBeta(kept, undone, random);
    if (best === null || sample > best.sample) {
      best = { id, sample, expected: kept / (kept + undone), kept, undone };
    }
  }
  return best;
}
