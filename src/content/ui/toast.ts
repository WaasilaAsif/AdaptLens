// Explanation toast: shown whenever AdaptLens changes the page by itself (or
// after the user accepts a suggestion). It says what changed and why, and
// offers Undo and "Don't do this again". Like the chip, it never takes focus;
// it is announced politely and reachable with Tab or Alt+Shift+A.
import { autoHide, isMounted, makeButton, mount, textElement, unmount } from './ui-kit';

const KEY = 'toast';
const SHOW_MS = 15_000;

export interface ToastContent {
  /** e.g. "AdaptLens turned on focus mode on this tab because the lines are very long." */
  text: string;
  /** e.g. "Don't do this on news sites" */
  blockLabel: string;
}

export interface ToastHandlers {
  onUndo: () => void;
  onBlock: () => void;
}

// Same corner as the suggestion it usually follows; it does not slide in, since it
// replaces the suggestion card in place.
const CSS = `@media (prefers-reduced-motion: no-preference) { .card { animation: none; } }`;

let removeShortcut: (() => void) | null = null;

export function showToast(content: ToastContent, handlers: ToastHandlers): void {
  const card = document.createElement('div');
  card.className = 'card';
  card.setAttribute('role', 'region');
  card.setAttribute('aria-label', 'AdaptLens change');
  card.dataset.testid = 'toast';
  const close = (then?: () => void) => () => {
    hideToast();
    then?.();
  };
  const live = document.createElement('div');
  live.setAttribute('aria-live', 'polite');
  live.append(textElement('div', 'AdaptLens', 'brand'), textElement('p', content.text));
  const actions = document.createElement('div');
  actions.className = 'actions';
  actions.append(
    makeButton('Undo', 'primary', close(handlers.onUndo), 'toast-undo'),
    makeButton(content.blockLabel, '', close(handlers.onBlock), 'toast-block'),
    makeButton('OK', 'quiet', close(), 'toast-ok'),
  );
  card.append(live, actions);
  card.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      close()();
    }
  });
  mount(KEY, CSS, card);
  autoHide(card, SHOW_MS, close());

  const onKey = (event: KeyboardEvent) => {
    if (event.altKey && event.shiftKey && event.code === 'KeyA') {
      event.preventDefault();
      card.querySelector('button')?.focus();
    }
  };
  document.addEventListener('keydown', onKey, true);
  removeShortcut = () => document.removeEventListener('keydown', onKey, true);
}

export function hideToast(): void {
  removeShortcut?.();
  removeShortcut = null;
  unmount(KEY);
}

export function isToastShown(): boolean {
  return isMounted(KEY);
}
