// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { startObserver, stopObserver } from '../../src/content/interventions/observer';
import { refreshActive, toggleIntervention, undoAll } from '../../src/content/interventions/registry';

afterEach(() => {
  stopObserver();
  undoAll();
});

/** MutationObserver callbacks run as microtasks; wait for them. */
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('SPA observer', () => {
  it('re-hides clutter that a re-render brings back', async () => {
    document.body.innerHTML = '<main><p>Story</p></main>';
    toggleIntervention('focus-mode', true);
    startObserver(refreshActive);

    // Simulate a re-render that inserts a fresh ad.
    const ad = document.createElement('div');
    ad.className = 'ad';
    document.querySelector('main')!.append(ad);
    await flush();

    expect(ad.hasAttribute('data-adaptlens-hide')).toBe(true);
  });

  it('puts back a stylesheet the page removed', async () => {
    document.body.innerHTML = '<main><p>Story</p></main>';
    toggleIntervention('reading-profile', true);
    startObserver(refreshActive);

    document.querySelector('style[data-adaptlens-style="profile"]')!.remove();
    await flush();

    expect(document.querySelector('style[data-adaptlens-style="profile"]')).not.toBeNull();
  });
});
