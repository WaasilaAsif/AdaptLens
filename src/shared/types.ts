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
