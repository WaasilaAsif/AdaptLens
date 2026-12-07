// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { toggleIntervention, undoAll } from '../../src/content/interventions/registry';
import { avgLineLengthOf, countDistractions, textDensityOf } from '../../src/content/sensing/page-analysis';
import { loadSample } from './load-sample';

afterEach(() => undoAll());

describe('layout measures', () => {
  it('text density is characters per 1000 px² and ignores blocks without layout', () => {
    const boxes = [
      { chars: 500, width: 500, height: 100, lineHeight: 20 },
      { chars: 300, width: 0, height: 0, lineHeight: 20 }, // display: none
    ];
    expect(textDensityOf(boxes)).toBeCloseTo((500 / 50_000) * 1000);
    expect(textDensityOf([])).toBe(0);
  });

  it('average line length is characters per rendered line, weighted by block length', () => {
    // 5 lines of 100 chars each, and 1 line of 50 chars.
    const boxes = [
      { chars: 500, width: 600, height: 100, lineHeight: 20 },
      { chars: 50, width: 600, height: 20, lineHeight: 20 },
    ];
    expect(avgLineLengthOf(boxes)).toBeCloseTo((100 * 500 + 50 * 50) / 550);
    expect(avgLineLengthOf([])).toBe(0);
  });
});

describe('distraction count', () => {
  it('counts the clutter on the cluttered sample and almost nothing on the plain article', () => {
    loadSample('cluttered.html');
    const cluttered = countDistractions(document);
    // Two sidebars, the in-article ad and the floating promo at least.
    expect(cluttered).toBeGreaterThanOrEqual(4);

    loadSample('dense-article.html');
    expect(countDistractions(document)).toBeLessThan(cluttered);
  });

  it('drops when focus mode hides the clutter (features describe what the reader sees)', () => {
    loadSample('cluttered.html');
    const before = countDistractions(document);
    toggleIntervention('focus-mode', true);
    expect(countDistractions(document)).toBeLessThan(before);
  });
});
