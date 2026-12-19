import { describe, expect, it } from 'vitest';
import { aiStatusText, checkOnDeviceAi, ENGLISH, languageModel } from '../../src/shared/on-device-ai';

/** A stand-in for Chrome's LanguageModel that answers with a fixed state. */
const fakeScope = (availability: (options: unknown) => Promise<string>) => ({ LanguageModel: { availability, create: async () => ({ destroy() {} }) } });

describe('on-device AI status (feature B step 0)', () => {
  it('reports "no-api" when the browser has no LanguageModel', async () => {
    expect(languageModel({})).toBeNull();
    expect(await checkOnDeviceAi({})).toEqual({ kind: 'no-api' });
  });

  it('passes through the four states, asking for English in and out', async () => {
    for (const state of ['unavailable', 'downloadable', 'downloading', 'available'] as const) {
      let asked: unknown = null;
      const status = await checkOnDeviceAi(fakeScope(async (options) => ((asked = options), state)));
      expect(status).toEqual({ kind: state });
      expect(asked).toEqual(ENGLISH);
    }
  });

  it('never throws: an error or an unknown state becomes a plain "couldn\'t check"', async () => {
    expect(await checkOnDeviceAi(fakeScope(async () => { throw new Error('broken'); }))).toEqual({ kind: 'error', message: 'broken' });
    expect(await checkOnDeviceAi(fakeScope(async () => 'maybe'))).toEqual({ kind: 'error', message: 'unknown state "maybe"' });
  });

  it('gives up after 3 s instead of waiting for ever', async () => {
    const started = Date.now();
    const status = await checkOnDeviceAi(fakeScope(() => new Promise(() => {})));
    expect(status.kind).toBe('error');
    expect(Date.now() - started).toBeLessThan(4500);
  }, 6000);

  it('says each state in plain words, and that definitions work without the model', () => {
    expect(aiStatusText({ kind: 'available' })).toMatch(/^Ready\. /);
    expect(aiStatusText({ kind: 'downloadable' })).toMatch(/has not downloaded the model yet/);
    expect(aiStatusText({ kind: 'unavailable' })).toMatch(/Word definitions still work\.$/);
    expect(aiStatusText({ kind: 'no-api' })).toMatch(/Chrome 138 or later/);
  });
});
