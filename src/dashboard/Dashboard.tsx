import { useEffect, useState } from 'react';
import { buildLabelExport, exportFileName, summariseLabels } from '../shared/labels';
import { INTERVENTION_LABELS, PROFILE_PRESETS, type ProfilePresetName } from '../shared/defaults';
import {
  clearAll,
  clearLabels,
  exportAllData,
  getActivity,
  getLabels,
  getSettings,
  getUserModel,
  MAX_ACTIVITY,
  onActivityChanged,
  onLabelsChanged,
  onSettingsChanged,
  onUserModelChanged,
  resetLearning,
  updateSettings,
  updateUserModel,
} from '../shared/storage';
import {
  INTERVENTION_IDS,
  SITE_CATEGORIES,
  type ActingBucket,
  type ActivityEvent,
  type ActivityKind,
  type InterventionId,
  type InterventionOptions,
  type LabelledSample,
  type Settings,
  type StoredUserModel,
} from '../shared/types';
import { ADAPTATION_NAMES, CATEGORY_NAMES } from '../intelligence/explain';
import { contextKey, forgetOptions, preferenceScore, unblockAdaptation } from '../intelligence/user-model';
import { AutomationControl } from '../popup/AutomationControl';
import { TraitsForm } from '../onboarding/TraitsForm';

// The dashboard (M6): everything AdaptLens knows and did, and the controls to
// change, reset, export or delete it. Nothing here leaves the device; export
// is a file download the user starts.
export function Dashboard() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [model, setModel] = useState<StoredUserModel | null>(null);

  useEffect(() => {
    void getSettings().then(setSettings);
    void getUserModel().then(setModel);
    const offSettings = onSettingsChanged(setSettings);
    const offModel = onUserModelChanged(setModel);
    return () => {
      offSettings();
      offModel();
    };
  }, []);

  return (
    <main className="dashboard">
      <h1>AdaptLens dashboard</h1>
      <p className="muted">
        Everything AdaptLens knows about you is shown here, and stays on this device. You can change it, reset what
        it learned, export it or delete it.
      </p>
      {settings !== null && !settings.consented && (
        <p role="alert" className="notice" data-testid="not-set-up">
          AdaptLens is switched off.{' '}
          <a href={chrome.runtime.getURL('src/onboarding/index.html')}>Set it up again</a>
        </p>
      )}
      <section aria-labelledby="needs-heading">
        <h2 id="needs-heading">Your reading needs</h2>
        <TraitsForm headingLevel={3} />
      </section>
      <section aria-labelledby="level-heading">
        <h2 id="level-heading">How much AdaptLens may do</h2>
        {settings && <AutomationControl level={settings.automationLevel} />}
      </section>
      {model && <Learned model={model} />}
      {model && <Blocked model={model} />}
      {model && <Remembered model={model} />}
      {settings && <PausedSites sites={settings.pausedSites} />}
      <ActivityLog />
      <LabelledData />
      <YourData />
    </main>
  );
}

const CONTEXT_NAMES: Record<ActingBucket, string> = {
  maybe: 'when reading seemed a bit hard',
  struggling: 'when reading seemed hard',
};

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const percent = (value: number) => `${Math.round(value * 100)} %`;

/** Learned kept/undone counts per kind of site and struggle level, with the bandit's current estimate. */
function Learned({ model }: { model: StoredUserModel }) {
  const contexts = SITE_CATEGORIES.flatMap((category) =>
    (['struggling', 'maybe'] as const).map((bucket) => ({ category, bucket, key: contextKey(category, bucket) })),
  ).filter(({ key }) => Object.keys(model.preferences[key] ?? {}).length > 0);

  return (
    <section aria-labelledby="learned-heading" data-testid="learned">
      <h2 id="learned-heading">What AdaptLens has learned</h2>
      <p className="muted">
        Every time you keep or undo a change, AdaptLens counts it for that kind of site. "Chance you keep it" is its
        current estimate: your answers plus a starting guess from your reading needs. It offers the adaptations you
        keep most, and still tries others now and then while it is unsure.
      </p>
      {contexts.length === 0 ? (
        <p data-testid="learned-empty">Nothing learned yet. AdaptLens is using starting guesses from your reading needs.</p>
      ) : (
        contexts.map(({ category, bucket, key }) => (
          <table key={key} className="learned" data-testid={`learned-${key}`}>
            <caption>
              {capital(CATEGORY_NAMES[category])}, {CONTEXT_NAMES[bucket]}
            </caption>
            <thead>
              <tr>
                <th scope="col">Adaptation</th>
                <th scope="col">Kept</th>
                <th scope="col">Undone</th>
                <th scope="col">Chance you keep it</th>
              </tr>
            </thead>
            <tbody>
              {INTERVENTION_IDS.filter((id) => model.preferences[key]?.[id]).map((id) => {
                const learned = model.preferences[key]![id]!;
                const score = preferenceScore(model, category, bucket, id);
                return (
                  <tr key={id} data-testid={`learned-${key}-${id}`}>
                    <th scope="row">{INTERVENTION_LABELS[id]}</th>
                    <td data-testid="kept">{learned.kept}</td>
                    <td data-testid="undone">{learned.undone}</td>
                    <td>
                      <meter min={0} max={1} value={score} aria-hidden="true" /> {percent(score)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ))
      )}
    </section>
  );
}

function Blocked({ model }: { model: StoredUserModel }) {
  const blocked = SITE_CATEGORIES.flatMap((category) => (model.blocked[category] ?? []).map((id) => ({ category, id })));
  return (
    <section aria-labelledby="blocked-heading" data-testid="blocked">
      <h2 id="blocked-heading">Never offered ("Don't do this again")</h2>
      {blocked.length === 0 ? (
        <p className="muted">Nothing blocked.</p>
      ) : (
        <ul className="plain">
          {blocked.map(({ category, id }) => (
            <li key={`${category}-${id}`} data-testid={`blocked-${category}-${id}`}>
              {INTERVENTION_LABELS[id]} on {CATEGORY_NAMES[category]}{' '}
              <button
                type="button"
                className="secondary"
                aria-label={`Unblock ${INTERVENTION_LABELS[id]} on ${CATEGORY_NAMES[category]}`}
                onClick={() => void updateUserModel((current) => unblockAdaptation(current, category, id))}
              >
                Unblock
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** A short description of remembered options, e.g. "Dyslexia-friendly preset" or "yellow on black, 200 %". */
function describeOptions(id: InterventionId, options: unknown): string {
  if (id === 'low-vision') {
    const { theme, zoomPercent } = options as InterventionOptions['low-vision'];
    return `${theme.replace(/-/g, ' ')}, ${zoomPercent} % zoom`;
  }
  if (id === 'reading-profile') {
    const profile = options as InterventionOptions['reading-profile'];
    const preset = (Object.keys(PROFILE_PRESETS) as ProfilePresetName[]).find(
      (name) => JSON.stringify(PROFILE_PRESETS[name]) === JSON.stringify(profile),
    );
    return preset ? `"${preset.replace(/-/g, ' ')}" preset` : `custom: font ${profile.font}, line height ${profile.lineHeight}`;
  }
  if (id === 'focus-mode') {
    const focus = options as InterventionOptions['focus-mode'];
    return focus.hideStickyHeaders ? 'hide sticky headers' : 'sticky headers scroll away';
  }
  return 'default';
}

function Remembered({ model }: { model: StoredUserModel }) {
  const ids = INTERVENTION_IDS.filter((id) => model.options[id] !== undefined);
  return (
    <section aria-labelledby="remembered-heading" data-testid="remembered">
      <h2 id="remembered-heading">Your remembered choices</h2>
      <p className="muted">The options you last picked in the toolbar menu. AdaptLens uses them when it changes a page itself.</p>
      {ids.length === 0 ? (
        <p className="muted">None yet.</p>
      ) : (
        <ul className="plain">
          {ids.map((id) => (
            <li key={id} data-testid={`remembered-${id}`}>
              {INTERVENTION_LABELS[id]}: {describeOptions(id, model.options[id])}{' '}
              <button
                type="button"
                className="secondary"
                aria-label={`Forget choice for ${INTERVENTION_LABELS[id]}`}
                onClick={() => void updateUserModel((current) => forgetOptions(current, id))}
              >
                Forget
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function PausedSites({ sites }: { sites: string[] }) {
  return (
    <section aria-labelledby="paused-heading" data-testid="paused-sites">
      <h2 id="paused-heading">Paused sites</h2>
      {sites.length === 0 ? (
        <p className="muted">None. You can pause AdaptLens on a site from the toolbar menu.</p>
      ) : (
        <ul className="plain">
          {sites.map((site) => (
            <li key={site}>
              {site}{' '}
              <button
                type="button"
                className="secondary"
                aria-label={`Resume on ${site}`}
                onClick={() => void updateSettings({ pausedSites: sites.filter((other) => other !== site) })}
              >
                Resume
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const ACTIVITY_TEXT: Record<ActivityKind, string> = {
  suggested: 'Suggested',
  applied: 'Turned on by itself',
  accepted: 'You turned on',
  dismissed: 'You said "Not now" to',
  undone: 'You undid',
  kept: 'You kept',
  blocked: 'You blocked',
};

/** How many log lines are shown before "Show all". */
const ACTIVITY_SHOWN = 30;

function ActivityLog() {
  const [log, setLog] = useState<ActivityEvent[] | null>(null);
  const [all, setAll] = useState(false);
  useEffect(() => {
    void getActivity().then(setLog);
    return onActivityChanged(setLog);
  }, []);
  const newestFirst = [...(log ?? [])].reverse();
  const shown = all ? newestFirst : newestFirst.slice(0, ACTIVITY_SHOWN);

  return (
    <section aria-labelledby="activity-heading" data-testid="activity">
      <h2 id="activity-heading">What AdaptLens did and why</h2>
      <p className="muted">The last {MAX_ACTIVITY} things, newest first. Only the site name is kept, never the page address.</p>
      {log !== null && log.length === 0 && <p data-testid="activity-empty">Nothing yet.</p>}
      <ol className="plain activity">
        {shown.map((event, index) => (
          <li key={`${event.at}-${index}`} data-testid="activity-item">
            <time dateTime={event.at}>{new Date(event.at).toLocaleString()}</time> · {event.site}:{' '}
            {ACTIVITY_TEXT[event.kind]} {ADAPTATION_NAMES[event.id]}
            {event.reason && <span className="muted"> because {event.reason}</span>}
          </li>
        ))}
      </ol>
      {!all && newestFirst.length > ACTIVITY_SHOWN && (
        <button type="button" className="secondary" onClick={() => setAll(true)}>
          Show all {newestFirst.length}
        </button>
      )}
    </section>
  );
}

/** Export everything, reset what was learned, or delete everything. */
function YourData() {
  const [confirm, setConfirm] = useState<'reset' | 'delete' | null>(null);
  const [status, setStatus] = useState('');

  return (
    <section aria-labelledby="data-heading" data-testid="your-data">
      <h2 id="data-heading">Your data</h2>
      <ul className="muted">
        <li>
          <strong>Export</strong> saves everything AdaptLens keeps (settings, reading needs, what it learned, the
          activity log, labelled answers) as one JSON file.
        </li>
        <li>
          <strong>Reset what AdaptLens learned</strong> forgets kept/undone counts, blocks, remembered choices and the
          activity log. Your reading needs and settings stay.
        </li>
        <li>
          <strong>Delete everything</strong> removes all AdaptLens data from this device and switches it off on every
          tab until you set it up again.
        </li>
      </ul>
      <div className="actions">
        <button
          type="button"
          data-testid="export-all"
          onClick={() =>
            void exportAllData().then((data) => {
              downloadJson(`adaptlens-data-${data.exportedAt.slice(0, 10)}.json`, data);
              setStatus('Exported all your data.');
            })
          }
        >
          Export all my data
        </button>
        <button type="button" className="secondary" data-testid="reset-learning" onClick={() => setConfirm('reset')}>
          Reset what AdaptLens learned…
        </button>
        <button type="button" className="secondary danger" data-testid="delete-everything" onClick={() => setConfirm('delete')}>
          Delete everything…
        </button>
      </div>
      {confirm !== null && (
        <div role="group" aria-labelledby="confirm-data-text" className="actions confirm">
          <span id="confirm-data-text">
            {confirm === 'reset'
              ? 'Forget everything AdaptLens learned? Your reading needs and settings stay. This cannot be undone.'
              : 'Delete all AdaptLens data on this device and switch it off? This cannot be undone.'}
          </span>
          <button
            type="button"
            className={confirm === 'delete' ? 'danger' : undefined}
            data-testid={confirm === 'reset' ? 'confirm-reset' : 'confirm-delete-everything'}
            onClick={() => {
              const action = confirm;
              setConfirm(null);
              if (action === 'reset') {
                void resetLearning().then(() => setStatus('AdaptLens forgot what it learned.'));
              } else {
                void clearAll().then(() => {
                  location.href = chrome.runtime.getURL('src/onboarding/index.html');
                });
              }
            }}
          >
            {confirm === 'reset' ? 'Yes, reset' : 'Yes, delete everything'}
          </button>
          <button type="button" className="secondary" autoFocus onClick={() => setConfirm(null)}>
            Cancel
          </button>
        </div>
      )}
      <p role="status" aria-live="polite" data-testid="data-status">
        {status}
      </p>
    </section>
  );
}

/** Saves a file through a temporary link, so no "downloads" permission is needed. */
function downloadJson(fileName: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  // Give the browser a moment to start the download before freeing the file.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function LabelledData() {
  const [labels, setLabels] = useState<LabelledSample[] | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [status, setStatus] = useState('');

  useEffect(() => {
    void getLabels().then(setLabels);
    return onLabelsChanged(setLabels);
  }, []);

  const summary = labels === null ? null : summariseLabels(labels);

  return (
    <section aria-labelledby="labels-heading" data-testid="labelled-data">
      <h2 id="labels-heading">Labelled reading data</h2>
      <p className="muted">
        Answers to "Is this section hard to read?" from labelling mode (switch it on under Research tools in the
        popup). Each answer holds reading measurements and the site name only, never page text. The team uses the
        exported file to train the difficulty classifier.
      </p>
      {summary === null ? (
        <p>Loading…</p>
      ) : (
        <table>
          <tbody>
            <tr>
              <th scope="row">Answers saved</th>
              <td data-testid="labels-total">{summary.total}</td>
            </tr>
            <tr>
              <th scope="row">"Hard to read"</th>
              <td data-testid="labels-hard">{summary.hard}</td>
            </tr>
            <tr>
              <th scope="row">"Not hard"</th>
              <td data-testid="labels-not-hard">{summary.notHard}</td>
            </tr>
            <tr>
              <th scope="row">Sites</th>
              <td>{summary.sites}</td>
            </tr>
          </tbody>
        </table>
      )}

      <div className="actions">
        <button
          type="button"
          data-testid="export-labels"
          disabled={!labels || labels.length === 0}
          onClick={() => {
            if (!labels) return;
            const now = new Date();
            downloadJson(exportFileName(now), buildLabelExport(labels, now));
            setStatus(`Exported ${labels.length} answers.`);
          }}
        >
          Export JSON
        </button>
        {!confirming ? (
          <button
            type="button"
            className="secondary"
            data-testid="delete-labels"
            disabled={!labels || labels.length === 0}
            onClick={() => setConfirming(true)}
          >
            Delete answers…
          </button>
        ) : (
          <div role="group" aria-labelledby="confirm-text" className="actions">
            <span id="confirm-text">Delete all {labels?.length ?? 0} answers? This cannot be undone.</span>
            <button
              type="button"
              data-testid="confirm-delete-labels"
              onClick={() => {
                void clearLabels().then(() => setStatus('All answers deleted.'));
                setConfirming(false);
              }}
            >
              Delete
            </button>
            <button type="button" className="secondary" autoFocus onClick={() => setConfirming(false)}>
              Cancel
            </button>
          </div>
        )}
      </div>
      <p role="status" aria-live="polite" data-testid="labels-status">
        {status}
      </p>
    </section>
  );
}
