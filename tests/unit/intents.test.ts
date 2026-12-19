import { describe, expect, it } from 'vitest';
import shipped from '../../ml/intents/model.json' with { type: 'json' };
import { ACT_AT, INTENT_NAMES, intentProbabilities, isIntentModel, rankIntents, readRequest, type IntentModel } from '../../src/intelligence/intents';

const model = shipped as unknown as IntentModel;

describe('intent classifier (feature C)', () => {
  it('the shipped model is well formed and knows every intent', () => {
    expect(isIntentModel(model)).toBe(true);
    expect([...model.intents].sort()).toEqual([...INTENT_NAMES].sort());
  });

  it('gives the same probabilities as scikit-learn on the fixed check phrases', () => {
    expect(model.checks?.length).toBeGreaterThanOrEqual(8);
    for (const check of model.checks ?? []) {
      const mine = intentProbabilities(model, check.text);
      check.probabilities.forEach((expected, i) => expect(mine[i]).toBeCloseTo(expected, 5));
    }
  });

  it('probabilities add up to 1', () => {
    const sum = intentProbabilities(model, 'anything at all').reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(1, 10);
  });

  it('understands the demo phrases', () => {
    const top = (text: string) => rankIntents(model, text)[0]?.action;
    expect(top('this is too cluttered')).toBe('declutter');
    expect(top("I can't focus")).toBe('focus');
    expect(top('make the text bigger')).toBe('bigger-text');
    expect(top('read this to me')).toBe('read-aloud');
    expect(top('explain this')).toBe('explain');
  });

  it('acts on a clear request and asks about an unclear one', () => {
    const clear = readRequest(model, 'read this to me');
    expect(clear.kind).toBe('act');
    if (clear.kind === 'act') {
      expect(clear.intent.action).toBe('read-aloud');
      expect(clear.intent.confidence).toBeGreaterThanOrEqual(ACT_AT);
      expect(clear.intent.source).toBe('typed');
    }
    const unclear = readRequest(model, 'hmm');
    expect(unclear.kind).toBe('ask');
    if (unclear.kind === 'ask') expect(unclear.options).toHaveLength(3);
    expect(readRequest(model, ' ').kind).toBe('empty');
  });

  it('rejects damaged model files', () => {
    expect(isIntentModel(null)).toBe(false);
    expect(isIntentModel({ ...model, coef: model.coef.slice(1) })).toBe(false);
    expect(isIntentModel({ ...model, format: 2 })).toBe(false);
  });

  it('handles Urdu and Farsi script without errors (no phrases yet)', () => {
    const probabilities = intentProbabilities(model, 'یہ صفحہ بہت بھرا ہوا ہے');
    expect(probabilities).toHaveLength(model.intents.length);
    expect(probabilities.every(Number.isFinite)).toBe(true);
  });
});
