// @vitest-environment jsdom
// Migraine-friendly mode: calm colours, no motion, warm tint, dimmed images.
import { afterEach, describe, expect, it } from 'vitest';
import { buildMigraineCss } from '../../src/content/interventions/migraine';
import { toggleIntervention, undoAll } from '../../src/content/interventions/registry';
import { getShadowHost } from '../../src/content/interventions/dom';
import { loadSample, pageHtml } from './load-sample';

afterEach(() => undoAll());

/** WCAG relative-luminance contrast between two #rrggbb colours. */
function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

describe('migraine-friendly mode', () => {
  it('stops animations and transitions in every tone', () => {
    for (const tone of ['dim', 'soft'] as const) {
      const css = buildMigraineCss({ tone, warmthPercent: 0, dimImages: false });
      expect(css).toContain('animation-duration: 0.001ms');
      expect(css).toContain('transition-duration: 0s');
      expect(css).not.toContain('filter: brightness');
    }
    expect(buildMigraineCss({ tone: 'dim', warmthPercent: 0, dimImages: true })).toContain('brightness(0.75)');
  });

  it('keeps readable contrast without pure black or white', () => {
    const dim = buildMigraineCss({ tone: 'dim', warmthPercent: 0, dimImages: false });
    const soft = buildMigraineCss({ tone: 'soft', warmthPercent: 0, dimImages: false });
    expect(contrast('#d9d4cb', '#24211e')).toBeGreaterThan(7);
    expect(contrast('#3b3631', '#e9e3d8')).toBeGreaterThan(7);
    expect(contrast('#e2b884', '#24211e')).toBeGreaterThan(4.5);
    expect(contrast('#6b4a1f', '#e9e3d8')).toBeGreaterThan(4.5);
    for (const css of [dim, soft]) expect(css).not.toMatch(/#(000000|ffffff)\b/i);
  });

  it('gives way to low-vision colours', () => {
    expect(buildMigraineCss({ tone: 'dim', warmthPercent: 0, dimImages: false })).toContain(
      ':not([data-adaptlens-lowvision])',
    );
  });

  it('shows a click-through warm tint only when asked, and undo restores the page exactly', () => {
    loadSample('cluttered.html');
    const before = pageHtml();
    toggleIntervention('migraine', true, { warmthPercent: 25 });
    expect(getShadowHost('migraine-tint')).not.toBeNull();
    toggleIntervention('migraine', true, { warmthPercent: 0 });
    expect(getShadowHost('migraine-tint')).toBeNull();
    toggleIntervention('migraine', false);
    expect(pageHtml()).toBe(before);
  });

  it('falls back to safe options for bad values', () => {
    loadSample('dense-article.html');
    const result = toggleIntervention('migraine', true, { tone: 'constructor', warmthPercent: 999 });
    expect(result.ok).toBe(true);
    expect(getShadowHost('migraine-tint')?.shadowRoot?.innerHTML).toContain('0.4');
  });
});
