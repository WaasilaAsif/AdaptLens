// AdaptLens's theme on a web page (demo phase). Shadow-root surfaces follow the
// host attributes (interventions/dom.ts). A few marks are drawn in the page's
// own document instead (::highlight for the read-aloud sentence, a hard part you
// jumped to, a note's underline): they use the theme's light colours, since
// they sit on the page's own background, and are re-drawn when the theme changes.
import { deriveTokens, isColourMode, isThemeId, withAlpha, type ColourMode, type ThemeId, type Tokens } from '../../shared/theme';
import { setHostTheme } from '../interventions/dom';

let theme: ThemeId = 'ink-teal';
const listeners = new Set<() => void>();

export function setPageTheme(next: unknown, mode: unknown): void {
  const id: ThemeId = isThemeId(next) ? next : 'ink-teal';
  const colourMode: ColourMode = isColourMode(mode) ? mode : 'light';
  setHostTheme(id, colourMode);
  if (id === theme) return;
  theme = id;
  listeners.forEach((listener) => listener());
}

/** The theme's light colours, for marks drawn on the page itself. */
export function pageMarkColours(): Pick<Tokens, 'lens' | 'mark' | 'markInk'> & { lensTint: string } {
  const tokens = deriveTokens(theme, 'light');
  return { lens: tokens.lens, mark: tokens.mark, markInk: tokens.markInk, lensTint: withAlpha(tokens.lens, 0.14) };
}

/** Calls `redraw` whenever the theme changes. Returns a function that stops it. */
export function onPageThemeChange(redraw: () => void): () => void {
  listeners.add(redraw);
  return () => listeners.delete(redraw);
}
