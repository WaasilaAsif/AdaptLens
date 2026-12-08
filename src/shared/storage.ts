// Typed helpers over chrome.storage.local. All AdaptLens data lives here, on the device.
import type {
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
  userModel: { version: 1, traits: [], preferences: {} },
};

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

/** Deletes everything AdaptLens has stored (dashboard "delete all data"). */
export async function clearAll(): Promise<void> {
  await chrome.storage.local.clear();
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

export async function getUserModel(): Promise<StoredUserModel> {
  return getItem('userModel');
}

export async function setTraits(traits: Trait[]): Promise<void> {
  // Sorted and de-duplicated so the same answers always store the same value.
  const next = { ...(await getUserModel()), traits: [...new Set(traits)].sort() };
  await setItem('userModel', next);
}

export function onUserModelChanged(listener: (model: StoredUserModel) => void): () => void {
  const handler = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    const change = changes.userModel;
    if (area !== 'local' || change === undefined) return;
    listener((change.newValue as StoredUserModel | undefined) ?? structuredClone(DEFAULTS.userModel));
  };
  chrome.storage.onChanged.addListener(handler);
  return () => chrome.storage.onChanged.removeListener(handler);
}
