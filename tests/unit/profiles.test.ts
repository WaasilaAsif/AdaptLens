import { describe, expect, it } from 'vitest';
import { buildProfileCss, normaliseProfile } from '../../src/content/interventions/profiles';
import { PROFILE_PRESETS } from '../../src/shared/defaults';

describe('reading profile CSS', () => {
  it('contains the chosen spacing, line height and line width', () => {
    const css = buildProfileCss(PROFILE_PRESETS.spacious);
    expect(css).toContain('line-height: 1.9 !important');
    expect(css).toContain('letter-spacing: 0.05em !important');
    expect(css).toContain('word-spacing: 0.16em !important');
    expect(css).toContain('max-width: 65ch !important');
  });

  it('keeps the page font when "page" is chosen, and protects code and icons otherwise', () => {
    expect(buildProfileCss({ ...PROFILE_PRESETS.comfortable, font: 'page' })).not.toContain('font-family');
    const css = buildProfileCss(PROFILE_PRESETS['dyslexia-friendly']);
    expect(css).toContain('OpenDyslexic');
    expect(css).toContain(':not(code, pre');
    expect(css).toContain('[class*="icon" i]');
  });

  it('adds colours only with soft contrast', () => {
    expect(buildProfileCss({ ...PROFILE_PRESETS.comfortable, softContrast: false })).not.toContain('#faf7f0');
    expect(buildProfileCss({ ...PROFILE_PRESETS.comfortable, softContrast: true })).toContain('#faf7f0');
  });

  it('clamps values and rejects unknown fonts', () => {
    const options = normaliseProfile({
      font: 'comic-sans' as never,
      letterSpacingEm: 9,
      wordSpacingEm: -1,
      lineHeight: 0,
      maxLineCh: 1000,
      softContrast: false,
    });
    expect(options).toEqual({
      font: 'page',
      letterSpacingEm: 0.3,
      wordSpacingEm: 0,
      lineHeight: 1,
      maxLineCh: 120,
      softContrast: false,
    });
  });
});
