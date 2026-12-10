import { beforeEach, describe, expect, it } from 'vitest';
import { installFakeChrome } from './fake-chrome';
import { defaultProfileFor, priorFor, struggleThreshold } from '../../src/intelligence/rules';
import {
  HYSTERESIS,
  INITIAL_STATE,
  SMOOTHING,
  preferenceScore,
  recordOutcome,
  updateStruggleState,
  type StruggleState,
} from '../../src/intelligence/user-model';
import { PROFILE_PRESETS } from '../../src/shared/defaults';
import { getUserModel, onUserModelChanged, setTraits } from '../../src/shared/storage';
import type { StoredUserModel } from '../../src/shared/types';

const EMPTY: StoredUserModel = { version: 2, traits: [], preferences: {}, blocked: {}, options: {} };

describe('cold-start rules', () => {
  it('with no traits every adaptation starts neutral (0.5) on an ordinary site', () => {
    for (const id of ['reading-profile', 'focus-mode', 'reading-ruler', 'low-vision', 'reader-view'] as const) {
      expect(preferenceScore(EMPTY, 'other', 'struggling', id)).toBe(0.5);
    }
  });

  it('stated traits favour the adaptations that usually help', () => {
    const dyslexia = { ...EMPTY, traits: ['reading-difficulty' as const] };
    const adhd = { ...EMPTY, traits: ['attention' as const] };
    const lowVision = { ...EMPTY, traits: ['low-vision' as const] };
    expect(preferenceScore(dyslexia, 'other', 'struggling', 'reading-profile')).toBeGreaterThan(preferenceScore(dyslexia, 'other', 'struggling', 'focus-mode'));
    expect(preferenceScore(adhd, 'other', 'struggling', 'focus-mode')).toBeGreaterThan(preferenceScore(adhd, 'other', 'struggling', 'reading-profile'));
    expect(preferenceScore(lowVision, 'other', 'struggling', 'low-vision')).toBeGreaterThan(0.75);
    expect(defaultProfileFor(['reading-difficulty'])).toEqual(PROFILE_PRESETS['dyslexia-friendly']);
    expect(defaultProfileFor([])).toEqual(PROFILE_PRESETS.comfortable);
  });

  it('site categories nudge everyone (reader view is risky on forums)', () => {
    expect(preferenceScore(EMPTY, 'forum', 'struggling', 'reader-view')).toBeLessThan(0.5);
    expect(preferenceScore(EMPTY, 'news', 'struggling', 'focus-mode')).toBeGreaterThan(0.5);
    expect(priorFor([], 'other', 'focus-mode')).toEqual({ kept: 1, undone: 1 });
  });

  it('helps users with stated needs a little earlier', () => {
    expect(struggleThreshold(['attention'])).toBeLessThan(struggleThreshold([]));
  });
});

describe('learned preferences', () => {
  it('a few real undos overrule a wrong cold-start guess', () => {
    let model: StoredUserModel = { ...EMPTY, traits: ['low-vision'] };
    expect(preferenceScore(model, 'docs', 'struggling', 'low-vision')).toBeGreaterThan(0.75);
    for (let i = 0; i < 6; i++) model = recordOutcome(model, 'docs', 'struggling', 'low-vision', 'undone');
    expect(preferenceScore(model, 'docs', 'struggling', 'low-vision')).toBeLessThan(0.5);
    // Learned per context: news, and docs while only "maybe" struggling, are untouched.
    expect(preferenceScore(model, 'docs', 'maybe', 'low-vision')).toBeGreaterThan(0.75);
    expect(preferenceScore(model, 'news', 'struggling', 'low-vision')).toBeGreaterThan(0.75);
  });

  it('recordOutcome never mutates the model it is given', () => {
    const before = structuredClone(EMPTY);
    const after = recordOutcome(EMPTY, 'news', 'struggling', 'focus-mode', 'kept');
    expect(EMPTY).toEqual(before);
    expect(after.preferences['news/struggling']?.['focus-mode']).toEqual({ kept: 1, undone: 0 });
  });
});

describe('current struggle state', () => {
  const feed = (predictions: number[], traits: [] | ['attention'] = []) =>
    predictions.reduce<StruggleState>((state, p) => updateStruggleState(state, p, traits), INITIAL_STATE);

  it('takes the first prediction as is, then averages', () => {
    const first = feed([0.8]);
    expect(first.probability).toBe(0.8);
    expect(first.bucket).toBe('struggling');
    const second = updateStruggleState(first, 0.2, []);
    expect(second.probability).toBeCloseTo(0.8 + SMOOTHING * (0.2 - 0.8));
    expect(second.lastRaw).toBe(0.2);
    expect(second.updates).toBe(2);
  });

  it('one odd vector does not flip a calm reader into "struggling"', () => {
    expect(feed([0.1, 0.1, 0.1, 0.95]).bucket).not.toBe('struggling');
  });

  it('sustained high predictions do', () => {
    expect(feed([0.1, 0.9, 0.9, 0.9, 0.9]).bucket).toBe('struggling');
  });

  it('uses hysteresis: stays "struggling" until clearly below the threshold', () => {
    const struggling = feed([0.9]);
    // Just below the threshold (0.65) but within the hysteresis gap: still struggling.
    const near = { ...struggling, probability: 0.6 };
    expect(updateStruggleState(near, 0.6, []).bucket).toBe('struggling');
    // Well below threshold − HYSTERESIS: back to maybe / ok.
    const lower = updateStruggleState({ ...struggling, probability: 0.65 - HYSTERESIS - 0.1 }, 0.3, []);
    expect(lower.bucket).not.toBe('struggling');
  });

  it('buckets: ok below 0.4, maybe in between', () => {
    expect(feed([0.2]).bucket).toBe('ok');
    expect(feed([0.5]).bucket).toBe('maybe');
    // With stated needs, 0.62 already counts as struggling (threshold 0.6).
    expect(feed([0.62]).bucket).toBe('maybe');
    expect(feed([0.62], ['attention']).bucket).toBe('struggling');
  });
});

describe('user model storage', () => {
  beforeEach(() => {
    installFakeChrome();
  });

  it('starts empty, stores traits sorted without duplicates, and notifies', async () => {
    expect(await getUserModel()).toEqual(EMPTY);
    const seen: string[][] = [];
    onUserModelChanged((model) => seen.push(model.traits));
    await setTraits(['low-vision', 'attention', 'low-vision']);
    expect((await getUserModel()).traits).toEqual(['attention', 'low-vision']);
    await setTraits([]);
    expect(seen).toEqual([['attention', 'low-vision'], []]);
  });
});
