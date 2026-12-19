// A calm one-line notice, e.g. "Couldn't do that on this page." (demo-phase
// guardrails). Shown bottom-right like the other cards, announced politely,
// never takes focus, and goes away by itself after a few seconds or on Esc.
import { autoHide, isMounted, makeButton, mount, textElement, unmount } from './ui-kit';

const KEY = 'notice';
const SHOW_MS = 6000;

const CSS = `
  .card { display: flex; align-items: center; gap: 12px; padding: 10px 12px 10px 16px; }
  .card p { margin: 0; flex: 1; }
`;

export function showNotice(text: string): void {
  const card = document.createElement('div');
  card.className = 'card';
  card.setAttribute('role', 'status');
  card.setAttribute('aria-live', 'polite');
  card.dataset.testid = 'notice';
  card.append(textElement('p', text), makeButton('OK', 'quiet', hideNotice, 'notice-ok'));
  card.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      hideNotice();
    }
  });
  mount(KEY, CSS, card);
  autoHide(card, SHOW_MS, hideNotice);
}

export function hideNotice(): void {
  unmount(KEY);
}

export function isNoticeShown(): boolean {
  return isMounted(KEY);
}
