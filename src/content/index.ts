// Content script entry. Wires sensing (M3) → prediction (M4) → adaptation
// engine (M5) → interventions (M2). It runs on every page from install, but
// stays inert until the user has given consent in onboarding, and does nothing
// at all on sites the user paused.
import { isTabMessage, sendToBackground, type TabMessage, type TabResponseFor } from '../shared/messages';
import {
  getAdaptations,
  getSettings,
  onAdaptationsChanged,
  onSettingsChanged,
  setAdaptation,
} from '../shared/storage';
import { isPerTab, type InterventionId, type InterventionState, type Settings } from '../shared/types';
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
import { extensionAlive, failSafe, isAdaptableDocument, reportError } from './guard';
import { lastEngineChange, noteSwitchedOff, lastEngineDecision, onEnginePrediction, setAutomationLevel, startEngine, stopEngine } from './engine';
import { hideDebugPanel, isDebugPanelShown, showDebugPanel, updateDebugPanel } from './ui/debug-panel';
import { startLabelling, stopLabelling } from './ui/label-prompt';
import { currentPrediction, onVector, predictPageOnLoad, startPrediction } from './prediction';
import { startReadAloud, stopReadAloud } from '../features/read-aloud';
import { annotationCounts, flagProblem, setSelectionToolbar, startAnnotations, stopAnnotations } from '../features/annotations';

let started = false;
/** Running = consented and not paused here. */
let running = false;
let paused = false;
let predictionStarted = false;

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
  // Adaptations change the layout (font size, hidden sidebars), so re-measure the page.
  invalidatePageAnalysis();
  const count = activeIds().length;
  // The observer only runs while something is applied, so idle pages pay nothing.
  if (count > 0) startObserver(refreshActive);
  else stopObserver();
  reportBadge({ count, byAdaptLens: getInterventionState().local.length, paused });
}

/** Research tools from the popup: the debug panel and labelling mode (both off by default). */
function applyResearchSettings(settings: Settings): void {
  if (settings.debugPanel && !isDebugPanelShown()) {
    showDebugPanel();
    // Fill it straight away instead of after 5 s (without counting an extra vector).
    updateDebugPanel(computeVectorNow(), currentPrediction(), lastEngineDecision());
  } else if (!settings.debugPanel) {
    hideDebugPanel();
  }
  if (settings.labellingMode) startLabelling(settings.labellingIntervalSec);
  else stopLabelling();
}

/** Starts everything on this page: saved adaptations, sensing, prediction, the engine. */
async function activate(settings: Settings): Promise<void> {
  if (running) return;
  running = true;
  // Read aloud only answers the user's own Alt+Shift+R or button press; it watches nothing.
  startReadAloud();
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
  await startEngine({ afterChange: afterInterventionsChanged }, settings.automationLevel);
  applyResearchSettings(settings);
  await startAnnotations({ toolbar: settings.selectionToolbar, onCounts: () => {} });
}

/** "Pause on this site": undo everything and stop watching. Nothing runs until unpaused. */
function deactivate(): void {
  if (!running) return;
  running = false;
  stopReadAloud();
  stopEngine();
  stopSensing();
  stopLabelling();
  hideDebugPanel();
  stopAnnotations();
  undoAll();
  afterInterventionsChanged();
}

/**
 * Runs AdaptLens here only while the user has consented and has not paused this
 * site. "Delete everything" on the dashboard removes consent, so every tab
 * undoes its changes at once.
 */
function onSettings(settings: Settings): void {
  paused = isPausedHere(settings);
  const shouldRun = settings.consented && !paused;
  if (shouldRun && !running) {
    void activate(settings);
    return;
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

async function start(): Promise<void> {
  if (started) return;
  started = true;

  chrome.runtime.onMessage.addListener((message: unknown, _sender, sendResponse) => {
    if (!isTabMessage(message)) return false;
    sendResponse(handleTabMessage(message));
    return false;
  });
  // Interventions that end themselves (reader view Close, focus timer) report here.
  onInterventionsChanged(onEndedHere);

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
  onSettings(settings);
  onSettingsChanged(onSettings);

  console.info(paused ? 'AdaptLens paused on this site' : 'AdaptLens active');
}

/**
 * AdaptLens was updated, reloaded or removed while this page was open. This
 * copy can no longer reach storage or the toolbar, so it restores the page and
 * stops. Reloading the page starts the new version.
 */
function shutDownOrphaned(): void {
  running = false;
  stopReadAloud();
  stopEngine();
  stopSensing();
  stopLabelling();
  hideDebugPanel();
  stopAnnotations();
  undoAll();
  stopObserver();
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
