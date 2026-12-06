import { describe, expect, it } from 'vitest';
import { clamp, mergeOptions } from '../../src/content/interventions/contract';

describe('mergeOptions', () => {
  const base = { font: 'page', lineHeight: 1.6, softContrast: false };

  it('takes fields of the right type and keeps the rest', () => {
    expect(mergeOptions(base, { lineHeight: 2 })).toEqual({ ...base, lineHeight: 2 });
  });

  it('ignores wrong types, unknown fields and non-objects', () => {
    expect(mergeOptions(base, { lineHeight: '2', extra: true })).toEqual(base);
    expect(mergeOptions(base, null)).toEqual(base);
    expect(mergeOptions(base, 'x')).toEqual(base);
  });

  it('does not modify the base object', () => {
    mergeOptions(base, { font: 'georgia' });
    expect(base.font).toBe('page');
  });
});

describe('clamp', () => {
  it('limits values and treats NaN as the minimum', () => {
    expect(clamp(5, 0, 3)).toBe(3);
    expect(clamp(-1, 0, 3)).toBe(0);
    expect(clamp(Number.NaN, 1, 3)).toBe(1);
  });
});
