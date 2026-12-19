// Initiative controller: decides whether AdaptLens waits, suggests, or adapts
// the page by itself (mixed initiative).
//
// In plain words: acting is worth it when the reader probably struggles AND
// the chosen adaptation will probably be kept. That is the expected benefit:
//
//     benefit = P(struggling) × P(kept | this adaptation, this context)
//
// Acting also costs something: an interruption. Interrupting someone who is
// typing, watching a video, or was just interrupted is worse than interrupting
// someone stuck on a paragraph. So the bar to act rises with the cost:
//
//     suggest if benefit ≥ 0.35 + 0.4 × cost
//     apply   if benefit ≥ 0.55 + 0.4 × cost   (and the user allows automatic)
//
// The user's automation level is a hard cap: "manual" never acts, "suggest"
// never applies by itself.
//
// A typed request (feature C, "this is too cluttered") is the user taking the
// initiative: the controller applies it at once whatever the automation level,
// cooldown or per-page limit, because the user asked. Only a paused site, or
// nothing left to switch on, stops it. Cooldowns and a per-page limit keep it calm.
// Pure function: everything it needs is passed in, so every rule is unit-tested.
import type { AutomationLevel } from '../shared/types';
import type { ArmChoice } from './bandit';
import type { StruggleState } from './user-model';

export const SUGGEST_AT = 0.35;
export const APPLY_AT = 0.55;
/** How much a full interruption cost (1) raises both bars. */
export const COST_WEIGHT = 0.4;
/**
 * A page that looks at least this hard counts as evidence of struggle during
 * its first minute, before reading behaviour says much. Suggestions only.
 */
export const ON_LOAD_DIFFICULTY = 0.75;
export const ON_LOAD_WINDOW_MS = 60_000;
/**
 * A hard section this close ahead (hard-parts map, feature A) counts as
 * evidence of struggle to come, if its score is at least this. Suggestions
 * only: the reader has not struggled yet, so nothing is ever applied on it.
 */
export const AHEAD_AT = 0.55;
/** Calm period after AdaptLens acted, and a longer one after the user said no. */
export const COOLDOWN_MS = 120_000;
export const COOLDOWN_AFTER_NO_MS = 300_000;
/** Suggestions plus automatic changes per page load. */
export const MAX_ACTIONS_PER_PAGE = 3;
/** Let the reader settle into a page before interrupting. */
export const SETTLE_MS = 10_000;

export interface Interruption {
  /** The user is typing in a field: never interrupt. */
  typing: boolean;
  /** A question, suggestion or toast from AdaptLens is already showing. */
  ownUiShowing: boolean;
  /** A video or audio element is playing. */
  mediaPlaying: boolean;
  msSincePageLoad: number;
  /** Since AdaptLens last suggested or applied something on this tab (Infinity if never). */
  msSinceLastAction: number;
  /** The last action was dismissed or undone. */
  lastWasRejected: boolean;
  actionsThisPage: number;
}

export interface ControllerInput {
  level: AutomationLevel;
  paused: boolean;
  struggle: StruggleState;
  pageDifficulty: number | null;
  /** The bandit's pick, or null when nothing can be offered. */
  choice: ArmChoice | null;
  /** True for adaptations that replace how text is shown (reader view): suggest only, never automatic. */
  choiceChangesText: boolean;
  interruption: Interruption;
  /** The nearest unread hard section within about one screen below, or null/absent. */
  hardAhead?: { score: number } | null;
  /** The user asked for this in the command box (feature C). */
  request?: boolean;
}

/** What the struggle estimate came from: the reader's behaviour, the page's look, or a hard part just ahead. */
export type Basis = 'reading' | 'page' | 'ahead';

export type Decision =
  | { kind: 'wait'; reason: string }
  | { kind: 'suggest'; choice: ArmChoice; benefit: number; basedOnPage: boolean; basis: Basis; reason: string }
  | { kind: 'apply'; choice: ArmChoice; benefit: number; basedOnPage: false; basis: 'reading' | 'request'; reason: string };

/** 0 = a fine moment to interrupt, 1 = a bad one. Media and a fresh page raise it. */
export function interruptionCost(interruption: Interruption): number {
  let cost = 0;
  if (interruption.mediaPlaying) cost += 0.5;
  if (interruption.msSincePageLoad < 30_000) cost += 0.2;
  if (interruption.msSinceLastAction < 10 * 60_000) cost += 0.2; // recently interrupted
  return Math.min(1, cost);
}

const wait = (reason: string): Decision => ({ kind: 'wait', reason });

export function decide(input: ControllerInput): Decision {
  const { interruption: i, struggle } = input;
  // Hard rules first: the user's choices and obvious bad moments.
  if (input.paused) return wait('paused on this site');
  if (input.request) {
    if (input.choice === null) return wait('what you asked for is already on');
    return { kind: 'apply', choice: input.choice, benefit: 1, basedOnPage: false, basis: 'request', reason: 'you asked for it' };
  }
  if (input.level === 'manual') return wait('automation level: manual (AdaptLens only acts when you ask)');
  if (i.typing) return wait('you are typing');
  if (i.ownUiShowing) return wait('AdaptLens is already showing something');
  if (i.actionsThisPage >= MAX_ACTIONS_PER_PAGE) return wait(`limit of ${MAX_ACTIONS_PER_PAGE} actions on this page reached`);
  const cooldown = i.lastWasRejected ? COOLDOWN_AFTER_NO_MS : COOLDOWN_MS;
  if (i.msSinceLastAction < cooldown) return wait(`cooling down (${Math.ceil((cooldown - i.msSinceLastAction) / 1000)} s left)`);
  if (i.msSincePageLoad < SETTLE_MS) return wait('page just opened');
  if (input.choice === null) return wait('nothing left to offer here');

  // How likely is the reader struggling? From reading behaviour, or (early on)
  // from how hard the page looks.
  const fromReading = struggle.updates > 0 && struggle.bucket !== 'ok' ? struggle.probability : 0;
  const fromPage =
    input.pageDifficulty !== null && input.pageDifficulty >= ON_LOAD_DIFFICULTY && i.msSincePageLoad < ON_LOAD_WINDOW_MS
      ? input.pageDifficulty
      : 0;
  // A hard part coming up: help offered before the reader gets stuck there.
  const fromAhead = input.hardAhead && input.hardAhead.score >= AHEAD_AT ? input.hardAhead.score : 0;
  if (fromReading === 0 && fromPage === 0 && fromAhead === 0) {
    return wait(struggle.updates === 0 ? 'no reading yet' : 'reading looks fine');
  }
  // They are estimates of the same thing, so the stronger one counts. But only
  // the reader's own behaviour can justify an automatic change: a decision is
  // "based on the page" when there is no reading evidence yet.
  const basedOnPage = fromReading === 0;
  const pStruggle = Math.max(fromReading, fromPage, fromAhead);
  const basis: Basis = !basedOnPage ? 'reading' : fromAhead > fromPage ? 'ahead' : 'page';

  const benefit = pStruggle * input.choice.expected;
  // An automatic change must stand on what has happened, never on what might
  // come: the hard part ahead is left out of its benefit.
  const applyBenefit = Math.max(fromReading, fromPage) * input.choice.expected;
  const cost = interruptionCost(i);
  const suggestBar = SUGGEST_AT + COST_WEIGHT * cost;
  const applyBar = APPLY_AT + COST_WEIGHT * cost;
  const numbers = `benefit ${benefit.toFixed(2)}, cost ${cost.toFixed(2)}`;

  // Automatic changes need evidence from the reader, not just the page's look.
  const mayApply =
    input.level === 'automatic' && !basedOnPage && struggle.bucket === 'struggling' && !input.choiceChangesText;
  if (mayApply && applyBenefit >= applyBar) {
    const applyNumbers = `benefit ${applyBenefit.toFixed(2)}, cost ${cost.toFixed(2)}`;
    return { kind: 'apply', choice: input.choice, benefit: applyBenefit, basedOnPage: false, basis: 'reading', reason: `${applyNumbers} ≥ apply bar ${applyBar.toFixed(2)}` };
  }
  if (benefit >= suggestBar) {
    const why = basis === 'page' ? 'page looks hard; ' : basis === 'ahead' ? 'hard part ahead; ' : '';
    return { kind: 'suggest', choice: input.choice, benefit, basedOnPage, basis, reason: `${why}${numbers} ≥ suggest bar ${suggestBar.toFixed(2)}` };
  }
  return wait(`${numbers} below suggest bar ${suggestBar.toFixed(2)}`);
}

// ---------------------------------------------------------------------------
// Focus coach nudge (feature E, study sessions). The same idea as above:
//
//     benefit = P(drifted) × P(the nudge is welcome)
//     nudge if benefit ≥ 0.35 + 0.4 × cost
//
// P(drifted) is the drift score (intelligence/drift.ts); P(welcome) is learned
// from "Back to it" (kept) and "Not now" (undone). Starting a study session is
// the reader's opt-in, so, like a typed request, the automation level does not
// stop it; everything else does (typing, another card showing, cooldowns, a
// limit per task).

/** Nudges per task timer at most. */
export const MAX_NUDGES_PER_SESSION = 4;

export interface NudgeInput {
  paused: boolean;
  /** "Nudge me if I drift" was ticked when the session started. */
  coachOn: boolean;
  drift: { score: number; drifting: boolean };
  /** P(the nudge is welcome), from nudgeWelcome(). */
  welcome: number;
  /** msSinceLastAction and lastWasRejected refer to the last nudge; actionsThisPage = nudges this session. */
  interruption: Interruption;
}

export type NudgeDecision = { kind: 'wait'; reason: string } | { kind: 'nudge'; benefit: number; reason: string };

export function decideNudge(input: NudgeInput): NudgeDecision {
  const i = input.interruption;
  const hold = (reason: string): NudgeDecision => ({ kind: 'wait', reason });
  if (input.paused) return hold('paused on this site');
  if (!input.coachOn) return hold('focus coach switched off for this session');
  if (!input.drift.drifting) return hold('reading looks on track');
  if (i.typing) return hold('you are typing');
  if (i.ownUiShowing) return hold('AdaptLens is already showing something');
  if (i.actionsThisPage >= MAX_NUDGES_PER_SESSION) return hold(`limit of ${MAX_NUDGES_PER_SESSION} nudges this session reached`);
  const cooldown = i.lastWasRejected ? COOLDOWN_AFTER_NO_MS : COOLDOWN_MS;
  if (i.msSinceLastAction < cooldown) return hold(`cooling down (${Math.ceil((cooldown - i.msSinceLastAction) / 1000)} s left)`);
  const benefit = input.drift.score * input.welcome;
  const cost = interruptionCost(i);
  const bar = SUGGEST_AT + COST_WEIGHT * cost;
  const numbers = `benefit ${benefit.toFixed(2)}, cost ${cost.toFixed(2)}`;
  if (benefit >= bar) return { kind: 'nudge', benefit, reason: `${numbers} ≥ nudge bar ${bar.toFixed(2)}` };
  return hold(`${numbers} below nudge bar ${bar.toFixed(2)}`);
}
