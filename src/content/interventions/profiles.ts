// File: src/content/interventions/profiles.ts
// Author: Farida
// Milestone: M2, reading profiles (font, letter and word spacing, line height, max line width)
//
// What this file does:
// applyProfile() adds one <style> element to the page. The style changes the
// text size, spacing and line width of body text. It also adds a class to the
// <html> element, and the style only applies while that class is present.
// applyProfile() returns a revert() function that removes both the style and
// the class, so the page returns to how it looked before.

import type { ReadingProfile, Revert } from '../../shared/types';

// The ID of the <style> element, and the class added to <html>.
// They are defined once here so applying and reverting always use the same names.
const STYLE_ID = 'adaptlens-profile';
const CLASS_NAME = 'adaptlens-profile';

/**
 * Applies a reading profile to the current page. (Farida, M2)
 *
 * @param p  The text settings to apply. See ReadingProfile in src/shared/types.ts.
 * @returns  A revert() function. Calling it removes the profile from the page.
 */
export function applyProfile(p: ReadingProfile): Revert {
  // Step 1: remove any style left by an earlier call. Applying a profile
  // twice then replaces the old values and does not add a second copy.
  document.getElementById(STYLE_ID)?.remove();

  // Step 2: build the CSS rule from the profile values.
  // The selectors match only paragraphs, list items, quotes and definitions,
  // so other elements such as buttons and icons keep their original look.
  // !important is needed to override the site's own CSS.
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    html.${CLASS_NAME} p, html.${CLASS_NAME} li,
    html.${CLASS_NAME} blockquote, html.${CLASS_NAME} dd {
      font-size: ${p.fontSize}px !important;
      line-height: ${p.lineHeight} !important;
      letter-spacing: ${p.letterSpacing}em !important;
      word-spacing: ${p.wordSpacing}em !important;
      max-width: ${p.maxLineWidth}ch !important;
    }`;

  // Step 3: add the style to the page, and add the class that turns it on.
  document.head.appendChild(style);
  document.documentElement.classList.add(CLASS_NAME);

  // Step 4: return the undo function. It reverses step 3 by removing the
  // style and the class.
  return () => {
    style.remove();
    document.documentElement.classList.remove(CLASS_NAME);
  };
}