// AdaptLens's own look: three themes, each in light and dark (demo phase, Dec 2026).
//
// Only AdaptLens's own UI uses these (popup, dashboard, onboarding, the cards
// on pages, the hard-parts rail, the loader). The adaptations (reader view,
// low-vision mode, …) and the reader's own highlight colours keep their own
// colours: they are the reader's content, not the brand.
//
// Each theme × mode is given by three base colours (background, text, accent),
// as chosen by the owner. Everything else is derived from them, so a theme is
// changed in one place: quiet text, rules, cards, hover and soft tints. Every
// derived colour is searched for, not guessed: the quietest text that still
// reaches 4.5:1, the lightest border that still reaches 3:1. A unit test
// checks every text/background pair of every theme × mode.
//
// No imports: scripts/build-themes.mjs loads this file directly to write the
// token block of src/shared/page.css.

export type ThemeId = 'ink-teal' | 'reading-room' | 'ink-blue';
export type ColourMode = 'light' | 'dark' | 'system';
export type Shade = 'light' | 'dark';

export const THEME_IDS: readonly ThemeId[] = ['ink-teal', 'reading-room', 'ink-blue'];
export const COLOUR_MODES: readonly ColourMode[] = ['light', 'dark', 'system'];
export const DEFAULT_THEME: ThemeId = 'ink-teal';
export const DEFAULT_MODE: ColourMode = 'light';

export const THEME_NAMES: Record<ThemeId, string> = {
  'ink-teal': 'Ink & Teal',
  'reading-room': 'Reading Room',
  'ink-blue': 'Ink Blue',
};

export const MODE_NAMES: Record<ColourMode, string> = {
  light: 'Light',
  dark: 'Dark',
  system: 'Match system',
};

interface Base {
  bg: string;
  text: string;
  accent: string;
  /** "What you did" (blue in most themes; must differ from the accent). */
  you: string;
  /** Background of marked text: read-aloud sentence, a hard part you jumped to. */
  mark?: string;
}

/** The owner's base colours (19 Dec 2026). `you` and `mark` are mine, checked by the contrast test. */
export const THEME_BASES: Record<ThemeId, Record<Shade, Base>> = {
  'ink-teal': {
    light: { bg: '#FAF8F3', text: '#1F2328', accent: '#0F6E6E', you: '#1F5FCC' },
    dark: { bg: '#16181C', text: '#E8E6E1', accent: '#5EC4C0', you: '#8DB4FF' },
  },
  'reading-room': {
    light: { bg: '#F6F5EF', text: '#1E2421', accent: '#2F6B4F', you: '#1F5FCC' },
    dark: { bg: '#16181C', text: '#E8E6E1', accent: '#7BC8A4', you: '#8DB4FF' },
  },
  'ink-blue': {
    light: { bg: '#F7F6F2', text: '#1C1F26', accent: '#1F4E79', you: '#8A5300', mark: '#F2C14E' },
    dark: { bg: '#16181C', text: '#E8E6E1', accent: '#8AB4E0', you: '#F2C14E', mark: '#F2C14E' },
  },
};

export interface Tokens {
  /** Page background. */
  paper: string;
  /** Cards and panels. */
  surface: string;
  ink: string;
  /** Quieter text: the lightest mix of ink and paper that keeps 4.5:1 on paper and surface. */
  muted: string;
  /** Borders of controls and cards: the lightest mix that keeps 3:1. */
  rule: string;
  /** The accent: AdaptLens itself, the ring, links, the "on" state, focus. */
  lens: string;
  /** Text on the accent. */
  lensOn: string;
  lensSoft: string;
  lensSoftHover: string;
  you: string;
  danger: string;
  dangerSoft: string;
  /** "Running" dot. */
  ok: string;
  focus: string;
  /** Background of marked text on pages, with markInk on top. */
  mark: string;
  markInk: string;
  shadow: string;
}

// ---------------------------------------------------------------------------
// Colour maths (sRGB, WCAG 2.x relative luminance).

type Rgb = [number, number, number];

export function hexToRgb(hex: string): Rgb {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? [...h].map((c) => c + c).join('') : h;
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) as Rgb;
}

export function rgbToHex([r, g, b]: Rgb): string {
  return `#${[r, g, b].map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
}

/** `amount` of `a` mixed into `b` (1 = all a). */
export function mix(a: string, b: string, amount: number): string {
  const x = hexToRgb(a);
  const y = hexToRgb(b);
  return rgbToHex([0, 1, 2].map((i) => x[i]! * amount + y[i]! * (1 - amount)) as Rgb);
}

export function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** The smallest amount of `ink` mixed into `paper` that reaches `ratio` against every background. */
function quietest(ink: string, paper: string, backgrounds: string[], ratio: number): string {
  for (let step = 0; step <= 100; step++) {
    const candidate = mix(ink, paper, step / 100);
    if (backgrounds.every((bg) => contrast(candidate, bg) >= ratio)) return candidate;
  }
  return ink;
}

/** Text colour for a filled accent button: white or the page's darkest/lightest colour, whichever reads. */
function onAccent(accent: string, base: Base): string {
  const candidates = ['#FFFFFF', base.bg, base.text];
  return candidates.reduce((best, c) => (contrast(c, accent) > contrast(best, accent) ? c : best));
}

/** All tokens of one theme × shade, derived from its base. */
export function deriveTokens(theme: ThemeId, shade: Shade): Tokens {
  const base = THEME_BASES[theme][shade];
  const light = shade === 'light';
  const paper = base.bg.toUpperCase();
  const ink = base.text.toUpperCase();
  const lens = base.accent.toUpperCase();
  // Cards sit a little lighter than the page in light mode, a little lifted in dark.
  const surface = light ? mix('#FFFFFF', paper, 0.7) : mix(ink, paper, 0.06);
  const lensSoft = mix(lens, surface, light ? 0.1 : 0.2);
  const lensSoftHover = mix(lens, surface, light ? 0.18 : 0.3);
  const danger = light ? '#B3261E' : '#FFB4AB';
  const lightBase = THEME_BASES[theme].light;
  return {
    paper,
    surface,
    ink,
    muted: quietest(ink, paper, [paper, surface, lensSoft], 4.6),
    rule: quietest(ink, paper, [paper, surface], 3.1),
    lens,
    lensOn: onAccent(lens, base),
    lensSoft,
    lensSoftHover,
    you: base.you.toUpperCase(),
    danger,
    dangerSoft: mix(danger, surface, light ? 0.1 : 0.18),
    ok: light ? '#2F7A4F' : '#7BC8A4',
    focus: lens,
    // Marks sit on any web page, light or dark, so they set both colours (always the light set's ink).
    mark: (lightBase.mark ?? mix(lightBase.accent, '#FFFFFF', 0.22)).toUpperCase(),
    markInk: lightBase.text.toUpperCase(),
    shadow: light ? `0 10px 28px ${withAlpha(ink, 0.18)}` : '0 10px 28px rgb(0 0 0 / 0.45)',
  };
}

export function withAlpha(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgb(${r} ${g} ${b} / ${alpha})`;
}

const CSS_NAMES: Record<keyof Tokens, string> = {
  paper: '--paper',
  surface: '--surface',
  ink: '--ink',
  muted: '--muted',
  rule: '--rule',
  lens: '--lens',
  lensOn: '--lens-on',
  lensSoft: '--lens-soft',
  lensSoftHover: '--lens-soft-hover',
  you: '--you',
  danger: '--danger',
  dangerSoft: '--danger-soft',
  ok: '--ok',
  focus: '--focus',
  mark: '--mark',
  markInk: '--mark-ink',
  shadow: '--shadow',
};

/** "--paper: #…; --surface: #…; …" for one theme × shade. */
export function cssVariables(theme: ThemeId, shade: Shade, indent = '  '): string {
  const tokens = deriveTokens(theme, shade);
  return (Object.keys(CSS_NAMES) as (keyof Tokens)[])
    .map((key) => `${indent}${CSS_NAMES[key]}: ${tokens[key]};`)
    .concat(`${indent}color-scheme: ${shade};`)
    .join('\n');
}

/**
 * The token sets as CSS. `scope(theme, mode)` returns the selector for a
 * theme and a mode attribute value; the default (Ink & Teal, light) also
 * applies when nothing is set.
 */
export function themeCss(scope: (theme: ThemeId, mode: ColourMode | null) => string, fallback: string): string {
  const blocks: string[] = [`${fallback} {\n${cssVariables(DEFAULT_THEME, 'light')}\n}`];
  for (const theme of THEME_IDS) {
    blocks.push(`${scope(theme, null)} {\n${cssVariables(theme, 'light')}\n}`);
    blocks.push(`${scope(theme, 'dark')} {\n${cssVariables(theme, 'dark')}\n}`);
  }
  const system = THEME_IDS.map((theme) => `${scope(theme, 'system')} {\n${cssVariables(theme, 'dark', '    ')}\n  }`.replace(/^/gm, '  ').trimStart());
  blocks.push(`@media (prefers-color-scheme: dark) {\n  ${system.join('\n  ')}\n}`);
  return blocks.join('\n');
}

/** For extension pages (src/shared/page.css): attributes on <html>. */
export function pageThemeCss(): string {
  return themeCss(
    (theme, mode) => `:root[data-theme='${theme}']${mode ? `[data-mode='${mode}']` : ''}`,
    ':root',
  );
}

/** For AdaptLens's shadow roots on web pages: attributes on the host element (content/interventions/dom.ts). */
export function hostThemeCss(): string {
  return themeCss(
    (theme, mode) => `:host([data-theme='${theme}']${mode ? `[data-mode='${mode}']` : ''}) .al`,
    '.al',
  );
}

/** The colour mode in force: "system" follows the operating system. */
export function effectiveShade(mode: ColourMode, systemDark: boolean): Shade {
  return mode === 'system' ? (systemDark ? 'dark' : 'light') : mode;
}

export function isThemeId(value: unknown): value is ThemeId {
  return THEME_IDS.includes(value as ThemeId);
}

export function isColourMode(value: unknown): value is ColourMode {
  return COLOUR_MODES.includes(value as ColourMode);
}
