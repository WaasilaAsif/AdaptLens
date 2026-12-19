import { describe, expect, it } from 'vitest';
import {
  AHEAD_AT,
  APPLY_AT,
  COOLDOWN_AFTER_NO_MS,
  COOLDOWN_MS,
  MAX_ACTIONS_PER_PAGE,
  decide,
  interruptionCost,
  type ControllerInput,
} from '../../src/intelligence/controller';
import { INITIAL_STATE } from '../../src/intelligence/user-model';

/** A reader clearly struggling, on a settled page, nothing in the way. */
function input(patch: Partial<ControllerInput> = {}, interruption: Partial<ControllerInput['interruption']> = {}): ControllerInput {
  return {
    level: 'automatic',
    paused: false,
    struggle: { probability: 0.9, lastRaw: 0.9, bucket: 'struggling', updates: 10 },
    pageDifficulty: 0.5,
    choice: { id: 'focus-mode', sample: 0.8, expected: 0.8, kept: 8, undone: 2 },
    choiceChangesText: false,
    interruption: {
      typing: false,
      ownUiShowing: false,
      mediaPlaying: false,
      msSincePageLoad: 120_000,
      msSinceLastAction: Number.POSITIVE_INFINITY,
      lastWasRejected: false,
      actionsThisPage: 0,
      ...interruption,
    },
    ...patch,
  };
}

describe('initiative controller', () => {
  it('applies when benefit is high, the moment is good and the user allows it', () => {
    const decision = decide(input());
    expect(decision.kind).toBe('apply');
    if (decision.kind === 'apply') expect(decision.benefit).toBeCloseTo(0.72);
  });

  it('respects the automation level as a hard cap', () => {
    expect(decide(input({ level: 'suggest' })).kind).toBe('suggest');
    expect(decide(input({ level: 'manual' })).kind).toBe('wait');
  });

  it('never acts on paused sites, while typing, or over its own UI', () => {
    expect(decide(input({ paused: true })).kind).toBe('wait');
    expect(decide(input({}, { typing: true })).kind).toBe('wait');
    expect(decide(input({}, { ownUiShowing: true })).kind).toBe('wait');
  });

  it('waits when the reader is fine', () => {
    expect(decide(input({ struggle: { probability: 0.2, lastRaw: 0.2, bucket: 'ok', updates: 5 } })).kind).toBe('wait');
  });

  it('only suggests (never applies) when unsure: "maybe" bucket or a so-so adaptation', () => {
    expect(decide(input({ struggle: { probability: 0.55, lastRaw: 0.55, bucket: 'maybe', updates: 5 } })).kind).toBe('suggest');
    // Benefit 0.9 × 0.5 = 0.45: above the suggest bar, below the apply bar.
    const unsure = decide(input({ choice: { id: 'focus-mode', sample: 0.5, expected: 0.5, kept: 1, undone: 1 } }));
    expect(unsure.kind).toBe('suggest');
    expect(0.45).toBeLessThan(APPLY_AT);
  });

  it('never applies reader view by itself (it replaces how the text is shown)', () => {
    expect(decide(input({ choiceChangesText: true })).kind).toBe('suggest');
  });

  it('raises the bar when interrupting is costly', () => {
    expect(interruptionCost({ ...input().interruption, mediaPlaying: true })).toBeGreaterThan(0.4);
    // Same benefit (0.45) that was a suggestion becomes a wait while a video plays.
    const soso = { choice: { id: 'focus-mode' as const, sample: 0.5, expected: 0.5, kept: 1, undone: 1 } };
    expect(decide(input(soso, { mediaPlaying: true })).kind).toBe('wait');
  });

  it('cools down after acting, longer after a "no", and stops after the page limit', () => {
    expect(decide(input({}, { msSinceLastAction: COOLDOWN_MS - 1000 })).kind).toBe('wait');
    expect(decide(input({}, { msSinceLastAction: COOLDOWN_MS + 1000 })).kind).not.toBe('wait');
    expect(decide(input({}, { msSinceLastAction: COOLDOWN_MS + 1000, lastWasRejected: true })).kind).toBe('wait');
    expect(decide(input({}, { msSinceLastAction: COOLDOWN_AFTER_NO_MS + 1000, lastWasRejected: true })).kind).not.toBe('wait');
    expect(decide(input({}, { actionsThisPage: MAX_ACTIONS_PER_PAGE })).kind).toBe('wait');
  });

  it('lets the reader settle into a new page', () => {
    expect(decide(input({}, { msSincePageLoad: 3000 })).kind).toBe('wait');
  });

  it('may suggest early on a page that looks very hard, but never applies on looks alone', () => {
    const early = decide(input({ struggle: INITIAL_STATE, pageDifficulty: 0.95 }, { msSincePageLoad: 15_000 }));
    expect(early.kind).toBe('suggest');
    if (early.kind === 'suggest') expect(early.basedOnPage).toBe(true);
    expect(decide(input({ struggle: INITIAL_STATE, pageDifficulty: 0.5 }, { msSincePageLoad: 15_000 })).kind).toBe('wait');
    // After the first minute the page's look alone no longer counts.
    expect(decide(input({ struggle: INITIAL_STATE, pageDifficulty: 0.95 }, { msSincePageLoad: 90_000 })).kind).toBe('wait');
  });

  it("prefers the reader's own behaviour over the page's look once there is any", () => {
    // Reading says "struggling" (0.86); the page looks even harder (0.94). The
    // decision rests on the reading evidence, so it may apply automatically.
    const decision = decide(input({ struggle: { probability: 0.86, lastRaw: 0.86, bucket: 'struggling', updates: 3 }, pageDifficulty: 0.94 }, { msSincePageLoad: 20_000 }));
    expect(decision.kind).toBe('apply');
  });

  it('waits when there is nothing to offer, and always says why', () => {
    const decision = decide(input({ choice: null }));
    expect(decision.kind).toBe('wait');
    expect(decision.reason.length).toBeGreaterThan(5);
  });

  describe('a hard part just ahead (hard-parts map)', () => {
    /** A reader doing fine so far, about to reach a hard section. */
    const fine = { probability: 0.2, lastRaw: 0.2, bucket: 'ok' as const, updates: 10 };

    it('may suggest before the reader gets there, and says why', () => {
      const decision = decide(input({ level: 'suggest', struggle: fine, hardAhead: { score: 0.8 } }));
      expect(decision.kind).toBe('suggest');
      if (decision.kind === 'suggest') {
        expect(decision.basis).toBe('ahead');
        expect(decision.basedOnPage).toBe(true);
        expect(decision.benefit).toBeCloseTo(0.64);
        expect(decision.reason).toMatch(/^hard part ahead; /);
      }
    });

    it('never applies anything on a hard part ahead, even on "Make changes for me"', () => {
      const decision = decide(input({ level: 'automatic', struggle: fine, hardAhead: { score: 1 } }));
      expect(decision.kind).toBe('suggest');
    });

    it('does not push an automatic change over the bar', () => {
      // Reading evidence alone: 0.6 × 0.8 = 0.48 < 0.55. A hard part ahead must not lift it to "apply".
      const struggling = { probability: 0.6, lastRaw: 0.6, bucket: 'struggling' as const, updates: 10 };
      const decision = decide(input({ struggle: struggling, hardAhead: { score: 1 } }));
      expect(decision.kind).toBe('suggest');
      if (decision.kind === 'suggest') expect(decision.basis).toBe('reading');
    });

    it('ignores a mildly hard part, and keeps every hard rule', () => {
      expect(decide(input({ struggle: fine, hardAhead: { score: AHEAD_AT - 0.01 } })).kind).toBe('wait');
      expect(decide(input({ struggle: fine, hardAhead: { score: 0.9 } }, { typing: true })).kind).toBe('wait');
      expect(decide(input({ struggle: fine, hardAhead: { score: 0.9 } }, { msSinceLastAction: 1000 })).kind).toBe('wait');
      expect(decide(input({ level: 'manual', struggle: fine, hardAhead: { score: 0.9 } })).kind).toBe('wait');
      expect(decide(input({ struggle: fine, hardAhead: null })).kind).toBe('wait');
    });
  });
});
