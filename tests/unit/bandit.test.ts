import { describe, expect, it } from 'vitest';
import { chooseArm, eligibleArms, sampleBeta, sampleGamma, seededRandom } from '../../src/intelligence/bandit';
import { blockAdaptation, recordOutcome } from '../../src/intelligence/user-model';
import type { InterventionId, StoredUserModel } from '../../src/shared/types';

const EMPTY: StoredUserModel = { version: 2, traits: [], preferences: {}, blocked: {}, options: {} };
const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;

describe('random sampling', () => {
  it('is repeatable with a seed', () => {
    const a = seededRandom(42);
    const b = seededRandom(42);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });

  it('Gamma samples have the right average (mean = shape)', () => {
    const random = seededRandom(1);
    for (const shape of [0.5, 1, 3, 10]) {
      const samples = Array.from({ length: 4000 }, () => sampleGamma(shape, random));
      expect(mean(samples)).toBeCloseTo(shape, 0);
      expect(samples.every((x) => x > 0)).toBe(true);
    }
  });

  it('Beta samples lie in 0–1 with mean a / (a + b)', () => {
    const random = seededRandom(2);
    for (const [a, b] of [[1, 1], [2, 8], [9, 3]] as const) {
      const samples = Array.from({ length: 4000 }, () => sampleBeta(a, b, random));
      expect(samples.every((x) => x >= 0 && x <= 1)).toBe(true);
      expect(mean(samples)).toBeCloseTo(a / (a + b), 1);
    }
  });

  it('Beta gets narrower with more evidence', () => {
    const random = seededRandom(3);
    const spread = (a: number, b: number) => {
      const samples = Array.from({ length: 2000 }, () => sampleBeta(a, b, random));
      const m = mean(samples);
      return Math.sqrt(mean(samples.map((x) => (x - m) ** 2)));
    };
    expect(spread(50, 50)).toBeLessThan(spread(2, 2) / 2);
  });
});

describe('Thompson sampling bandit', () => {
  const context = { category: 'news' as const, bucket: 'struggling' as const, active: [] as InterventionId[] };

  it('skips adaptations that are already on or blocked', () => {
    const model = blockAdaptation(EMPTY, 'news', 'reader-view');
    const arms = eligibleArms(model, { ...context, active: ['focus-mode'] });
    expect(arms).not.toContain('focus-mode');
    expect(arms).not.toContain('reader-view');
    expect(arms).toContain('reading-profile');
    // Blocks are per category.
    expect(eligibleArms(model, { ...context, category: 'docs' })).toContain('reader-view');
  });

  it('returns nothing when every arm is excluded', () => {
    const all: InterventionId[] = ['reading-profile', 'focus-mode', 'reading-ruler', 'low-vision', 'reader-view'];
    expect(chooseArm(EMPTY, { ...context, active: all })).toBeNull();
  });

  it('reports the winning arm with its expected keep-rate', () => {
    const choice = chooseArm(EMPTY, context, seededRandom(4))!;
    expect(choice.sample).toBeGreaterThanOrEqual(0);
    expect(choice.expected).toBeCloseTo(choice.kept / (choice.kept + choice.undone));
  });

  it('learns which adaptation this user keeps (simulated user)', () => {
    // Simulated user: keeps the reading ruler 80 % of the time, everything else 20 %.
    const random = seededRandom(5);
    const keepRate = (id: InterventionId) => (id === 'reading-ruler' ? 0.8 : 0.2);
    let model = EMPTY;
    const picks: InterventionId[] = [];
    for (let round = 0; round < 200; round++) {
      const choice = chooseArm(model, context, random)!;
      picks.push(choice.id);
      model = recordOutcome(model, 'news', 'struggling', choice.id, random() < keepRate(choice.id) ? 'kept' : 'undone');
    }
    const late = picks.slice(-50);
    expect(late.filter((id) => id === 'reading-ruler').length).toBeGreaterThan(35);
    // It still explored every arm early on.
    expect(new Set(picks.slice(0, 60)).size).toBeGreaterThanOrEqual(4);
  });

  it('uses cold-start traits: a low-vision user is offered high-contrast mode most often', () => {
    const random = seededRandom(6);
    const model: StoredUserModel = { ...EMPTY, traits: ['low-vision'] };
    const picks = Array.from({ length: 300 }, () => chooseArm(model, { ...context, category: 'other' }, random)!.id);
    const counts = new Map<string, number>();
    for (const id of picks) counts.set(id, (counts.get(id) ?? 0) + 1);
    const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]![0];
    expect(top).toBe('low-vision');
  });
});
