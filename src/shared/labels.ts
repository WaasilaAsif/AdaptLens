// Turning labelled samples into the JSON file that ml/train.py reads.
// The format is documented in ml/collect/README.md.
import { FEATURE_NAMES, FEATURE_SPECS, FEATURE_VERSION } from './feature-schema';
import type { LabelledSample } from './types';

export interface LabelExport {
  format: 'adaptlens-labels';
  formatVersion: 1;
  exportedAt: string;
  featureVersion: number;
  featureNames: readonly string[];
  featureRanges: Record<string, { min: number; max: number }>;
  samples: LabelledSample[];
}

export function buildLabelExport(samples: LabelledSample[], now = new Date()): LabelExport {
  const featureRanges: Record<string, { min: number; max: number }> = {};
  for (const name of FEATURE_NAMES) {
    featureRanges[name] = { min: FEATURE_SPECS[name].min, max: FEATURE_SPECS[name].max };
  }
  return {
    format: 'adaptlens-labels',
    formatVersion: 1,
    exportedAt: now.toISOString(),
    featureVersion: FEATURE_VERSION,
    featureNames: FEATURE_NAMES,
    featureRanges,
    samples,
  };
}

export interface LabelSummary {
  total: number;
  hard: number;
  notHard: number;
  sites: number;
}

export function summariseLabels(samples: LabelledSample[]): LabelSummary {
  const hard = samples.filter((sample) => sample.label === 1).length;
  return {
    total: samples.length,
    hard,
    notHard: samples.length - hard,
    sites: new Set(samples.map((sample) => sample.site)).size,
  };
}

/** e.g. adaptlens-labels-2026-12-07.json */
export function exportFileName(now = new Date()): string {
  return `adaptlens-labels-${now.toISOString().slice(0, 10)}.json`;
}
