// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { onInterventionsChanged } from '../../src/content/interventions/contract';
import {
  activeIds,
  interventions,
  syncWithSaved,
  toggleIntervention,
  undoAll,
} from '../../src/content/interventions/registry';
import { DEFAULT_OPTIONS } from '../../src/shared/defaults';
import { loadSample, pageHtml } from './load-sample';

afterEach(() => undoAll());

describe('syncWithSaved (adaptations shared by all tabs)', () => {
  it('applies saved adaptations, updates options, and undoes removed ones exactly', () => {
    loadSample('dense-article.html');
    const original = pageHtml();

    syncWithSaved({ 'reading-ruler': {}, 'low-vision': { theme: 'dark', zoomPercent: 150 } });
    expect(activeIds()).toEqual(['reading-ruler', 'low-vision']);

    syncWithSaved({ 'reading-ruler': {}, 'low-vision': { theme: 'light', zoomPercent: 200 } });
    expect(interventions['low-vision'].currentOptions()).toEqual({ theme: 'light', zoomPercent: 200 });

    syncWithSaved({});
    expect(activeIds()).toEqual([]);
    expect(pageHtml()).toBe(original);
  });

  it('leaves reader view alone, because it belongs to one page', () => {
    loadSample('dense-article.html');
    toggleIntervention('reader-view', true);
    syncWithSaved({});
    expect(interventions['reader-view'].isActive()).toBe(true);
  });
});

describe('timed focus session', () => {
  it('ends at once if its end time has already passed, and reports which one ended', () => {
    loadSample('cluttered.html');
    const listener = vi.fn();
    const unsubscribe = onInterventionsChanged(listener);

    syncWithSaved({
      'focus-mode': { ...DEFAULT_OPTIONS['focus-mode'], sessionMinutes: 15, sessionEndsAt: Date.now() - 1000 },
    });

    expect(interventions['focus-mode'].isActive()).toBe(false);
    expect(document.querySelector('[data-adaptlens-hide]')).toBeNull();
    expect(listener).toHaveBeenCalledWith('focus-mode');
    unsubscribe();
  });

  it('shows a countdown while the session runs', () => {
    loadSample('cluttered.html');
    syncWithSaved({
      'focus-mode': { ...DEFAULT_OPTIONS['focus-mode'], sessionMinutes: 15, sessionEndsAt: Date.now() + 15 * 60_000 },
    });
    const timer = document
      .querySelector('adaptlens-ui[data-adaptlens-host="focus-timer"]')
      ?.shadowRoot?.querySelector('[role="timer"]');
    expect(timer?.textContent).toMatch(/Focus: 1[45]:\d\d left/);
  });
});
