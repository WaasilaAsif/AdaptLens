// Typed helpers over chrome.storage.local. All AdaptLens data lives here, on the device.
import type {
  ActivityEvent,
  InterventionId,
  InterventionOptions,
  LabelledSample,
  Settings,
  StorageShape,
  StoredUserModel,
  Trait,
} from './types';

export const DEFAULT_SETTINGS: Settings = {
  consented: false,
  automationLevel: 'suggest',
  pausedSites: [],
  debugPanel: false,
  labellingMode: false,
  labellingIntervalSec: 60,
};

const DEFAULTS: StorageShape = {
  settings: DEFAULT_SETTINGS,
  adaptations: {},
  labels: [],
  userModel: { version: 2, traits: [], preferences: {}, blocked: {}, options: {} },
  activity: [],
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
  const settings = { ...DEFAULT_SETTINGS, ...(data.settings as Partial<Settings>) };
  const userModel = migrateUserModel(data.userModel as StoredUserModel);
  return { format: DATA_EXPORT_FORMAT, exportedAt: now.toISOString(), data: { ...(data as StorageShape), settings, userModel } };
}

/**
 * Settings are merged over the defaults so that settings saved by an older
 * version still get sensible values for fields added later.
 */
export async function getSettings(): Promise<Settings> {
  const stored = await getItem('settings');
  return { ...DEFAULT_SETTINGS, ...stored };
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
    listener({ ...DEFAULT_SETTINGS, ...(change.newValue as Partial<Settings> | undefined) });
  };
  chrome.storage.onChanged.addListener(handler);
  return () => chrome.storage.onChanged.removeListener(handler);
}

// ---------------------------------------------------------------------------
// Adaptations shared by all tabs. Every content script listens for changes,
// so switching one on in the popup applies it to every open tab at once.

export async function getAdaptations(): Promise<Partial<InterventionOptions>> {
  return getItem('adaptations');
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

export function onAdaptationsChanged(
  listener: (adaptations: Partial<InterventionOptions>) => void,
): () => void {
  const handler = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    const change = changes.adaptations;
    if (area !== 'local' || change === undefined) return;
    listener((change.newValue as Partial<InterventionOptions> | undefined) ?? {});
  };
  chrome.storage.onChanged.addListener(handler);
  return () => chrome.storage.onChanged.removeListener(handler);
}

// ---------------------------------------------------------------------------
// Labelled samples from labelling mode (pilot data for training, M4).

export async function getLabels(): Promise<LabelledSample[]> {
  return getItem('labels');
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
 * Fills in fields added after the model was first saved. Version 1 (M4) had
 * per-category counts, but nothing wrote them before M5, so they are dropped.
 */
export function migrateUserModel(stored: Partial<StoredUserModel> | Record<string, unknown>): StoredUserModel {
  const model = stored as Partial<StoredUserModel>;
  return {
    version: 2,
    traits: model.traits ?? [],
    preferences: model.version === 2 ? (model.preferences ?? {}) : {},
    blocked: model.blocked ?? {},
    options: model.options ?? {},
  };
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
    listener(migrateUserModel((change.newValue as StoredUserModel | undefined) ?? structuredClone(DEFAULTS.userModel)));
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
  await updateUserModel((model) => ({ ...model, preferences: {}, blocked: {}, options: {} }));
  await removeItem('activity');
}

// ---------------------------------------------------------------------------
// Activity log (M6).

/** Older events are dropped beyond this; the log is for explanation, not history. */
export const MAX_ACTIVITY = 200;

/** Appends to a log, keeping only the newest MAX_ACTIVITY events. */
export function appendActivity(log: readonly ActivityEvent[], event: ActivityEvent): ActivityEvent[] {
  return [...log, event].slice(-MAX_ACTIVITY);
}

export async function getActivity(): Promise<ActivityEvent[]> {
  return getItem('activity');
}

export async function addActivity(event: ActivityEvent): Promise<void> {
  await setItem('activity', appendActivity(await getActivity(), event));
}

export function onActivityChanged(listener: (log: ActivityEvent[]) => void): () => void {
  const handler = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    const change = changes.activity;
    if (area !== 'local' || change === undefined) return;
    listener((change.newValue as ActivityEvent[] | undefined) ?? []);
  };
  chrome.storage.onChanged.addListener(handler);
  return () => chrome.storage.onChanged.removeListener(handler);
}
