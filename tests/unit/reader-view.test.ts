// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { extractArticle, MAX_READER_ELEMENTS, sanitise } from '../../src/content/interventions/reader-view';
import { interventions, toggleIntervention, undoAll } from '../../src/content/interventions/registry';
import { getShadowHost } from '../../src/content/interventions/dom';
import { loadSample } from './load-sample';

afterEach(() => undoAll());

const dialog = () => getShadowHost('reader-view')?.shadowRoot?.querySelector('[role="dialog"]');

describe('reader view', () => {
  it('extracts the dense article without changing the page', () => {
    loadSample('dense-article.html');
    const before = document.documentElement.outerHTML;
    const article = extractArticle(document);
    expect(article?.title).toContain('How Cities Keep Their Water Clean');
    expect(article?.content).toContain('coagulant');
    expect(document.documentElement.outerHTML).toBe(before);
  });

  it('opens a labelled modal dialog and closes with Escape', () => {
    loadSample('dense-article.html');
    expect(toggleIntervention('reader-view', true)).toEqual({ ok: true });

    const element = dialog()!;
    expect(element.getAttribute('aria-modal')).toBe('true');
    const shadow = getShadowHost('reader-view')!.shadowRoot!;
    expect(shadow.getElementById('adaptlens-reader-title')?.textContent).toContain('Water');

    element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }));
    expect(interventions['reader-view'].isActive()).toBe(false);
    expect(getShadowHost('reader-view')).toBeNull();
  });

  it('reports a clear reason when there is no article', () => {
    document.body.innerHTML = '<p>Short.</p>';
    expect(toggleIntervention('reader-view', true)).toEqual({
      ok: false,
      reason: 'No article found on this page.',
    });
    expect(getShadowHost('reader-view')).toBeNull();
  });

  it('strips scripts, event handlers and javascript: links from page content', () => {
    const fragment = sanitise(
      '<p onclick="alert(1)" style="color:red">Hi <a href="javascript:alert(1)">x</a></p><script>alert(1)</script><img src="a.png" onerror="alert(1)">',
    );
    const container = document.createElement('div');
    container.append(fragment);
    expect(container.innerHTML).toBe('<p>Hi <a>x</a></p><img src="a.png">');
  });
});

describe('reader view declines pages that are not articles', () => {
  it('says "No article found" on the sample index (a list of links)', () => {
    loadSample('index.html');
    expect(toggleIntervention('reader-view', true)).toEqual({ ok: false, reason: 'No article found on this page.' });
    undoAll();
  });

  it('declines a page too big to extract quickly, before Readability runs', () => {
    loadSample('dense-article.html');
    const filler = document.createElement('div');
    for (let i = 0; i <= MAX_READER_ELEMENTS; i++) filler.appendChild(document.createElement('i'));
    document.body.append(filler);
    expect(toggleIntervention('reader-view', true)).toEqual({ ok: false, reason: 'This page is too long for reader view.' });
    expect(interventions['reader-view'].isActive()).toBe(false);
    expect(getShadowHost('reader-view')).toBeNull();
    expect(document.documentElement.hasAttribute('data-adaptlens-reader')).toBe(false);
    filler.remove();
  });
});
