// @vitest-environment jsdom
// Demo-phase fail-safe wrappers: a failing action is logged, the page is put
// back, and the reader gets one calm line.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CALM_FAILURE,
  closeCardOf,
  failureHooks,
  guarded,
  MAX_LOGGED_ERRORS,
  recentErrors,
  safely,
} from '../../src/content/guard';
import { ensureShadowRoot, getShadowHost } from '../../src/content/interventions/dom';
import { interventions, toggleIntervention, undoAll } from '../../src/content/interventions/registry';
import { loadSample, pageHtml } from './load-sample';

const told: string[] = [];

beforeEach(() => {
  // extensionAlive() needs chrome.runtime.id; errors are only logged while it is there.
  (globalThis as unknown as { chrome: unknown }).chrome = { runtime: { id: 'test' } };
  told.length = 0;
  failureHooks.tell = (text) => told.push(text);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  undoAll();
  vi.restoreAllMocks();
  failureHooks.tell = () => undefined;
});

describe('guarded', () => {
  it('passes the result through when nothing fails', () => {
    const restore = vi.fn();
    expect(guarded('add', (a: number, b: number) => a + b, restore)(2, 3)).toBe(5);
    expect(restore).not.toHaveBeenCalled();
    expect(told).toEqual([]);
  });

  it('a throwing action is logged, the page restored, and the reader told calmly', () => {
    const before = recentErrors().length;
    const restore = vi.fn();
    const result = guarded('boom', () => {
      throw new Error('kaput');
    }, restore)();
    expect(result).toBeUndefined();
    expect(restore).toHaveBeenCalledOnce();
    expect(told).toEqual([CALM_FAILURE]);
    expect(recentErrors().length).toBe(before + 1);
    expect(recentErrors().at(-1)).toMatchObject({ message: 'boom failed', detail: 'kaput' });
  });

  it('a rejected promise is handled the same way', async () => {
    const restore = vi.fn();
    const result = await guarded('async boom', async () => {
      throw new Error('later');
    }, restore)();
    expect(result).toBeUndefined();
    expect(restore).toHaveBeenCalledOnce();
    expect(told).toEqual([CALM_FAILURE]);
  });

  it('quiet actions are logged and restored without telling the reader', () => {
    const restore = vi.fn();
    guarded('background', () => {
      throw new Error('x');
    }, restore, { quiet: true })();
    expect(restore).toHaveBeenCalledOnce();
    expect(told).toEqual([]);
  });

  it('a failing restore is logged, never thrown', () => {
    expect(() =>
      guarded('double', () => {
        throw new Error('first');
      }, () => {
        throw new Error('second');
      })(),
    ).not.toThrow();
    expect(recentErrors().at(-1)?.detail).toBe('second');
  });

  it('the error log keeps only the newest entries', () => {
    for (let i = 0; i < MAX_LOGGED_ERRORS + 5; i++) safely(`step ${i}`, () => {
      throw new Error(String(i));
    });
    expect(recentErrors().length).toBe(MAX_LOGGED_ERRORS);
    expect(recentErrors().at(-1)?.detail).toBe(String(MAX_LOGGED_ERRORS + 4));
  });
});

describe('cards and interventions are never left half-done', () => {
  it('closeCardOf removes the card a failing button lives in', () => {
    loadSample('dense-article.html');
    const root = ensureShadowRoot('test-card');
    const button = document.createElement('button');
    root.append(button);
    closeCardOf(button);
    expect(getShadowHost('test-card')).toBeNull();
  });

  it('an apply() that throws half-way is undone and reported calmly', () => {
    loadSample('dense-article.html');
    const original = pageHtml();
    const ruler = interventions['reading-ruler'];
    const realApply = ruler.apply.bind(ruler);
    vi.spyOn(ruler, 'apply').mockImplementation((options) => {
      realApply(options); // changes the page …
      throw new Error('half-way'); // … then fails
    });
    expect(toggleIntervention('reading-ruler', true)).toEqual({ ok: false, reason: CALM_FAILURE });
    expect(ruler.isActive()).toBe(false);
    expect(pageHtml()).toBe(original);
  });

  it('undoAll goes on to the next adaptation when one undo throws', () => {
    loadSample('dense-article.html');
    toggleIntervention('reading-ruler', true);
    toggleIntervention('focus-mode', true);
    vi.spyOn(interventions['reading-ruler'], 'undo').mockImplementationOnce(() => {
      throw new Error('stuck');
    });
    undoAll();
    expect(interventions['focus-mode'].isActive()).toBe(false);
  });
});
