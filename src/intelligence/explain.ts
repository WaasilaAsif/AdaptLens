// Plain-language explanations for what AdaptLens does and why. Every
// suggestion and automatic change says which signals led to it, so the user
// can judge whether it makes sense (and undo it if not).
import type { FeatureName } from '../shared/feature-schema';
import type { InterventionId, SiteCategory } from '../shared/types';

/** What each signal means to the reader, phrased as a reason ("because …"). */
const REASONS: Record<FeatureName, string> = {
  scrollBacksPerMin: 'you scrolled back to re-read several times',
  secondsPer100Words: 'reading here is going slowly',
  meanParagraphDwellSec: 'you stayed on paragraphs for a long time',
  zoomChanges: 'you zoomed in',
  zoomLevel: 'the page is zoomed in',
  selections: 'you selected text while reading',
  tabSwitches: 'you switched away from this tab',
  hiddenFraction: 'the tab was in the background',
  idleFraction: 'there were long pauses',
  textDensity: 'the text is small and tightly packed',
  avgLineLengthChars: 'the lines are very long',
  fleschPage: 'the text uses long sentences and words',
  fleschSection: 'this part uses long sentences and words',
  distractions: 'the page has a lot of clutter',
};

/** Short names used in sentences ("Turn on focus mode?"). */
export const ADAPTATION_NAMES: Record<InterventionId, string> = {
  'reading-profile': 'easier-to-read text',
  'focus-mode': 'focus mode',
  'reading-ruler': 'the reading ruler',
  'low-vision': 'high-contrast mode',
  migraine: 'migraine-friendly mode',
  'reader-view': 'reader view',
};

/** What the adaptation does, in one phrase, for the suggestion. */
export const ADAPTATION_EFFECTS: Record<InterventionId, string> = {
  'reading-profile': 'a clearer font, more spacing and shorter lines',
  'focus-mode': 'a page without ads, sidebars and pop-ups',
  'reading-ruler': 'a band that helps you keep your place',
  'low-vision': 'stronger contrast and bigger text',
  migraine: 'calmer, dimmer colours and no moving content',
  'reader-view': 'just the article in a clean layout',
};

export const CATEGORY_NAMES: Record<SiteCategory, string> = {
  news: 'news sites',
  docs: 'documentation sites',
  forum: 'forums',
  other: 'sites like this',
};

/** "a, b and c" */
function joinReasons(parts: string[]): string {
  if (parts.length <= 1) return parts[0] ?? '';
  return `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;
}

/**
 * The "because …" part. Falls back to the page's look when reading behaviour
 * gave no strong signal (e.g. an early suggestion on a hard-looking page).
 */
export function becauseText(contributors: FeatureName[], basedOnPage: boolean): string {
  if (contributors.length === 0) {
    return basedOnPage ? 'this page looks hard to read' : 'reading here seems to be hard work';
  }
  return joinReasons(contributors.map((name) => REASONS[name]));
}

/** The "because …" part for help offered before a hard part (feature A): says what makes it hard. */
export function aheadText(why: string): string {
  return `a hard part is coming up (${why})`;
}

export function suggestionText(id: InterventionId): string {
  const name = ADAPTATION_NAMES[id];
  return `Try ${name}? It gives ${ADAPTATION_EFFECTS[id]}.`;
}

export function appliedText(id: InterventionId, because: string): string {
  const name = ADAPTATION_NAMES[id];
  return `AdaptLens turned on ${name} on this tab because ${because}.`;
}

/** The toast after a typed request (feature C). Quotes what the user typed, so the link is visible. */
export function requestedText(id: InterventionId, said: string): string {
  const name = ADAPTATION_NAMES[id];
  const quoted = said.length > 60 ? `${said.slice(0, 57)}…` : said;
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} is on for this tab, because you asked: "${quoted}".`;
}

export function acceptedText(id: InterventionId): string {
  const name = ADAPTATION_NAMES[id];
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} is on for this tab. You can undo it here or from the AdaptLens toolbar button.`;
}
