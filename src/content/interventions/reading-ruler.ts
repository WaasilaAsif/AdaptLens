// Reading ruler: dims the page above and below a band around the line being read.
// The band follows the mouse, keyboard focus and the text cursor, so it also works
// without a mouse. It is purely visual: hidden from screen readers and click-through.
import type { NoOptions } from '../../shared/types';
import type { Intervention } from './contract';
import { ensureShadowRoot, getShadowHost, removeShadowHost } from './dom';

const HOST = 'reading-ruler';

const CSS = `
.dim { position: fixed; left: 0; right: 0; z-index: 2147483646; pointer-events: none;
  background: rgba(0, 0, 0, 0.35); }
.top { top: 0; }
.bottom { bottom: 0; }
.band { position: fixed; left: 0; right: 0; z-index: 2147483646; pointer-events: none;
  border-top: 2px solid rgba(26, 79, 160, 0.8); border-bottom: 2px solid rgba(26, 79, 160, 0.8); }`;

let active = false;
let listeners: AbortController | null = null;
let centreY = 0;
let bandHeight = 40;

/** Line height in pixels of the text under the pointer or caret. */
function lineHeightOf(element: Element | null): number {
  if (element === null) return 40;
  const style = getComputedStyle(element);
  const lineHeight = Number.parseFloat(style.lineHeight);
  const fontSize = Number.parseFloat(style.fontSize) || 16;
  // "normal" line height parses to NaN; browsers use roughly 1.2 × font size.
  const line = Number.isNaN(lineHeight) ? fontSize * 1.2 : lineHeight;
  // A band of 1.5 lines shows the current line with a little room around it.
  return Math.max(24, line * 1.5);
}

function render(): void {
  const shadow = getShadowHost(HOST)?.shadowRoot;
  if (!shadow) return;
  const top = Math.max(0, centreY - bandHeight / 2);
  const bottom = Math.max(0, window.innerHeight - (centreY + bandHeight / 2));
  shadow.querySelector<HTMLElement>('.top')!.style.height = `${top}px`;
  shadow.querySelector<HTMLElement>('.bottom')!.style.height = `${bottom}px`;
  const band = shadow.querySelector<HTMLElement>('.band')!;
  band.style.top = `${top}px`;
  band.style.height = `${bandHeight}px`;
}

function moveTo(y: number, element: Element | null): void {
  centreY = y;
  bandHeight = lineHeightOf(element);
  render();
}

function onMouseMove(event: MouseEvent): void {
  moveTo(event.clientY, event.target instanceof Element ? event.target : null);
}

function onFocusIn(event: FocusEvent): void {
  if (!(event.target instanceof Element)) return;
  const rect = event.target.getBoundingClientRect();
  moveTo(rect.top + Math.min(rect.height, 40) / 2, event.target);
}

/** Follows the text caret (e.g. caret browsing with F7, or text selection by keyboard). */
function onSelectionChange(): void {
  const selection = document.getSelection();
  if (selection === null || selection.rangeCount === 0) return;
  const rect = selection.getRangeAt(0).getBoundingClientRect();
  if (rect.height === 0) return;
  const node = selection.focusNode;
  moveTo(rect.top + rect.height / 2, node instanceof Element ? node : (node?.parentElement ?? null));
}

function createOverlay(): void {
  const shadow = ensureShadowRoot(HOST);
  // Decorative only: screen readers should not announce the ruler.
  getShadowHost(HOST)!.setAttribute('aria-hidden', 'true');
  shadow.innerHTML = `<style>${CSS}</style><div class="dim top"></div><div class="band"></div><div class="dim bottom"></div>`;
  render();
}

export const readingRuler: Intervention<NoOptions> = {
  id: 'reading-ruler',
  defaults: {},
  changesText: false,

  apply() {
    if (active) return { ok: true };
    active = true;
    centreY = window.innerHeight / 3;
    createOverlay();

    // One AbortController removes all three listeners on undo.
    listeners = new AbortController();
    const options = { capture: true, passive: true, signal: listeners.signal };
    document.addEventListener('mousemove', onMouseMove, options);
    document.addEventListener('focusin', onFocusIn, options);
    document.addEventListener('selectionchange', onSelectionChange, options);
    return { ok: true };
  },

  undo() {
    active = false;
    listeners?.abort();
    listeners = null;
    removeShadowHost(HOST);
  },

  isActive: () => active,
  currentOptions: () => (active ? {} : null),

  refresh() {
    if (active && getShadowHost(HOST) === null) createOverlay();
  },
};
