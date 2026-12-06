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
}
// ---------------------------------------------------------------
// Author: Farida
// Used by: the reading profile intervention (M2, src/content/interventions/profiles.ts)
// ---------------------------------------------------------------

/**
 * The text settings that the reading profile applies to a page.
 * applyProfile() writes these five values into one CSS rule.
 */
export interface ReadingProfile {
  
  fontSize: number;
  
  lineHeight: number;
 
  letterSpacing: number;
  
  wordSpacing: number;
  
  maxLineWidth: number;
}

/**
 * A function that undoes one intervention and restores the page as it was before.
 * Undo, "Don't do this again", and the controller's automatic rollbacks all call this function.
 */
export type Revert = () => void;