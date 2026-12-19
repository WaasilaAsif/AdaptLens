// Marks the sentence being read with the CSS Custom Highlight API.
//
// Why this API: the highlight is painted by the browser over a Range, so no
// element is wrapped and no page text is touched (rule 7). The page cannot
// notice it, and nothing is left behind if AdaptLens stops suddenly.
//
// ::highlight() styles only apply in the tree that holds the text, so when
// reading inside reader view (a shadow root) the same rule is added there too.
import { ensureStyle, removeStyle } from '../../content/interventions/dom';

export const HIGHLIGHT_NAME = 'adaptlens-read-aloud';
const STYLE_KEY = 'read-aloud';
const SHADOW_STYLE_ATTR = 'data-adaptlens-read-aloud';

// Both colours are set, so the contrast (about 14:1) holds on light and dark pages alike.
// The underline keeps the mark visible in forced-colours (high contrast) mode.
const HIGHLIGHT_CSS = `::highlight(${HIGHLIGHT_NAME}) {
  background-color: #ddd5ff; color: #14112b;
  text-decoration: underline 2px #4b36c4; text-underline-offset: 3px;
}`;

/** The page's highlight registry, or undefined in browsers (and jsdom) without the API. */
function registry(): HighlightRegistry | undefined {
  if (typeof globalThis.Highlight !== 'function') return undefined;
  return typeof globalThis.CSS !== 'undefined' && 'highlights' in globalThis.CSS ? globalThis.CSS.highlights : undefined;
}

export function highlightSupported(): boolean {
  return registry() !== undefined;
}

/** Adds the highlight colours to the page, or to the shadow root that holds the text. */
function ensureHighlightStyle(range: Range): void {
  const root = range.startContainer.getRootNode();
  if (root instanceof ShadowRoot) {
    if (root.querySelector(`style[${SHADOW_STYLE_ATTR}]`) === null) {
      const style = document.createElement('style');
      style.setAttribute(SHADOW_STYLE_ATTR, '');
      style.textContent = HIGHLIGHT_CSS;
      root.append(style);
    }
  } else {
    ensureStyle(STYLE_KEY, HIGHLIGHT_CSS);
  }
}

/** Scrolls just enough to show the sentence if it is out of view. */
function bringIntoView(range: Range): void {
  const rect = range.getBoundingClientRect();
  if (rect.height === 0 && rect.width === 0) return;
  const outside = rect.top < 0 || rect.bottom > window.innerHeight;
  if (!outside) return;
  const smooth = !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  range.startContainer.parentElement?.scrollIntoView({ block: 'center', behavior: smooth ? 'smooth' : 'auto' });
}

export function showSentence(range: Range | null): void {
  if (range === null) return;
  bringIntoView(range);
  const highlights = registry();
  if (highlights === undefined) return;
  ensureHighlightStyle(range);
  highlights.set(HIGHLIGHT_NAME, new Highlight(range));
}

/** Removes the mark and the colours (from the page and any shadow root we used). */
export function clearSentence(shadowRoots: Iterable<ShadowRoot> = []): void {
  registry()?.delete(HIGHLIGHT_NAME);
  removeStyle(STYLE_KEY);
  for (const root of shadowRoots) root.querySelector(`style[${SHADOW_STYLE_ATTR}]`)?.remove();
}
