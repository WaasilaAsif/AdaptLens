import { describe, expect, it } from 'vitest';
import { isMessage } from '../../src/shared/messages';

describe('isMessage', () => {
  it('accepts every valid message shape', () => {
    expect(isMessage({ type: 'PING' })).toBe(true);
    expect(isMessage({ type: 'CONTENT_READY', url: 'http://localhost:5500/' })).toBe(true);
    expect(isMessage({ type: 'SET_BADGE', count: 0, byAdaptLens: 0, paused: false })).toBe(true);
    expect(isMessage({ type: 'SET_BADGE', count: 3, byAdaptLens: 1, paused: true })).toBe(true);
    expect(isMessage({ type: 'SET_BADGE', count: 3 })).toBe(false);
  });

  it('rejects non-objects and unknown types', () => {
    expect(isMessage(null)).toBe(false);
    expect(isMessage(undefined)).toBe(false);
    expect(isMessage('PING')).toBe(false);
    expect(isMessage({})).toBe(false);
    expect(isMessage({ type: 'DELETE_EVERYTHING' })).toBe(false);
  });

  it('rejects known types with missing or wrong fields', () => {
    expect(isMessage({ type: 'CONTENT_READY' })).toBe(false);
    expect(isMessage({ type: 'CONTENT_READY', url: 42 })).toBe(false);
    expect(isMessage({ type: 'SET_BADGE', count: '3' })).toBe(false);
    expect(isMessage({ type: 'SET_BADGE', count: -1 })).toBe(false);
  });
});
