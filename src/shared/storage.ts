// Typed helpers over chrome.storage.local. All AdaptLens data lives here, on the device.
import {
  EXPLAIN_DEPTHS,
  FLAG_ISSUES,
  COMMAND_ACTIONS,
  HIGHLIGHT_COLOURS,
  INTENT_NAMES,
  INTERVENTION_IDS,
  SITE_CATEGORIES,
  TRAITS,
  type ActivityEvent,
  type CommandAction,
  type CommandMemory,
  type IntentExample,
  type Annotations,
  type ElementFlag,
  type ExplainDepth,
  type FlagIssue,
  type HighlightColour,
  type PageHighlight,
  type AutomationLevel,
  type ContextKey,
  type InterventionId,
  type InterventionOptions,
  type LabelledSample,
  type PreferenceCounts,
  type Settings,
  type SiteCategory,
  type StorageShape,
  type StoredUserModel,
  type StudyMemory,
  type StudySession,
  type StudyTask,
  type ReadingPosition,
  type Trait,
} from './types';
import { DEFAULT_READ_ALOUD, sanitiseReadAloud, type ReadAloudSettings } from '../features/read-aloud/settings';
import { ALL_ON, sanitiseFlags, type FeatureFlags } from './flags';
import { DEFAULT_MODE, DEFAULT_THEME, isColourMode, isThemeId } from './theme';

export const DEFAULT_SETTINGS: Settings = {
  consented: false,
  automationLevel: 'suggest',
  pausedSites: [],
  debugPanel: false,
  labellingMode: false,
  labellingIntervalSec: 60,
  selectionToolbar: true,
  theme: DEFAULT_THEME,
  colourMode: DEFAULT_MODE,
};

const DEFAULTS: StorageShape = {
  settings: DEFAULT_SETTINGS,
  adaptations: {},
  labels: [],
  userModel: { version: 2, traits: [], preferences: {}, blocked: {}, options: {} },
  activity: [],
  annotations: { highlights: [], flags: [] },
  readAloud: DEFAULT_READ_ALOUD,
  featureFlags: ALL_ON,
  commands: { recent: [], examples: [] },
  study: { active: null, tasks: [], positions: [], nudge: { kept: 0, undone: 0 } },
};

/** Every key AdaptLens stores (for export). */
export const STORAGE_KEYS = Object.keys(DEFAULTS) as (keyof StorageShape)[];

/** Oldest answers are dropped beyond this, to stay far below Chrome's 10 MB storage quota. */
export const MAX_LABELS = 5000;

/** Reads one key, falling back to its default when nothing is stored yet. */
export async function getItem<K extends keyof StorageShape>(key: K): Promise<StorageShape[K]> {
  const result = await chrome.storage.local.get(key);
  const stored = result[key] as StorageShape[K] | undefined;
  // Copy the default so callers can never mutate the shared DEFAULTS object.
  return stored ?? structuredClone(DEFAULTS[key]);
}

export async function setItem<K extends keyof StorageShape>(
  key: K,
  value: StorageShape[K],
): Promise<void> {
  await chrome.storage.local.set({ [key]: value });
}

export async function removeItem(key: keyof StorageShape): Promise<void> {
  await chrome.storage.local.remove(key);
}

/**
 * Deletes everything AdaptLens has stored (dashboard "Delete everything").
 * Consent goes too, so every tab undoes its changes and AdaptLens stays quiet
 * until it is set up again.
 */
export async function clearAll(): Promise<void> {
  await chrome.storage.local.clear();
}

/** Format version of the "Export all my data" file. */
export const DATA_EXPORT_FORMAT = 1;

export interface DataExport {
  format: typeof DATA_EXPORT_FORMAT;
  exportedAt: string;
  /** Everything stored, by key; missing keys are filled with their defaults. */
  data: StorageShape;
}

/** Everything AdaptLens keeps on this device, in one object (dashboard "Export all my data"). */
export async function exportAllData(now = new Date()): Promise<DataExport> {
  const data = {} as Record<keyof StorageShape, unknown>;
  for (const key of STORAGE_KEYS) data[key] = await getItem(key);
  const settings = sanitiseSettings(data.settings);
  const userModel = migrateUserModel(data.userModel);
  const annotations = sanitiseAnnotations(data.annotations);
  const readAloud = sanitiseReadAloud(data.readAloud);
  const featureFlags = sanitiseFlags(data.featureFlags);
  const commands = sanitiseCommands(data.commands);
  const study = sanitiseStudy(data.study);
  return {
    format: DATA_EXPORT_FORMAT,
    exportedAt: now.toISOString(),
    data: { ...(data as StorageShape), settings, userModel, annotations, readAloud, featureFlags, commands, study },
  };
}

// ---------------------------------------------------------------------------
// Sanitising (M7). Storage is written only by AdaptLens, but a bug in an older
// version, a hand-edited value (the test snippets) or a future format must
// never crash or freeze a tab, so everything read back is checked.

const AUTOMATION_LEVELS: readonly AutomationLevel[] = ['manual', 'suggest', 'automatic'];

/** Upper bound for a learned count: keeps the Beta sampler fast and lets old habits fade in. */
export const MAX_COUNT = 1000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function countOrZero(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(MAX_COUNT, Math.max(0, Math.round(value))) : 0;
}

/**
 * Settings are merged over the defaults so that settings saved by an older
 * version still get sensible values for fields added later; fields with a
 * wrong type or value fall back to their default.
 */
export function sanitiseSettings(stored: unknown): Settings {
  const raw = isRecord(stored) ? stored : {};
  const pick = <K extends keyof Settings>(key: K, valid: (value: unknown) => boolean): Settings[K] =>
    valid(raw[key]) ? (raw[key] as Settings[K]) : DEFAULT_SETTINGS[key];
  return {
    consented: pick('consented', (v) => typeof v === 'boolean'),
    automationLevel: pick('automationLevel', (v) => AUTOMATION_LEVELS.includes(v as AutomationLevel)),
    pausedSites: Array.isArray(raw.pausedSites)
      ? [...new Set(raw.pausedSites.filter((site): site is string => typeof site === 'string' && site.length > 0))]
      : [],
    debugPanel: pick('debugPanel', (v) => typeof v === 'boolean'),
    labellingMode: pick('labellingMode', (v) => typeof v === 'boolean'),
    theme: pick('theme', isThemeId),
    colourMode: pick('colourMode', isColourMode),
    labellingIntervalSec: pick('labellingIntervalSec', (v) => typeof v === 'number' && Number.isFinite(v) && v >= 1),
    selectionToolbar: pick('selectionToolbar', (v) => typeof v === 'boolean'),
  };
}

export async function getSettings(): Promise<Settings> {
  return sanitiseSettings(await getItem('settings'));
}

export async function updateSettings(patch: Partial<Settings>): Promise<Settings> {
  const next = { ...(await getSettings()), ...patch };
  await setItem('settings', next);
  return next;
}

/** Calls `listener` whenever settings change in any part of the extension. Returns an unsubscribe function. */
export function onSettingsChanged(listener: (settings: Settings) => void): () => void {
  const handler = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    const change = changes.settings;
    if (area !== 'local' || change === undefined) return;
    listener(sanitiseSettings(change.newValue));
  };
  chrome.storage.onChanged.addListener(handler);
  return () => chrome.storage.onChanged.removeListener(handler);
}

// ---------------------------------------------------------------------------
// Adaptations shared by all tabs. Every content script listens for changes,
// so switching one on in the popup applies it to every open tab at once.

/** Saved adaptations; unknown ids and non-object options are dropped (options are clamped when applied). */
export async function getAdaptations(): Promise<Partial<InterventionOptions>> {
  return sanitiseAdaptations(await getItem('adaptations'));
}

export function sanitiseAdaptations(stored: unknown): Partial<InterventionOptions> {
  const clean: Partial<InterventionOptions> = {};
  if (!isRecord(stored)) return clean;
  for (const id of INTERVENTION_IDS) {
    if (isRecord(stored[id])) (clean as Record<string, unknown>)[id] = stored[id];
  }
  return clean;
}

/** Saves one adaptation as on (with its options) or removes it when options is null. */
export async function setAdaptation<K extends InterventionId>(
  id: K,
  options: InterventionOptions[K] | null,
): Promise<void> {
  const next = { ...(await getAdaptations()) };
  if (options === null) delete next[id];
  else next[id] = options;
  await setItem('adaptations', next);
}

/** "Restore this page": every adaptation off, in every tab (like switching each off in the popup). */
export async function clearAdaptations(): Promise<void> {
  await setItem('adaptations', {});
}

export function onAdaptationsChanged(
  listener: (adaptations: Partial<InterventionOptions>) => void,
): () => void {
  const handler = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    const change = changes.adaptations;
    if (area !== 'local' || change === undefined) return;
    listener(sanitiseAdaptations(change.newValue));
  };
  chrome.storage.onChanged.addListener(handler);
  return () => chrome.storage.onChanged.removeListener(handler);
}

// ---------------------------------------------------------------------------
// Labelled samples from labelling mode (pilot data for training, M4).

export async function getLabels(): Promise<LabelledSample[]> {
  const stored = await getItem('labels');
  return Array.isArray(stored) ? stored : [];
}

export async function addLabel(sample: LabelledSample): Promise<void> {
  const labels = [...(await getLabels()), sample];
  await setItem('labels', labels.slice(-MAX_LABELS));
}

export async function clearLabels(): Promise<void> {
  await removeItem('labels');
}

export function onLabelsChanged(listener: (labels: LabelledSample[]) => void): () => void {
  const handler = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    const change = changes.labels;
    if (area !== 'local' || change === undefined) return;
    listener((change.newValue as LabelledSample[] | undefined) ?? []);
  };
  chrome.storage.onChanged.addListener(handler);
  return () => chrome.storage.onChanged.removeListener(handler);
}

// ---------------------------------------------------------------------------
// User model (M4): stated traits and learned preferences.

/**
 * Turns whatever is stored into a valid version-2 model. Version 1 (M4) had
 * per-category counts, but nothing wrote them before M5, so they are dropped.
 * Unknown ids, categories and traits are dropped; counts become whole numbers
 * from 0 to MAX_COUNT.
 */
export function migrateUserModel(stored: unknown): StoredUserModel {
  const raw = isRecord(stored) ? stored : {};
  const traits = Array.isArray(raw.traits) ? raw.traits.filter((t): t is Trait => TRAITS.includes(t as Trait)) : [];

  const preferences: StoredUserModel['preferences'] = {};
  if (raw.version === 2 && isRecord(raw.preferences)) {
    for (const category of SITE_CATEGORIES) {
      for (const bucket of ['maybe', 'struggling'] as const) {
        const key: ContextKey = `${category}/${bucket}`;
        const arms = raw.preferences[key];
        if (!isRecord(arms)) continue;
        const clean: Partial<Record<InterventionId, PreferenceCounts>> = {};
        for (const id of INTERVENTION_IDS) {
          const counts = arms[id];
          if (isRecord(counts)) clean[id] = { kept: countOrZero(counts.kept), undone: countOrZero(counts.undone) };
        }
        if (Object.keys(clean).length > 0) preferences[key] = clean;
      }
    }
  }

  const blocked: StoredUserModel['blocked'] = {};
  if (isRecord(raw.blocked)) {
    for (const category of SITE_CATEGORIES) {
      const ids = raw.blocked[category];
      if (!Array.isArray(ids)) continue;
      const clean = [...new Set(ids.filter((id): id is InterventionId => INTERVENTION_IDS.includes(id as InterventionId)))];
      if (clean.length > 0) blocked[category as SiteCategory] = clean;
    }
  }

  // Remembered options are checked again (clamped, enums) by each intervention when applied.
  const options: Partial<InterventionOptions> = {};
  if (isRecord(raw.options)) {
    for (const id of INTERVENTION_IDS) {
      if (isRecord(raw.options[id])) (options as Record<string, unknown>)[id] = raw.options[id];
    }
  }

  const explainDepth: NonNullable<StoredUserModel['explainDepth']> = {};
  if (isRecord(raw.explainDepth)) {
    for (const category of SITE_CATEGORIES) {
      const depths = raw.explainDepth[category];
      if (!isRecord(depths)) continue;
      const clean: Partial<Record<ExplainDepth, PreferenceCounts>> = {};
      for (const depth of EXPLAIN_DEPTHS) {
        const counts = depths[depth];
        if (isRecord(counts)) clean[depth] = { kept: countOrZero(counts.kept), undone: countOrZero(counts.undone) };
      }
      if (Object.keys(clean).length > 0) explainDepth[category] = clean;
    }
  }

  const intentPrefs: NonNullable<StoredUserModel['intentPrefs']> = {};
  if (isRecord(raw.intentPrefs)) {
    for (const intent of INTENT_NAMES) {
      const arms = raw.intentPrefs[intent];
      if (!isRecord(arms)) continue;
      const clean: Partial<Record<InterventionId, PreferenceCounts>> = {};
      for (const id of INTERVENTION_IDS) {
        const counts = arms[id];
        if (isRecord(counts)) clean[id] = { kept: countOrZero(counts.kept), undone: countOrZero(counts.undone) };
      }
      if (Object.keys(clean).length > 0) intentPrefs[intent] = clean;
    }
  }

  const model: StoredUserModel = { version: 2, traits: [...new Set(traits)].sort(), preferences, blocked, options };
  // Only present once something was learned, so older models keep their exact shape.
  if (Object.keys(explainDepth).length > 0) model.explainDepth = explainDepth;
  if (Object.keys(intentPrefs).length > 0) model.intentPrefs = intentPrefs;
  return model;
}

export async function getUserModel(): Promise<StoredUserModel> {
  return migrateUserModel(await getItem('userModel'));
}

/**
 * Read-modify-write of the user model. Tabs may write at nearly the same time;
 * the worst case is one lost count, which learning tolerates.
 */
export async function updateUserModel(change: (model: StoredUserModel) => StoredUserModel): Promise<StoredUserModel> {
  const next = change(await getUserModel());
  await setItem('userModel', next);
  return next;
}

export async function setTraits(traits: Trait[]): Promise<void> {
  // Sorted and de-duplicated so the same answers always store the same value.
  await updateUserModel((model) => ({ ...model, traits: [...new Set(traits)].sort() }));
}

export function onUserModelChanged(listener: (model: StoredUserModel) => void): () => void {
  const handler = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    const change = changes.userModel;
    if (area !== 'local' || change === undefined) return;
    listener(migrateUserModel(change.newValue));
  };
  chrome.storage.onChanged.addListener(handler);
  return () => chrome.storage.onChanged.removeListener(handler);
}

/**
 * "Reset what AdaptLens learned": forgets kept/undone counts, blocks and
 * remembered options. Stated needs (traits) and settings stay; they are the
 * user's own answers, changed on their own form.
 */
export async function resetLearning(): Promise<void> {
  await updateUserModel(({ explainDepth: _depth, intentPrefs: _intents, ...model }) => ({ ...model, preferences: {}, blocked: {}, options: {} }));
  await removeItem('activity');
  // The focus coach's nudge learning is learning too; sessions and positions are the reader's own history.
  await updateStudy((study) => ({ ...study, nudge: { kept: 0, undone: 0 } }));
}

// ---------------------------------------------------------------------------
// Activity log (M6).

/** Older events are dropped beyond this; the log is for explanation, not history. */
export const MAX_ACTIVITY = 200;

/** Appends to a log, keeping only the newest MAX_ACTIVITY events. */
export function appendActivity(log: readonly ActivityEvent[], event: ActivityEvent): ActivityEvent[] {
  return [...log, event].slice(-MAX_ACTIVITY);
}

function isActivityEvent(value: unknown): value is ActivityEvent {
  return (
    isRecord(value) &&
    typeof value.at === 'string' &&
    typeof value.site === 'string' &&
    typeof value.kind === 'string' &&
    INTERVENTION_IDS.includes(value.id as InterventionId) &&
    typeof value.reason === 'string'
  );
}

export async function getActivity(): Promise<ActivityEvent[]> {
  const stored = await getItem('activity');
  return Array.isArray(stored) ? stored.filter(isActivityEvent).slice(-MAX_ACTIVITY) : [];
}

export async function addActivity(event: ActivityEvent): Promise<void> {
  await setItem('activity', appendActivity(await getActivity(), event));
}

export function onActivityChanged(listener: (log: ActivityEvent[]) => void): () => void {
  const handler = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    const change = changes.activity;
    if (area !== 'local' || change === undefined) return;
    listener(Array.isArray(change.newValue) ? (change.newValue as unknown[]).filter(isActivityEvent) : []);
  };
  chrome.storage.onChanged.addListener(handler);
  return () => chrome.storage.onChanged.removeListener(handler);
}

// ---------------------------------------------------------------------------
// Annotations (M8): highlights, notes and flagged problems.

/** Far below Chrome's 10 MB quota even with long notes. */
export const MAX_HIGHLIGHTS = 2000;
export const MAX_FLAGS = 2000;
export const MAX_QUOTE = 500;
export const MAX_NOTE = 2000;

const text = (value: unknown, max: number): string | null => (typeof value === 'string' ? value.slice(0, max) : null);

function sanitiseHighlight(value: unknown): PageHighlight | null {
  if (!isRecord(value)) return null;
  const id = text(value.id, 100);
  const page = text(value.page, 2000);
  const quote = text(value.quote, MAX_QUOTE);
  if (!id || !page || !quote) return null;
  return {
    id,
    page,
    site: text(value.site, 300) ?? '',
    title: text(value.title, 200) ?? '',
    createdAt: text(value.createdAt, 40) ?? '',
    quote,
    prefix: text(value.prefix, 64) ?? '',
    suffix: text(value.suffix, 64) ?? '',
    colour: HIGHLIGHT_COLOURS.includes(value.colour as HighlightColour) ? (value.colour as HighlightColour) : 'yellow',
    note: text(value.note, MAX_NOTE) ?? '',
  };
}

function sanitiseFlag(value: unknown): ElementFlag | null {
  if (!isRecord(value)) return null;
  const id = text(value.id, 100);
  const page = text(value.page, 2000);
  if (!id || !page || !FLAG_ISSUES.includes(value.issue as FlagIssue)) return null;
  return {
    id,
    page,
    site: text(value.site, 300) ?? '',
    title: text(value.title, 200) ?? '',
    createdAt: text(value.createdAt, 40) ?? '',
    selector: text(value.selector, 1000) ?? '',
    element: text(value.element, 200) ?? '',
    issue: value.issue as FlagIssue,
    comment: text(value.comment, MAX_NOTE) ?? '',
  };
}

export function sanitiseAnnotations(stored: unknown): Annotations {
  const raw = isRecord(stored) ? stored : {};
  const list = <T>(value: unknown, clean: (item: unknown) => T | null, max: number): T[] =>
    Array.isArray(value) ? value.map(clean).filter((item): item is T => item !== null).slice(-max) : [];
  return {
    highlights: list(raw.highlights, sanitiseHighlight, MAX_HIGHLIGHTS),
    flags: list(raw.flags, sanitiseFlag, MAX_FLAGS),
  };
}

export async function getAnnotations(): Promise<Annotations> {
  return sanitiseAnnotations(await getItem('annotations'));
}

/** Read, change and save in one step. Returns what was saved. */
export async function updateAnnotations(change: (current: Annotations) => Annotations): Promise<Annotations> {
  const next = sanitiseAnnotations(change(await getAnnotations()));
  await setItem('annotations', next);
  return next;
}

export function onAnnotationsChanged(listener: (annotations: Annotations) => void): () => void {
  const handler = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    const change = changes.annotations;
    if (area !== 'local' || change === undefined) return;
    listener(sanitiseAnnotations(change.newValue));
  };
  chrome.storage.onChanged.addListener(handler);
  return () => chrome.storage.onChanged.removeListener(handler);
}

// ---------------------------------------------------------------------------
// Read aloud (M8.5): speed, pitch and voice, sanitised like everything else.

export async function getReadAloud(): Promise<ReadAloudSettings> {
  return sanitiseReadAloud(await getItem('readAloud'));
}

export async function setReadAloud(value: ReadAloudSettings): Promise<void> {
  await setItem('readAloud', sanitiseReadAloud(value));
}

// ---------------------------------------------------------------------------
// Feature flags (demo phase): missing or damaged entries mean "on".

export async function getFlags(): Promise<FeatureFlags> {
  return sanitiseFlags(await getItem('featureFlags'));
}

export async function setFlags(value: FeatureFlags): Promise<void> {
  await setItem('featureFlags', sanitiseFlags(value));
}

export function onFlagsChanged(listener: (flags: FeatureFlags) => void): () => void {
  const handler = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    const change = changes.featureFlags;
    if (area !== 'local' || change === undefined) return;
    listener(sanitiseFlags(change.newValue));
  };
  chrome.storage.onChanged.addListener(handler);
  return () => chrome.storage.onChanged.removeListener(handler);
}

// ---------------------------------------------------------------------------
// Command box (feature C): recent actions and confirmed examples.

/** Recent actions shown first in the command box. */
export const MAX_RECENT_COMMANDS = 5;
/** Confirmed phrases kept for training; oldest dropped first. */
export const MAX_INTENT_EXAMPLES = 300;
/** Longest phrase kept (a request, not a document). */
export const MAX_REQUEST_LENGTH = 200;

export function sanitiseCommands(stored: unknown): CommandMemory {
  const raw = isRecord(stored) ? stored : {};
  const recent = Array.isArray(raw.recent)
    ? [...new Set(raw.recent.filter((id): id is string => typeof id === 'string' && /^[a-z-]{1,40}$/.test(id)))].slice(0, MAX_RECENT_COMMANDS)
    : [];
  const examples: IntentExample[] = [];
  if (Array.isArray(raw.examples)) {
    for (const item of raw.examples) {
      if (!isRecord(item)) continue;
      const text = typeof item.text === 'string' ? item.text.trim().slice(0, MAX_REQUEST_LENGTH) : '';
      const intent = COMMAND_ACTIONS.includes(item.intent as CommandAction) ? (item.intent as CommandAction) : null;
      const at = typeof item.at === 'string' && !Number.isNaN(Date.parse(item.at)) ? item.at : null;
      if (text !== '' && intent && at) examples.push({ text, intent, at });
    }
  }
  return { recent, examples: examples.slice(-MAX_INTENT_EXAMPLES) };
}

export async function getCommandMemory(): Promise<CommandMemory> {
  return sanitiseCommands(await getItem('commands'));
}

export async function updateCommandMemory(change: (current: CommandMemory) => CommandMemory): Promise<CommandMemory> {
  const next = sanitiseCommands(change(await getCommandMemory()));
  await setItem('commands', next);
  return next;
}

/** Puts an action first in "recently used". */
export function rememberCommand(memory: CommandMemory, id: string): CommandMemory {
  return { ...memory, recent: [id, ...memory.recent.filter((other) => other !== id)].slice(0, MAX_RECENT_COMMANDS) };
}

/** Keeps a phrase the user confirmed with "Did you mean…?" as a labelled example. */
export function addIntentExample(memory: CommandMemory, text: string, intent: CommandAction, now = new Date()): CommandMemory {
  const clean = text.trim().slice(0, MAX_REQUEST_LENGTH);
  if (clean === '') return memory;
  return { ...memory, examples: [...memory.examples, { text: clean, intent, at: now.toISOString() }].slice(-MAX_INTENT_EXAMPLES) };
}

// ---------------------------------------------------------------------------
// Study mode (feature E): the running session, summaries, reading positions.

export const MAX_TASKS = 50;
export const MAX_READING_POSITIONS = 100;
export const MAX_TASK_LENGTH = 120;
/** Reading positions older than this are forgotten. */
export const POSITION_DAYS = 30;
/** A task's timer when none was given. */
export const DEFAULT_TASK_MINUTES = 25;
export const MAX_TASK_MINUTES = 180;

const finite = (value: unknown, min: number, max: number): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : null;
const shortText = (value: unknown, max: number): string => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const HASH = /^[0-9a-z]{1,16}$/;
const ID = /^[\w-]{1,40}$/;

function sanitiseSession(raw: unknown, taskIds: ReadonlySet<string>): StudySession | null {
  if (!isRecord(raw)) return null;
  const startedAt = finite(raw.startedAt, 0, 8.64e15);
  const page = typeof raw.page === 'string' && HASH.test(raw.page) ? raw.page : null;
  const id = typeof raw.id === 'string' && ID.test(raw.id) ? raw.id : null;
  if (startedAt === null || page === null || id === null) return null;
  const taskId = typeof raw.taskId === 'string' && taskIds.has(raw.taskId) ? raw.taskId : null;
  return {
    id,
    startedAt,
    page,
    taskId,
    taskEndsAt: taskId === null ? 0 : (finite(raw.taskEndsAt, 0, 8.64e15) ?? 0),
    driftMoments: Math.round(finite(raw.driftMoments, 0, 1000) ?? 0),
    nudges: Math.round(finite(raw.nudges, 0, 1000) ?? 0),
  };
}

function sanitiseTask(raw: unknown): StudyTask | null {
  if (!isRecord(raw)) return null;
  const id = typeof raw.id === 'string' && ID.test(raw.id) ? raw.id : null;
  const text = shortText(raw.text, MAX_TASK_LENGTH);
  if (id === null || text === '') return null;
  const minutes = raw.minutes === null || raw.minutes === undefined ? null : finite(raw.minutes, 1, MAX_TASK_MINUTES);
  return { id, text, minutes: minutes === null ? null : Math.round(minutes), done: raw.done === true, createdAt: finite(raw.createdAt, 0, 8.64e15) ?? 0 };
}

function sanitisePosition(raw: unknown, now: number): ReadingPosition | null {
  if (!isRecord(raw)) return null;
  const page = typeof raw.page === 'string' && HASH.test(raw.page) ? raw.page : null;
  const at = finite(raw.at, 0, now + 60_000);
  const quote = typeof raw.quote === 'string' ? raw.quote.slice(0, 80) : '';
  if (page === null || at === null || quote.trim() === '' || now - at > POSITION_DAYS * 86_400_000) return null;
  return {
    page,
    quote,
    prefix: typeof raw.prefix === 'string' ? raw.prefix.slice(-CONTEXT_LIMIT) : '',
    suffix: typeof raw.suffix === 'string' ? raw.suffix.slice(0, CONTEXT_LIMIT) : '',
    progress: finite(raw.progress, 0, 1) ?? 0,
    at,
  };
}
const CONTEXT_LIMIT = 32;

export function sanitiseStudy(stored: unknown, now = Date.now()): StudyMemory {
  const raw = isRecord(stored) ? stored : {};
  const list = <T>(value: unknown, clean: (item: unknown) => T | null): T[] =>
    Array.isArray(value) ? value.map(clean).filter((item): item is T => item !== null) : [];
  const positions = new Map<string, ReadingPosition>();
  for (const position of list(raw.positions, (item) => sanitisePosition(item, now))) positions.set(position.page, position);
  const tasks = new Map<string, StudyTask>();
  for (const task of list(raw.tasks, sanitiseTask)) if (!tasks.has(task.id)) tasks.set(task.id, task);
  const kept = [...tasks.values()].slice(-MAX_TASKS);
  const nudge = isRecord(raw.nudge) ? raw.nudge : {};
  return {
    active: sanitiseSession(raw.active, new Set(kept.map((task) => task.id))),
    tasks: kept,
    positions: [...positions.values()].slice(-MAX_READING_POSITIONS),
    nudge: {
      kept: Math.round(finite(nudge.kept, 0, MAX_COUNT) ?? 0),
      undone: Math.round(finite(nudge.undone, 0, MAX_COUNT) ?? 0),
    },
  };
}

export async function getStudy(): Promise<StudyMemory> {
  return sanitiseStudy(await getItem('study'));
}

export async function updateStudy(change: (current: StudyMemory) => StudyMemory): Promise<StudyMemory> {
  const next = sanitiseStudy(change(await getStudy()));
  await setItem('study', next);
  return next;
}

export function onStudyChanged(listener: (study: StudyMemory) => void): () => void {
  const handler = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    const change = changes.study;
    if (area !== 'local' || change === undefined) return;
    listener(sanitiseStudy(change.newValue));
  };
  chrome.storage.onChanged.addListener(handler);
  return () => chrome.storage.onChanged.removeListener(handler);
}

/** Saves where the reader is on a page (one per page, newest last). */
export function rememberPosition(study: StudyMemory, position: ReadingPosition): StudyMemory {
  const others = study.positions.filter((item) => item.page !== position.page);
  return { ...study, positions: [...others, position].slice(-MAX_READING_POSITIONS) };
}
