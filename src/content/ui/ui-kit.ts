// Shared look and behaviour for AdaptLens's small on-page messages (the
// suggestion chip and the explanation toast). Each lives in its own shadow
// root, so page CSS cannot reach it and it cannot affect the page.
import { ensureShadowRoot, getShadowHost, removeShadowHost } from '../interventions/dom';

export const BASE_CSS = `
  :host { all: initial; }
  .card {
    position: fixed; z-index: 2147483647; box-sizing: border-box;
    max-width: min(380px, calc(100vw - 32px)); padding: 12px 14px;
    font: 14px/1.45 system-ui, sans-serif; color: #111; background: #fff;
    border: 2px solid #1a5fd0; border-radius: 10px; box-shadow: 0 6px 20px rgb(0 0 0 / 0.25);
  }
  p { margin: 0 0 8px; }
  .why { color: #333; font-size: 13px; }
  .actions { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 4px; }
  button {
    font: inherit; min-height: 32px; padding: 4px 12px; border-radius: 6px;
    border: 1px solid #555; background: #f3f3f3; color: #111; cursor: pointer;
  }
  button.primary { background: #1a5fd0; border-color: #1a5fd0; color: #fff; }
  button.quiet { background: transparent; border-color: transparent; text-decoration: underline; padding: 4px 6px; }
  button:focus-visible { outline: 3px solid #1a5fd0; outline-offset: 2px; }
  .brand { font-weight: 700; font-size: 12px; letter-spacing: 0.02em; color: #1a5fd0; margin-bottom: 2px; }
  @media (prefers-color-scheme: dark) {
    .card { background: #1e1e1e; color: #eee; border-color: #7fb0ff; }
    .why { color: #ccc; }
    button { background: #333; color: #eee; border-color: #999; }
    button.primary { background: #7fb0ff; border-color: #7fb0ff; color: #111; }
    button.quiet { background: transparent; color: #eee; }
    .brand { color: #7fb0ff; }
  }
  @media (prefers-reduced-motion: no-preference) {
    .card { animation: in 160ms ease-out; }
    @keyframes in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
  }
`;

export function makeButton(text: string, className: string, onClick: () => void, testId?: string): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  button.textContent = text;
  if (testId) button.dataset.testid = testId;
  button.addEventListener('click', onClick);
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
