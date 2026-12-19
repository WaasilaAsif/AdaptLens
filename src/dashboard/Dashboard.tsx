import { useEffect, useState } from 'react';
import { buildLabelExport, exportFileName, summariseLabels } from '../shared/labels';
import { FLAG_ISSUE_TEXT, INTERVENTION_LABELS, PROFILE_PRESETS, type ProfilePresetName } from '../shared/defaults';
import { getAnnotations, getFlags, onAnnotationsChanged, onFlagsChanged, setFlags, updateAnnotations } from '../shared/storage';
import { isTimeout, TIMEOUTS, withTimeout } from '../shared/async';
import { ALL_ON, DEMO_PROFILE, FEATURE_STATUS, FLAG_IDS, FLAG_TEXT, type FeatureFlags } from '../shared/flags';
import type { Annotations, PageHighlight, StudyMemory } from '../shared/types';
import {
  clearAll,
  clearLabels,
  exportAllData,
  getActivity,
  getLabels,
  getSettings,
  getStudy,
  getUserModel,
  MAX_ACTIVITY,
  onStudyChanged,
  POSITION_DAYS,
  updateStudy,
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
import { AppearancePicker } from '../onboarding/AppearancePicker';
import { aiStatusText, checkOnDeviceAi, startModelDownload, type AiStatus } from '../shared/on-device-ai';

// The dashboard (M6): everything AdaptLens knows and did, and the controls to
// change, reset, export or delete it. Nothing here leaves the device; export
// is a file download the user starts.
export function Dashboard() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [model, setModel] = useState<StoredUserModel | null>(null);
  const developer = useDeveloperSection();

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
    <div className="dashboard-layout">
    <SectionNav />
    <main className="dashboard">
      <h1>Your dashboard</h1>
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
      <section aria-labelledby="appearance-heading" data-testid="appearance-section">
        <h2 id="appearance-heading">Appearance</h2>
        <p className="muted">
          How AdaptLens itself looks: this dashboard, the toolbar menu and the cards on pages. Pages you read keep
          their own look unless an adaptation changes it.
        </p>
        {settings && <AppearancePicker theme={settings.theme} mode={settings.colourMode} />}
      </section>
      {model && <Learned model={model} />}
      {model && <Blocked model={model} />}
      {model && <Remembered model={model} />}
      {settings && <PausedSites sites={settings.pausedSites} />}
      <ActivityLog />
      <Highlights />
      <StudySessions />
      <Flags />
      <LabelledData />
      <OnDeviceAi />
      <YourData />
      <About />
      {developer && <Developer />}
    </main>
    </div>
  );
}

/**
 * The Developer section is hidden: it shows only when the dashboard is opened
 * as dashboard#developer (or the address gets #developer later). Once shown it
 * stays for this visit, so the section links can be used.
 */
function useDeveloperSection(): boolean {
  const [shown, setShown] = useState(() => location.hash === '#developer');
  useEffect(() => {
    const check = () => {
      if (location.hash === '#developer') setShown(true);
    };
    window.addEventListener('hashchange', check);
    return () => window.removeEventListener('hashchange', check);
  }, []);
  return shown;
}

const STATUS_TEXT = { solid: 'Solid', flaky: 'Flaky', broken: 'Broken' } as const;

const sameFlags = (a: FeatureFlags, b: FeatureFlags) => FLAG_IDS.every((id) => a[id] === b[id]);

/** Feature switches for the demo phase (shared/flags.ts, docs/demo-readiness.md). */
function Developer() {
  const [flags, setFlagsState] = useState<FeatureFlags | null>(null);
  useEffect(() => {
    void getFlags().then(setFlagsState);
    return onFlagsChanged(setFlagsState);
  }, []);
  const change = (next: FeatureFlags) => {
    setFlagsState(next);
    void setFlags(next);
  };

  return (
    <section aria-labelledby="developer-heading" data-testid="developer">
      <h2 id="developer-heading">Developer</h2>
      <p className="muted">
        Feature switches for the demo. A feature that is switched off does not run on any page and its buttons are
        hidden; its saved data is kept. Status is from the demo-readiness check (docs/demo-readiness.md).
      </p>
      {flags !== null && (
        <>
          <p data-testid="flag-profile" role="status">
            {sameFlags(flags, DEMO_PROFILE) && sameFlags(flags, ALL_ON)
              ? 'Every feature is on. This is also the demo profile: every feature tested solid.'
              : sameFlags(flags, DEMO_PROFILE)
                ? 'Demo profile: only features that tested solid are on.'
                : sameFlags(flags, ALL_ON)
                  ? 'Every feature is on.'
                  : 'Custom: some features are switched off.'}
          </p>
          <div className="actions">
            <button type="button" data-testid="demo-profile" onClick={() => change(DEMO_PROFILE)}>
              Use the demo profile
            </button>
            <button type="button" className="secondary" data-testid="all-flags-on" onClick={() => change(ALL_ON)}>
              Turn every feature on
            </button>
          </div>
          <table data-testid="flag-table">
            <thead>
              <tr>
                <th scope="col">On</th>
                <th scope="col">Feature</th>
                <th scope="col">Tested</th>
              </tr>
            </thead>
            <tbody>
              {FLAG_IDS.map((id) => (
                <tr key={id}>
                  <td>
                    <input
                      type="checkbox"
                      id={`flag-${id}`}
                      data-testid={`flag-${id}`}
                      checked={flags[id]}
                      onChange={(event) => change({ ...flags, [id]: event.target.checked })}
                    />
                  </td>
                  <td>
                    <label htmlFor={`flag-${id}`}>
                      <strong>{FLAG_TEXT[id].name}</strong>
                    </label>
                    <br />
                    <span className="muted hint">{FLAG_TEXT[id].what}</span>
                  </td>
                  <td>{STATUS_TEXT[FEATURE_STATUS[id]]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </section>
  );
}

/** How far below the top of the window a heading counts as "reached". */
const SECTION_REACHED_PX = 120;

/** The section the reader is in: the last heading at or above the reading line (the last one at the bottom of the page). */
function currentSection(): string | null {
  const present = DASHBOARD_SECTIONS.map(([id]) => document.getElementById(id)).filter((heading): heading is HTMLElement => heading !== null);
  if (present.length === 0) return null;
  const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
  if (atBottom) return present[present.length - 1]!.id;
  let current = present[0]!.id;
  for (const heading of present) if (heading.getBoundingClientRect().top <= SECTION_REACHED_PX) current = heading.id;
  return current;
}

/** The side menu. The link of the section on screen is marked (aria-current), and follows scrolling. */
function SectionNav() {
  const [current, setCurrent] = useState<string | null>(null);
  useEffect(() => {
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setCurrent(currentSection()));
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    // Sections that load later (or change height) move the headings.
    const observer = new ResizeObserver(update);
    observer.observe(document.body);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
      observer.disconnect();
    };
  }, []);
  return (
    <nav className="toc" aria-label="Dashboard sections" data-testid="section-nav">
      <p className="brand">AdaptLens</p>
      <ul>
        {DASHBOARD_SECTIONS.map(([id, text]) => (
          <li key={id}>
            <a href={`#${id}`} aria-current={current === id ? 'location' : undefined} onClick={() => setCurrent(id)}>
              {text}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** In-page links, in the order the sections appear (heading ids). */
const DASHBOARD_SECTIONS: [string, string][] = [
  ['needs-heading', 'Reading needs'],
  ['level-heading', 'How much it may do'],
  ['appearance-heading', 'Appearance'],
  ['learned-heading', 'What it learned'],
  ['blocked-heading', 'Never offered'],
  ['remembered-heading', 'Remembered choices'],
  ['paused-heading', 'Paused sites'],
  ['activity-heading', 'What it did and why'],
  ['highlights-heading', 'Highlights and notes'],
  ['study-heading', 'Study sessions'],
  ['flags-heading', 'Flagged problems'],
  ['labels-heading', 'Labelled data'],
  ['ai-heading', 'On-device AI'],
  ['data-heading', 'Your data'],
  ['about-heading', 'About'],
];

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
  if (id === 'migraine') {
    const migraine = options as InterventionOptions['migraine'];
    return `${migraine.tone === 'dim' ? 'dim' : 'soft light'}, ${migraine.warmthPercent} % warm tint${migraine.dimImages ? ', dimmed images' : ''}`;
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
  requested: 'You asked for',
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
            <span className="when">
              <time dateTime={event.at}>{new Date(event.at).toLocaleString()}</time> <span className="site">{event.site}</span>
              {/* Read as "site: what happened" by screen readers; the layout shows two columns. */}
              <span className="sr-only">: </span>
            </span>
            <span className="what" data-kind={event.kind}>
              {ACTIVITY_TEXT[event.kind]} {ADAPTATION_NAMES[event.id]}
              {event.reason && <span className="muted"> because {event.reason}</span>}
            </span>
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

function useAnnotations(): Annotations | null {
  const [annotations, setAnnotations] = useState<Annotations | null>(null);
  useEffect(() => {
    void getAnnotations().then(setAnnotations);
    return onAnnotationsChanged(setAnnotations);
  }, []);
  return annotations;
}

/** Groups items by a key, keeping first-seen order. */
function groupBy<T>(items: readonly T[], key: (item: T) => string): [string, T[]][] {
  const groups = new Map<string, T[]>();
  for (const item of items) groups.set(key(item), [...(groups.get(key(item)) ?? []), item]);
  return [...groups];
}

/** Highlights and notes (M8), grouped by page, newest page first. */
function Highlights() {
  const annotations = useAnnotations();
  const pages = groupBy([...(annotations?.highlights ?? [])].reverse(), (item) => item.page);
  const remove = (id: string) =>
    void updateAnnotations((current) => ({ ...current, highlights: current.highlights.filter((item) => item.id !== id) }));
  return (
    <section aria-labelledby="highlights-heading" data-testid="highlights">
      <h2 id="highlights-heading">Highlights and notes</h2>
      <p className="muted">
        What you highlighted, with your notes. To show them again on a page, AdaptLens keeps the page address and the
        highlighted words, on this device only. Open a page to see its highlights there.
      </p>
      {annotations !== null && pages.length === 0 && <p data-testid="highlights-empty">No highlights yet. Select text on any page to start.</p>}
      {pages.map(([page, items]) => (
        <div key={page} className="page-group" data-testid="highlight-page">
          <h3>
            <a href={page} target="_blank" rel="noreferrer">
              {items[0]!.title || page}
            </a>
          </h3>
          <ul className="plain">
            {items.map((item: PageHighlight) => (
              <li key={item.id} data-testid="highlight-item">
                <span className="highlight-text">
                  <mark data-colour={item.colour}>{item.quote}</mark>
                  {item.note && <span className="note">{item.note}</span>}
                </span>
                <button
                  type="button"
                  className="secondary"
                  aria-label={`Delete highlight "${item.quote.slice(0, 40)}"`}
                  onClick={() => remove(item.id)}
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

/** Study sessions (feature E): the to-do list and remembered reading positions. */
function StudySessions() {
  const [study, setStudy] = useState<StudyMemory | null>(null);
  useEffect(() => {
    void getStudy().then(setStudy);
    return onStudyChanged(setStudy);
  }, []);
  if (study === null) return null;
  const open = study.tasks.filter((task) => !task.done);
  const done = study.tasks.length - open.length;
  return (
    <section aria-labelledby="study-heading" data-testid="study-sessions">
      <h2 id="study-heading">Study sessions</h2>
      <p className="muted">
        Start one from the toolbar button or the command box ("Start studying"): a short to-do list, a timer for each
        task in focus mode, and a gentle nudge if you drift. Unfinished tasks stay for next time.
      </p>
      <h3>Tasks</h3>
      {study.tasks.length === 0 ? (
        <p data-testid="study-empty">No tasks yet.</p>
      ) : (
        <>
          <ul className="study-list" aria-label="Tasks" data-testid="study-task-list">
            {study.tasks.map((task) => (
              <li key={task.id} className={task.done ? 'done' : ''}>
                <span className="sr-only">{task.done ? 'Done: ' : 'To do: '}</span>
                {task.text}
                {task.minutes !== null && <span className="muted">, {task.minutes} min</span>}
              </li>
            ))}
          </ul>
          {done > 0 && (
            <button
              type="button"
              className="secondary"
              data-testid="clear-done-tasks"
              onClick={() => void updateStudy((current) => ({ ...current, tasks: current.tasks.filter((task) => !task.done) }))}
            >
              Clear {done} finished {done === 1 ? 'task' : 'tasks'}
            </button>
          )}
        </>
      )}
      <h3>Reading positions</h3>
      <p className="muted" data-testid="study-positions">
        {study.positions.length === 0
          ? 'None yet.'
          : `Your place on ${study.positions.length} long ${study.positions.length === 1 ? 'page' : 'pages'}, for "Continue where you left off". Stored under a scrambled form of the page address, with the first words of the paragraph; forgotten after ${POSITION_DAYS} days.`}
      </p>
      {study.positions.length > 0 && (
        <button
          type="button"
          className="secondary"
          data-testid="forget-positions"
          onClick={() => void updateStudy((current) => ({ ...current, positions: [] }))}
        >
          Forget reading positions
        </button>
      )}
    </section>
  );
}

/** Problems the reader flagged (M8), grouped by site. The audit dashboard (M9) builds on these. */
function Flags() {
  const annotations = useAnnotations();
  const sites = groupBy([...(annotations?.flags ?? [])].reverse(), (item) => item.site);
  const remove = (id: string) =>
    void updateAnnotations((current) => ({ ...current, flags: current.flags.filter((item) => item.id !== id) }));
  return (
    <section aria-labelledby="flags-heading" data-testid="flags">
      <h2 id="flags-heading">Flagged problems</h2>
      <p className="muted">
        Parts of pages you marked as hard to use. Start from the toolbar button: "Flag a problem on this page".
      </p>
      {annotations !== null && sites.length === 0 && <p data-testid="flags-empty">Nothing flagged yet.</p>}
      {sites.map(([site, items]) => (
        <div key={site} className="page-group" data-testid="flag-site">
          <h3>
            {site} <span className="muted">({items.length})</span>
          </h3>
          <ul className="plain">
            {items.map((item) => (
              <li key={item.id} data-testid="flag-item">
                <span className="highlight-text">
                  <strong>{FLAG_ISSUE_TEXT[item.issue]}</strong>
                  <span className="muted">
                    {item.element} on <a href={item.page} target="_blank" rel="noreferrer">{item.title || item.page}</a>
                  </span>
                  {item.comment && <span className="note">{item.comment}</span>}
                </span>
                <button
                  type="button"
                  className="secondary"
                  aria-label={`Delete flag "${FLAG_ISSUE_TEXT[item.issue]}" on ${site}`}
                  onClick={() => remove(item.id)}
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

/**
 * Feature B step 0: whether Chrome's on-device model (Gemini Nano) can run
 * here. Asked once when the dashboard opens; nothing leaves the device. If the
 * model can be downloaded, one button starts Chrome's own one-time download
 * (Chrome only allows that from a click).
 */
function OnDeviceAi() {
  const [status, setStatus] = useState<AiStatus | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [note, setNote] = useState('');

  useEffect(() => {
    void checkOnDeviceAi().then(setStatus);
  }, []);

  const download = () => {
    setProgress(0);
    setNote('');
    startModelDownload((loaded) => setProgress(loaded))
      .then(() => checkOnDeviceAi().then(setStatus))
      .catch((error: unknown) => setNote(`The download did not start: ${error instanceof Error ? error.message : String(error)}`))
      .finally(() => setProgress(null));
  };

  return (
    <section aria-labelledby="ai-heading" data-testid="on-device-ai">
      <h2 id="ai-heading">On-device AI</h2>
      <p className="muted">
        "Explain more" uses Gemini Nano, the model built into Chrome. It runs on this device, so the text you select is
        never sent anywhere.
      </p>
      <p data-testid="ai-status" data-state={status?.kind ?? 'checking'}>
        <strong>Status: </strong>
        {status === null ? 'Checking…' : aiStatusText(status)}
      </p>
      {status?.kind === 'downloadable' && progress === null && (
        <div className="actions">
          <button type="button" data-testid="ai-download" onClick={download}>
            Download the model
          </button>
        </div>
      )}
      <p role="status" aria-live="polite" data-testid="ai-progress">
        {progress !== null ? `Downloading: ${Math.round(progress * 100)} %` : note}
      </p>
    </section>
  );
}

/** Credits for what AdaptLens bundles, with the licence texts shipped inside the extension. */
function About() {
  const file = (path: string) => chrome.runtime.getURL(path);
  return (
    <section aria-labelledby="about-heading" data-testid="about">
      <h2 id="about-heading">About</h2>
      <ul className="muted">
        <li>
          Word definitions in Explain come from WordNet 3.1, © 2011 Princeton University (
          <a href={file('wordnet/WORDNET-LICENSE.txt')} data-testid="wordnet-licence">
            WordNet licence
          </a>
          ).
        </li>
        <li>"Explain more" uses Gemini Nano, the model built into Chrome. It runs on this device.</li>
        <li data-testid="commands-beta">
          The command box (<kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>K</kbd>) is in beta: it understands more ways of
          asking as we add example phrases.
        </li>
        <li>
          Fonts: Atkinson Hyperlegible Next (
          <a href={file('licenses/OFL-AtkinsonHyperlegibleNext.txt')}>SIL Open Font Licence</a>) and OpenDyslexic (
          <a href={file('licenses/OFL-OpenDyslexic.txt')}>SIL Open Font Licence</a>).
        </li>
      </ul>
    </section>
  );
}

/** Export everything, reset what was learned, or delete everything. */
function YourData() {
  const [confirm, setConfirm] = useState<'reset' | 'delete' | null>(null);
  const [status, setStatus] = useState('');
  /** Storage work with a time limit: a plain line instead of waiting for ever. */
  const run = <T,>(work: Promise<T>, what: string, then: (value: T) => void) => {
    withTimeout(work, TIMEOUTS.storageMs, what)
      .then(then)
      .catch((error: unknown) => {
        console.warn('AdaptLens dashboard:', error);
        setStatus(isTimeout(error) ? `${what} took too long. Please try again.` : `${what} did not work. Please try again.`);
      });
  };

  return (
    <section aria-labelledby="data-heading" data-testid="your-data">
      <h2 id="data-heading">Your data</h2>
      <ul className="muted">
        <li>
          <strong>Export</strong> saves everything AdaptLens keeps as one JSON file: your settings and reading needs,
          the adaptations that are on, what it learned, the activity log, highlights and notes, flagged problems,
          study tasks and reading positions, the theme, read-aloud settings, feature switches, labelled examples, and
          recent actions and the phrases you confirmed in the command box.
        </li>
        <li>
          <strong>Reset what AdaptLens learned</strong> forgets kept/undone counts (including what each typed request
          should do), blocks, remembered choices and the activity log. Your reading needs and settings stay.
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
            run(exportAllData(), 'Export', (data) => {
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
                run(resetLearning(), 'Reset', () => setStatus('AdaptLens forgot what it learned.'));
              } else {
                run(clearAll(), 'Delete everything', () => {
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
