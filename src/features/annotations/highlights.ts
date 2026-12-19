// Draws the user's highlights on the page with the CSS Custom Highlight API
// (M8). The page's DOM is never touched: Chrome paints the ranges itself, so
// page scripts, the undo check and copy-and-paste see the page exactly as it
// was. One named Highlight per colour, plus one that underlines notes.
import type { HighlightColour, PageHighlight } from '../../shared/types';
import { HIGHLIGHT_COLOURS } from '../../shared/types';
import { ensureStyle, removeStyle } from '../../content/interventions/dom';
import { pageMarkColours } from '../../content/ui/theme';
import { anchor, buildTextIndex } from './anchor';

const STYLE_KEY = 'annotations';
const NOTE = 'adaptlens-note';
const nameOf = (colour: HighlightColour) => `adaptlens-${colour}`;

/** Light enough that dark text stays readable on top (≥ 4.5:1 with #1c2333). */
const COLOURS: Record<HighlightColour, string> = {
  yellow: 'rgb(255 214 0 / 0.45)',
  green: 'rgb(80 200 120 / 0.40)',
  blue: 'rgb(90 160 255 / 0.40)',
  pink: 'rgb(255 120 180 / 0.40)',
};

/** The reader's colours stay as they are; the note underline is AdaptLens's accent. */
const highlightCss = (): string =>
  [
    ...HIGHLIGHT_COLOURS.map((colour) => `::highlight(${nameOf(colour)}) { background-color: ${COLOURS[colour]}; }`),
    `::highlight(${NOTE}) { text-decoration: underline wavy ${pageMarkColours().lens}; text-decoration-thickness: 2px; }`,
  ].join('\n');

/** Ranges shown on this page, by highlight id. */
const shown = new Map<string, { range: Range; highlight: PageHighlight }>();

export function isSupported(): boolean {
  return typeof globalThis.CSS !== 'undefined' && 'highlights' in globalThis.CSS && typeof Highlight !== 'undefined';
}

function clearRegistry(): void {
  if (!isSupported()) return;
  for (const colour of HIGHLIGHT_COLOURS) globalThis.CSS.highlights.delete(nameOf(colour));
  globalThis.CSS.highlights.delete(NOTE);
}

/**
 * Shows the given highlights (already filtered to this page). Returns how many
 * were found: words that are no longer on the page are skipped, not deleted,
 * since they may come back (e.g. a section that loads later).
 */
export function renderHighlights(highlights: readonly PageHighlight[]): number {
  shown.clear();
  clearRegistry();
  if (highlights.length === 0 || document.body === null) {
    removeStyle(STYLE_KEY);
    return 0;
  }
  const index = buildTextIndex(document.body);
  for (const highlight of highlights) {
    const range = anchor(index, highlight);
    if (range !== null) shown.set(highlight.id, { range, highlight });
  }
  if (!isSupported()) return shown.size;
  ensureStyle(STYLE_KEY, highlightCss());
  for (const colour of HIGHLIGHT_COLOURS) {
    const ranges = [...shown.values()].filter((item) => item.highlight.colour === colour).map((item) => item.range);
    if (ranges.length > 0) globalThis.CSS.highlights.set(nameOf(colour), new Highlight(...ranges));
  }
  const notes = [...shown.values()].filter((item) => item.highlight.note.trim() !== '').map((item) => item.range);
  if (notes.length > 0) globalThis.CSS.highlights.set(NOTE, new Highlight(...notes));
  return shown.size;
}

export function clearHighlights(): void {
  shown.clear();
  clearRegistry();
  removeStyle(STYLE_KEY);
}

/** The highlight under a point on screen (for clicks), if any. */
export function highlightAt(x: number, y: number): PageHighlight | null {
  if (shown.size === 0) return null;
  const caret = document.caretRangeFromPoint?.(x, y);
  if (!caret) return null;
  for (const { range, highlight } of shown.values()) {
    try {
      if (range.isPointInRange(caret.startContainer, caret.startOffset)) return highlight;
    } catch {
      // The point is in another document tree (e.g. a shadow root): not ours.
    }
  }
  return null;
}

/** Where a shown highlight is, for placing its card and scrolling to it. */
export function rectOf(id: string): DOMRect | null {
  return shown.get(id)?.range.getBoundingClientRect() ?? null;
}

export function shownCount(): number {
  return shown.size;
}
