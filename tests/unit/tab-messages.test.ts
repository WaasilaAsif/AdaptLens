import { describe, expect, it } from 'vitest';
import { isTabMessage } from '../../src/shared/messages';

describe('isTabMessage', () => {
  it('accepts valid tab messages', () => {
    expect(isTabMessage({ type: 'GET_INTERVENTIONS' })).toBe(true);
    expect(isTabMessage({ type: 'TOGGLE_INTERVENTION', id: 'focus-mode', on: true })).toBe(true);
    expect(
      isTabMessage({ type: 'TOGGLE_INTERVENTION', id: 'low-vision', on: true, options: { zoomPercent: 200 } }),
    ).toBe(true);
  });

  it('rejects unknown ids, missing fields and bad options', () => {
    expect(isTabMessage({ type: 'TOGGLE_INTERVENTION', id: 'delete-page', on: true })).toBe(false);
    expect(isTabMessage({ type: 'TOGGLE_INTERVENTION', id: 'focus-mode' })).toBe(false);
    expect(isTabMessage({ type: 'TOGGLE_INTERVENTION', id: 'focus-mode', on: true, options: 'x' })).toBe(false);
    expect(isTabMessage({ type: 'PING' })).toBe(false);
  });
});
