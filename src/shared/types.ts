// Types shared by the content script, service worker and extension pages.

/** How much initiative the user lets AdaptLens take (the "automation cap"). */
export type AutomationLevel = 'manual' | 'suggest' | 'automatic';

/** One id per intervention; the bandit (M5) keeps one arm per id. */
export type InterventionId =
  | 'reading-profile'
  | 'focus-mode'
  | 'reading-ruler'
  | 'low-vision'
  | 'reader-view';

export const INTERVENTION_IDS: readonly InterventionId[] = [
  'reading-profile',
  'focus-mode',
  'reading-ruler',
  'low-vision',
  'reader-view',
];

export interface Settings {
  /** False until the user finishes onboarding. The content script stays inert until then. */
  consented: boolean;
  automationLevel: AutomationLevel;
  /** Hostnames where the user paused AdaptLens. */
  pausedSites: string[];
}

/** Everything AdaptLens keeps in chrome.storage.local, by key. Grows each milestone. */
export interface StorageShape {
  settings: Settings;
  /**
   * Adaptations the user switched on, with their options. They apply to every
   * tab, so a choice made once stays on while browsing (see isPerTab below).
   */
  adaptations: Partial<InterventionOptions>;
}

// ---------------------------------------------------------------------------
// Intervention options (M2). Every field has a default in the intervention
// itself, so a message may send only the fields it wants to change.

export type FontChoice = 'page' | 'atkinson' | 'opendyslexic' | 'verdana' | 'georgia';

export interface ProfileOptions {
  font: FontChoice;
  /** Extra space between letters, in em (0 = page default). */
  letterSpacingEm: number;
  /** Extra space between words, in em. */
  wordSpacingEm: number;
  /** Unitless line height, e.g. 1.6. */
  lineHeight: number;
  /** Maximum line length in characters (ch). */
  maxLineCh: number;
  /** Dark grey text on an off-white background instead of the page colours. */
  softContrast: boolean;
}

export interface FocusOptions {
  /** False = sticky headers just scroll away with the page; true = hide them. */
  hideStickyHeaders: boolean;
  /** Length of a timed focus session in minutes; 0 = no timer. */
  sessionMinutes: number;
  /**
   * When the session ends, as a timestamp (ms since 1970); 0 = no timer.
   * A fixed end time (not a duration) keeps the countdown the same in every tab.
   */
  sessionEndsAt: number;
}

export type LowVisionTheme = 'dark' | 'light' | 'yellow-on-black';

export interface LowVisionOptions {
  theme: LowVisionTheme;
  /** Page magnification in percent (100–300). */
  zoomPercent: number;
}

/** The ruler and the reader view take no options yet. */
export type NoOptions = Record<string, never>;

export interface InterventionOptions {
  'reading-profile': ProfileOptions;
  'focus-mode': FocusOptions;
  'reading-ruler': NoOptions;
  'low-vision': LowVisionOptions;
  'reader-view': NoOptions;
}

/** What the content script reports about the interventions on its page. */
export interface InterventionState {
  active: InterventionId[];
  options: Partial<InterventionOptions>;
}

export type ApplyResult = { ok: true } | { ok: false; reason: string };

/**
 * Reader view belongs to one page: it shows that page's article in a dialog,
 * so it is never carried over to other tabs. Everything else is.
 */
export function isPerTab(id: InterventionId): boolean {
  return id === 'reader-view';
}

/** Interventions that stay on across tabs once switched on. */
export const SHARED_IDS: readonly InterventionId[] = INTERVENTION_IDS.filter((id) => !isPerTab(id));
