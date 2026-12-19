// The selection toolbar and the note card (M8).
//
// Toolbar: appears just above selected text with "Highlight", "Add note" and,
// where the browser can speak, "Read aloud" (M8.5).
// Its buttons do not take focus on mouse down, so the selection stays. For the
// keyboard: Alt+Shift+H highlights the current selection; Esc hides the bar.
//
// Note card: a small non-modal dialog in the bottom-right corner (where all
// AdaptLens cards live) to write a note, pick a colour, or delete a highlight.
// Both live in shadow roots, like every piece of AdaptLens UI on a page.
import type { HighlightColour, PageHighlight } from '../../shared/types';
import { HIGHLIGHT_COLOURS } from '../../shared/types';
import { ensureShadowRoot, getShadowHost, removeShadowHost } from '../../content/interventions/dom';
import { registerFonts } from '../../content/interventions/fonts';
import { BASE_CSS, TOKENS_CSS } from '../../content/ui/ui-kit';
import { onSafeClick } from '../../content/guard';

const BAR = 'selection-toolbar';
const CARD = 'note-card';

const BAR_CSS = TOKENS_CSS + `
  .bar {
    position: fixed; z-index: 2147483647; display: flex; gap: 4px; padding: 4px;
    background: var(--surface); border: 1px solid var(--rule); border-radius: 8px; box-shadow: var(--shadow);
  }
  button { min-height: 32px; padding: 4px 12px; font-size: 13px; border-radius: 6px; }
`;

const COLOUR_SWATCH: Record<HighlightColour, string> = {
  yellow: '#ffd600',
  green: '#50c878',
  blue: '#5aa0ff',
  pink: '#ff78b4',
};

const CARD_CSS = BASE_CSS + `
  h2 { font-size: 15px; margin: 0 0 6px; }
  blockquote { margin: 0 0 10px; padding: 6px 10px; border-left: 3px solid var(--lens); color: var(--muted);
    font-size: 13px; max-height: 5.5em; overflow: auto; }
  label { display: block; font-size: 13px; margin-bottom: 4px; }
  textarea { width: 100%; min-height: 80px; font: inherit; color: var(--ink); background: var(--surface);
    border: 1px solid var(--rule); border-radius: 10px; padding: 8px; resize: vertical; }
  textarea:focus-visible { outline: 3px solid var(--lens); outline-offset: 1px; }
  fieldset { border: 0; padding: 0; margin: 10px 0 4px; display: flex; gap: 8px; align-items: center; }
  legend { font-size: 13px; float: left; margin-right: 8px; }
  .swatch { width: 28px; height: 28px; min-height: 0; padding: 0; border-radius: 50%; border: 2px solid var(--rule); }
  .swatch[aria-pressed='true'] { border-color: var(--ink); box-shadow: 0 0 0 2px var(--surface) inset; }
`;

export interface ToolbarHandlers {
  onHighlight: () => void;
  onNote: () => void;
  /** Left out when read aloud cannot work here (no speech API), so the button is not shown. */
  onReadAloud?: () => void;
  /** Left out when Explain is switched off (feature B). */
  onExplain?: () => void;
}

/** Shows the toolbar above a selection's rectangle (viewport coordinates). */
export function showToolbar(rect: DOMRect, handlers: ToolbarHandlers): void {
  registerFonts();
  const root = ensureShadowRoot(BAR);
  root.innerHTML = `<style>${BAR_CSS}</style>`;
  const bar = document.createElement('div');
  bar.className = 'bar al';
  bar.setAttribute('role', 'toolbar');
  bar.setAttribute('aria-label', 'AdaptLens: selected text');
  bar.dataset.testid = 'selection-toolbar';
  const actions: [string, () => void, string][] = [
    ['Highlight', handlers.onHighlight, 'highlight-selection'],
    ['Add note', handlers.onNote, 'note-selection'],
  ];
  if (handlers.onReadAloud) actions.push(['Read aloud', handlers.onReadAloud, 'read-aloud-selection']);
  if (handlers.onExplain) actions.push(['Explain', handlers.onExplain, 'explain-selection']);
  for (const [text, action, testId] of actions) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = text;
    button.dataset.testid = testId;
    // Keep the page's selection: no focus change on mouse down.
    button.addEventListener('mousedown', (event) => event.preventDefault());
    onSafeClick(button, text, () => {
      hideToolbar();
      action();
    });
    bar.append(button);
  }
  root.append(bar);
  // Above the selection when there is room, otherwise below it; inside the window.
  const height = 42;
  const top = rect.top - height - 8 >= 8 ? rect.top - height - 8 : rect.bottom + 8;
  const left = Math.min(Math.max(8, rect.left), window.innerWidth - bar.offsetWidth - 16);
  bar.style.top = `${Math.round(top)}px`;
  bar.style.left = `${Math.round(left)}px`;
}

export function hideToolbar(): void {
  removeShadowHost(BAR);
}

export function isToolbarShown(): boolean {
  return getShadowHost(BAR) !== null;
}

export interface NoteCardHandlers {
  onSave: (note: string, colour: HighlightColour) => void;
  onDelete: () => void;
}

let previousFocus: Element | null = null;

/** Opens the card for one highlight, with the note field focused. */
export function showNoteCard(highlight: PageHighlight, handlers: NoteCardHandlers): void {
  hideNoteCard();
  registerFonts();
  previousFocus = document.activeElement;
  const root = ensureShadowRoot(CARD);
  const style = document.createElement('style');
  style.textContent = CARD_CSS;

  const card = document.createElement('div');
  card.className = 'card al';
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-labelledby', 'note-title');
  card.dataset.testid = 'note-card';

  const brand = document.createElement('div');
  brand.className = 'brand';
  brand.textContent = 'AdaptLens';
  const title = document.createElement('h2');
  title.id = 'note-title';
  title.textContent = highlight.note ? 'Your note' : 'Add a note';
  const quote = document.createElement('blockquote');
  quote.textContent = highlight.quote; // text only, never parsed as HTML

  const label = document.createElement('label');
  label.htmlFor = 'note-text';
  label.textContent = 'Note (optional)';
  const textarea = document.createElement('textarea');
  textarea.id = 'note-text';
  textarea.value = highlight.note;
  textarea.maxLength = 2000;
  textarea.dataset.testid = 'note-text';

  let colour = highlight.colour;
  const colours = document.createElement('fieldset');
  const legend = document.createElement('legend');
  legend.textContent = 'Colour';
  colours.append(legend);
  for (const option of HIGHLIGHT_COLOURS) {
    const swatch = document.createElement('button');
    swatch.type = 'button';
    swatch.className = 'swatch';
    swatch.style.background = COLOUR_SWATCH[option];
    swatch.setAttribute('aria-label', option);
    swatch.setAttribute('aria-pressed', String(option === colour));
    onSafeClick(swatch, `${option} colour`, () => {
      colour = option;
      for (const other of colours.querySelectorAll('.swatch')) other.setAttribute('aria-pressed', String(other === swatch));
    });
    colours.append(swatch);
  }

  const actions = document.createElement('div');
  actions.className = 'actions';
  const save = button('Save', 'primary', 'note-save', () => {
    handlers.onSave(textarea.value.trim(), colour);
    hideNoteCard();
  });
  const remove = button('Delete highlight', '', 'note-delete', () => {
    handlers.onDelete();
    hideNoteCard();
  });
  const close = button('Close', 'quiet', 'note-close', () => hideNoteCard());
  actions.append(save, remove, close);

  card.append(brand, title, quote, label, textarea, colours, actions);
  card.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      hideNoteCard();
    }
  });
  root.append(style, card);
  textarea.focus();
}

function button(text: string, className: string, testId: string, onClick: () => void): HTMLButtonElement {
  const element = document.createElement('button');
  element.type = 'button';
  element.className = className;
  element.textContent = text;
  element.dataset.testid = testId;
  onSafeClick(element, text, onClick, hideNoteCard);
  return element;
}

export function hideNoteCard(): void {
  if (getShadowHost(CARD) === null) return;
  removeShadowHost(CARD);
  if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
  previousFocus = null;
}
