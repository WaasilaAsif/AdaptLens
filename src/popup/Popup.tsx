import { useEffect, useState } from 'react';
import {
  DEFAULT_OPTIONS,
  INTERVENTION_LABELS,
  PROFILE_PRESETS,
  type ProfilePresetName,
} from '../shared/defaults';
import { IS_DEV_BUILD } from '../shared/env';
import { sendToBackground, sendToTab } from '../shared/messages';
import { pageAccess } from '../shared/page-access';
import {
  getAdaptations,
  getLabels,
  getSettings,
  onAdaptationsChanged,
  onLabelsChanged,
  onSettingsChanged,
  setAdaptation,
  updateSettings,
  updateUserModel,
} from '../shared/storage';
import { rememberOptions } from '../intelligence/user-model';
import { AutomationControl } from './AutomationControl';
import {
  INTERVENTION_IDS,
  isPerTab,
  type FontChoice,
  type InterventionId,
  type InterventionOptions,
  type InterventionState,
  type LowVisionTheme,
  type Settings,
} from '../shared/types';

type WorkerStatus = 'checking' | 'connected' | 'unreachable';

/** Whether the content script answers on the tab the popup controls. */
type PageStatus = 'checking' | 'running' | 'not-running' | 'browser-page' | 'file' | 'no-tab';

const PAGE_MESSAGES: Record<Exclude<PageStatus, 'checking' | 'running'>, string> = {
  'not-running':
    "AdaptLens isn't running on this page — reload the tab. If that does not help, reload AdaptLens on the chrome://extensions page.",
  'browser-page':
    'Browser pages such as chrome:// and the Chrome Web Store cannot be changed by extensions. Adaptations you switch on still apply to your other tabs.',
  file: 'To use AdaptLens on files from your computer, turn on "Allow access to file URLs" for AdaptLens on the chrome://extensions page.',
  'no-tab': 'No tab to adapt. Adaptations you switch on still apply to your other tabs.',
};

/** How long to wait for the content script before deciding it is not running. */
const PING_TIMEOUT_MS = 1000;

/** A timed focus session gets a fresh end time whenever it is (re)started. */
function withSessionEnd(options: InterventionOptions): InterventionOptions {
  const focus = options['focus-mode'];
  const sessionEndsAt = focus.sessionMinutes > 0 ? Date.now() + focus.sessionMinutes * 60_000 : 0;
  return { ...options, 'focus-mode': { ...focus, sessionEndsAt } };
}

interface TargetTab {
  id: number;
  /** Known for the active tab thanks to activeTab; undefined when passed in by tests. */
  url: string | undefined;
}

/**
 * The tab to control. Normally the active tab; E2E tests open the popup as a
 * normal page and pass ?tab=<id>, because there the "active tab" is the popup itself.
 */
async function getTargetTab(): Promise<TargetTab | null> {
  const fromQuery = new URLSearchParams(location.search).get('tab');
  if (fromQuery !== null) return { id: Number(fromQuery), url: undefined };
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab?.id === undefined ? null : { id: tab.id, url: tab.url };
}

/**
 * True if the content script on the tab answers. No listener (never loaded,
 * crashed while loading, or loaded before the extension was reloaded) makes
 * sendMessage fail; a hung script never answers, hence the timeout.
 */
async function contentScriptAnswers(tabId: number): Promise<boolean> {
  const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), PING_TIMEOUT_MS));
  try {
    const reply = await Promise.race([sendToTab(tabId, { type: 'PING_CONTENT' }), timeout]);
    return reply?.ok === true;
  } catch {
    return false;
  }
}

export function Popup() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [workerStatus, setWorkerStatus] = useState<WorkerStatus>('checking');
  const [tabId, setTabId] = useState<number | null>(null);
  const [pageStatus, setPageStatus] = useState<PageStatus>('checking');
  const [pageState, setPageState] = useState<InterventionState | null>(null);
  const [saved, setSaved] = useState<Partial<InterventionOptions> | null>(null);
  const [options, setOptions] = useState<InterventionOptions>(DEFAULT_OPTIONS);
  const [message, setMessage] = useState('');

  useEffect(() => {
    void getSettings().then(setSettings);
    sendToBackground({ type: 'PING' })
      .then((reply) => setWorkerStatus(reply.ok ? 'connected' : 'unreachable'))
      .catch(() => setWorkerStatus('unreachable'));
    return onSettingsChanged(setSettings);
  }, []);

  // Adaptations saved for all tabs: the source of truth for every toggle except reader view.
  useEffect(() => {
    void getAdaptations().then((stored) => {
      setSaved(stored);
      setOptions((previous) => ({ ...previous, ...stored }));
    });
    return onAdaptationsChanged(setSaved);
  }, []);

  useEffect(() => {
    if (!settings?.consented) return;
    void (async () => {
      const tab = await getTargetTab();
      if (tab === null) return setPageStatus('no-tab');
      setTabId(tab.id);

      const access = pageAccess(tab.url);
      if (access !== 'normal') return setPageStatus(access);
      if (!(await contentScriptAnswers(tab.id))) return setPageStatus('not-running');

      try {
        const state = await sendToTab(tab.id, { type: 'GET_INTERVENTIONS' });
        setPageState(state);
        setPageStatus('running');
        // Show the options the page is actually using for interventions that are on.
        setOptions((previous) => ({ ...previous, ...state.options }));
      } catch {
        setPageStatus('not-running');
      }
    })();
  }, [settings?.consented]);

  const isLocal = (id: InterventionId) => pageState?.local.includes(id) ?? false;

  /**
   * Turns an intervention on or off: saved for all tabs, or sent to this tab
   * for reader view and for adaptations AdaptLens switched on in this tab only.
   */
  async function setOn(id: InterventionId, on: boolean, nextOptions: InterventionOptions) {
    // Options the user picks are learned, so AdaptLens uses them when it applies this itself.
    if (on) void updateUserModel((model) => rememberOptions(model, id, nextOptions[id]));
    if (!isPerTab(id) && !isLocal(id)) {
      await setAdaptation(id, on ? nextOptions[id] : null);
      return;
    }
    if (tabId === null) return;
    try {
      const reply = await sendToTab(tabId, {
        type: 'TOGGLE_INTERVENTION',
        id,
        on,
        options: nextOptions[id] as unknown as Record<string, unknown>,
      });
      setPageState(reply);
      setMessage(reply.ok ? '' : (reply.reason ?? 'Something went wrong.'));
    } catch {
      setPageStatus('not-running');
    }
  }

  const isOn = (id: InterventionId) =>
    isPerTab(id) ? (pageState?.active.includes(id) ?? false) : saved?.[id] !== undefined || isLocal(id);

  /** Re-reads the page's state (after pausing, or after a change made elsewhere). */
  async function refreshPageState() {
    if (tabId === null) return;
    try {
      setPageState(await sendToTab(tabId, { type: 'GET_INTERVENTIONS' }));
    } catch {
      setPageStatus('not-running');
    }
  }

  /** Undo from the popup: switches it off on this tab; AdaptLens learns it as undone. */
  async function undoLastChange() {
    const change = pageState?.lastChange;
    if (!change) return;
    await setOn(change.id, false, options);
  }

  async function togglePause() {
    if (!settings || !pageState) return;
    const host = pageState.hostname;
    const pausedSites = pageState.paused
      ? settings.pausedSites.filter((site) => site !== host)
      : [...settings.pausedSites, host];
    await updateSettings({ pausedSites });
    // The page reacts through storage; give it a moment, then show its new state.
    setTimeout(() => void refreshPageState(), 300);
  }

  /** The per-tab toggle needs the page; shared toggles work even on pages AdaptLens cannot change. */
  const canToggle = (id: InterventionId) => (isPerTab(id) ? pageState !== null : saved !== null);

  function toggle(id: InterventionId) {
    const turningOn = !isOn(id);
    // Starting focus mode starts its timer (if one is chosen) from now.
    const next = turningOn && id === 'focus-mode' ? withSessionEnd(options) : options;
    setOptions(next);
    void setOn(id, turningOn, next);
  }

  /** Changing an option re-applies it straight away (in every tab) if that intervention is on. */
  function changeOptions<K extends InterventionId>(id: K, patch: Partial<InterventionOptions[K]>) {
    let next: InterventionOptions = { ...options, [id]: { ...options[id], ...patch } };
    if (id === 'focus-mode' && 'sessionMinutes' in patch) next = withSessionEnd(next);
    setOptions(next);
    if (isOn(id)) void setOn(id, true, next);
  }

  if (settings !== null && !settings.consented) {
    return (
      <main className="popup">
        <h1>AdaptLens</h1>
        <p role="status" data-testid="popup-status">
          Not set up yet.
        </p>
        <button
          type="button"
          onClick={() => void chrome.tabs.create({ url: chrome.runtime.getURL('src/onboarding/index.html') })}
        >
          Finish setup
        </button>
        <p className="muted" data-testid="worker-status">
          Background service: {workerStatus}
        </p>
      </main>
    );
  }

  return (
    <main className="popup">
      <h1>AdaptLens{IS_DEV_BUILD && <span className="muted"> (dev build)</span>}</h1>
      <p role="status" aria-live="polite" data-testid="popup-status">
        {settings === null ? 'Loading…' : 'Active on this browser.'}
      </p>
      <p className="muted" data-testid="page-status">
        This page: {pageStatus === 'checking' ? 'checking…' : pageStatus === 'running' ? 'running' : 'not adapted'}
      </p>
      {pageStatus !== 'checking' && pageStatus !== 'running' && (
        <div role="alert" className="notice" data-testid="page-problem">
          <p>{PAGE_MESSAGES[pageStatus]}</p>
          {pageStatus === 'not-running' && tabId !== null && (
            <button
              type="button"
              data-testid="reload-tab"
              onClick={() => {
                void chrome.tabs.reload(tabId);
                window.close();
              }}
            >
              Reload tab
            </button>
          )}
        </div>
      )}
      {message && (
        <p role="alert" className="notice" data-testid="popup-message">
          {message}
        </p>
      )}

      {pageState?.lastChange && (
        <div className="last-change" data-testid="last-change">
          <p>
            <strong>Last change by AdaptLens:</strong> {pageState.lastChange.text}
          </p>
          <button type="button" className="secondary" data-testid="undo-last-change" onClick={() => void undoLastChange()}>
            Undo
          </button>
        </div>
      )}

      <p className="muted hint">Adaptations stay on in all tabs until you switch them off. Reader view is for this page only.</p>
      <ul className="interventions" aria-label="Adaptations">
        {INTERVENTION_IDS.map((id) => (
          <li key={id}>
            <div className="row">
              <span id={`label-${id}`}>{INTERVENTION_LABELS[id]}</span>
              <button
                type="button"
                className={isOn(id) ? 'toggle on' : 'toggle'}
                aria-pressed={isOn(id)}
                aria-labelledby={`label-${id}`}
                data-testid={`toggle-${id}`}
                disabled={!canToggle(id)}
                onClick={() => toggle(id)}
              >
                {isOn(id) ? 'On' : 'Off'}
              </button>
            </div>
            {isLocal(id) && (
              <p className="hint local" data-testid={`local-${id}`}>
                Switched on by AdaptLens for this tab only.{' '}
                <button
                  type="button"
                  className="link"
                  data-testid={`keep-all-${id}`}
                  onClick={() => void setAdaptation(id, options[id]).then(refreshPageState)}
                >
                  Keep on in all tabs
                </button>
              </p>
            )}
            <OptionControls id={id} options={options} onChange={changeOptions} />
          </li>
        ))}
      </ul>

      {settings !== null && pageState !== null && (
        <div className="pause-row">
          <button type="button" className="secondary" data-testid="pause-site" aria-pressed={pageState.paused} onClick={() => void togglePause()}>
            {pageState.paused ? `Resume on ${pageState.hostname}` : `Pause on ${pageState.hostname}`}
          </button>
          {pageState.paused && (
            <p className="hint" data-testid="paused-note">
              Paused: AdaptLens does nothing on this site (no adaptations, no measuring) until you resume.
            </p>
          )}
        </div>
      )}
      {settings !== null && <AutomationControl level={settings.automationLevel} />}
      {settings !== null && <ResearchTools settings={settings} />}

      <div className="footer">
        <span className="muted" data-testid="worker-status">
          Background service: {workerStatus}
        </span>
        <button type="button" className="secondary" onClick={() => chrome.runtime.openOptionsPage()}>
          Open dashboard
        </button>
      </div>
    </main>
  );
}

/**
 * Research tools (M3): the live feature panel and labelling mode. Both are off
 * by default and apply to every tab, like the adaptations.
 */
function ResearchTools({ settings: saved }: { settings: Settings }) {
  const [answers, setAnswers] = useState<number | null>(null);
  // Shown straight away on click; storage confirms a moment later (and other
  // tabs' changes, such as the panel's Close button, flow back in through `saved`).
  const [settings, setSettings] = useState(saved);
  useEffect(() => setSettings(saved), [saved]);
  const change = (patch: Partial<Settings>) => {
    setSettings((previous) => ({ ...previous, ...patch }));
    void updateSettings(patch);
  };

  useEffect(() => {
    void getLabels().then((labels) => setAnswers(labels.length));
    return onLabelsChanged((labels) => setAnswers(labels.length));
  }, []);

  return (
    <details className="research" data-testid="research-tools">
      <summary>Research tools</summary>
      <label className="check">
        <input
          type="checkbox"
          data-testid="debug-panel-toggle"
          checked={settings.debugPanel}
          onChange={(event) => change({ debugPanel: event.target.checked })}
        />
        Show the feature panel on pages
      </label>
      <label className="check">
        <input
          type="checkbox"
          data-testid="labelling-toggle"
          checked={settings.labellingMode}
          onChange={(event) => change({ labellingMode: event.target.checked })}
        />
        Labelling mode: ask "Is this section hard to read?"
      </label>
      {IS_DEV_BUILD && (
        <label>
          Ask every
          <select
            data-testid="labelling-interval"
            value={settings.labellingIntervalSec}
            onChange={(event) => change({ labellingIntervalSec: Number(event.target.value) })}
          >
            <option value="60">60 seconds</option>
            <option value="10">10 seconds (dev build only)</option>
          </select>
        </label>
      )}
      <p className="muted hint">
        Labelling asks about once a minute of reading. Answers are kept on this device with reading measurements
        only (no page text, no addresses beyond the site name).{' '}
        <span data-testid="label-count">{answers === null ? '' : `${answers} saved.`}</span> Export them from the
        dashboard.
      </p>
    </details>
  );
}

interface OptionControlsProps {
  id: InterventionId;
  options: InterventionOptions;
  onChange: <K extends InterventionId>(id: K, patch: Partial<InterventionOptions[K]>) => void;
}

/** The settings shown under each intervention. The ruler and reader view have none. */
function OptionControls({ id, options, onChange }: OptionControlsProps) {
  switch (id) {
    case 'reading-profile': {
      const profile = options['reading-profile'];
      return (
        <div className="options">
          <label>
            Preset{' '}
            <select
              defaultValue=""
              onChange={(event) => {
                const preset = event.target.value as ProfilePresetName;
                if (preset) onChange('reading-profile', PROFILE_PRESETS[preset]);
              }}
            >
              <option value="" disabled>
                Choose…
              </option>
              <option value="comfortable">Comfortable</option>
              <option value="spacious">Spacious</option>
              <option value="dyslexia-friendly">Dyslexia-friendly</option>
            </select>
          </label>
          <label>
            Font{' '}
            <select
              value={profile.font}
              onChange={(event) => onChange('reading-profile', { font: event.target.value as FontChoice })}
            >
              <option value="page">Page font</option>
              <option value="atkinson">Atkinson Hyperlegible</option>
              <option value="opendyslexic">OpenDyslexic</option>
              <option value="verdana">Verdana</option>
              <option value="georgia">Georgia</option>
            </select>
          </label>
          <label>
            Line spacing{' '}
            <select
              value={String(profile.lineHeight)}
              onChange={(event) => onChange('reading-profile', { lineHeight: Number(event.target.value) })}
            >
              {[1.4, 1.6, 1.8, 2, 2.4].map((value) => (
                <option key={value} value={String(value)}>
                  {value}
                </option>
              ))}
            </select>
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={profile.softContrast}
              onChange={(event) => onChange('reading-profile', { softContrast: event.target.checked })}
            />{' '}
            Soft contrast (dark grey on cream)
          </label>
        </div>
      );
    }
    case 'focus-mode': {
      const focus = options['focus-mode'];
      return (
        <div className="options">
          <label className="check">
            <input
              type="checkbox"
              checked={focus.hideStickyHeaders}
              onChange={(event) => onChange('focus-mode', { hideStickyHeaders: event.target.checked })}
            />{' '}
            Hide sticky headers completely
          </label>
          <label>
            Timed session{' '}
            <select
              value={String(focus.sessionMinutes)}
              onChange={(event) => onChange('focus-mode', { sessionMinutes: Number(event.target.value) })}
            >
              <option value="0">No timer</option>
              {IS_DEV_BUILD && <option value="1">1 minute (dev build only)</option>}
              <option value="15">15 minutes</option>
              <option value="25">25 minutes</option>
              <option value="45">45 minutes</option>
            </select>
          </label>
        </div>
      );
    }
    case 'low-vision': {
      const lowVision = options['low-vision'];
      return (
        <div className="options">
          <label>
            Colours{' '}
            <select
              value={lowVision.theme}
              onChange={(event) => onChange('low-vision', { theme: event.target.value as LowVisionTheme })}
            >
              <option value="dark">White on black</option>
              <option value="light">Black on white</option>
              <option value="yellow-on-black">Yellow on black</option>
            </select>
          </label>
          <label>
            Magnification{' '}
            <select
              value={String(lowVision.zoomPercent)}
              onChange={(event) => onChange('low-vision', { zoomPercent: Number(event.target.value) })}
            >
              {[100, 125, 150, 175, 200, 250].map((value) => (
                <option key={value} value={String(value)}>
                  {value}%
                </option>
              ))}
            </select>
          </label>
        </div>
      );
    }
    default:
      return null;
  }
}
