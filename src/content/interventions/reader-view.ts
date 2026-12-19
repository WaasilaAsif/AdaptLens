// Reader view: Mozilla Readability extracts the article from a *copy* of the page
// (Readability modifies the document it reads), and the result is shown in a
// full-screen dialog inside a shadow root. The page underneath is untouched.
import { isProbablyReaderable, Readability } from '@mozilla/readability';
import type { NoOptions } from '../../shared/types';
import { notifyInterventionsChanged, type Intervention } from './contract';
import {
  clearRootFlag,
  ensureShadowRoot,
  ensureStyle,
  getShadowHost,
  removeShadowHost,
  removeStyle,
  setRootFlag,
} from './dom';
import { registerFonts } from './fonts';
import { guarded, onSafeClick, safely } from '../guard';
import { TIMEOUTS } from '../../shared/async';

const KEY = 'reader';
const HOST = 'reader-view';

/** Stops the page behind the dialog from scrolling. */
const PAGE_CSS = 'html[data-adaptlens-reader] { overflow: hidden !important; }';

const DIALOG_CSS = `
.backdrop { position: fixed; inset: 0; z-index: 2147483647; overflow-y: auto;
  background: #faf7f0; color: #1f1f1f; }
.dialog { max-width: 68ch; margin: 0 auto; padding: 24px 20px 64px;
  font: 20px/1.7 "AdaptLens Atkinson Hyperlegible", Verdana, sans-serif; }
.dialog:focus { outline: none; }
.bar { display: flex; justify-content: space-between; align-items: center; gap: 16px;
  font-size: 15px; border-bottom: 1px solid #c9c4b8; padding-bottom: 12px; margin-bottom: 24px; }
.label { margin: 0; color: #4a4a55; }
.buttons { display: flex; gap: 8px; flex-wrap: wrap; }
button { font: inherit; padding: 6px 14px; border-radius: 6px; cursor: pointer;
  border: 1px solid #1a4fa0; background: #1a4fa0; color: #ffffff; }
:focus-visible { outline: 3px solid #b3261e; outline-offset: 2px; }
h1 { font-size: 1.6em; line-height: 1.25; margin: 0 0 8px; }
.byline { color: #4a4a55; margin: 0 0 24px; }
a { color: #1a4fa0; }
img, video, figure { max-width: 100%; height: auto; }
pre { white-space: pre-wrap; }`;

/** Tags that must not come along from the page into our dialog. */
const UNSAFE_TAGS = 'script, style, link, meta, iframe, frame, object, embed, form, noscript, template';

interface Article {
  title: string;
  byline: string | null;
  content: string;
}

let previousFocus: Element | null = null;

/**
 * Set by read aloud (M8.5) while AdaptLens runs on the page. Reader view does not
 * import read aloud, so the two stay independent; without a hook the button is hidden.
 */
export const readerHooks: { onReadAloud: ((article: Element) => void) | null } = { onReadAloud: null };
let listeners: AbortController | null = null;

/**
 * Readability runs synchronously, so it cannot be stopped by a timer once it
 * has started. Pages with more elements than this are declined up front: the
 * slowest measured real site took 414 ms (Wikipedia, docs/breakage-report.md),
 * and a page this size is far beyond any of them. A run over
 * TIMEOUTS.readabilityMs is logged as a warning for tuning.
 */
export const MAX_READER_ELEMENTS = 60_000;

/** Runs Readability on a copy of the document. Exported for unit tests. */
export function extractArticle(doc: Document): Article | null {
  // A page of links or short items (an index, a search page) is not an article,
  // even when Readability can pull 200 characters out of it.
  if (!isProbablyReaderable(doc)) return null;
  const copy = doc.cloneNode(true) as Document;
  const result = new Readability(copy).parse();
  if (result === null || !result.content || (result.textContent ?? '').trim().length < 200) return null;
  return { title: result.title || doc.title, byline: result.byline ?? null, content: result.content };
}

/**
 * Parses the extracted HTML in an inert document (nothing runs or loads there),
 * then strips scripts, event-handler attributes and javascript: links.
 * Readability already cleans a lot, but page content is still untrusted.
 */
export function sanitise(html: string): DocumentFragment {
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  for (const element of parsed.querySelectorAll(UNSAFE_TAGS)) element.remove();

  for (const element of parsed.body.querySelectorAll('*')) {
    for (const attribute of [...element.attributes]) {
      const name = attribute.name.toLowerCase();
      const value = attribute.value.trim().toLowerCase();
      const scriptUrl = (name === 'href' || name === 'src') && value.startsWith('javascript:');
      if (name.startsWith('on') || name === 'style' || scriptUrl) element.removeAttribute(attribute.name);
    }
  }

  const fragment = document.createDocumentFragment();
  for (const node of [...parsed.body.childNodes]) fragment.append(document.importNode(node, true));
  return fragment;
}

function focusableIn(root: ParentNode): HTMLElement[] {
  return [
    ...root.querySelectorAll<HTMLElement>(
      'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])',
    ),
  ];
}

/** Keeps Tab inside the dialog (it is modal) and closes it on Escape. */
function onKeyDown(event: KeyboardEvent, shadow: ShadowRoot): void {
  if (event.key === 'Escape') {
    event.preventDefault();
    closeReader();
    return;
  }
  if (event.key !== 'Tab') return;

  const focusable = focusableIn(shadow);
  if (focusable.length === 0) return;
  const first = focusable[0]!;
  const last = focusable[focusable.length - 1]!;
  const activeInside = shadow.activeElement;
  if (event.shiftKey && (activeInside === first || activeInside === null)) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && activeInside === last) {
    event.preventDefault();
    first.focus();
  }
}

function buildDialog(shadow: ShadowRoot, article: Article): void {
  shadow.innerHTML = `<style>${DIALOG_CSS}</style>
<div class="backdrop">
  <div class="dialog" role="dialog" aria-modal="true" aria-labelledby="adaptlens-reader-title" tabindex="-1">
    <div class="bar">
      <p class="label">Reader view by AdaptLens</p>
      <div class="buttons">
        <button type="button" class="read">Read aloud</button>
        <button type="button" class="close">Close reader view</button>
      </div>
    </div>
    <article>
      <h1 id="adaptlens-reader-title"></h1>
      <p class="byline"></p>
      <div class="content"></div>
    </article>
  </div>
</div>`;
  // Title and byline go in as text, never as HTML.
  shadow.querySelector('h1')!.textContent = article.title;
  const byline = shadow.querySelector<HTMLElement>('.byline')!;
  if (article.byline) byline.textContent = article.byline;
  else byline.remove();
  shadow.querySelector('.content')!.append(sanitise(article.content));
  onSafeClick(shadow.querySelector<HTMLElement>('.close')!, 'Close reader view', closeReader, forceClose);
  const read = shadow.querySelector<HTMLButtonElement>('.read')!;
  const onReadAloud = readerHooks.onReadAloud;
  if (onReadAloud === null) read.remove();
  else onSafeClick(read, 'Read aloud', () => onReadAloud(shadow.querySelector('article')!), () => undefined);
}

/**
 * Last resort when closing failed: removes every trace step by step, each step
 * on its own, so the page is never left behind a stuck overlay.
 */
function forceClose(): void {
  safely('reader view: stop listening', () => {
    listeners?.abort();
    listeners = null;
  });
  safely('reader view: remove the dialog', () => removeShadowHost(HOST));
  safely('reader view: remove its style', () => removeStyle(KEY));
  safely('reader view: clear its flag', () => clearRootFlag(KEY));
  safely('reader view: tell the content script', () => notifyInterventionsChanged('reader-view'));
}

/** Closes from inside the dialog (button or Escape) and tells the content script. */
function closeReader(): void {
  readerView.undo();
  notifyInterventionsChanged('reader-view');
}

export const readerView: Intervention<NoOptions> = {
  id: 'reader-view',
  defaults: {},
  // Shows the page's text in a different form, so it is never applied automatically.
  changesText: true,

  apply() {
    if (getShadowHost(HOST) !== null) return { ok: true };
    if (document.getElementsByTagName('*').length > MAX_READER_ELEMENTS) {
      return { ok: false, reason: 'This page is too long for reader view.' };
    }
    const started = performance.now();
    const article = extractArticle(document);
    const took = performance.now() - started;
    // Over budget is noted for tuning (docs/perf.md), not treated as an error: the work is already done.
    if (took > TIMEOUTS.readabilityMs) console.warn(`AdaptLens reader view: extraction took ${Math.round(took)} ms`);
    if (article === null) return { ok: false, reason: 'No article found on this page.' };

    registerFonts();
    previousFocus = document.activeElement;
    setRootFlag(KEY);
    ensureStyle(KEY, PAGE_CSS);

    const shadow = ensureShadowRoot(HOST);
    buildDialog(shadow, article);
    listeners = new AbortController();
    shadow.addEventListener('keydown', guarded('reader view keys', (event: Event) => onKeyDown(event as KeyboardEvent, shadow), forceClose), {
      signal: listeners.signal,
    });
    shadow.querySelector<HTMLElement>('.dialog')!.focus();
    return { ok: true };
  },

  undo() {
    if (getShadowHost(HOST) === null && listeners === null) return;
    listeners?.abort();
    listeners = null;
    removeShadowHost(HOST);
    removeStyle(KEY);
    clearRootFlag(KEY);
    // Put keyboard focus back where the user was before opening the reader.
    if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
    previousFocus = null;
  },

  isActive: () => getShadowHost(HOST) !== null,
  currentOptions: () => (getShadowHost(HOST) !== null ? {} : null),

  // The dialog lives outside <body>, so page re-renders do not affect it.
  refresh() {
    if (listeners !== null) ensureStyle(KEY, PAGE_CSS);
  },
};
