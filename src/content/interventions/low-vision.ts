// Low-vision mode: forced high-contrast colours, page magnification (browser
// zoom, see page-zoom.ts) and strong focus outlines. Like the operating system's high-contrast modes, it replaces
// page colours and background images everywhere except in images and video.
import { DEFAULT_OPTIONS } from '../../shared/defaults';
import type { LowVisionOptions, LowVisionTheme } from '../../shared/types';
import { clamp, type Intervention } from './contract';
import { clearRootFlag, ensureStyle, removeStyle, setRootFlag } from './dom';
import { setPageZoom } from '../page-zoom';

const KEY = 'lowvision';
// :root raises specificity so these colours win over the reading profile's.
const ROOT = 'html[data-adaptlens-lowvision]:root';
const MEDIA = 'img, picture, video, canvas, svg, svg *, iframe, embed, object';

interface Palette {
  text: string;
  background: string;
  link: string;
  focus: string;
}

/** Every pair has a contrast ratio of at least 7:1 (WCAG AAA). */
const PALETTES: Record<LowVisionTheme, Palette> = {
  dark: { text: '#ffffff', background: '#000000', link: '#9fd3ff', focus: '#ffd400' },
  light: { text: '#000000', background: '#ffffff', link: '#0b3d91', focus: '#b3261e' },
  'yellow-on-black': { text: '#ffeb3b', background: '#000000', link: '#80d8ff', focus: '#ffffff' },
};

let current: LowVisionOptions | null = null;

function normalise(options: LowVisionOptions): LowVisionOptions {
  return {
    // hasOwn, not `in`: "toString" or "constructor" are not palettes.
    theme: Object.hasOwn(PALETTES, options.theme) ? options.theme : 'dark',
    zoomPercent: Math.round(clamp(options.zoomPercent, 100, 300)),
  };
}

/** Builds the low-vision stylesheet. Exported for unit tests. */
export function buildLowVisionCss(options: LowVisionOptions): string {
  const palette = PALETTES[options.theme];
  // Magnification is browser zoom (page-zoom.ts), not part of this stylesheet.
  return `${ROOT} {
  background-color: ${palette.background} !important;
}
${ROOT} body {
  background-color: ${palette.background} !important;
  color: ${palette.text} !important;
}
${ROOT} body *:not(${MEDIA}) {
  color: ${palette.text} !important;
  background-color: transparent !important;
  background-image: none !important;
  border-color: ${palette.text} !important;
  text-shadow: none !important;
}
${ROOT} body a, ${ROOT} body a * {
  color: ${palette.link} !important;
  text-decoration: underline !important;
}
${ROOT} *:focus {
  outline: 4px solid ${palette.focus} !important;
  outline-offset: 3px !important;
}`;
}

function ensureApplied(options: LowVisionOptions): void {
  setRootFlag(KEY);
  ensureStyle(KEY, buildLowVisionCss(options));
}

export const lowVision: Intervention<LowVisionOptions> = {
  id: 'low-vision',
  defaults: DEFAULT_OPTIONS['low-vision'],
  changesText: false,

  apply(options) {
    const previousZoom = current?.zoomPercent;
    current = normalise(options);
    ensureApplied(current);
    if (current.zoomPercent !== previousZoom) setPageZoom(current.zoomPercent);
    return { ok: true };
  },

  undo() {
    if (current === null) return;
    current = null;
    removeStyle(KEY);
    clearRootFlag(KEY);
    setPageZoom(null);
  },

  isActive: () => current !== null,
  currentOptions: () => current,

  refresh() {
    if (current !== null) ensureApplied(current);
  },
};
