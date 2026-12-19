// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { findMainContent, isAd } from '../../src/content/interventions/focus-mode';
import { toggleIntervention, undoAll } from '../../src/content/interventions/registry';
import { loadSample } from './load-sample';

afterEach(() => undoAll());

const hidden = () => [...document.querySelectorAll('[data-adaptlens-hide]')];

describe('focus mode on the cluttered sample', () => {
  it('hides both sidebars, every ad and the floating promo, but never the article', () => {
    loadSample('cluttered.html');
    toggleIntervention('focus-mode', true);

    expect(document.querySelector('aside.left')!.hasAttribute('data-adaptlens-hide')).toBe(true);
    expect(document.querySelector('aside.right')!.hasAttribute('data-adaptlens-hide')).toBe(true);
    for (const ad of document.querySelectorAll('.ad')) {
      // Ads inside the sidebars are hidden along with the sidebar; ads in <main> by themselves.
      expect(ad.closest('[data-adaptlens-hide]')).not.toBeNull();
    }
    expect(document.querySelector('.popup-promo')!.hasAttribute('data-adaptlens-hide')).toBe(true);

    const main = document.querySelector('main')!;
    expect(hidden().some((element) => element === main || element.contains(main))).toBe(false);
  });

  it('unsticks the sticky header by default and hides it when asked', () => {
    loadSample('cluttered.html');
    const header = () => document.querySelector('header.sticky')!;
    // jsdom does not understand position: sticky, so the header is made fixed here.
    // Real sticky headers are covered by the E2E test in Chromium.
    header().setAttribute('style', 'position: fixed; top: 0');

    toggleIntervention('focus-mode', true);
    expect(header().hasAttribute('data-adaptlens-unstick')).toBe(true);
    expect(header().hasAttribute('data-adaptlens-hide')).toBe(false);

    toggleIntervention('focus-mode', true, { hideStickyHeaders: true });
    expect(header().hasAttribute('data-adaptlens-hide')).toBe(true);
    expect(header().hasAttribute('data-adaptlens-unstick')).toBe(false);
  });

  it('marks autoplaying media as paused and clears the mark on undo', () => {
    loadSample('cluttered.html');
    toggleIntervention('focus-mode', true);
    const video = document.querySelector('video')!;
    expect(video.hasAttribute('data-adaptlens-paused')).toBe(true);
    // The page's own autoplay attribute is never removed.
    expect(video.hasAttribute('autoplay')).toBe(true);
    toggleIntervention('focus-mode', false);
    expect(video.hasAttribute('data-adaptlens-paused')).toBe(false);
  });
});

describe('focus mode heuristics', () => {
  it('recognises ad names without matching ordinary words', () => {
    const element = (html: string) => {
      document.body.innerHTML = html;
      return document.body.firstElementChild!;
    };
    expect(isAd(element('<div class="ad-slot"></div>'))).toBe(true);
    expect(isAd(element('<div id="sidebar_ads"></div>'))).toBe(true);
    expect(isAd(element('<div class="sponsored-post"></div>'))).toBe(true);
    expect(isAd(element('<div data-ad></div>'))).toBe(true);
    expect(isAd(element('<div class="header shadow badge"></div>'))).toBe(false);
    expect(isAd(element('<div class="load-more"></div>'))).toBe(false);
    expect(isAd(element('<div id="address"></div>'))).toBe(false);
  });

  it('finds the main content from paragraphs when there is no <main> or <article>', () => {
    document.body.innerHTML = `<div id="nav"><p>Home</p></div>
      <div id="story"><p>${'Long text. '.repeat(50)}</p><p>${'More text. '.repeat(50)}</p></div>`;
    expect(findMainContent(document)?.id).toBe('story');
  });

  it('keeps an <aside> that sits inside the article', () => {
    document.body.innerHTML = `<main><p>Text</p><aside id="note">A note in the text</aside></main><aside id="side">Links</aside>`;
    toggleIntervention('focus-mode', true);
    expect(document.getElementById('note')!.hasAttribute('data-adaptlens-hide')).toBe(false);
    expect(document.getElementById('side')!.hasAttribute('data-adaptlens-hide')).toBe(true);
  });
});

describe('focus mode gives the article the space the sidebars left', () => {
  it('widens and centres the article column on the cluttered sample, and undo removes it', () => {
    loadSample('cluttered.html');
    toggleIntervention('focus-mode', true);
    const main = document.querySelector('main')!;
    expect(main.hasAttribute('data-adaptlens-widen')).toBe(true);
    expect(document.querySelectorAll('[data-adaptlens-widen]')).toHaveLength(1);
    toggleIntervention('focus-mode', false);
    expect(document.querySelectorAll('[data-adaptlens-widen]')).toHaveLength(0);
  });

  it('leaves pages alone when nothing beside the article was hidden', () => {
    loadSample('dense-article.html');
    toggleIntervention('focus-mode', true);
    expect(document.querySelectorAll('[data-adaptlens-widen]')).toHaveLength(0);
  });
});
