import { describe, expect, it } from 'vitest';
import {
  newScrollBackState,
  scrollBackThreshold,
  summariseInteraction,
  updateScrollBack,
  type ActivitySample,
  type InteractionEvent,
} from '../../src/content/sensing/interaction';

/** Feeds scroll positions and returns how many scroll-backs were detected. */
function scrollBacks(positions: number[], viewportHeight = 800): number {
  const state = newScrollBackState(positions[0]!);
  return positions.slice(1).filter((y) => updateScrollBack(state, y, viewportHeight)).length;
}

describe('scroll-back detector', () => {
  it('uses 150 px or 30 % of the viewport, whichever is larger', () => {
    expect(scrollBackThreshold(300)).toBe(150);
    expect(scrollBackThreshold(1000)).toBe(300);
  });

  it('ignores reading straight down and small jiggles', () => {
    expect(scrollBacks([0, 200, 400, 600, 800])).toBe(0);
    expect(scrollBacks([0, 500, 420, 500, 440])).toBe(0);
  });

  it('counts one scroll-back per upward movement, however many scroll events it has', () => {
    expect(scrollBacks([0, 1000, 900, 800, 700, 600])).toBe(1);
  });

  it('counts again after the reader scrolls down and back up again', () => {
    expect(scrollBacks([0, 1000, 600, 1200, 800])).toBe(2);
  });
});

const NOW = 1_000_000;

function sample(secondsAgo: number, patch: Partial<ActivitySample> = {}): ActivitySample {
  return { t: NOW - secondsAgo * 1000, durationMs: 1000, visible: true, idle: false, away: false, paragraphs: [], ...patch };
}

describe('summariseInteraction', () => {
  it('is all zeros with no data', () => {
    const summary = summariseInteraction([], [], NOW, 1);
    expect(summary.scrollBacksPerMin).toBe(0);
    expect(summary.secondsPer100Words).toBe(0);
    expect(summary.hiddenFraction).toBe(0);
    expect(summary.zoomLevel).toBe(1);
  });

  it('counts events inside the window only', () => {
    const events: InteractionEvent[] = [
      { type: 'selection', t: NOW - 5_000 },
      { type: 'selection', t: NOW - 90_000 }, // too old
      { type: 'zoom', t: NOW - 1_000 },
      { type: 'tab-hidden', t: NOW - 2_000 },
    ];
    const samples = Array.from({ length: 60 }, (_, i) => sample(i));
    const summary = summariseInteraction(events, samples, NOW, 1.25);
    expect(summary.selections).toBe(1);
    expect(summary.zoomChanges).toBe(1);
    expect(summary.tabSwitches).toBe(1);
    expect(summary.zoomLevel).toBe(1.25);
  });

  it('turns scroll-backs into a rate per minute of visible time', () => {
    const events: InteractionEvent[] = [{ type: 'scroll-back', t: NOW - 1000 }, { type: 'scroll-back', t: NOW - 2000 }];
    // 30 visible seconds = half a minute → 2 per half minute = 4 per minute.
    const samples = Array.from({ length: 30 }, (_, i) => sample(i));
    expect(summariseInteraction(events, samples, NOW, 1).scrollBacksPerMin).toBeCloseTo(4);
  });

  it('does not inflate the rate in the first seconds of a visit', () => {
    const events: InteractionEvent[] = [{ type: 'scroll-back', t: NOW - 1000 }];
    const samples = [sample(1), sample(0)];
    // 2 s seen, but the rate is computed over at least 15 s.
    expect(summariseInteraction(events, samples, NOW, 1).scrollBacksPerMin).toBeCloseTo(4);
  });

  it('shares dwell time between the paragraphs on screen and computes reading speed', () => {
    const two = [{ id: 1, words: 50 }, { id: 2, words: 50 }];
    const samples = Array.from({ length: 20 }, (_, i) => sample(i, { paragraphs: two }));
    const summary = summariseInteraction([], samples, NOW, 1);
    // 20 s over 100 words = 20 s per 100 words; each paragraph got 10 s.
    expect(summary.secondsPer100Words).toBeCloseTo(20);
    expect(summary.meanParagraphDwellSec).toBeCloseTo(10);
  });

  it('counts no dwell while the reader is away, and measures hidden and idle time', () => {
    const paragraph = [{ id: 1, words: 100 }];
    const samples = [
      ...Array.from({ length: 10 }, (_, i) => sample(i, { paragraphs: paragraph })),
      ...Array.from({ length: 10 }, (_, i) => sample(10 + i, { idle: true, away: true, paragraphs: paragraph })),
      ...Array.from({ length: 20 }, (_, i) => sample(20 + i, { visible: false })),
    ];
    const summary = summariseInteraction([], samples, NOW, 1);
    expect(summary.secondsPer100Words).toBeCloseTo(10);
    expect(summary.hiddenFraction).toBeCloseTo(0.5);
    expect(summary.idleFraction).toBeCloseTo(0.5);
  });
});
