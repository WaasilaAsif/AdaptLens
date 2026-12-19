// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  HARD_AT,
  MAX_MARKS,
  MIN_WORDS,
  PAGE_WEIGHT,
  groupRuns,
  pickHard,
  reasonText,
  scale,
  scoreParagraph,
  textStats,
} from '../../src/features/hard-parts/score';
import { hideMap, markLabel, renderMap, MAP_KEY } from '../../src/features/hard-parts/map';
import {
  goToHardPart,
  hardPartAhead,
  hardSections,
  hideHardPartsUntilReload,
  measure,
  readAfterMs,
  startHardParts,
  stopHardParts,
} from '../../src/features/hard-parts';
import { setCurrentFlags, ALL_ON } from '../../src/shared/flags';
import { loadSample } from './load-sample';

const PLAIN =
  'The cat sat on the mat. It was a warm day. The sun was out and the sky was blue. ' +
  'We went for a walk to the park. The dog ran fast. We had lunch by the pond and fed the ducks some bread.';
const DENSE =
  'Notwithstanding considerable methodological heterogeneity, contemporary epidemiological investigations ' +
  'consistently demonstrate that socioeconomic stratification substantially influences cardiovascular morbidity, ' +
  'particularly amongst geographically isolated populations whose occupational circumstances necessitate ' +
  'prolonged physiological exertion under environmentally unfavourable conditions, independently of ' +
  'conventional behavioural determinants identified previously.';

describe('paragraph statistics', () => {
  it('skips paragraphs too short to judge', () => {
    expect(textStats('Just a few words here.')).toBeNull();
    expect(textStats(PLAIN)).not.toBeNull();
  });

  it('measures sentence length, word length and the share of long words', () => {
    const plain = textStats(PLAIN)!;
    const dense = textStats(DENSE)!;
    expect(plain.words).toBeGreaterThanOrEqual(MIN_WORDS);
    expect(plain.wordsPerSentence).toBeLessThan(8);
    expect(dense.wordsPerSentence).toBeGreaterThan(35);
    expect(dense.syllablesPerWord).toBeGreaterThan(plain.syllablesPerWord + 1);
    expect(dense.longWordShare).toBeGreaterThan(0.5);
    expect(plain.longWordShare).toBeLessThan(0.1);
  });

  it('scales between an easy and a hard end, clamped, and treats NaN as easy', () => {
    expect(scale(15, 15, 35)).toBe(0);
    expect(scale(25, 15, 35)).toBeCloseTo(0.5);
    expect(scale(80, 15, 35)).toBe(1);
    expect(scale(Number.NaN, 15, 35)).toBe(0);
  });
});

describe('paragraph score', () => {
  it('scores plain text low and dense academic text high, with reasons', () => {
    const plain = scoreParagraph(textStats(PLAIN)!, 4, null);
    const dense = scoreParagraph(textStats(DENSE)!, 4, null);
    expect(plain.score).toBeLessThan(0.15);
    expect(plain.reasons).toEqual([]);
    expect(dense.score).toBeGreaterThan(HARD_AT);
    expect(dense.reasons).toEqual(['sentences', 'words']);
  });

  it('tight text adds to the score and becomes a reason', () => {
    const loose = scoreParagraph(textStats(PLAIN)!, 4, null);
    const tight = scoreParagraph(textStats(PLAIN)!, 9, null);
    expect(tight.score - loose.score).toBeCloseTo(0.2);
    expect(tight.reasons).toEqual(['packed']);
  });

  it('the page difficulty counts for a fifth', () => {
    const stats = textStats(DENSE)!;
    const alone = scoreParagraph(stats, 4, null).score;
    expect(scoreParagraph(stats, 4, 1).score).toBeCloseTo((1 - PAGE_WEIGHT) * alone + PAGE_WEIGHT);
    expect(scoreParagraph(stats, 4, 0).score).toBeCloseTo((1 - PAGE_WEIGHT) * alone);
  });

  it('describes the reasons in plain words', () => {
    expect(reasonText(['sentences', 'words'])).toBe('long sentences and long words');
    expect(reasonText(['packed'])).toBe('tightly packed text');
    expect(reasonText([])).toBe('dense text');
  });
});

describe('which paragraphs are hard', () => {
  it('needs at least three paragraphs', () => {
    expect(pickHard([0.9, 0.9])).toEqual([]);
  });

  it('keeps an easy page free of marks', () => {
    expect(pickHard([0.1, 0.2, 0.3, 0.5, 0.4])).toEqual([]);
  });

  it('on a page that is hard throughout, marks only its hardest 40 %, in page order', () => {
    expect(pickHard([0.7, 0.9, 0.6, 0.8, 0.75, 0.65, 0.95])).toEqual([1, 3, 6]);
  });

  it('never marks more than the rail can show', () => {
    expect(pickHard(Array.from({ length: 100 }, () => 0.9))).toHaveLength(MAX_MARKS);
  });

  it('finds the hardest 3 of the 7 paragraphs in the dense sample article', () => {
    loadSample('dense-article.html');
    const scores = [...document.querySelectorAll('article p, main p, p')]
      .map((p) => textStats(p.textContent ?? ''))
      .filter((stats) => stats !== null)
      .map((stats) => scoreParagraph(stats, 6, 0.9).score);
    expect(scores).toHaveLength(7);
    expect(Math.min(...scores)).toBeGreaterThan(HARD_AT); // all of it is hard...
    expect(pickHard(scores)).toHaveLength(3); // ...so the map points at the hardest parts
  });

  it('joins hard paragraphs that follow each other into one part', () => {
    expect(groupRuns([2, 3, 4, 9, 11, 12])).toEqual([[2, 3, 4], [9], [11, 12]]);
    expect(groupRuns([])).toEqual([]);
  });

  it('reading time to count as read is about 100 ms a word, between 3 and 15 s', () => {
    expect(readAfterMs(10)).toBe(3000);
    expect(readAfterMs(80)).toBe(8000);
    expect(readAfterMs(1000)).toBe(15_000);
  });
});

describe('the rail', () => {
  afterEach(() => hideMap());
  const root = () => document.querySelector(`adaptlens-ui[data-adaptlens-host="${MAP_KEY}"]`)?.shadowRoot ?? null;

  it('draws one labelled button per mark inside a named navigation landmark', () => {
    const onGo = vi.fn();
    renderMap(
      [
        { from: 0.1, to: 0.2, why: 'long sentences', read: false },
        { from: 0.6, to: 0.7, why: 'long words', read: true },
      ],
      { onGo },
    );
    const nav = root()!.querySelector('nav')!;
    expect(nav.getAttribute('aria-label')).toBe('Hard parts of this page');
    const buttons = [...nav.querySelectorAll('button')];
    expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual([
      'Hard part 1 of 2: long sentences. Go to it.',
      'Hard part 2 of 2: long words, read. Go to it.',
    ]);
    expect(buttons[1]!.classList.contains('read')).toBe(true);
    expect((buttons[0]!.parentElement as HTMLElement).style.top).toBe('10%');
    buttons[1]!.click();
    expect(onGo).toHaveBeenCalledWith(1);
  });

  it('shows the reason on focus and hides it with Esc', () => {
    renderMap([{ from: 0.1, to: 0.2, why: 'long sentences', read: false }], { onGo: () => {} });
    const button = root()!.querySelector('button')!;
    button.dispatchEvent(new FocusEvent('focus'));
    const tip = root()!.getElementById('tip')!;
    expect(tip.hidden).toBe(false);
    expect(tip.textContent).toBe('Hard part 1 of 1Long sentences');
    button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(tip.hidden).toBe(true);
  });

  it('an empty list removes the rail', () => {
    renderMap([{ from: 0.1, to: 0.2, why: 'x', read: false }], { onGo: () => {} });
    expect(root()).not.toBeNull();
    renderMap([], { onGo: () => {} });
    expect(root()).toBeNull();
  });

  it('labels say "read" once a part was read', () => {
    expect(markLabel(0, 3, { from: 0, to: 0.1, why: 'long words', read: true })).toBe('Hard part 1 of 3: long words, read. Go to it.');
  });
});

describe('on a page', () => {
  /** jsdom has no layout: each paragraph gets a box 1000 px tall, one after another. */
  function fakeLayout(): void {
    const blocks = [...document.querySelectorAll('p')];
    blocks.forEach((p, index) => {
      p.getBoundingClientRect = () => ({ top: index * 1000 - window.scrollY, bottom: index * 1000 + 900 - window.scrollY, height: 900, width: 600, left: 0, right: 600, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
    });
  }

  afterEach(() => {
    stopHardParts();
    setCurrentFlags(ALL_ON);
    window.scrollY = 0;
  });

  function setUp(): void {
    loadSample('dense-article.html');
    fakeLayout();
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true });
    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true, writable: true });
    startHardParts({ pageDifficulty: () => 0.9 });
    measure();
  }

  it('finds the hard sections and draws them', () => {
    setUp();
    expect(hardSections()).toHaveLength(3);
    expect(document.querySelector(`adaptlens-ui[data-adaptlens-host="${MAP_KEY}"]`)).not.toBeNull();
  });

  it('tells the engine about a hard part within one screen below, not one far away', () => {
    setUp();
    const first = hardSections()[0]!;
    // Viewport ends 300 px above the section: it is just ahead.
    window.scrollY = first.top - 1100;
    expect(hardPartAhead()).toEqual({ score: first.score, why: first.why });
    // Far above: nothing ahead yet.
    window.scrollY = Math.max(0, first.top - 5000);
    if (first.top - 5000 > 0) expect(hardPartAhead()).toBeNull();
    // Already reading it: not "ahead" any more.
    window.scrollY = first.top;
    expect(hardPartAhead()?.score ?? null).not.toBe(first.score);
  });

  it('going to a part scrolls there and announces it', () => {
    setUp();
    const scrollTo = vi.fn();
    window.scrollTo = scrollTo as unknown as typeof window.scrollTo;
    goToHardPart(0);
    expect(scrollTo).toHaveBeenCalledWith({ top: Math.max(0, hardSections()[0]!.top - 80), behavior: 'smooth' });
    const status = document.querySelector(`adaptlens-ui[data-adaptlens-host="${MAP_KEY}"]`)!.shadowRoot!.querySelector('[role="status"]')!;
    expect(status.textContent).toMatch(/^Moved to hard part 1 of 3: /);
  });

  it('Restore this page hides it until reload; switched off by its flag it never starts', () => {
    setUp();
    hideHardPartsUntilReload();
    measure();
    expect(hardSections()).toHaveLength(0);
    expect(document.querySelector('adaptlens-ui')).toBeNull();
    stopHardParts();

    setCurrentFlags({ ...ALL_ON, 'hard-parts': false });
    startHardParts({ pageDifficulty: () => 0.9 });
    measure();
    expect(document.querySelector('adaptlens-ui')).toBeNull();
    expect(hardPartAhead()).toBeNull();
  });
});
