// Suggestion chip: AdaptLens offers an adaptation; the user decides.
// It does not take focus (that would interrupt reading). Screen readers hear it
// through a polite live region, and keyboard users reach it with Tab from the
// end of the page or with Alt+Shift+A. Escape inside it means "Not now".
import { autoHide, isMounted, makeButton, mount, textElement, unmount } from './ui-kit';

const KEY = 'suggestion';
const SHOW_MS = 30_000;

export interface SuggestionContent {
  /** e.g. "Try focus mode? It gives a page without ads, sidebars and pop-ups." */
  text: string;
  /** e.g. "Because the lines are very long and the page has a lot of clutter." */
  because: string;
  /** e.g. "Don't suggest this on news sites" */
  blockLabel: string;
}

export interface SuggestionHandlers {
  onAccept: () => void;
  /** "Not now" or Escape. */
  onDismiss: () => void;
  onBlock: () => void;
  /** Hidden by itself without an answer. */
  onIgnore: () => void;
}

const CSS = `.card { right: 16px; bottom: 16px; }`;

let removeShortcut: (() => void) | null = null;

export function showSuggestion(content: SuggestionContent, handlers: SuggestionHandlers): void {
  const card = document.createElement('div');
  card.className = 'card';
  card.setAttribute('role', 'region');
  card.setAttribute('aria-label', 'AdaptLens suggestion');
  card.dataset.testid = 'suggestion';

  const close = (then: () => void) => () => {
    hideSuggestion();
    then();
  };
  const live = document.createElement('div');
  live.setAttribute('aria-live', 'polite');
  live.append(
    textElement('div', 'AdaptLens', 'brand'),
    textElement('p', content.text),
    textElement('p', `Why: ${content.because}.`, 'why'),
  );
  const actions = document.createElement('div');
  actions.className = 'actions';
  actions.append(
    makeButton('Turn on', 'primary', close(handlers.onAccept), 'suggestion-accept'),
    makeButton('Not now', '', close(handlers.onDismiss), 'suggestion-dismiss'),
    makeButton(content.blockLabel, 'quiet', close(handlers.onBlock), 'suggestion-block'),
  );
  card.append(live, actions);
  card.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      close(handlers.onDismiss)();
    }
  });
  mount(KEY, CSS, card);
  autoHide(card, SHOW_MS, close(handlers.onIgnore));

  // Alt+Shift+A jumps to the suggestion from anywhere on the page.
  const onKey = (event: KeyboardEvent) => {
    if (event.altKey && event.shiftKey && event.code === 'KeyA') {
      event.preventDefault();
      card.querySelector('button')?.focus();
    }
  };
  document.addEventListener('keydown', onKey, true);
  removeShortcut = () => document.removeEventListener('keydown', onKey, true);
}

export function hideSuggestion(): void {
  removeShortcut?.();
  removeShortcut = null;
  unmount(KEY);
}

export function isSuggestionShown(): boolean {
  return isMounted(KEY);
}
