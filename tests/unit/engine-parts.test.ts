// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { installFakeChrome } from './fake-chrome';
import { optionsFor } from '../../src/content/engine';
import {
  applyLocally,
  getInterventionState,
  isLocal,
  syncWithSaved,
  toggleIntervention,
  undoAll,
} from '../../src/content/interventions/registry';
import { acceptedText, aheadText, appliedText, becauseText, suggestionText } from '../../src/intelligence/explain';
import { shippedClassifier, topContributors } from '../../src/intelligence/classifier';
import { rememberOptions } from '../../src/intelligence/user-model';
import { DEFAULT_OPTIONS, PROFILE_PRESETS } from '../../src/shared/defaults';
import { getUserModel, migrateUserModel } from '../../src/shared/storage';
import type { StoredUserModel } from '../../src/shared/types';
import { loadSample } from './load-sample';

const EMPTY: StoredUserModel = { version: 2, traits: [], preferences: {}, blocked: {}, options: {} };

afterEach(() => undoAll());

describe('tab-only adaptations', () => {
  beforeEach(() => loadSample('cluttered.html'));

  it('applied by AdaptLens on this tab survive syncing with the saved (all-tab) adaptations', () => {
    expect(applyLocally('focus-mode').ok).toBe(true);
    expect(isLocal('focus-mode')).toBe(true);
    syncWithSaved({}); // nothing saved for all tabs
    expect(isLocal('focus-mode')).toBe(true);
    expect(getInterventionState().local).toEqual(['focus-mode']);
  });

  it("become the user's own once saved for all tabs, and are removed by a normal toggle off", () => {
    applyLocally('reading-ruler');
    syncWithSaved({ 'reading-ruler': {} });
    expect(isLocal('reading-ruler')).toBe(false);
    applyLocally('focus-mode');
    toggleIntervention('focus-mode', false);
    expect(isLocal('focus-mode')).toBe(false);
    expect(getInterventionState().active).not.toContain('focus-mode');
  });

  it('something the user already switched on is never taken over as local', () => {
    toggleIntervention('reading-ruler', true);
    applyLocally('reading-ruler');
    expect(isLocal('reading-ruler')).toBe(false);
  });
});

describe('options AdaptLens uses when it applies something itself', () => {
  it("uses the user's learned choice, else a default that fits their traits", () => {
    expect(optionsFor('reading-profile', EMPTY)).toEqual(PROFILE_PRESETS.comfortable);
    expect(optionsFor('reading-profile', { ...EMPTY, traits: ['reading-difficulty'] })).toEqual(PROFILE_PRESETS['dyslexia-friendly']);
    const learned = rememberOptions(EMPTY, 'low-vision', { theme: 'yellow-on-black', zoomPercent: 200 });
    expect(optionsFor('low-vision', learned)).toEqual({ theme: 'yellow-on-black', zoomPercent: 200 });
    expect(optionsFor('reading-ruler', EMPTY)).toEqual(DEFAULT_OPTIONS['reading-ruler']);
  });

  it('never carries an old focus-session timer into an automatic change', () => {
    const learned = rememberOptions(EMPTY, 'focus-mode', { hideStickyHeaders: true, sessionMinutes: 25, sessionEndsAt: 123 });
    expect(optionsFor('focus-mode', learned)).toEqual({ hideStickyHeaders: true, sessionMinutes: 0, sessionEndsAt: 0 });
  });
});

describe('explanations', () => {
  it('name the strongest signals behind a prediction', () => {
    const raw = {
      scrollBacksPerMin: 5, secondsPer100Words: 30, meanParagraphDwellSec: 5, zoomChanges: 0, zoomLevel: 1,
      selections: 0, tabSwitches: 0, hiddenFraction: 0, idleFraction: 0, textDensity: 3,
      avgLineLengthChars: 180, fleschPage: 60, fleschSection: 60, distractions: 0,
    };
    const top = topContributors(shippedClassifier(), raw);
    expect(top).toEqual(['scrollBacksPerMin', 'avgLineLengthChars']);
    const because = becauseText(top, false);
    expect(because).toBe('you scrolled back to re-read several times and the lines are very long');
    expect(appliedText('focus-mode', because)).toMatch(/^AdaptLens turned on focus mode on this tab because you scrolled back/);
  });

  it('have sensible fallbacks and suggestion wording', () => {
    expect(becauseText([], true)).toBe('this page looks hard to read');
    // A suggestion made before a hard part names what makes it hard (hard-parts map).
    expect(aheadText('long sentences and long words')).toBe('a hard part is coming up (long sentences and long words)');
    expect(becauseText([], false)).toBe('reading here seems to be hard work');
    expect(suggestionText('focus-mode')).toBe('Try focus mode? It gives a page without ads, sidebars and pop-ups.');
    expect(acceptedText('reading-ruler')).toMatch(/^The reading ruler is on for this tab/);
  });
});

describe('user model storage (M5 shape)', () => {
  beforeEach(() => {
    installFakeChrome();
  });

  it('migrates an M4 (version 1) model, keeping traits', async () => {
    const old = { version: 1, traits: ['attention'], preferences: { news: { 'focus-mode': { kept: 3, undone: 0 } } } };
    expect(migrateUserModel(old)).toEqual({ ...EMPTY, traits: ['attention'] });
    expect(await getUserModel()).toEqual(EMPTY);
  });
});
