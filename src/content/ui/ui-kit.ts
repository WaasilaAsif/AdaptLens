// Shared look and behaviour for AdaptLens's small on-page messages (the
// suggestion chip and the explanation toast). Each lives in its own shadow
// root, so page CSS cannot reach it and it cannot affect the page.
import { ensureShadowRoot, getShadowHost, removeShadowHost } from '../interventions/dom';
import { registerFonts, UI_FONT } from '../interventions/fonts';
import { onSafeClick } from '../guard';

/**
 * Colours shared by every AdaptLens card on a page (chip, toast, labelling
 * question, feature panel, focus timer). Violet marks AdaptLens itself.
 * Text contrast is at least 4.5:1 in light and dark mode.
 */
export const TOKENS_CSS = `
  :host { all: initial; }
  * { box-sizing: border-box; }
  .al {
    --ink: #1c2333; --muted: #545c6e; --surface: #ffffff; --rule: #d6dae4;
    --lens: #4b36c4; --lens-on: #ffffff; --lens-soft: #efecfd; --lens-soft-hover: #e2ddfb;
    --shadow: 0 10px 28px rgb(28 35 51 / 0.18);
    font: 14px/1.45 ${UI_FONT}; color: var(--ink);
  }
  @media (prefers-color-scheme: dark) {
    .al {
      --ink: #e9ebf2; --muted: #aab1c2; --surface: #1e2330; --rule: #3a4152;
      --lens: #a99bff; --lens-on: #15121f; --lens-soft: #2f2a4f; --lens-soft-hover: #3b3366;
      --shadow: 0 10px 28px rgb(0 0 0 / 0.45);
    }
  }
  /* Migraine-friendly mode dims the page, so AdaptLens's own cards go dark too. */
  :host-context(html[data-adaptlens-migraine]) .al {
      --ink: #e9ebf2; --muted: #aab1c2; --surface: #1e2330; --rule: #3a4152;
      --lens: #a99bff; --lens-on: #15121f; --lens-soft: #2f2a4f; --lens-soft-hover: #3b3366;
      --shadow: 0 10px 28px rgb(0 0 0 / 0.45);
  }
  button {
    font: inherit; min-height: 36px; padding: 6px 14px; border-radius: 10px; border: 0;
    background: var(--lens-soft); color: var(--ink); cursor: pointer;
  }
  button:hover { background: var(--lens-soft-hover); }
  button.primary { background: var(--lens); color: var(--lens-on); font-weight: 700; }
  button.primary:hover { filter: brightness(1.08); }
  button.quiet { background: transparent; color: var(--muted); text-decoration: underline; padding: 6px 8px; }
  button:focus-visible { outline: 3px solid var(--lens); outline-offset: 2px; }
  .brand { display: flex; align-items: center; gap: 6px; font-weight: 700; font-size: 13px; color: var(--lens); margin-bottom: 4px; }
  /* The lens mark: a ring, AdaptLens's sign on every card. */
  .brand::before { content: ''; width: 10px; height: 10px; border: 2.5px solid currentColor; border-radius: 50%; }
`;

/** Cards stack in the bottom-right corner, above the focus timer when it shows. */
export const BASE_CSS = TOKENS_CSS + `
  .card {
    position: fixed; right: 16px; bottom: 16px; z-index: 2147483647;
    width: min(360px, calc(100vw - 32px)); padding: 14px 16px;
    background: var(--surface); border: 1px solid var(--rule); border-radius: 16px;
    box-shadow: var(--shadow);
  }
  :host-context(html[data-adaptlens-focus-timer]) .card { bottom: 84px; }
  p { margin: 0 0 8px; }
  .why { color: var(--muted); font-size: 13px; }
  .actions { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 6px; }
  @media (prefers-reduced-motion: no-preference) {
    .card { animation: in 180ms ease-out; }
    @keyframes in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
  }
`;

export function makeButton(text: string, className: string, onClick: () => void, testId?: string): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  button.textContent = text;
  if (testId) button.dataset.testid = testId;
  // A failing handler is logged and closes its card (guard.ts), never half-opens it.
  onSafeClick(button, text, onClick);
  return button;
}

export function textElement(tag: 'p' | 'div', text: string, className = ''): HTMLElement {
  const element = document.createElement(tag);
  element.textContent = text; // textContent, never innerHTML: nothing from the page is ever parsed
  if (className) element.className = className;
  return element;
}

/**
 * Hides a message after `ms`, but never while the pointer is over it or focus
 * is inside it (WCAG 2.2.1: users get the time they need).
 */
export function autoHide(card: HTMLElement, ms: number, onTimeout: () => void): () => void {
  let timer = window.setTimeout(onTimeout, ms);
  const pause = () => window.clearTimeout(timer);
  const resume = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(onTimeout, ms / 2);
  };
  card.addEventListener('pointerenter', pause);
  card.addEventListener('focusin', pause);
  card.addEventListener('pointerleave', resume);
  card.addEventListener('focusout', (event) => {
    if (!card.contains(event.relatedTarget as Node | null)) resume();
  });
  return pause;
}

export function mount(key: string, css: string, card: HTMLElement): void {
  removeShadowHost(key);
  registerFonts();
  card.classList.add('al');
  const root = ensureShadowRoot(key);
  const style = document.createElement('style');
  style.textContent = BASE_CSS + css;
  root.append(style, card);
}

export function unmount(key: string): void {
  removeShadowHost(key);
}

export function isMounted(key: string): boolean {
  return getShadowHost(key) !== null;
}
