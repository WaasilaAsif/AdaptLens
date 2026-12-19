// Migraine-friendly mode: lowers glare and stops motion, two common migraine
// triggers on web pages.
// - Calm colours: muted text on a dim warm grey ("dim") or on a low-glare paper
//   tone ("soft"). Contrast stays readable (about 7:1 and 8:1) but avoids
//   pure white and pure black.
// - A warm tint over the page (less blue light), click-through.
// - Images and video dimmed (optional).
// - No animations, transitions or smooth scrolling; autoplaying media paused.
// Low-vision mode wins over these colours when both are on (its needs are stricter).
import { DEFAULT_OPTIONS } from '../../shared/defaults';
import type { MigraineOptions, MigraineTone } from '../../shared/types';
import { clamp, type Intervention } from './contract';
import {
  clearMarker,
  clearRootFlag,
  ensureShadowRoot,
  ensureStyle,
  removeShadowHost,
  removeStyle,
  setRootFlag,
} from './dom';

const KEY = 'migraine';
const TINT_HOST = 'migraine-tint';
const PAUSED = 'data-adaptlens-calm-paused';
/** Colours only when low-vision mode is off; specificity beats the reading profile's soft contrast. */
const ROOT = 'html[data-adaptlens-migraine]:not([data-adaptlens-lowvision])';
const ANY = 'html[data-adaptlens-migraine]';
const MEDIA = 'img, picture, video, canvas, svg, svg *, iframe, embed, object';

interface Palette {
  text: string;
  background: string;
  link: string;
  border: string;
}

/** Text/background contrast: dim ≈ 8.6:1, soft ≈ 9.5:1; links ≥ 4.5:1. */
const PALETTES: Record<MigraineTone, Palette> = {
  dim: { text: '#d9d4cb', background: '#24211e', link: '#e2b884', border: '#4a4540' },
  soft: { text: '#3b3631', background: '#e9e3d8', link: '#6b4a1f', border: '#c9c0b1' },
};

let current: MigraineOptions | null = null;

function normalise(options: MigraineOptions): MigraineOptions {
  return {
    tone: Object.hasOwn(PALETTES, options.tone) ? options.tone : 'dim',
    warmthPercent: Math.round(clamp(options.warmthPercent, 0, 40)),
    dimImages: options.dimImages === true,
  };
}

/** Builds the migraine stylesheet. Exported for unit tests. */
export function buildMigraineCss(options: MigraineOptions): string {
  const palette = PALETTES[options.tone];
  const rules = [
    `${ROOT} { background-color: ${palette.background} !important; }
${ROOT} body { background-color: ${palette.background} !important; color: ${palette.text} !important; }
${ROOT} body *:not(${MEDIA}) {
  color: ${palette.text} !important;
  background-color: transparent !important;
  background-image: none !important;
  border-color: ${palette.border} !important;
  text-shadow: none !important;
  box-shadow: none !important;
}
${ROOT} body a, ${ROOT} body a * { color: ${palette.link} !important; }`,
    // Motion is stopped whatever the colours: animations end at once, nothing slides.
    `${ANY} *, ${ANY} *::before, ${ANY} *::after {
  animation-duration: 0.001ms !important;
  animation-iteration-count: 1 !important;
  transition-duration: 0s !important;
  transition-delay: 0s !important;
  scroll-behavior: auto !important;
}
${ANY} { scroll-behavior: auto !important; }`,
  ];
  if (options.dimImages) {
    rules.push(`${ANY} body :is(img, picture, video, canvas, svg, iframe) { filter: brightness(0.75) saturate(0.8) !important; }`);
  }
  return rules.join('\n');
}

/** A click-through warm layer over the whole page (in a shadow root, so the page cannot style it). */
function showTint(percent: number): void {
  if (percent <= 0) {
    removeShadowHost(TINT_HOST);
    return;
  }
  const shadow = ensureShadowRoot(TINT_HOST);
  shadow.innerHTML = `<style>
:host { all: initial; }
div { position: fixed; inset: 0; z-index: 2147483645; pointer-events: none;
  background: rgb(255 150 60 / ${percent / 100}); mix-blend-mode: multiply; }
</style><div aria-hidden="true"></div>`;
}

function pauseAutoplay(): void {
  for (const media of document.querySelectorAll<HTMLMediaElement>('video[autoplay], audio[autoplay]')) {
    if (media.hasAttribute(PAUSED)) continue;
    media.setAttribute(PAUSED, '');
    try {
      media.pause();
    } catch {
      // jsdom does not implement playback.
    }
  }
}

function ensureApplied(options: MigraineOptions): void {
  setRootFlag(KEY);
  ensureStyle(KEY, buildMigraineCss(options));
  pauseAutoplay();
}

export const migraineMode: Intervention<MigraineOptions> = {
  id: 'migraine',
  defaults: DEFAULT_OPTIONS.migraine,
  changesText: false,

  apply(options) {
    current = normalise(options);
    ensureApplied(current);
    showTint(current.warmthPercent);
    return { ok: true };
  },

  undo() {
    if (current === null) return;
    current = null;
    removeStyle(KEY);
    clearRootFlag(KEY);
    removeShadowHost(TINT_HOST);
    // Paused media stay paused, as in focus mode.
    clearMarker(PAUSED);
  },

  isActive: () => current !== null,
  currentOptions: () => current,

  refresh() {
    if (current === null) return;
    ensureApplied(current);
    showTint(current.warmthPercent);
  },
};
