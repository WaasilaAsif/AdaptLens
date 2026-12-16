// @vitest-environment jsdom
// M7 hardening: bad stored data, bad message fields, odd documents and
// repeated failures must never crash or freeze a tab.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installFakeChrome } from './fake-chrome';
import { chooseArm, sampleBeta, sampleGamma, seededRandom } from '../../src/intelligence/bandit';
import {
  getActivity,
  getUserModel,
  MAX_COUNT,
  migrateUserModel,
  sanitiseAdaptations,
  sanitiseSettings,
  DEFAULT_SETTINGS,
  setItem,
} from '../../src/shared/storage';
import { isMessage } from '../../src/shared/messages';
import { failSafe, isAdaptableDocument, MAX_FAILURES } from '../../src/content/guard';
import { analysisInterval, MAX_ANALYSIS_EVERY_MS } from '../../src/content/sensing/features';
import { buildZoomFallbackCss } from '../../src/content/page-zoom';
import { buildLowVisionCss } from '../../src/content/interventions/low-vision';
import { interventions, toggleIntervention, undoAll } from '../../src/content/interventions/registry';
import { loadSample } from './load-sample';

describe('the Beta sampler never freezes on a bad count', () => {
  it.each([Number.NaN, -3, 0, Number.POSITIVE_INFINITY])('Gamma(%s) returns a finite positive number', (shape) => {
    const value = sampleGamma(shape, seededRandom(1));
    expect(Number.isFinite(value)).toBe(true);
    expect(value).toBeGreaterThan(0);
  });

  it('Beta with bad counts still lies in 0–1', () => {
    const value = sampleBeta(Number.NaN, -1, seededRandom(2));
    expect(value).toBeGreaterThanOrEqual(0);
    expect(value).toBeLessThanOrEqual(1);
  });
});

describe('stored data is sanitised when read', () => {
  beforeEach(() => {
    installFakeChrome();
  });

  it('a corrupted user model becomes a valid one', () => {
    const model = migrateUserModel({
      version: 2,
      traits: ['attention', 'telepathy', 42, 'attention'],
      preferences: {
        'news/struggling': { 'focus-mode': { kept: 'lots', undone: -4 }, 'mind-reading': { kept: 3, undone: 0 } },
        'docs/maybe': { 'reading-ruler': { kept: 1e9, undone: Number.NaN } },
        'moon/maybe': { 'focus-mode': { kept: 1, undone: 1 } },
        'news/ok': { 'focus-mode': { kept: 1, undone: 1 } },
      },
      blocked: { news: ['reader-view', 'reader-view', 'nonsense'], moon: ['focus-mode'], docs: 'focus-mode' },
      options: { 'low-vision': { theme: 'dark', zoomPercent: 150 }, 'focus-mode': 'big', bogus: {} },
    });
    expect(model).toEqual({
      version: 2,
      traits: ['attention'],
      preferences: {
        'news/struggling': { 'focus-mode': { kept: 0, undone: 0 } },
        'docs/maybe': { 'reading-ruler': { kept: MAX_COUNT, undone: 0 } },
      },
      blocked: { news: ['reader-view'] },
      options: { 'low-vision': { theme: 'dark', zoomPercent: 150 } },
    });
  });

  it('anything that is not a model becomes the empty model', () => {
    for (const junk of [null, 'model', 42, [], { version: 99 }]) {
      expect(migrateUserModel(junk)).toEqual({ version: 2, traits: [], preferences: {}, blocked: {}, options: {} });
    }
  });

  it('the bandit still works on a model that was corrupted in storage', async () => {
    await setItem('userModel', { version: 2, preferences: { 'other/maybe': { 'focus-mode': { kept: Number.NaN, undone: -1 } } } } as never);
    const choice = chooseArm(await getUserModel(), { category: 'other', bucket: 'maybe', active: [] }, seededRandom(3));
    expect(choice).not.toBeNull();
  });

  it('settings with wrong types fall back to defaults', () => {
    expect(
      sanitiseSettings({
        consented: 'yes',
        automationLevel: 'reckless',
        pausedSites: ['a.example', 7, '', 'a.example'],
        debugPanel: true,
        labellingMode: null,
        labellingIntervalSec: -10,
      }),
    ).toEqual({ ...DEFAULT_SETTINGS, pausedSites: ['a.example'], debugPanel: true });
    expect(sanitiseSettings(undefined)).toEqual(DEFAULT_SETTINGS);
  });

  it('saved adaptations keep only known ids with object options', () => {
    expect(sanitiseAdaptations({ 'reading-ruler': {}, 'focus-mode': 3, teleport: {} })).toEqual({ 'reading-ruler': {} });
    expect(sanitiseAdaptations('nope')).toEqual({});
  });

  it('malformed activity entries are dropped', async () => {
    const good = { at: '2026-12-11T10:00:00Z', site: 'a.example', kind: 'kept', id: 'focus-mode', reason: '' };
    await setItem('activity', [good, { at: 1 }, null, { ...good, id: 'bogus' }] as never);
    expect(await getActivity()).toEqual([good]);
  });
});

describe('message fields are checked', () => {
  it('page zoom requests must be 100–300 % or null', () => {
    expect(isMessage({ type: 'SET_PAGE_ZOOM', percent: 150 })).toBe(true);
    expect(isMessage({ type: 'SET_PAGE_ZOOM', percent: null })).toBe(true);
    expect(isMessage({ type: 'SET_PAGE_ZOOM', percent: 5000 })).toBe(false);
    expect(isMessage({ type: 'SET_PAGE_ZOOM', percent: '150' })).toBe(false);
    expect(isMessage({ type: 'SET_PAGE_ZOOM' })).toBe(false);
  });

  describe('intervention options', () => {
    afterEach(() => undoAll());

    it('an inherited property name is not a colour theme', () => {
      loadSample('dense-article.html');
      for (const theme of ['toString', 'constructor', '__proto__']) {
        toggleIntervention('low-vision', true, { theme });
        expect(interventions['low-vision'].currentOptions()?.theme).toBe('dark');
      }
      expect(buildLowVisionCss({ theme: 'dark', zoomPercent: 150 })).not.toMatch(/function|undefined/);
    });

    it('a broken focus-session end time means no timer', () => {
      loadSample('cluttered.html');
      toggleIntervention('focus-mode', true, { sessionEndsAt: Number.NaN });
      expect(interventions['focus-mode'].currentOptions()?.sessionEndsAt).toBe(0);
    });
  });
});

describe('content-script guards', () => {
  it('adapts HTML documents but not SVG or XML files', () => {
    expect(isAdaptableDocument(document)).toBe(true);
    const svg = new DOMParser().parseFromString('<svg xmlns="http://www.w3.org/2000/svg"></svg>', 'image/svg+xml');
    expect(isAdaptableDocument(svg)).toBe(false);
    const xml = new DOMParser().parseFromString('<feed><title>x</title></feed>', 'application/xml');
    expect(isAdaptableDocument(xml)).toBe(false);
  });

  it('a task that keeps failing is stopped after a few tries; a success resets the count', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const giveUp = vi.fn();
    let fail = true;
    let runs = 0;
    const task = failSafe('test', () => {
      runs += 1;
      if (fail) throw new Error('boom');
    }, giveUp);

    task();
    fail = false;
    task(); // success: count resets
    fail = true;
    for (let i = 0; i < MAX_FAILURES; i++) task();
    expect(giveUp).toHaveBeenCalledTimes(1);
    task();
    expect(runs).toBe(2 + MAX_FAILURES); // nothing runs after giving up
    warn.mockRestore();
  });

  it('page analysis runs less often on pages where it is slow', () => {
    expect(analysisInterval(5)).toBe(30_000);
    expect(analysisInterval(200)).toBe(100_000);
    expect(analysisInterval(5000)).toBe(MAX_ANALYSIS_EVERY_MS);
  });

  it('magnification is not in the low-vision stylesheet (browser zoom does it); CSS zoom is only a fallback', () => {
    expect(buildLowVisionCss({ theme: 'dark', zoomPercent: 200 })).not.toContain('zoom');
    expect(buildZoomFallbackCss(200)).toContain('zoom: 2 !important');
  });
});
