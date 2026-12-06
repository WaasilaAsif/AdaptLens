import { beforeEach, describe, expect, it, vi } from 'vitest';
import { installFakeChrome } from './fake-chrome';
import {
  DEFAULT_SETTINGS,
  clearAll,
  getItem,
  getSettings,
  onSettingsChanged,
  removeItem,
  updateSettings,
} from '../../src/shared/storage';

let store: Record<string, unknown>;

beforeEach(() => {
  store = installFakeChrome().data;
});

describe('storage helpers', () => {
  it('returns defaults when nothing is stored', async () => {
    expect(await getSettings()).toEqual(DEFAULT_SETTINGS);
  });

  it('returns a copy of the defaults, so callers cannot change them', async () => {
    const settings = await getItem('settings');
    settings.pausedSites.push('example.com');
    expect(DEFAULT_SETTINGS.pausedSites).toEqual([]);
  });

  it('updateSettings merges a patch and persists it', async () => {
    await updateSettings({ consented: true });
    const after = await updateSettings({ automationLevel: 'automatic' });
    expect(after).toEqual({ ...DEFAULT_SETTINGS, consented: true, automationLevel: 'automatic' });
    expect(await getSettings()).toEqual(after);
  });

  it('fills in fields missing from older saved settings', async () => {
    store.settings = { consented: true };
    expect(await getSettings()).toEqual({ ...DEFAULT_SETTINGS, consented: true });
  });

  it('removeItem and clearAll bring back the defaults', async () => {
    await updateSettings({ consented: true });
    await removeItem('settings');
    expect(await getSettings()).toEqual(DEFAULT_SETTINGS);

    await updateSettings({ consented: true });
    await clearAll();
    expect(await getSettings()).toEqual(DEFAULT_SETTINGS);
  });

  it('onSettingsChanged fires with merged settings and can unsubscribe', async () => {
    const listener = vi.fn();
    const unsubscribe = onSettingsChanged(listener);
    await updateSettings({ consented: true });
    expect(listener).toHaveBeenCalledWith({ ...DEFAULT_SETTINGS, consented: true });

    unsubscribe();
    await updateSettings({ consented: false });
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe('saved adaptations (shared by all tabs)', () => {
  it('starts empty, saves and removes adaptations', async () => {
    const { getAdaptations, setAdaptation } = await import('../../src/shared/storage');
    expect(await getAdaptations()).toEqual({});

    await setAdaptation('low-vision', { theme: 'light', zoomPercent: 200 });
    await setAdaptation('reading-ruler', {});
    expect(await getAdaptations()).toEqual({
      'low-vision': { theme: 'light', zoomPercent: 200 },
      'reading-ruler': {},
    });

    await setAdaptation('low-vision', null);
    expect(await getAdaptations()).toEqual({ 'reading-ruler': {} });
  });

  it('notifies listeners with the new set', async () => {
    const { onAdaptationsChanged, setAdaptation } = await import('../../src/shared/storage');
    const listener = vi.fn();
    onAdaptationsChanged(listener);
    await setAdaptation('reading-ruler', {});
    expect(listener).toHaveBeenLastCalledWith({ 'reading-ruler': {} });
  });
});
