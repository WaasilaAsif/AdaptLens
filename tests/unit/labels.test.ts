// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { installFakeChrome } from './fake-chrome';
import { FEATURE_NAMES, FEATURE_VERSION } from '../../src/shared/feature-schema';
import { buildLabelExport, exportFileName, summariseLabels } from '../../src/shared/labels';
import { MAX_LABELS, addLabel, clearLabels, getLabels, onLabelsChanged } from '../../src/shared/storage';
import type { LabelledSample } from '../../src/shared/types';
import { buildFeatureVector } from '../../src/content/sensing/features';
import { isEditable, makeSample, shouldAsk, tickActiveSeconds, type ClockInput } from '../../src/content/ui/label-prompt';

function fakeSample(label: 0 | 1, site = 'example.com', id = String(Math.random())): LabelledSample {
  return {
    id,
    createdAt: '2026-12-07T10:00:00.000Z',
    site,
    label,
    featureVersion: FEATURE_VERSION,
    features: FEATURE_NAMES.map(() => 0.5),
    raw: {},
    activeAdaptations: [],
  };
}

beforeEach(() => {
  installFakeChrome();
});

describe('label storage', () => {
  it('adds, notifies and clears answers', async () => {
    const seen: number[] = [];
    onLabelsChanged((labels) => seen.push(labels.length));
    await addLabel(fakeSample(1));
    await addLabel(fakeSample(0));
    expect(await getLabels()).toHaveLength(2);
    await clearLabels();
    expect(await getLabels()).toEqual([]);
    expect(seen).toEqual([1, 2, 0]);
  });

  it(`keeps only the newest ${MAX_LABELS} answers`, async () => {
    const { data } = installFakeChrome();
    data.labels = Array.from({ length: MAX_LABELS }, (_, i) => fakeSample(0, 'a.com', `old-${i}`));
    await addLabel(fakeSample(1, 'b.com', 'newest'));
    const labels = await getLabels();
    expect(labels).toHaveLength(MAX_LABELS);
    expect(labels[0]!.id).toBe('old-1');
    expect(labels.at(-1)!.id).toBe('newest');
  });
});

describe('export', () => {
  it('builds a self-describing file with feature names and ranges', () => {
    const samples = [fakeSample(1, 'a.com'), fakeSample(0, 'b.com'), fakeSample(1, 'a.com')];
    const file = buildLabelExport(samples, new Date('2026-12-07T12:00:00Z'));
    expect(file.format).toBe('adaptlens-labels');
    expect(file.featureVersion).toBe(FEATURE_VERSION);
    expect(file.featureNames).toEqual(FEATURE_NAMES);
    expect(Object.keys(file.featureRanges)).toEqual([...FEATURE_NAMES]);
    expect(file.samples).toHaveLength(3);
    expect(JSON.parse(JSON.stringify(file))).toEqual(file);
    expect(summariseLabels(samples)).toEqual({ total: 3, hard: 2, notHard: 1, sites: 2 });
    expect(exportFileName(new Date('2026-12-07T12:00:00Z'))).toBe('adaptlens-labels-2026-12-07.json');
  });
});

describe('labelling prompt timing', () => {
  const reading: ClockInput = { visible: true, msSinceInput: 1000, editing: false, showing: false };

  it('counts only seconds of active reading', () => {
    expect(tickActiveSeconds(5, reading)).toBe(6);
    expect(tickActiveSeconds(5, { ...reading, visible: false })).toBe(5);
    expect(tickActiveSeconds(5, { ...reading, msSinceInput: 120_000 })).toBe(5);
    expect(tickActiveSeconds(5, { ...reading, showing: true })).toBe(5);
  });

  it('asks after the interval, but never while the user types or a question is open', () => {
    expect(shouldAsk(59, 60, reading)).toBe(false);
    expect(shouldAsk(60, 60, reading)).toBe(true);
    expect(shouldAsk(60, 60, { ...reading, editing: true })).toBe(false);
    expect(shouldAsk(60, 60, { ...reading, showing: true })).toBe(false);
  });

  it('recognises fields where the user is typing', () => {
    document.body.innerHTML = '<input id="t"><input id="c" type="checkbox"><textarea id="a"></textarea><div id="e" contenteditable="true"></div><p id="p">x</p>';
    const byId = (id: string) => document.getElementById(id);
    expect(isEditable(byId('t'))).toBe(true);
    expect(isEditable(byId('a'))).toBe(true);
    expect(isEditable(byId('c'))).toBe(false);
    expect(isEditable(byId('p'))).toBe(false);
    expect(isEditable(null)).toBe(false);
  });
});

describe('stored sample', () => {
  it('holds numbers, the hostname and active adaptations only', () => {
    const interaction = {
      scrollBacksPerMin: 2, secondsPer100Words: 40, meanParagraphDwellSec: 10, zoomChanges: 0, zoomLevel: 1,
      selections: 0, tabSwitches: 0, hiddenFraction: 0, idleFraction: 0,
    };
    const vector = buildFeatureVector(interaction, { textDensity: 5, avgLineLengthChars: 90, fleschPage: 45, distractions: 3 }, 40, 120, 0);
    const sample = makeSample(vector, 1, 'news.example', ['focus-mode'], new Date('2026-12-07T09:00:00Z'));
    expect(sample).toMatchObject({ label: 1, site: 'news.example', featureVersion: FEATURE_VERSION, activeAdaptations: ['focus-mode'] });
    expect(sample.features).toEqual(vector.normalised);
    expect(sample.createdAt).toBe('2026-12-07T09:00:00.000Z');
    for (const value of Object.values(sample.raw)) expect(typeof value).toBe('number');
  });
});
