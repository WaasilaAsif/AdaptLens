// Typed helpers over chrome.storage.local. All AdaptLens data lives here, on the device.
import type { Settings, StorageShape } from './types';

export const DEFAULT_SETTINGS: Settings = {
  consented: false,
  automationLevel: 'suggest',
  pausedSites: [],
};

const DEFAULTS: StorageShape = {
  settings: DEFAULT_SETTINGS,
};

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
