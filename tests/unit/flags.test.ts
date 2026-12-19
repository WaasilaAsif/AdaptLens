// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import {
  ALL_ON,
  DEMO_PROFILE,
  FEATURE_STATUS,
  FLAG_IDS,
  flagOn,
  flagsOff,
  sanitiseFlags,
  setCurrentFlags,
} from '../../src/shared/flags';
import { interventions, syncWithSaved, toggleIntervention, undoAll } from '../../src/content/interventions/registry';
import { INTERVENTION_IDS } from '../../src/shared/types';
import { loadSample } from './load-sample';

afterEach(() => {
  undoAll();
  setCurrentFlags(ALL_ON);
});

describe('feature flags', () => {
  it('every intervention has a flag', () => {
    for (const id of INTERVENTION_IDS) expect(FLAG_IDS).toContain(id);
  });

  it('missing or damaged values mean "on"; unknown keys are dropped', () => {
    expect(sanitiseFlags(undefined)).toEqual(ALL_ON);
    expect(sanitiseFlags('off')).toEqual(ALL_ON);
    expect(sanitiseFlags([false])).toEqual(ALL_ON);
    const flags = sanitiseFlags({ 'read-aloud': false, migraine: 'no', bogus: false });
    expect(flags['read-aloud']).toBe(false);
    expect(flags.migraine).toBe(true);
    expect(Object.keys(flags).sort()).toEqual([...FLAG_IDS].sort());
  });

  it('the demo profile turns on exactly the features that tested solid', () => {
    for (const id of FLAG_IDS) expect(DEMO_PROFILE[id]).toBe(FEATURE_STATUS[id] === 'solid');
  });

  it('flagOn and flagsOff follow the flags in force', () => {
    setCurrentFlags({ ...ALL_ON, labelling: false, 'reader-view': false });
    expect(flagOn('labelling')).toBe(false);
    expect(flagOn('reading-ruler')).toBe(true);
    expect(flagsOff()).toEqual(['reader-view', 'labelling']);
  });
});

describe('an intervention switched off by its flag', () => {
  it('is refused from any caller and leaves the page unchanged', () => {
    loadSample('dense-article.html');
    const before = document.documentElement.outerHTML;
    setCurrentFlags({ ...ALL_ON, 'reading-ruler': false });
    const result = toggleIntervention('reading-ruler', true);
    expect(result.ok).toBe(false);
    expect(interventions['reading-ruler'].isActive()).toBe(false);
    expect(document.documentElement.outerHTML).toBe(before);
  });

  it('is not applied from the saved adaptations', () => {
    loadSample('dense-article.html');
    setCurrentFlags({ ...ALL_ON, 'reading-ruler': false });
    syncWithSaved({ 'reading-ruler': {}, 'focus-mode': { hideStickyHeaders: false, sessionMinutes: 0, sessionEndsAt: 0 } });
    expect(interventions['reading-ruler'].isActive()).toBe(false);
    expect(interventions['focus-mode'].isActive()).toBe(true);
  });
});
