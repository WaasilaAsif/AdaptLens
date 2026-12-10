// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { detectCategory, knownCategory } from '../../src/intelligence/site-category';
import { loadSample } from './load-sample';

function page(html: string, hostname = 'example.com', pathname = '/'): ReturnType<typeof detectCategory> {
  document.documentElement.innerHTML = html;
  return detectCategory(document, { hostname, pathname });
}

describe('site category', () => {
  it('knows common sites, including subdomains, but not look-alikes', () => {
    expect(knownCategory('www.bbc.co.uk')).toBe('news');
    expect(knownCategory('developer.mozilla.org')).toBe('docs');
    expect(knownCategory('old.reddit.com')).toBe('forum');
    expect(knownCategory('notbbc.com')).toBeNull();
  });

  it('known sites win over page structure', () => {
    expect(page('<pre>a</pre><pre>b</pre><pre>c</pre>', 'www.reddit.com').category).toBe('forum');
  });

  it('spots documentation by code blocks and a docs-style address', () => {
    const result = page('<main><h2 id="a">A</h2><pre>x</pre><pre>y</pre><pre>z</pre></main>', 'example.dev', '/docs/start');
    expect(result.category).toBe('docs');
    expect(result.reasons.join(' ')).toMatch(/code blocks/);
  });

  it('spots news articles by publish date and byline', () => {
    const html = '<head><meta property="og:type" content="article"><meta property="article:published_time" content="2026-12-01"></head><body><article><time>1 Dec</time><p>Text</p></article></body>';
    expect(page(html).category).toBe('news');
  });

  it('spots forums by many comments', () => {
    const comments = Array.from({ length: 12 }, (_, i) => `<div class="comment">Comment ${i}</div>`).join('');
    expect(page(`<main>${comments}</main>`, 'talk.example.org', '/t/some-topic/42').category).toBe('forum');
  });

  it('calls a page "other" without clear signals', () => {
    expect(page('<main><p>Hello</p></main>').category).toBe('other');
  });

  it('files the sample pages sensibly', () => {
    loadSample('dense-article.html');
    expect(detectCategory(document, { hostname: '127.0.0.1', pathname: '/dense-article.html' }).category).toBe('other');
    loadSample('cluttered.html');
    expect(['news', 'other']).toContain(detectCategory(document, { hostname: '127.0.0.1', pathname: '/cluttered.html' }).category);
  });
});
