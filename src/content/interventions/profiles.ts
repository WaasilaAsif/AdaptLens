// Reading profile: font, letter/word spacing, line height, maximum line width and
// an optional soft-contrast colour scheme. Implemented as one stylesheet that is
// switched on by a flag on <html>, so undo is "remove the stylesheet and the flag".
import { DEFAULT_OPTIONS } from '../../shared/defaults';
import type { FontChoice, ProfileOptions } from '../../shared/types';
import { clamp, type Intervention } from './contract';
import { clearRootFlag, ensureStyle, removeStyle, setRootFlag } from './dom';
import { FONT_STACKS, registerFonts } from './fonts';

const KEY = 'profile';
const ROOT = 'html[data-adaptlens-profile]';

/** Elements that hold running text. Spacing is set on these so page rules on them are overridden. */
const TEXT_ELEMENTS =
  'p, li, dd, dt, blockquote, td, th, figcaption, caption, label, summary, h1, h2, h3, h4, h5, h6';

/**
 * Elements whose font must not change: code keeps its monospace font, and icon
 * fonts (Font Awesome, Material icons, …) would turn into letters otherwise.
 */
const KEEP_FONT =
  'code, pre, kbd, samp, var, code *, pre *, svg, svg *, [class*="icon" i], [class*="fa-"], ' +
  '[class*="material-symbols"], [class*="material-icons"], [aria-hidden="true"]';

/** Media keep their own colours under soft contrast. */
const MEDIA = 'img, picture, video, canvas, svg, svg *, iframe, embed, object';

const FONT_CHOICES: readonly FontChoice[] = ['page', 'atkinson', 'opendyslexic', 'verdana', 'georgia'];

let current: ProfileOptions | null = null;

/** Keeps every option inside a sensible range, since options can come from messages. */
export function normaliseProfile(options: ProfileOptions): ProfileOptions {
  return {
    font: FONT_CHOICES.includes(options.font) ? options.font : 'page',
    letterSpacingEm: clamp(options.letterSpacingEm, 0, 0.3),
    wordSpacingEm: clamp(options.wordSpacingEm, 0, 0.5),
    lineHeight: clamp(options.lineHeight, 1, 3),
    maxLineCh: clamp(options.maxLineCh, 40, 120),
    softContrast: options.softContrast,
  };
}

/** Builds the profile stylesheet. Exported for unit tests. */
export function buildProfileCss(options: ProfileOptions): string {
  const rules: string[] = [];

  rules.push(`${ROOT} body, ${ROOT} :is(${TEXT_ELEMENTS}) {
  line-height: ${options.lineHeight} !important;
  letter-spacing: ${options.letterSpacingEm}em !important;
  word-spacing: ${options.wordSpacingEm}em !important;
}`);

  rules.push(`${ROOT} :is(p, li, dd, blockquote, figcaption) {
  max-width: ${options.maxLineCh}ch !important;
}`);

  const fontStack = FONT_STACKS[options.font];
  if (fontStack !== null) {
    rules.push(`${ROOT} body, ${ROOT} body *:not(${KEEP_FONT}) {
  font-family: ${fontStack} !important;
}`);
  }

  if (options.softContrast) {
    // Dark grey on off-white: high enough contrast (about 15:1) without the glare of pure black on white.
    rules.push(`${ROOT} body {
  background-color: #faf7f0 !important;
  color: #1f1f1f !important;
}
${ROOT} body *:not(${MEDIA}) {
  color: #1f1f1f !important;
  background-color: transparent !important;
  border-color: #8a8a8a !important;
}
${ROOT} body a, ${ROOT} body a * {
  color: #1a4fa0 !important;
}`);
  }

  return rules.join('\n');
}

function ensureApplied(options: ProfileOptions): void {
  setRootFlag(KEY);
  ensureStyle(KEY, buildProfileCss(options));
}

export const readingProfile: Intervention<ProfileOptions> = {
  id: 'reading-profile',
  defaults: DEFAULT_OPTIONS['reading-profile'],
  changesText: false,

  apply(options) {
    current = normaliseProfile(options);
    registerFonts();
    ensureApplied(current);
    return { ok: true };
  },

  undo() {
    current = null;
    removeStyle(KEY);
    clearRootFlag(KEY);
  },

  isActive: () => current !== null,
  currentOptions: () => current,

  refresh() {
    if (current !== null) ensureApplied(current);
  },
};
