// Hard-parts map, part 2: the rail at the right edge of the window.
//
// One mark per hard section, placed where that section sits on the page (top
// of the rail = top of the page). Every mark is a real <button> inside a
// <nav>, so the rail is a keyboard-reachable list of hard parts on its own:
// Tab moves from mark to mark, Enter goes there, and each mark's name says why
// the part is hard. Hover or focus shows the same reason in a small tooltip.
//
// It lives in a shadow root on <html> (ensureShadowRoot), so page CSS cannot
// reach it and it adds nothing to the page's own markup.
import { ensureShadowRoot, getShadowHost, removeShadowHost } from '../../content/interventions/dom';
import { registerFonts } from '../../content/interventions/fonts';
import { TOKENS_CSS } from '../../content/ui/ui-kit';
import { guarded } from '../../content/guard';

export const MAP_KEY = 'hard-parts';

/** What the rail needs to draw one mark. */
export interface MarkView {
  /** Where the section starts and ends, as a share of the page's height (0–1). */
  from: number;
  to: number;
  /** "long sentences and long words" */
  why: string;
  read: boolean;
}

export interface MapHandlers {
  onGo: (index: number) => void;
}

// The rail sits left of the scroll bar, from just below the top to just above
// the bottom, 10 px wide, so the bottom-right cards (16 px from the edge) never
// cover it, and it sits below every other AdaptLens surface.
//
// Marks are in the theme's accent with a thin ring in the surface colour: the ring keeps them
// visible on any page background, light or dark. A read section keeps its
// place but turns grey.
const CSS = TOKENS_CSS + `
  /* The rail is only a frame: it takes no pointer events, so text under it stays clickable. */
  nav {
    position: fixed; top: 12px; bottom: 12px; right: 0; width: 10px; z-index: 2147483645;
    pointer-events: none;
  }
  ol { list-style: none; margin: 0; padding: 0; position: absolute; inset: 0; }
  li { position: absolute; left: 0; right: 0; }
  /* Only the marks take the pointer: an 8 px strip (the mark's hover width), at least 24 px tall. */
  button {
    all: unset; box-sizing: border-box; pointer-events: auto; cursor: pointer;
    position: absolute; right: 2px; width: 8px; top: 50%; transform: translateY(-50%);
    height: max(100%, 24px); display: flex; justify-content: flex-end; align-items: center;
  }
  /*
   * At rest a 4 px, semi-transparent line, so it barely covers text that runs
   * to the window edge (75 %: at least 3.6:1 on white in every light theme; was 60 % with violet). Hover or keyboard focus
   * widens it to 8 px at full strength. A 1 px ring in the card colour keeps it
   * visible on dark pages.
   */
  .mark {
    display: block; width: 4px; height: 100%; min-height: 8px; border-radius: 2px;
    background: var(--lens); opacity: 0.75; box-shadow: 0 0 0 1px var(--surface);
  }
  /* Read: grey instead of the accent, so unread parts stand out whatever the page or colour scheme. */
  button.read .mark { background: var(--muted); }
  button:hover .mark, button:focus-visible .mark { width: 8px; opacity: 1; border-radius: 4px; }
  button:focus-visible { outline: none; }
  button:focus-visible .mark { outline: 3px solid var(--lens); outline-offset: 2px; }
  .tip {
    position: fixed; right: 20px; z-index: 2147483645; max-width: 240px;
    padding: 8px 12px; background: var(--surface); color: var(--ink);
    border: 1px solid var(--rule); border-radius: 6px; box-shadow: var(--shadow);
    font-size: 13px; line-height: 1.4; pointer-events: none;
  }
  .tip[hidden] { display: none; }
  .tip strong { display: block; font-weight: 700; }
  .tip span { color: var(--muted); }
  .live { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  @media (prefers-reduced-motion: no-preference) {
    .mark { transition: width 150ms ease-out, opacity 150ms ease-out; }
    .tip { animation: tip 150ms ease-out; }
    @keyframes tip { from { opacity: 0; } to { opacity: 1; } }
  }
`;

let handlers: MapHandlers | null = null;

const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** The accessible name: position, reason, whether it was read, and what Enter does. */
export function markLabel(index: number, total: number, mark: MarkView): string {
  return `Hard part ${index + 1} of ${total}: ${mark.why}${mark.read ? ', read' : ''}. Go to it.`;
}

function build(root: ShadowRoot): void {
  registerFonts();
  const style = document.createElement('style');
  style.textContent = CSS;
  const nav = document.createElement('nav');
  nav.className = 'al';
  nav.setAttribute('aria-label', 'Hard parts of this page');
  nav.dataset.testid = 'hard-parts-map';
  const list = document.createElement('ol');
  const tip = document.createElement('div');
  tip.className = 'tip al';
  tip.id = 'tip';
  tip.setAttribute('role', 'tooltip');
  tip.hidden = true;
  const live = document.createElement('p');
  live.className = 'live';
  live.setAttribute('role', 'status');
  live.dataset.testid = 'hard-parts-status';
  nav.append(list, live);
  root.append(style, nav, tip);
  // Esc hides the tooltip without moving focus (WCAG 1.4.13: dismissible).
  nav.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') hideTip(root);
  });
}

function showTip(root: ShadowRoot, button: HTMLElement, index: number, total: number, why: string): void {
  const tip = root.getElementById('tip');
  if (!tip) return;
  tip.replaceChildren();
  const title = document.createElement('strong');
  title.textContent = `Hard part ${index + 1} of ${total}`;
  const reason = document.createElement('span');
  reason.textContent = sentence(why);
  tip.append(title, reason);
  tip.hidden = false;
  // Vertically centred on the mark, kept inside the window.
  const rect = button.getBoundingClientRect();
  const height = tip.offsetHeight;
  const top = Math.min(window.innerHeight - height - 8, Math.max(8, rect.top + rect.height / 2 - height / 2));
  tip.style.top = `${top}px`;
}

function hideTip(root: ShadowRoot): void {
  const tip = root.getElementById('tip');
  if (tip) tip.hidden = true;
}

function makeMark(root: ShadowRoot, mark: MarkView, index: number, total: number): HTMLLIElement {
  const item = document.createElement('li');
  item.style.top = `${(mark.from * 100).toFixed(2)}%`;
  item.style.height = `${(Math.max(0, mark.to - mark.from) * 100).toFixed(2)}%`;
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.testid = 'hard-mark';
  button.setAttribute('aria-label', markLabel(index, total, mark));
  button.setAttribute('aria-describedby', 'tip');
  if (mark.read) button.classList.add('read');
  const visible = document.createElement('span');
  visible.className = 'mark';
  button.append(visible);
  const show = () => showTip(root, button, index, total, mark.why);
  const hide = () => hideTip(root);
  button.addEventListener('pointerenter', show);
  button.addEventListener('focus', show);
  button.addEventListener('pointerleave', hide);
  button.addEventListener('blur', hide);
  // A failure while scrolling is logged and the page left as it is (guard.ts).
  button.addEventListener('click', guarded('going to a hard part', () => handlers?.onGo(index)));
  item.append(button);
  return item;
}

/** Draws (or redraws) the rail. An empty list removes it: no hard parts, no rail. */
export function renderMap(marks: readonly MarkView[], mapHandlers: MapHandlers): void {
  handlers = mapHandlers;
  if (marks.length === 0) {
    hideMap();
    return;
  }
  const root = ensureShadowRoot(MAP_KEY);
  if (root.childElementCount === 0) build(root);
  const list = root.querySelector('ol')!;
  // Keep the focused mark focused across redraws (a section turning "read" must not throw focus away).
  const focusedIndex = [...list.querySelectorAll('button')].indexOf(root.activeElement as HTMLButtonElement);
  list.replaceChildren(...marks.map((mark, index) => makeMark(root, mark, index, marks.length)));
  if (focusedIndex >= 0) list.querySelectorAll('button')[Math.min(focusedIndex, marks.length - 1)]?.focus();
}

/** Says where the reader was taken, through the polite status line. */
export function announce(text: string): void {
  const live = getShadowHost(MAP_KEY)?.shadowRoot?.querySelector('[role="status"]');
  if (live) live.textContent = text;
}

export function hideMap(): void {
  removeShadowHost(MAP_KEY);
}

export function isMapShown(): boolean {
  return getShadowHost(MAP_KEY) !== null;
}
