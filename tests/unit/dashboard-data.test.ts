import { beforeEach, describe, expect, it } from 'vitest';
import { installFakeChrome } from './fake-chrome';
import { badgeColours, badgeLook } from '../../src/shared/badge';

const BADGE_COLORS = badgeColours();
import {
  addActivity,
  appendActivity,
  clearAll,
  exportAllData,
  getActivity,
  getSettings,
  getUserModel,
  MAX_ACTIVITY,
  resetLearning,
  setAdaptation,
  setItem,
  updateSettings,
} from '../../src/shared/storage';
import { forgetOptions, unblockAdaptation, blockAdaptation, rememberOptions } from '../../src/intelligence/user-model';
import type { ActivityEvent, StoredUserModel } from '../../src/shared/types';

const EMPTY: StoredUserModel = { version: 2, traits: [], preferences: {}, blocked: {}, options: {} };
const event = (n: number): ActivityEvent => ({
  at: new Date(2026, 11, 10, 0, 0, n).toISOString(),
  site: 'example.org',
  kind: 'suggested',
  id: 'focus-mode',
  reason: `reason ${n}`,
});

const LEARNED: StoredUserModel = {
  version: 2,
  traits: ['attention'],
  preferences: { 'news/struggling': { 'focus-mode': { kept: 3, undone: 1 } } },
  blocked: { news: ['reader-view'] },
  options: { 'low-vision': { theme: 'dark', zoomPercent: 150 } },
};

describe('toolbar badge', () => {
  it('counts adaptations, blue for the user\'s own', () => {
    expect(badgeLook({ count: 2, byAdaptLens: 0, paused: false })).toEqual({
      text: '2',
      color: BADGE_COLORS.user,
      title: 'AdaptLens: 2 adaptations on',
    });
  });

  it('turns purple and says so when AdaptLens made a change itself', () => {
    const look = badgeLook({ count: 1, byAdaptLens: 1, paused: false });
    expect(look.color).toBe(BADGE_COLORS.adaptlens);
    expect(look.title).toBe('AdaptLens: 1 adaptation on (1 by AdaptLens on this tab)');
  });

  it('shows "II" on a paused site and nothing on an untouched page', () => {
    expect(badgeLook({ count: 0, byAdaptLens: 0, paused: true }).text).toBe('II');
    expect(badgeLook({ count: 0, byAdaptLens: 0, paused: false }).text).toBe('');
  });
});

describe('activity log', () => {
  beforeEach(() => {
    installFakeChrome();
  });

  it('keeps only the newest events', () => {
    let log: ActivityEvent[] = [];
    for (let n = 0; n < MAX_ACTIVITY + 5; n++) log = appendActivity(log, event(n));
    expect(log).toHaveLength(MAX_ACTIVITY);
    expect(log[0]!.reason).toBe('reason 5');
    expect(log.at(-1)!.reason).toBe(`reason ${MAX_ACTIVITY + 4}`);
  });

  it('is saved in storage', async () => {
    await addActivity(event(1));
    await addActivity(event(2));
    expect((await getActivity()).map((e) => e.reason)).toEqual(['reason 1', 'reason 2']);
  });
});

describe('dashboard controls', () => {
  beforeEach(() => {
    installFakeChrome();
  });

  it('unblock and forget change only what they name', () => {
    const blocked = blockAdaptation(blockAdaptation(EMPTY, 'news', 'reader-view'), 'news', 'focus-mode');
    expect(unblockAdaptation(blocked, 'news', 'reader-view').blocked).toEqual({ news: ['focus-mode'] });
    expect(unblockAdaptation(unblockAdaptation(blocked, 'news', 'reader-view'), 'news', 'focus-mode').blocked).toEqual({});
    const remembered = rememberOptions(rememberOptions(EMPTY, 'reading-ruler', {}), 'low-vision', { theme: 'dark', zoomPercent: 150 });
    expect(Object.keys(forgetOptions(remembered, 'low-vision').options)).toEqual(['reading-ruler']);
  });

  it('reset forgets what was learned but keeps reading needs and settings', async () => {
    await setItem('userModel', LEARNED);
    await addActivity(event(1));
    await updateSettings({ consented: true, automationLevel: 'automatic' });
    await resetLearning();
    expect(await getUserModel()).toEqual({ ...EMPTY, traits: ['attention'] });
    expect(await getActivity()).toEqual([]);
    expect((await getSettings()).automationLevel).toBe('automatic');
  });

  it('export holds everything stored, with defaults filled in', async () => {
    await setItem('userModel', LEARNED);
    await addActivity(event(1));
    await setAdaptation('reading-ruler', {});
    await updateSettings({ consented: true });
    const exported = await exportAllData(new Date('2026-12-10T12:00:00Z'));
    expect(exported.format).toBe(1);
    expect(exported.exportedAt).toBe('2026-12-10T12:00:00.000Z');
    expect(Object.keys(exported.data).sort()).toEqual(['activity', 'adaptations', 'annotations', 'commands', 'featureFlags', 'labels', 'readAloud', 'settings', 'study', 'userModel']);
    expect(exported.data.annotations).toEqual({ highlights: [], flags: [] });
    expect(exported.data.study).toEqual({ active: null, tasks: [], positions: [], nudge: { kept: 0, undone: 0 } });
    expect(exported.data.commands).toEqual({ recent: [], examples: [] });
    expect(exported.data.userModel).toEqual(LEARNED);
    expect(exported.data.adaptations).toEqual({ 'reading-ruler': {} });
    expect(exported.data.labels).toEqual([]);
    expect(exported.data.settings.consented).toBe(true);
  });

  it('delete everything also removes consent', async () => {
    await setItem('userModel', LEARNED);
    await updateSettings({ consented: true });
    await clearAll();
    expect((await getSettings()).consented).toBe(false);
    expect(await getUserModel()).toEqual(EMPTY);
  });
});
