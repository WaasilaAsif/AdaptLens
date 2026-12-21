// Content script entry. Wires sensing (M3) → prediction (M4) → adaptation
// engine (M5) → interventions (M2). It runs on every page from install, but
// stays inert until the user has given consent in onboarding, and does nothing
// at all on sites the user paused.
import { isTabMessage, sendToBackground, type TabMessage, type TabResponseFor } from '../shared/messages';
import {
  clearAdaptations,
  getAdaptations,
  getFlags,
  getSettings,
  onAdaptationsChanged,
  onFlagsChanged,
  onSettingsChanged,
  setAdaptation,
} from '../shared/storage';
import { flagOn, setCurrentFlags, type FeatureFlags } from '../shared/flags';
import { INTERVENTION_IDS, isPerTab, type InterventionId, type InterventionState, type Settings } from '../shared/types';
import { INITIAL_STATE } from '../intelligence/user-model';
import { refreshHostTheme } from './interventions/dom';
import { setPageTheme } from './ui/theme';
import { onInterventionsChanged } from './interventions/contract';
import { startObserver, stopObserver } from './interventions/observer';
import {
  activeIds,
  getInterventionState,
  refreshActive,
  syncWithSaved,
  toggleIntervention,
  undoAll,
} from './interventions/registry';
import { computeVectorNow, invalidatePageAnalysis, onFeatureVector, startSensing, stopSensing } from './sensing/features';
import { reportBadge } from './ui/badge';
import { CALM_FAILURE, extensionAlive, failSafe, failureHooks, guarded, isAdaptableDocument, reportError, safely } from './guard';
import { hideNotice, showNotice } from './ui/notice';
import { cancelFlagging } from '../features/annotations/flagger';
import {
  engineStandDown,
  lastEngineChange,
  noteSwitchedOff,
  noteSuggestionsOff,
  lastEngineDecision,
  onEnginePrediction,
  onEngineRequest,
  setAutomationLevel,
  startEngine,
  stopEngine,
  undoLastChange,
} from './engine';
import { hideDebugPanel, isDebugPanelShown, showDebugPanel, updateDebugHardParts, updateDebugPanel } from './ui/debug-panel';
import { startLabelling, stopLabelling } from './ui/label-prompt';
import { currentPrediction, onVector, predictPageOnLoad, startPrediction } from './prediction';
import { isReading, startReadAloud, stopReadAloud, stopReading } from '../features/read-aloud';
import {
  applyHardPartsFlag,
  goToHardPart,
  hardPartAhead,
  hardSections,
  hideHardPartsUntilReload,
  onHardPartsChanged,
  remeasureSoon,
  startHardParts,
  stopHardParts,
  type HardPartsOptions,
} from '../features/hard-parts';
import { applyExplainFlag, closeExplain, explainSelection, startExplain, stopExplain } from '../features/explain';
import { applyCommandsFlag, closeCommandBox, openCommandBox, startCommands, stopCommands } from '../features/commands';
import type { RunResult } from '../features/commands/box';
import type { Intent } from '../intelligence/intents';
import { readElement, readRange, selectedRange } from '../features/read-aloud';
import { ADAPTATION_NAMES } from '../intelligence/explain';
import { applyStudyFlag, checkStudyFocus, closeStudyCards, openStudy, startStudyFeature, stopStudyFeature } from '../features/study';
import { annotationCounts, applyAnnotationFlags, clearAnnotationsFromPage, flagProblem, setSelectionToolbar, startAnnotations, stopAnnotations } from '../features/annotations';

let started = false;
/** Running = consented and not paused here. */
let running = false;
let paused = false;
let predictionStarted = false;
/** The latest settings, so a flag change can re-apply the research tools. */
let lastSettings: Settings | null = null;

/** The hard-parts map reads the page-difficulty guess whenever it scores the page. */
const HARD_PARTS: HardPartsOptions = { pageDifficulty: () => currentPrediction()?.pageDifficulty ?? null };

/** Kind of site and struggle level now, for the Explain card's default depth. */
function explainSituation() {
  const prediction = currentPrediction();
  return { category: prediction?.category.category ?? 'other', bucket: prediction?.struggle.bucket ?? 'ok' } as const;
}

/**
 * A request from the command box (feature C), typed or picked. Adaptations go
 * through the engine and the controller like any other change (with an Undo
 * toast the bandit learns from); the other actions call the feature directly.
 */
async function runIntent(intent: Intent, said: string): Promise<RunResult> {
  if (!running) return { ok: false, message: 'AdaptLens is not running on this page.' };
  // "turn off focus mode", or the name of an adaptation that is already on (a toggle).
  if (intent.params?.off) {
    const named = intent.params.adaptation as InterventionId | undefined;
    if (named !== undefined) return switchOffHere(named);
    if (intent.action === 'read-aloud') {
      if (!isReading()) return { ok: false, message: 'Nothing is being read aloud.' };
      stopReading();
      return { ok: true };
    }
  }
  switch (intent.action) {
    case 'declutter':
    case 'focus':
    case 'bigger-text':
    case 'more-contrast':
    case 'easier-reading':
    case 'too-bright': {
      const prediction = currentPrediction();
      const struggle = prediction?.struggle ?? INITIAL_STATE;
      const only = intent.params?.adaptation as InterventionId | undefined;
      const result = onEngineRequest(intent.action, said, { category: prediction?.category.category ?? 'other', struggle }, only);
      if (result.ok) return { ok: true };
      if (result.reason === 'That is already on here.') {
        const name = only ? ADAPTATION_NAMES[only] : 'What you asked for';
        return { ok: false, message: `${name.charAt(0).toUpperCase()}${name.slice(1)} is already on here.` };
      }
      return { ok: false, message: result.reason };
    }
    case 'read-aloud': {
      if (!flagOn('read-aloud')) return { ok: false, message: 'Read aloud is switched off.' };
      const range = selectedRange();
      if (range) return { ok: await readRange(range) };
      // Nothing selected: read the article (or the page's main text).
      const main = document.querySelector('article, main, [role="main"]') ?? document.body;
      return { ok: await readElement(main) };
    }
    case 'explain': {
      if (selectedRange() === null) return { ok: false, message: 'Select a word or a passage first, then ask again.' };
      return { ok: (await explainSelection()) === true };
    }
    case 'undo': {
      const id = undoLastChange();
      if (id === null) return { ok: false, message: 'Nothing to undo: AdaptLens has not changed this page.' };
      afterInterventionsChanged();
      showNotice(`Undid ${ADAPTATION_NAMES[id]}.`);
      return { ok: true };
    }
    case 'restore':
      restorePage();
      showNotice('Page restored. Every adaptation is off.');
      return { ok: true };
    case 'study':
      if (!flagOn('study')) return { ok: false, message: 'Study sessions are switched off.' };
      // The box closes first, then the to-do list takes the focus.
      window.setTimeout(() => void openStudy().then((result) => !result.ok && showNotice(result.reason ?? CALM_FAILURE)), 0);
      return { ok: true };
  }
}

/**
 * Switches one adaptation off from the command box, the same as its popup
 * switch: off on this tab, off in every tab if it is shared, and learned as an
 * Undo when AdaptLens had just applied it.
 */
function switchOffHere(id: InterventionId): RunResult {
  const name = ADAPTATION_NAMES[id].charAt(0).toUpperCase() + ADAPTATION_NAMES[id].slice(1);
  if (!activeIds().includes(id)) return { ok: false, message: `${name} isn't on here.` };
  const result = toggleIntervention(id, false);
  noteSwitchedOff(id);
  if (!isPerTab(id) && !paused) {
    setAdaptation(id, null).catch((error: unknown) => reportError('could not save that an adaptation was switched off', error));
  }
  afterInterventionsChanged();
  if (!result.ok) return { ok: false, message: result.reason };
  showNotice(`${name} is off.`);
  return { ok: true };
}

const STUDY = { running: () => running };

/** Keeps the feature panel's "Hard parts" list in step with the marks. */
function listHardParts(): void {
  updateDebugHardParts(hardSections().map(({ why, read }) => ({ why, read })), goToHardPart);
}

function isPausedHere(settings: Settings): boolean {
  return settings.pausedSites.includes(location.hostname);
}

/** What the popup is told about this tab. */
function pageState(): InterventionState {
  return { ...getInterventionState(paused), lastChange: lastEngineChange(), annotations: annotationCounts() };
}

function handleTabMessage(message: TabMessage): TabResponseFor[TabMessage['type']] {
  switch (message.type) {
    case 'PING_CONTENT':
      return { ok: true };
    case 'GET_INTERVENTIONS':
      return pageState();
    case 'START_FLAGGING':
      return { ok: flagProblem() };
    case 'RESTORE_PAGE':
      restorePage();
      return { ...pageState(), ok: true };
    case 'EXPLAIN_SELECTION':
      if (running) void explainSelection();
      return { ok: running };
    case 'OPEN_COMMAND_BOX':
      if (running) void openCommandBox();
      return { ok: running };
    case 'OPEN_STUDY':
      return { ok: false, reason: 'not handled here' }; // answered asynchronously in the listener
    case 'TOGGLE_INTERVENTION': {
      if (!running) {
        const reason = paused ? 'AdaptLens is paused on this site.' : 'AdaptLens is switched off. Set it up again from the toolbar.';
        return { ...pageState(), ok: false, reason };
      }
      const result = toggleIntervention(message.id, message.on, message.options);
      if (!message.on) noteSwitchedOff(message.id);
      afterInterventionsChanged();
      return { ...pageState(), ok: result.ok, reason: result.ok ? undefined : result.reason };
    }
  }
}

/**
 * Answers the popup inside a guard: if handling the request throws, what it
 * started is taken back and the popup gets a calm "couldn't" reply instead of
 * no reply at all. The popup shows the line itself, so no notice on the page.
 */
function answer(message: TabMessage): TabResponseFor[TabMessage['type']] {
  const restore = () => {
    if (message.type === 'TOGGLE_INTERVENTION') toggleIntervention(message.id, false);
    if (message.type === 'START_FLAGGING') cancelFlagging();
    afterInterventionsChanged();
  };
  const reply = guarded(`popup request ${message.type}`, handleTabMessage, restore, { quiet: true })(message);
  if (reply !== undefined) return reply;
  switch (message.type) {
    case 'TOGGLE_INTERVENTION':
      return { ...pageState(), ok: false, reason: CALM_FAILURE };
    case 'START_FLAGGING':
      return { ok: false };
    case 'RESTORE_PAGE':
      return { ...pageState(), ok: false };
    case 'EXPLAIN_SELECTION':
    case 'OPEN_COMMAND_BOX':
      return { ok: false };
    case 'OPEN_STUDY':
      return { ok: false, reason: CALM_FAILURE };
    case 'PING_CONTENT':
      return { ok: true };
    case 'GET_INTERVENTIONS':
      return pageState();
  }
}

/**
 * The panic button ("Restore this page", popup or Alt+Shift+Z). Puts the page
 * back the way the site made it, all at once: speech stops, every AdaptLens
 * card closes, highlights are no longer drawn here, and every adaptation is
 * switched off. Each step runs on its own (`safely`), so one failure cannot
 * stop the rest. Shared adaptations are removed from the saved ones too, so
 * the popup shows them Off (other tabs follow, as when switching off in the
 * popup). Saved data (highlights, what was learned) is kept, and nothing is
 * learned from the panic itself.
 */
function restorePage(): void {
  safely('restore: stop reading aloud', stopReading);
  safely('restore: close suggestion and toast', engineStandDown);
  safely('restore: close notes, toolbar and flag picker', clearAnnotationsFromPage);
  safely('restore: close the Explain card', closeExplain);
  safely('restore: close the command box', closeCommandBox);
  safely('restore: close the study cards', closeStudyCards);
  safely('restore: close the feature panel', hideDebugPanel);
  safely('restore: close the labelling question', () => {
    stopLabelling();
    // Labelling stays switched on in settings; only the question on screen goes.
    if (running && lastSettings?.labellingMode && flagOn('labelling')) startLabelling(lastSettings.labellingIntervalSec);
  });
  safely('restore: close the notice', hideNotice);
  safely('restore: hide the hard-parts map', hideHardPartsUntilReload);
  undoAll();
  afterInterventionsChanged();
  if (running) clearAdaptations().catch((error: unknown) => reportError('could not switch the saved adaptations off', error));
}

/** Alt+Shift+Z anywhere on the page: the panic button (no clash with Alt+Shift+A/H/R or Chrome's I/T). */
function onPanicKey(event: KeyboardEvent): void {
  if (!event.altKey || !event.shiftKey || event.ctrlKey || event.metaKey || event.code !== 'KeyZ') return;
  event.preventDefault();
  event.stopPropagation();
  restorePage();
}

/**
 * Called when an intervention switched itself off on this page (focus timer ran
 * out, Stop button, reader view closed). Shared ones are removed from the saved
 * adaptations so every other tab switches them off too.
 */
function onEndedHere(endedId?: InterventionId): void {
  if (endedId !== undefined && !isPerTab(endedId) && !paused) {
    setAdaptation(endedId, null).catch((error: unknown) => reportError('could not save that an adaptation ended', error));
  }
  afterInterventionsChanged();
}

/** Keeps the badge count and the SPA observer in step with what is active. */
function afterInterventionsChanged(): void {
  // Migraine-friendly mode turns AdaptLens's own surfaces dark.
  refreshHostTheme();
  // Adaptations change the layout (font size, hidden sidebars), so re-measure the page.
  invalidatePageAnalysis();
  // Adaptations move paragraphs: the hard-parts marks follow once the layout settles.
  remeasureSoon();
  const count = activeIds().length;
  // The observer only runs while something is applied, so idle pages pay nothing.
  if (count > 0) startObserver(refreshActive);
  else stopObserver();
  reportBadge({ count, byAdaptLens: getInterventionState().local.length, paused });
  // A study session ends with focus mode (feature E).
  safely('study session follows focus mode', checkStudyFocus);
}

/** Research tools from the popup: the debug panel and labelling mode (both off by default). */
function applyResearchSettings(settings: Settings): void {
  const panel = settings.debugPanel && flagOn('feature-panel');
  if (panel && !isDebugPanelShown()) {
    showDebugPanel();
    // Fill it straight away instead of after 5 s (without counting an extra vector).
    updateDebugPanel(computeVectorNow(), currentPrediction(), lastEngineDecision());
    listHardParts();
  } else if (!panel) {
    hideDebugPanel();
  }
  if (settings.labellingMode && flagOn('labelling')) startLabelling(settings.labellingIntervalSec);
  else stopLabelling();
}

/** Starts everything on this page: saved adaptations, sensing, prediction, the engine. */
async function activate(settings: Settings): Promise<void> {
  if (running) return;
  running = true;
  // Read aloud only answers the user's own Alt+Shift+R or button press; it watches nothing.
  if (flagOn('read-aloud')) startReadAloud();
  // Adaptations switched on in the popup apply to every tab, including ones
  // opened later, so the user does not have to switch them on again per tab.
  syncWithSaved(await getAdaptations());
  afterInterventionsChanged();

  // Sensing only keeps numbers in memory for the last minute; nothing is stored
  // unless the user answers a labelling question.
  if (!predictionStarted) {
    predictionStarted = true;
    await startPrediction();
  }
  startSensing();
  // Page difficulty is predicted as soon as the page is measured, before reading starts.
  predictPageOnLoad(computeVectorNow());
  await startEngine({ afterChange: afterInterventionsChanged, hardAhead: hardPartAhead }, settings.automationLevel);
  // After the page-difficulty guess, which the scoring uses. Scoring waits for idle time.
  startHardParts(HARD_PARTS);
  applyResearchSettings(settings);
  await startAnnotations({ toolbar: settings.selectionToolbar, onCounts: () => {} });
  startExplain({ situation: explainSituation });
  startCommands({ run: runIntent, isOn: (id) => activeIds().includes(id as InterventionId) });
  startStudyFeature(STUDY);
}

/** "Pause on this site": undo everything and stop watching. Nothing runs until unpaused. */
function deactivate(): void {
  if (!running) return;
  running = false;
  // Each step on its own: one failing part must not stop the rest from being undone.
  safely('stopping read aloud', stopReadAloud);
  safely('stopping the engine', stopEngine);
  safely('stopping sensing', stopSensing);
  safely('stopping labelling', stopLabelling);
  safely('closing the feature panel', hideDebugPanel);
  safely('stopping annotations', stopAnnotations);
  safely('stopping the hard-parts map', stopHardParts);
  safely('stopping Explain', stopExplain);
  safely('stopping the command box', stopCommands);
  safely('stopping study sessions', stopStudyFeature);
  undoAll();
  afterInterventionsChanged();
}

/** Starting failed half-way (an error in one part): undo everything rather than leave a half-adapted page. */
const activateSafely = guarded('starting AdaptLens on this page', activate, deactivate, { quiet: true });

/**
 * Runs AdaptLens here only while the user has consented and has not paused this
 * site. "Delete everything" on the dashboard removes consent, so every tab
 * undoes its changes at once.
 */
/** Returns the start-up promise when this call starts AdaptLens on the page (awaited once, in start()). */
function onSettings(settings: Settings): Promise<unknown> | void {
  lastSettings = settings;
  setPageTheme(settings.theme, settings.colourMode);
  paused = isPausedHere(settings);
  const shouldRun = settings.consented && !paused;
  if (shouldRun && !running) {
    return activateSafely(settings);
  }
  if (!shouldRun) {
    if (running) deactivate();
    else afterInterventionsChanged(); // keeps the badge right (e.g. "paused")
    return;
  }
  setAutomationLevel(settings.automationLevel);
  applyResearchSettings(settings);
  setSelectionToolbar(settings.selectionToolbar);
}

/**
 * A feature flag changed (dashboard, Developer section). Features switched off
 * are stopped and their traces removed at once; ones switched back on start
 * again. Nothing happens while AdaptLens is not running on this page.
 */
function applyFlags(flags: FeatureFlags): void {
  setCurrentFlags(flags);
  if (!running) return;
  for (const id of INTERVENTION_IDS) {
    if (!flagOn(id) && getInterventionState().active.includes(id)) toggleIntervention(id, false);
  }
  if (flagOn('read-aloud')) startReadAloud();
  else stopReadAloud();
  if (!flagOn('suggestions')) noteSuggestionsOff();
  applyAnnotationFlags();
  applyHardPartsFlag(HARD_PARTS, running);
  applyExplainFlag();
  applyCommandsFlag();
  if (running) applyStudyFlag(STUDY);
  if (lastSettings) applyResearchSettings(lastSettings);
  // A switched-on adaptation that is saved for all tabs comes back.
  void getAdaptations().then((saved) => {
    if (!running) return;
    syncWithSaved(saved);
    afterInterventionsChanged();
  });
  afterInterventionsChanged();
}

async function start(): Promise<void> {
  if (started) return;
  started = true;
  // A failed action shows one calm line on the page (guard.ts).
  failureHooks.tell = showNotice;
  // The panic shortcut listens from the start, before anything else can go wrong.
  document.addEventListener('keydown', guarded('restore shortcut', onPanicKey, undoAll), true);
  // Flags first: nothing may start before it is known to be switched on.
  setCurrentFlags(await getFlags());
  onFlagsChanged(applyFlags);

  chrome.runtime.onMessage.addListener((message: unknown, _sender, sendResponse) => {
    if (!isTabMessage(message)) return false;
    if (message.type === 'OPEN_STUDY') {
      if (!running) {
        sendResponse({ ok: false, reason: paused ? 'AdaptLens is paused on this site.' : 'AdaptLens is not running on this page.' });
        return false;
      }
      openStudy()
        .then(sendResponse)
        .catch((error: unknown) => {
          reportError('could not start the study session', error);
          sendResponse({ ok: false, reason: CALM_FAILURE });
        });
      return true; // answered asynchronously
    }
    sendResponse(answer(message));
    return false;
  });
  // Interventions that end themselves (reader view Close, focus timer) report here.
  onInterventionsChanged(onEndedHere);
  onHardPartsChanged(listHardParts);

  // Sent first: the service worker clears the badge on CONTENT_READY, and the
  // sync below sets the right count afterwards.
  await sendToBackground({ type: 'CONTENT_READY', url: location.href });

  onAdaptationsChanged((saved) => {
    if (!running) return;
    syncWithSaved(saved);
    afterInterventionsChanged();
  });
  onFeatureVector(
    failSafe(
      'reading measurement',
      (vector) => {
        // Checked every 5 s: an updated or removed AdaptLens leaves this script orphaned.
        if (!extensionAlive()) return shutDownOrphaned();
        const prediction = onVector(vector);
        if (prediction) onEnginePrediction(prediction, vector);
        updateDebugPanel(vector, prediction, lastEngineDecision());
      },
      (error) => {
        // Adaptations keep working; only measuring and suggesting stop on this page.
        reportError('stopped measuring on this page after repeated errors', error);
        stopEngine();
        stopSensing();
      },
    ),
  );

  const settings = await getSettings();
  const starting = onSettings(settings);
  onSettingsChanged(onSettings);
  // "Active" only once everything is listening (toolbar, shortcuts, engine): a
  // selection made right after this line is answered. Tests wait for this line.
  await starting;

  console.info(paused ? 'AdaptLens paused on this site' : 'AdaptLens active');
}

/**
 * AdaptLens was updated, reloaded or removed while this page was open. This
 * copy can no longer reach storage or the toolbar, so it restores the page and
 * stops. Reloading the page starts the new version.
 */
function shutDownOrphaned(): void {
  running = false;
  safely('stopping read aloud', stopReadAloud);
  safely('stopping the engine', stopEngine);
  safely('stopping sensing', stopSensing);
  safely('stopping labelling', stopLabelling);
  safely('closing the feature panel', hideDebugPanel);
  safely('stopping annotations', stopAnnotations);
  safely('stopping the hard-parts map', stopHardParts);
  safely('stopping Explain', stopExplain);
  safely('stopping the command box', stopCommands);
  safely('stopping study sessions', stopStudyFeature);
  undoAll();
  safely('stopping the page observer', stopObserver);
  console.info('AdaptLens was updated or removed: this page has been restored. Reload it to use AdaptLens again.');
}

async function main(): Promise<void> {
  // SVG and XML files have no text to adapt (and no <body>).
  if (!isAdaptableDocument(document)) return;
  const settings = await getSettings();
  if (settings.consented) {
    await start();
    return;
  }
  // Positive sign of life for tests and debugging: the script loaded and is
  // deliberately waiting (a crash would log an error instead of this line).
  console.info('AdaptLens loaded, waiting for consent');
  // Pages already open during onboarding start as soon as consent is given.
  const unsubscribe = onSettingsChanged((next) => {
    if (!next.consented) return;
    unsubscribe();
    void start();
  });
}

main().catch((error: unknown) => reportError('content script failed to start', error));
