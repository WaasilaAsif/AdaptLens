// The adaptation loop on one tab (M5):
//   prediction → bandit picks an adaptation → controller decides wait /
//   suggest / apply → chip or toast explains → the user's reaction (kept /
//   undone / blocked) is saved in the user model → the bandit learns.
//
// Automatic changes and accepted suggestions apply to this tab only. What is
// learned (keep/undo counts, blocks, preferred options) is saved and used on
// every tab.
import { DEFAULT_OPTIONS } from '../shared/defaults';
import { addActivity, getUserModel, onUserModelChanged, updateUserModel } from '../shared/storage';
import type {
  ActingBucket,
  ActivityKind,
  AutomationLevel,
  IntentName,
  InterventionId,
  InterventionOptions,
  SiteCategory,
  StoredUserModel,
} from '../shared/types';
import { chooseArm, chooseForIntent, type ArmChoice, type Random } from '../intelligence/bandit';
import { shippedClassifier, topContributors } from '../intelligence/classifier';
import { decide, type Decision } from '../intelligence/controller';
import { acceptedText, aheadText, appliedText, becauseText, CATEGORY_NAMES, requestedText, suggestionText } from '../intelligence/explain';
import { defaultProfileFor } from '../intelligence/rules';
import { blockAdaptation, recordIntentOutcome, recordOutcome, type StruggleState } from '../intelligence/user-model';
import { interventions, activeIds, applyLocally, toggleIntervention } from './interventions/registry';
import type { Prediction } from './prediction';
import type { FeatureVector } from './sensing/features';
import { hideSuggestion, isSuggestionShown, showSuggestion } from './ui/suggestion-chip';
import { hideToast, isToastShown, showToast } from './ui/toast';
import { isEditable } from './ui/label-prompt';
import { getShadowHost } from './interventions/dom';
import { guarded, reportError } from './guard';
import { flagOn, flagsOff } from '../shared/flags';
import { INTERVENTION_IDS } from '../shared/types';

/** An applied adaptation counts as kept once it has stayed on this long. */
export const KEEP_AFTER_MS = 60_000;

interface Pending {
  id: InterventionId;
  category: SiteCategory;
  bucket: ActingBucket;
  timer: number;
  /** Set when the user asked for it (feature C): the outcome is learned for this intent. */
  intent?: IntentName;
}

/** The last change AdaptLens made on this tab and its explanation (shown in the popup, M6). */
export interface EngineChange {
  id: InterventionId;
  text: string;
}

export interface EngineHooks {
  /** Called after AdaptLens changed the page (badge, SPA observer). */
  afterChange: () => void;
  random?: Random;
  /** The nearest unread hard section just ahead (hard-parts map), if any. */
  hardAhead?: () => { score: number; why: string } | null;
}

let hooks: EngineHooks | null = null;
let model: StoredUserModel | null = null;
let level: AutomationLevel = 'suggest';
let pageHref = '';
let pageLoadedAt = 0;
let lastActionAt = Number.NEGATIVE_INFINITY;
let lastWasRejected = false;
let actionsThisPage = 0;
let pending: Pending | null = null;
let lastDecision: Decision | null = null;
let lastChange: EngineChange | null = null;
let unsubscribeModel: (() => void) | null = null;

export async function startEngine(engineHooks: EngineHooks, automationLevel: AutomationLevel): Promise<void> {
  hooks = engineHooks;
  level = automationLevel;
  model = await getUserModel();
  unsubscribeModel = onUserModelChanged((next) => {
    model = next;
  });
  newPage();
}

export function stopEngine(): void {
  hooks = null;
  unsubscribeModel?.();
  unsubscribeModel = null;
  if (pending) window.clearTimeout(pending.timer);
  pending = null;
  hideSuggestion();
  hideToast();
}

export function setAutomationLevel(next: AutomationLevel): void {
  level = next;
  // Lowering the cap takes back an open offer straight away.
  if (next === 'manual') hideSuggestion();
}

/**
 * "Restore this page": close the suggestion and the toast, forget the change
 * waiting to be judged (a panic button is not an "undo" the bandit should
 * learn from), and hold back for the usual cooldown before acting again.
 */
export function engineStandDown(): void {
  hideSuggestion();
  hideToast();
  if (pending) window.clearTimeout(pending.timer);
  pending = null;
  lastChange = null;
  lastActionAt = Date.now();
}

/** Suggestions were switched off (Developer section): take back what is showing. */
export function noteSuggestionsOff(): void {
  hideSuggestion();
  hideToast();
}

/** Adaptations switched off by a feature flag: never offered (treated like "already on"). */
function flaggedOffIds(): InterventionId[] {
  const off = flagsOff();
  return INTERVENTION_IDS.filter((id) => off.includes(id));
}

export function lastEngineDecision(): Decision | null {
  return lastDecision;
}

/** The last change AdaptLens made here, while it is still on. */
export function lastEngineChange(): EngineChange | null {
  if (lastChange && !interventions[lastChange.id].isActive()) lastChange = null;
  return lastChange;
}

/**
 * The user switched an adaptation off elsewhere (popup). If AdaptLens had just
 * applied it, that is an Undo: learned now rather than when the minute is up.
 */
export function noteSwitchedOff(id: InterventionId): void {
  if (pending?.id === id) settlePending('undone');
  if (lastChange?.id === id) lastChange = null;
}

/** Adds one line to "What AdaptLens did and why" (hostname only, never the full address). */
function log(kind: ActivityKind, id: InterventionId, reason = ''): void {
  addActivity({ at: new Date().toISOString(), site: location.hostname, kind, id, reason }).catch((error: unknown) =>
    reportError('could not save the activity log', error),
  );
}

function newPage(): void {
  pageHref = location.href;
  pageLoadedAt = Date.now();
  actionsThisPage = 0;
}

function mediaPlaying(): boolean {
  return [...document.querySelectorAll<HTMLMediaElement>('video, audio')].some((media) => !media.paused && !media.ended);
}

function ownUiShowing(): boolean {
  return isSuggestionShown() || isToastShown() || getShadowHost('label-prompt') !== null || getShadowHost('reader-view') !== null;
}

/** Options AdaptLens uses when it applies something itself: the user's last choice, else a sensible default. */
export function optionsFor<K extends InterventionId>(
  id: K,
  stored: StoredUserModel,
): InterventionOptions[K] {
  const learned = stored.options[id];
  if (learned) {
    // A remembered focus session would end at once (its end time is in the past): no timer for automatic use.
    if (id === 'focus-mode') return { ...learned, sessionMinutes: 0, sessionEndsAt: 0 } as InterventionOptions[K];
    return learned;
  }
  if (id === 'reading-profile') return defaultProfileFor(stored.traits) as InterventionOptions[K];
  return DEFAULT_OPTIONS[id];
}

/**
 * Saves one learning signal for the bandit: for the struggle context, or, for
 * a typed request, for that intent (what this reader means by "too cluttered").
 */
function learn(id: InterventionId, category: SiteCategory, bucket: ActingBucket, outcome: 'kept' | 'undone', block = false, intent?: IntentName): void {
  updateUserModel((current) => {
    const next = intent ? recordIntentOutcome(current, intent, id, outcome) : recordOutcome(current, category, bucket, id, outcome);
    return block ? blockAdaptation(next, category, id) : next;
  }).catch((error: unknown) => reportError('could not save what was learned', error));
}

function settlePending(outcome: 'kept' | 'undone' | 'by-timer'): void {
  if (!pending) return;
  window.clearTimeout(pending.timer);
  const { id, category, bucket, intent } = pending;
  pending = null;
  // By the timer: kept if it is still on (the user may have switched it off in the popup).
  const result = outcome === 'by-timer' ? (interventions[id].isActive() ? 'kept' : 'undone') : outcome;
  learn(id, category, bucket, result, false, intent);
  log(result, id);
}

function blockLabel(category: SiteCategory, kind: 'suggest' | 'apply'): string {
  return kind === 'suggest' ? `Don't suggest this on ${CATEGORY_NAMES[category]}` : `Don't do this on ${CATEGORY_NAMES[category]}`;
}

/** Applies on this tab, shows the explanation toast and starts the keep timer. */
function applyAndExplain(
  choice: ArmChoice,
  category: SiteCategory,
  bucket: ActingBucket,
  text: string,
  kind: 'applied' | 'accepted' | 'requested',
  reason: string,
  intent?: IntentName,
): boolean {
  if (!model) return false;
  const result = applyLocally(choice.id, optionsFor(choice.id, model));
  if (!result.ok) {
    hooks?.afterChange();
    learn(choice.id, category, bucket, 'undone', false, intent); // it cannot work on this page
    return false;
  }
  settlePending('by-timer');
  lastChange = { id: choice.id, text };
  log(kind, choice.id, reason);
  hooks?.afterChange();
  pending = { id: choice.id, category, bucket, intent, timer: window.setTimeout(() => settlePending('by-timer'), KEEP_AFTER_MS) };
  showToast(
    { text, blockLabel: blockLabel(category, 'apply') },
    {
      onUndo: guarded('undo from the explanation', () => {
        toggleIntervention(choice.id, false);
        lastChange = null;
        hooks?.afterChange();
        lastWasRejected = true;
        settlePending('undone');
      }, () => takeBack(choice.id)),
      onBlock: guarded('"Don\'t do this again"', () => {
        toggleIntervention(choice.id, false);
        lastChange = null;
        hooks?.afterChange();
        lastWasRejected = true;
        if (pending) window.clearTimeout(pending.timer);
        pending = null;
        learn(choice.id, category, bucket, 'undone', true, intent);
        log('blocked', choice.id);
      }, () => takeBack(choice.id)),
    },
  );
  return true;
}

/** If applying or undoing failed half-way: the adaptation is taken off this page and its toast closed. */
function takeBack(id: InterventionId): void {
  toggleIntervention(id, false);
  hideToast();
  if (lastChange?.id === id) lastChange = null;
  hooks?.afterChange();
}

export type RequestResult =
  | { ok: true; id: InterventionId }
  | { ok: false; reason: string };

/**
 * A typed request for an adaptation (feature C), e.g. "this is too
 * cluttered". Same loop as a prediction: the bandit picks among the
 * adaptations that answer this intent (learned per intent), the controller
 * decides (a request is applied: the user asked), and the toast explains and
 * offers Undo, which the bandit learns from.
 */
export function onEngineRequest(
  intent: IntentName,
  said: string,
  context: { category: SiteCategory; struggle: StruggleState },
  only?: InterventionId,
  random: Random = Math.random,
): RequestResult {
  if (!hooks || !model) return { ok: false, reason: 'AdaptLens is not running on this page.' };
  const choice = chooseForIntent(model, { intent, category: context.category, active: [...activeIds(), ...flaggedOffIds()], only }, hooks.random ?? random);
  const decision = decide({
    level,
    paused: false, // a paused site never runs the engine
    struggle: context.struggle,
    pageDifficulty: null,
    choice,
    choiceChangesText: choice ? interventions[choice.id].changesText : false,
    interruption: {
      typing: false,
      ownUiShowing: false,
      mediaPlaying: false,
      msSincePageLoad: Date.now() - pageLoadedAt,
      msSinceLastAction: Date.now() - lastActionAt,
      lastWasRejected,
      actionsThisPage,
    },
    request: true,
  });
  lastDecision = decision;
  if (decision.kind !== 'apply') return { ok: false, reason: 'That is already on here.' };
  const picked = decision.choice;
  const bucket: ActingBucket = context.struggle.bucket === 'struggling' ? 'struggling' : 'maybe';
  // A request is not an interruption: it doesn't start the cooldown or count toward the page limit.
  let applied = false;
  guarded('typed request', () => {
    applied = applyAndExplain(picked, context.category, bucket, requestedText(picked.id, said), 'requested', `you asked: "${said.slice(0, 80)}"`, intent);
  }, () => takeBack(picked.id))();
  return applied ? { ok: true, id: picked.id } : { ok: false, reason: "That doesn't work on this page." };
}

/** Undoes the last change AdaptLens made on this tab, as the toast's Undo would ("undo" typed). */
export function undoLastChange(): InterventionId | null {
  const change = lastEngineChange();
  if (!change) return null;
  toggleIntervention(change.id, false);
  lastChange = null;
  hideToast();
  hooks?.afterChange();
  lastWasRejected = true;
  if (pending?.id === change.id) settlePending('undone');
  return change.id;
}

/** Runs the loop once for a new prediction (every 5 s, and once on load). */
export function onEnginePrediction(prediction: Prediction, vector: FeatureVector | null, random: Random = Math.random): Decision | null {
  if (!hooks || !model) return null;
  if (!flagOn('suggestions')) return null;
  if (location.href !== pageHref) newPage();

  const category = prediction.category.category;
  const bucket: ActingBucket = prediction.struggle.bucket === 'struggling' ? 'struggling' : 'maybe';
  const choice = chooseArm(model, { category, bucket, active: [...activeIds(), ...flaggedOffIds()] }, hooks.random ?? random);
  const now = Date.now();
  const ahead = hooks.hardAhead?.() ?? null;
  const decision = decide({
    level,
    paused: false, // a paused site never runs the engine
    struggle: prediction.struggle,
    pageDifficulty: prediction.pageDifficulty,
    choice,
    choiceChangesText: choice ? interventions[choice.id].changesText : false,
    interruption: {
      typing: isEditable(document.activeElement),
      ownUiShowing: ownUiShowing(),
      mediaPlaying: mediaPlaying(),
      msSincePageLoad: now - pageLoadedAt,
      msSinceLastAction: now - lastActionAt,
      lastWasRejected,
      actionsThisPage,
    },
    hardAhead: ahead,
  });
  lastDecision = decision;
  if (decision.kind === 'wait') return decision;

  lastActionAt = now;
  lastWasRejected = false;
  actionsThisPage += 1;
  const { basedOnPage } = decision;
  const because =
    decision.basis === 'ahead' && ahead
      ? aheadText(ahead.why)
      : becauseText(vector && !basedOnPage ? topContributors(shippedClassifier(), vector.raw) : [], basedOnPage);
  const picked = decision.choice;

  if (decision.kind === 'apply') {
    // Not started by the reader, so a failure is only logged (no notice), and the page is put back.
    guarded('automatic change', applyAndExplain, () => takeBack(picked.id), { quiet: true })(
      picked, category, bucket, appliedText(picked.id, because), 'applied', because,
    );
    return decision;
  }

  log('suggested', picked.id, because);
  showSuggestion(
    { text: suggestionText(picked.id), because: because.charAt(0).toUpperCase() + because.slice(1), blockLabel: blockLabel(category, 'suggest') },
    {
      // Accepting is a good sign, but the real test is whether it stays on.
      onAccept: guarded(
        'turning on a suggestion',
        () => applyAndExplain(picked, category, bucket, acceptedText(picked.id), 'accepted', because),
        () => takeBack(picked.id),
      ),
      onDismiss: () => {
        lastWasRejected = true;
        learn(picked.id, category, bucket, 'undone');
        log('dismissed', picked.id);
      },
      onBlock: () => {
        lastWasRejected = true;
        learn(picked.id, category, bucket, 'undone', true);
        log('blocked', picked.id);
      },
      // Ignored: no answer is not a "no"; nothing is learned.
      onIgnore: () => undefined,
    },
  );
  return decision;
}
