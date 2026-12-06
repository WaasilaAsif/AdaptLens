// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import {
  interventions,
  toggleIntervention,
  undoAll,
} from '../../src/content/interventions/registry';
import { INTERVENTION_IDS } from '../../src/shared/types';
import { loadSample, pageHtml } from './load-sample';

// Reader view needs an article; on the cluttered page Readability may or may
// not find one, so the exact-undo check covers whichever result it gives.
const SAMPLES = ['dense-article.html', 'cluttered.html', 'spa.html'];

afterEach(() => undoAll());

describe.each(SAMPLES)('every intervention on %s', (sample) => {
  it.each(INTERVENTION_IDS)('%s: apply is idempotent and undo restores the page exactly', (id) => {
    loadSample(sample);
    const original = pageHtml();

    const first = toggleIntervention(id, true);
    const afterFirst = pageHtml();
    toggleIntervention(id, true);
    expect(pageHtml()).toBe(afterFirst);

    if (first.ok) expect(interventions[id].isActive()).toBe(true);

    toggleIntervention(id, false);
    expect(interventions[id].isActive()).toBe(false);
    expect(pageHtml()).toBe(original);
  });
});

describe('all interventions together', () => {
  it('can be stacked and undone in any order', () => {
    loadSample('dense-article.html');
    const original = pageHtml();
    for (const id of INTERVENTION_IDS) toggleIntervention(id, true);
    for (const id of [...INTERVENTION_IDS].reverse()) toggleIntervention(id, false);
    expect(pageHtml()).toBe(original);

    for (const id of INTERVENTION_IDS) toggleIntervention(id, true);
    for (const id of INTERVENTION_IDS) toggleIntervention(id, false);
    expect(pageHtml()).toBe(original);
  });
});

describe('changing options while on', () => {
  it('updates the stylesheet and still undoes exactly', () => {
    loadSample('dense-article.html');
    const original = pageHtml();
    toggleIntervention('reading-profile', true, { lineHeight: 1.6 });
    toggleIntervention('reading-profile', true, { lineHeight: 2.4 });

    expect(interventions['reading-profile'].currentOptions()?.lineHeight).toBe(2.4);
    expect(document.querySelector('style[data-adaptlens-style="profile"]')?.textContent).toContain(
      'line-height: 2.4',
    );
    expect(document.querySelectorAll('style[data-adaptlens-style]').length).toBe(1);

    toggleIntervention('reading-profile', false);
    expect(pageHtml()).toBe(original);
  });

  it('keeps earlier option changes when only one field is sent', () => {
    loadSample('dense-article.html');
    toggleIntervention('low-vision', true, { theme: 'yellow-on-black' });
    toggleIntervention('low-vision', true, { zoomPercent: 200 });
    expect(interventions['low-vision'].currentOptions()).toEqual({
      theme: 'yellow-on-black',
      zoomPercent: 200,
    });
  });

  it('clamps out-of-range values from messages', () => {
    loadSample('dense-article.html');
    toggleIntervention('low-vision', true, { zoomPercent: 5000 });
    expect(interventions['low-vision'].currentOptions()?.zoomPercent).toBe(300);
  });
});
