// Bundled OFL fonts (licences in public/licenses/). They are registered with the
// FontFace API rather than an @font-face rule: that adds nothing to the page's
// DOM, and fonts declared inside a shadow root would be ignored by Chrome.
import atkinson400 from '@fontsource/atkinson-hyperlegible-next/files/atkinson-hyperlegible-next-latin-400-normal.woff2?url';
import atkinson700 from '@fontsource/atkinson-hyperlegible-next/files/atkinson-hyperlegible-next-latin-700-normal.woff2?url';
import dyslexic400 from '@fontsource/opendyslexic/files/opendyslexic-latin-400-normal.woff2?url';
import dyslexic700 from '@fontsource/opendyslexic/files/opendyslexic-latin-700-normal.woff2?url';
import type { FontChoice } from '../../shared/types';

const ATKINSON = 'AdaptLens Atkinson Hyperlegible';
const OPEN_DYSLEXIC = 'AdaptLens OpenDyslexic';

/** Font of AdaptLens's own on-page cards: the same legible face as the extension pages. */
export const UI_FONT = `"${ATKINSON}", system-ui, "Segoe UI", sans-serif`;

/** CSS font-family value for each choice; null keeps the page's own font. */
export const FONT_STACKS: Record<FontChoice, string | null> = {
  page: null,
  atkinson: `"${ATKINSON}", Verdana, sans-serif`,
  opendyslexic: `"${OPEN_DYSLEXIC}", Verdana, sans-serif`,
  verdana: 'Verdana, Tahoma, sans-serif',
  georgia: 'Georgia, "Times New Roman", serif',
};

const FACES: { family: string; path: string; weight: string }[] = [
  { family: ATKINSON, path: atkinson400, weight: '400' },
  { family: ATKINSON, path: atkinson700, weight: '700' },
  { family: OPEN_DYSLEXIC, path: dyslexic400, weight: '400' },
  { family: OPEN_DYSLEXIC, path: dyslexic700, weight: '700' },
];

let registered = false;

/** Makes the bundled fonts available to the page. Files only download when a font is used. */
export function registerFonts(): void {
  // FontFace and chrome.runtime are missing in unit tests (jsdom); fonts are cosmetic there.
  if (registered || typeof FontFace === 'undefined' || typeof chrome === 'undefined') return;
  registered = true;
  for (const face of FACES) {
    const url = chrome.runtime.getURL(face.path);
    const fontFace = new FontFace(face.family, `url("${url}") format("woff2")`, {
      weight: face.weight,
      style: 'normal',
      display: 'swap',
    });
    document.fonts.add(fontFace);
  }
}
