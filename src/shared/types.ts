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
  /** Shows the live feature vector on every page (research / debugging). */
  debugPanel: boolean;
  /** Pilot-study mode: periodically asks "Is this section hard to read?" (M3). */
  labellingMode: boolean;
  /** Seconds of active reading between labelling questions. */
  labellingIntervalSec: number;
}

/** Everything AdaptLens keeps in chrome.storage.local, by key. Grows each milestone. */
export interface StorageShape {
  settings: Settings;
  /**
   * Adaptations the user switched on, with their options. They apply to every
   * tab, so a choice made once stays on while browsing (see isPerTab below).
   */
  adaptations: Partial<InterventionOptions>;
  /** Answers collected in labelling mode, with the features at that moment. */
  labels: LabelledSample[];
  /** What AdaptLens knows about the user: stated traits and learned preferences (M4). */
  userModel: StoredUserModel;
  /** What AdaptLens did and why, newest last (M6). Hostnames only, never full addresses. */
  activity: ActivityEvent[];
}

// ---------------------------------------------------------------------------
// Activity log (M6): shown on the dashboard as "What AdaptLens did and why".

export type ActivityKind =
  | 'suggested' // offered with the suggestion card
  | 'applied' // switched on by itself (automatic level)
  | 'accepted' // the user clicked "Turn on" on a suggestion
  | 'dismissed' // "Not now" / Escape
  | 'undone' // Undo, or switched off within a minute
  | 'kept' // still on a minute later
  | 'blocked'; // "Don't do this again"

export interface ActivityEvent {
  /** ISO date-time. */
  at: string;
  /** Hostname only, e.g. "en.wikipedia.org". */
  site: string;
  kind: ActivityKind;
  id: InterventionId;
  /** Plain-language reason, e.g. "you scrolled back to re-read several times". Empty when not applicable. */
  reason: string;
}

// ---------------------------------------------------------------------------
// User model (M4). See src/intelligence/user-model.ts.

/**
 * Reading needs the user may state in onboarding (all optional). Kept vague on
 * purpose: they describe what helps, not a diagnosis.
 */
export type Trait = 'reading-difficulty' | 'attention' | 'low-vision';
export const TRAITS: readonly Trait[] = ['reading-difficulty', 'attention', 'low-vision'];

/** Kind of site, used as context for learned preferences (M5 bandit). */
export type SiteCategory = 'news' | 'docs' | 'forum' | 'other';
export const SITE_CATEGORIES: readonly SiteCategory[] = ['news', 'docs', 'forum', 'other'];

/** How often an adaptation was kept or undone in one context (learned, M5). */
export interface PreferenceCounts {
  kept: number;
  undone: number;
}

/** Struggle levels at which AdaptLens may act (it never acts when the reader is fine). */
export type ActingBucket = 'maybe' | 'struggling';

/** Where an outcome was learned: kind of site and how much the reader was struggling. */
export type ContextKey = `${SiteCategory}/${ActingBucket}`;

export interface StoredUserModel {
  version: 2;
  traits: Trait[];
  /** Learned counts only; the cold-start prior from the traits is added when read. */
  preferences: Partial<Record<ContextKey, Partial<Record<InterventionId, PreferenceCounts>>>>;
  /** "Don't do this again": adaptations AdaptLens must never offer on this kind of site. */
  blocked: Partial<Record<SiteCategory, InterventionId[]>>;
  /**
   * Options the user last chose for each adaptation (e.g. their preferred
   * reading profile). Learned on any tab and used whenever AdaptLens applies
   * that adaptation itself, on every tab.
   */
  options: Partial<InterventionOptions>;
}

/**
 * One answer from labelling mode. Deliberately holds no page text and no full
 * URL: only the site's hostname and numeric features.
 */
export interface LabelledSample {
  id: string;
  /** ISO date-time of the answer. */
  createdAt: string;
  /** Hostname only, e.g. "developer.mozilla.org". */
  site: string;
  /** 1 = "Yes, this section is hard to read", 0 = "No". */
  label: 0 | 1;
  /** Version of the feature list, so training can reject mismatched data. */
  featureVersion: number;
  /** Normalised features (0–1), in FEATURE_NAMES order. */
  features: number[];
  /** The same features before normalisation, by name (for checking and plots). */
  raw: Record<string, number>;
  /** Adaptations that were on when the question was answered. */
  activeAdaptations: InterventionId[];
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
  /** Of the active ones, those AdaptLens applied on this tab only (M5), not saved for all tabs. */
  local: InterventionId[];
  /** The page's hostname (for "Pause on this site"). */
  hostname: string;
  /** True when the user paused AdaptLens on this site. */
  paused: boolean;
  /** The last change AdaptLens made on this tab and why, while it is still on (M6). */
  lastChange?: { id: InterventionId; text: string } | null;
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
