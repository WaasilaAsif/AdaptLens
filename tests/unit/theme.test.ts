// AdaptLens's own themes (demo phase): every text/background pair in every
// theme × mode passes WCAG contrast, the generated CSS is up to date, and the
// setting is sanitised.
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  contrast,
  deriveTokens,
  effectiveShade,
  hostThemeCss,
  mix,
  pageThemeCss,
  THEME_BASES,
  THEME_IDS,
  type Shade,
} from '../../src/shared/theme';
import { badgeColours, BADGE_TEXT_COLOUR } from '../../src/shared/badge';
import { sanitiseSettings } from '../../src/shared/storage';

const SHADES: Shade[] = ['light', 'dark'];
const TEXT = 4.5;
const UI = 3;

describe('theme contrast (WCAG 2.x)', () => {
  for (const theme of THEME_IDS) {
    for (const shade of SHADES) {
      it(`${theme} ${shade}: every text and UI pair passes`, () => {
        const t = deriveTokens(theme, shade);
        const pairs: [string, string, string, number][] = [
          ['ink on paper', t.ink, t.paper, TEXT],
          ['ink on surface', t.ink, t.surface, TEXT],
          ['ink on soft accent', t.ink, t.lensSoft, TEXT],
          ['ink on soft accent (hover)', t.ink, t.lensSoftHover, TEXT],
          ['quiet text on paper', t.muted, t.paper, TEXT],
          ['quiet text on surface', t.muted, t.surface, TEXT],
          ['quiet text on soft accent', t.muted, t.lensSoft, TEXT],
          ['accent text/link on paper', t.lens, t.paper, TEXT],
          ['accent text/link on surface', t.lens, t.surface, TEXT],
          ['accent text on soft accent', t.lens, t.lensSoft, TEXT],
          ['text on accent button', t.lensOn, t.lens, TEXT],
          ['"you" colour on surface', t.you, t.surface, TEXT],
          ['"you" colour on paper', t.you, t.paper, TEXT],
          ['danger on surface', t.danger, t.surface, TEXT],
          ['danger on danger tint', t.danger, t.dangerSoft, TEXT],
          ['ink on danger tint', t.ink, t.dangerSoft, TEXT],
          ['mark ink on mark', t.markInk, t.mark, TEXT],
          ['borders on surface', t.rule, t.surface, UI],
          ['borders on paper', t.rule, t.paper, UI],
          ['focus ring on paper', t.focus, t.paper, UI],
          ['focus ring on surface', t.focus, t.surface, UI],
          ['running dot on paper', t.ok, t.paper, UI],
        ];
        const failing = pairs.filter(([, fg, bg, min]) => contrast(fg, bg) < min).map(([name, fg, bg]) => `${name}: ${contrast(fg, bg).toFixed(2)}`);
        expect(failing).toEqual([]);
      });
    }
  }

  it('the hard-parts rail marks at rest (75 %) reach 3:1 on a white page in every light theme', () => {
    for (const theme of THEME_IDS) expect(contrast(mix(deriveTokens(theme, 'light').lens, '#FFFFFF', 0.75), '#FFFFFF')).toBeGreaterThanOrEqual(UI);
  });

  it('the badge colours carry white text', () => {
    for (const theme of THEME_IDS) {
      for (const colour of Object.values(badgeColours(theme))) expect(contrast(BADGE_TEXT_COLOUR, colour)).toBeGreaterThanOrEqual(TEXT);
    }
  });

  it("uses the owner's base colours as given", () => {
    expect(deriveTokens('ink-teal', 'light')).toMatchObject({ paper: '#FAF8F3', ink: '#1F2328', lens: '#0F6E6E' });
    expect(deriveTokens('ink-teal', 'dark')).toMatchObject({ paper: '#16181C', ink: '#E8E6E1', lens: '#5EC4C0' });
    expect(deriveTokens('reading-room', 'light')).toMatchObject({ paper: '#F6F5EF', ink: '#1E2421', lens: '#2F6B4F' });
    expect(deriveTokens('reading-room', 'dark').lens).toBe('#7BC8A4');
    expect(deriveTokens('ink-blue', 'light')).toMatchObject({ paper: '#F7F6F2', ink: '#1C1F26', lens: '#1F4E79', mark: '#F2C14E' });
    expect(deriveTokens('ink-blue', 'dark').lens).toBe('#8AB4E0');
    expect(THEME_BASES['ink-blue'].dark.bg).toBe('#16181C');
  });
});

describe('theme CSS', () => {
  it("page.css holds the generated token block (run node scripts/build-themes.mjs after changing theme.ts)", () => {
    const css = fs.readFileSync('src/shared/page.css', 'utf8').replace(/\r\n/g, '\n');
    expect(css).toContain(pageThemeCss());
  });

  it('every theme × mode has a block for pages and for shadow roots; light is the default', () => {
    for (const css of [pageThemeCss(), hostThemeCss()]) {
      for (const theme of THEME_IDS) {
        expect(css).toContain(`[data-theme='${theme}']`);
        expect(css).toContain(`[data-theme='${theme}'][data-mode='dark']`);
        expect(css).toContain(`[data-theme='${theme}'][data-mode='system']`);
      }
      expect(css.indexOf('#FAF8F3')).toBeLessThan(css.indexOf('#16181C'));
    }
    expect(hostThemeCss().startsWith('.al {')).toBe(true);
  });

  it('"Match system" follows the operating system', () => {
    expect(effectiveShade('system', true)).toBe('dark');
    expect(effectiveShade('system', false)).toBe('light');
    expect(effectiveShade('light', true)).toBe('light');
    expect(effectiveShade('dark', false)).toBe('dark');
  });
});

describe('theme setting', () => {
  it('defaults to Ink & Teal, light; unknown values fall back', () => {
    expect(sanitiseSettings({})).toMatchObject({ theme: 'ink-teal', colourMode: 'light' });
    expect(sanitiseSettings({ theme: 'ink-blue', colourMode: 'system' })).toMatchObject({ theme: 'ink-blue', colourMode: 'system' });
    expect(sanitiseSettings({ theme: 'violet', colourMode: 'sepia' })).toMatchObject({ theme: 'ink-teal', colourMode: 'light' });
  });
});

describe('no hard-coded colours in AdaptLens UI', () => {
  // Adaptations change the page's own look and keep their own colours; the
  // reader's highlight colours are the reader's content. Everything else comes from theme.ts.
  const ALLOWED = [
    'src/shared/theme.ts',
    'src/content/interventions/low-vision.ts',
    'src/content/interventions/migraine.ts',
    'src/content/interventions/reader-view.ts',
    'src/content/interventions/profiles.ts',
    'src/content/interventions/reading-ruler.ts',
    'src/features/annotations/highlights.ts',
    'src/features/annotations/toolbar.ts',
  ];
  const COLOUR = /#[0-9a-fA-F]{3,8}\b|\brgba?\(\s*\d/;
  function files(dir: string): string[] {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const path = `${dir}/${entry.name}`;
      if (entry.isDirectory()) return files(path);
      return /\.(ts|tsx|css)$/.test(entry.name) ? [path] : [];
    });
  }

  it('every colour in src/ outside the adaptations comes from the theme tokens', () => {
    const found = files('src')
      .filter((path) => !ALLOWED.includes(path))
      .flatMap((path) =>
        fs
          .readFileSync(path, 'utf8')
          .split('\n')
          .map((line, i) => [line, i] as const)
          // The generated block in page.css is theme.ts's output.
          .filter(([line]) => COLOUR.test(line) && !line.includes('&#') && !line.includes('fixed-colour'))
          .map(([line, i]) => `${path}:${i + 1} ${line.trim()}`),
      )
      .filter((hit) => !(hit.startsWith('src/shared/page.css') && /^src\/shared\/page\.css:\d+ --[a-z-]+: /.test(hit)));
    expect(found).toEqual([]);
  });
});
