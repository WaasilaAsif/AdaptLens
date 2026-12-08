// Content script entry. Wires sensing → prediction (M4) → interventions. The
// adaptation engine that acts on predictions arrives in M5. It runs on every page from install, but stays inert
// until the user has given consent in onboarding, so nothing happens before that.
import { isTabMessage, sendToBackground, type TabMessage, type TabResponseFor } from '../shared/messages';
import {
  getAdaptations,
  getSettings,
  onAdaptationsChanged,
  onSettingsChanged,
  setAdaptation,
} from '../shared/storage';
import { isPerTab, type InterventionId, type Settings } from '../shared/types';
import { onInterventionsChanged } from './interventions/contract';
import { startObserver, stopObserver } from './interventions/observer';
import {
  activeIds,
  getInterventionState,
  refreshActive,
  syncWithSaved,
  toggleIntervention,
} from './interventions/registry';
import { computeVectorNow, invalidatePageAnalysis, onFeatureVector, startSensing } from './sensing/features';
import { hideDebugPanel, isDebugPanelShown, showDebugPanel, updateDebugPanel } from './ui/debug-panel';
import { startLabelling, stopLabelling } from './ui/label-prompt';
import { currentPrediction, onVector, predictPageOnLoad, startPrediction } from './prediction';

let started = false;

function handleTabMessage(message: TabMessage): TabResponseFor[TabMessage['type']] {
  switch (message.type) {
    case 'PING_CONTENT':
      return { ok: true };
    case 'GET_INTERVENTIONS':
      return getInterventionState();
    case 'TOGGLE_INTERVENTION': {
      const result = toggleIntervention(message.id, message.on, message.options);
      afterInterventionsChanged();
      return { ...getInterventionState(), ok: result.ok, reason: result.ok ? undefined : result.reason };
    }
  }
}

/**
 * Called when an intervention switched itself off on this page (focus timer ran
 * out, Stop button, reader view closed). Shared ones are removed from the saved
 * adaptations so every other tab switches them off too.
 */
function onEndedHere(endedId?: InterventionId): void {
  if (endedId !== undefined && !isPerTab(endedId)) {
    setAdaptation(endedId, null).catch((error: unknown) =>
      console.error('AdaptLens: could not save that an adaptation ended', error),
    );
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
  sendToBackground({ type: 'SET_BADGE', count }).catch(() => {
    // The service worker may be restarting; the badge catches up on the next change.
  });
}

/** Research tools from the popup: the debug panel and labelling mode (both off by default). */
function applyResearchSettings(settings: Settings): void {
  if (settings.debugPanel && !isDebugPanelShown()) {
    showDebugPanel();
    // Fill it straight away instead of after 5 s (without counting an extra vector).
    updateDebugPanel(computeVectorNow(), currentPrediction());
  } else if (!settings.debugPanel) {
    hideDebugPanel();
  }
  if (settings.labellingMode) startLabelling(settings.labellingIntervalSec);
  else stopLabelling();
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

  // Adaptations switched on in the popup apply to every tab, including ones
  // opened later, so the user does not have to switch them on again per tab.
  syncWithSaved(await getAdaptations());
  afterInterventionsChanged();
  onAdaptationsChanged((saved) => {
    syncWithSaved(saved);
    afterInterventionsChanged();
  });

  // Sensing only keeps numbers in memory for the last minute; nothing is stored
  // unless the user answers a labelling question.
  await startPrediction();
  startSensing();
  // Page difficulty is predicted as soon as the page is measured, before reading starts.
  predictPageOnLoad(computeVectorNow());
  onFeatureVector((vector) => updateDebugPanel(vector, onVector(vector)));
  applyResearchSettings(await getSettings());
  onSettingsChanged(applyResearchSettings);

  console.info('AdaptLens active');
}

async function main(): Promise<void> {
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

main().catch((error: unknown) => console.error('AdaptLens: content script failed to start', error));
