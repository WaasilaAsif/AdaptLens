// @vitest-environment jsdom
// M8 annotations: finding highlighted text again, element flags, stored data.
import { describe, expect, it } from 'vitest';
import { anchor, buildTextIndex, describeRange, findQuote, pageKey } from '../../src/features/annotations/anchor';
import { describeElement, selectorFor } from '../../src/features/annotations/flagger';
import { sanitiseAnnotations } from '../../src/shared/storage';
import { loadSample } from './load-sample';

function selectText(text: string, occurrence = 0): Range {
  const index = buildTextIndex(document.body);
  let at = -1;
  for (let i = 0; i <= occurrence; i++) at = index.text.indexOf(text, at + 1);
  const range = document.createRange();
  // Find the text node holding the match (tests use text inside one node).
  const entry = index.nodes.find((item) => at >= item.start && at < item.start + item.node.data.length)!;
  range.setStart(entry.node, at - entry.start);
  range.setEnd(entry.node, at - entry.start + text.length);
  return range;
}

describe('page keys', () => {
  it('ignore the #fragment but keep the query', () => {
    expect(pageKey('https://en.wikipedia.org/wiki/Dyslexia#Signs')).toBe('https://en.wikipedia.org/wiki/Dyslexia');
    expect(pageKey('https://example.com/a?id=2#x')).toBe('https://example.com/a?id=2');
  });
});

describe('text quote anchoring', () => {
  it('describes a selection with context and finds it again after a reload', () => {
    loadSample('dense-article.html');
    const quote = describeRange(buildTextIndex(document.body), selectText('sedimentation basin'), 500)!;
    expect(quote.quote).toBe('sedimentation basin');
    expect(quote.prefix.length).toBeGreaterThan(0);

    loadSample('dense-article.html'); // a fresh copy of the page: new text nodes
    const range = anchor(buildTextIndex(document.body), quote)!;
    expect(range.toString()).toBe('sedimentation basin');
  });

  it('uses the context to pick the right one of repeated words', () => {
    document.body.innerHTML = '<p>the water is clean. Later the water is muddy.</p>';
    const index = buildTextIndex(document.body);
    const second = { quote: 'the water', prefix: 'clean. Later ', suffix: ' is muddy.' };
    const [start] = findQuote(index, second)!;
    expect(start).toBe(index.text.lastIndexOf('the water'));
  });

  it('still finds the words when the page around them changed a little', () => {
    document.body.innerHTML = '<p>Intro.</p><p>Filtration removes the finer particles.</p>';
    const index = buildTextIndex(document.body);
    const quote = describeRange(index, selectText('finer particles'), 500)!;
    document.body.innerHTML = '<div class="ad">Advert</div><p>Intro.</p><p>Filtration removes the finer particles.</p>';
    expect(anchor(buildTextIndex(document.body), quote)?.toString()).toBe('finer particles');
  });

  it('returns nothing when the words are gone, and ignores script text', () => {
    document.body.innerHTML = '<p>Visible text</p><script>var hidden = "secret words";</script>';
    expect(anchor(buildTextIndex(document.body), { quote: 'secret words', prefix: '', suffix: '' })).toBeNull();
    expect(anchor(buildTextIndex(document.body), { quote: 'gone', prefix: '', suffix: '' })).toBeNull();
  });

  it('spans several elements', () => {
    document.body.innerHTML = '<p>One <b>bold</b> two</p>';
    const p = document.querySelector('p')!;
    const range = document.createRange();
    range.setStart(p.firstChild!, 2);
    range.setEnd(p.lastChild!, 3);
    const quote = describeRange(buildTextIndex(document.body), range, 500)!;
    expect(quote.quote).toBe('e bold tw');
    expect(anchor(buildTextIndex(document.body), quote)!.toString()).toBe('e bold tw');
  });

  it('refuses empty or over-long selections', () => {
    document.body.innerHTML = '<p>Some words here</p>';
    expect(describeRange(buildTextIndex(document.body), selectText('Some words'), 5)).toBeNull();
    const blank = document.createRange();
    blank.setStart(document.querySelector('p')!.firstChild!, 4);
    blank.setEnd(document.querySelector('p')!.firstChild!, 5);
    expect(describeRange(buildTextIndex(document.body), blank, 500)).toBeNull();
  });
});

describe('flag targets', () => {
  it('builds a selector that finds the same element again', () => {
    loadSample('cluttered.html');
    for (const element of [document.querySelector('main p:nth-of-type(2)')!, document.querySelector('aside.right .ad')!]) {
      expect(document.querySelector(selectorFor(element))).toBe(element);
    }
    document.body.insertAdjacentHTML('beforeend', '<div id="unique-box"><span>x</span></div>');
    expect(selectorFor(document.querySelector('#unique-box span')!)).toBe('#unique-box > span');
  });

  it('describes elements briefly', () => {
    document.body.innerHTML = '<img alt="Company logo"><button aria-label="Subscribe now">S</button><p>' + 'word '.repeat(30) + '</p>';
    expect(describeElement(document.querySelector('img')!)).toBe('img "Company logo"');
    expect(describeElement(document.querySelector('button')!)).toBe('button "Subscribe now"');
    expect(describeElement(document.querySelector('p')!)).toMatch(/^p "word word .*…"$/);
  });
});

describe('stored annotations', () => {
  it('drops broken items and fixes wrong fields', () => {
    const clean = sanitiseAnnotations({
      highlights: [
        { id: 'a', page: 'https://x.org/p', quote: 'words', colour: 'purple', note: 7 },
        { id: 'b', page: 'https://x.org/p' }, // no quote
        'junk',
      ],
      flags: [
        { id: 'f', page: 'https://x.org/p', issue: 'contrast', selector: 'p' },
        { id: 'g', page: 'https://x.org/p', issue: 'unknown' },
      ],
    });
    expect(clean.highlights).toHaveLength(1);
    expect(clean.highlights[0]).toMatchObject({ id: 'a', colour: 'yellow', note: '', prefix: '', suffix: '' });
    expect(clean.flags.map((flag) => flag.id)).toEqual(['f']);
    expect(sanitiseAnnotations('nonsense')).toEqual({ highlights: [], flags: [] });
  });
});
