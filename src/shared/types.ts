// Types shared by the content script, service worker and extension pages.
import type { ReadAloudSettings } from '../features/read-aloud/settings';
import type { FeatureFlags } from './flags';
import type { ColourMode, ThemeId } from './theme';

/** How much initiative the user lets AdaptLens take (the "automation cap"). */
export type AutomationLevel = 'manual' | 'suggest' | 'automatic';

/** One id per intervention; the bandit (M5) keeps one arm per id. */
export type InterventionId =
  | 'reading-profile'
  | 'focus-mode'
  | 'reading-ruler'
  | 'low-vision'
  | 'migraine'
  | 'reader-view';

export const INTERVENTION_IDS: readonly InterventionId[] = [
  'reading-profile',
  'focus-mode',
  'reading-ruler',
  'low-vision',
  'migraine',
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
  /** Shows the small Highlight / Add note toolbar when text is selected (M8). */
  selectionToolbar: boolean;
  /** AdaptLens's own look (demo phase): one of three themes. */
  theme: ThemeId;
  /** Light (default), dark, or follow the operating system. */
  colourMode: ColourMode;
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
  /** The user's highlights, notes and flagged problems (M8). */
  annotations: Annotations;
  /** Read-aloud speed, pitch and voice (M8.5). */
  readAloud: ReadAloudSettings;
  /** Feature switches for the demo phase (see shared/flags.ts). */
  featureFlags: FeatureFlags;
  /** Command box: recent actions and phrases confirmed with "Did you mean…?" (feature C). */
  commands: CommandMemory;
  /** Study sessions: the running session, the to-do list, reading positions, nudge learning (feature E). */
  study: StudyMemory;
}

// ---------------------------------------------------------------------------
// Study mode (feature E). Kept on this device; reading positions hold a hash of
// the page address (not the address) and a few words to find the place again.

/** One line of the session's to-do list. */
export interface StudyTask {
  id: string;
  /** e.g. "Read chapter 3". */
  text: string;
  /** Its timer in minutes, or null for the default length. */
  minutes: number | null;
  done: boolean;
  /** ms since 1970. */
  createdAt: number;
}

/** A study session in progress. Times are ms since 1970. */
export interface StudySession {
  id: string;
  startedAt: number;
  /** Hash of the page the session was started on: the focus coach watches that tab. */
  page: string;
  /** The task whose timer runs now, or null between tasks. */
  taskId: string | null;
  /** When the running task's timer ends (0 between tasks). */
  taskEndsAt: number;
  driftMoments: number;
  nudges: number;
}

/** Where the reader was on a long page: found again with the M8 text-quote anchor. */
export interface ReadingPosition {
  /** Hash of origin + path + query. */
  page: string;
  quote: string;
  prefix: string;
  suffix: string;
  /** How far down the page, 0–1. */
  progress: number;
  at: number;
}

export interface StudyMemory {
  active: StudySession | null;
  /** The to-do list: unfinished tasks stay for next time. */
  tasks: StudyTask[];
  positions: ReadingPosition[];
  /** "Back to it" (kept) and "Not now" (undone) on the focus coach's nudge. */
  nudge: { kept: number; undone: number };
}

// ---------------------------------------------------------------------------
// Annotations (M8). Made only by the user, kept on this device. Unlike the
// activity log they hold the page address and the words highlighted: that is
// what is needed to show a highlight again when the page is opened.

export type HighlightColour = 'yellow' | 'green' | 'blue' | 'pink';
export const HIGHLIGHT_COLOURS: readonly HighlightColour[] = ['yellow', 'green', 'blue', 'pink'];

/** Where a note belongs: origin + path + query (no #fragment), e.g. "https://en.wikipedia.org/wiki/Dyslexia". */
export type PageKey = string;

export interface PageHighlight {
  id: string;
  page: PageKey;
  site: string;
  /** The page's title when highlighted, for the dashboard list. */
  title: string;
  createdAt: string;
  /** The highlighted words, plus a little text before and after to find them again. */
  quote: string;
  prefix: string;
  suffix: string;
  colour: HighlightColour;
  /** The user's note; empty for a plain highlight. */
  note: string;
}

/** Kinds of accessibility problem a reader can flag (M8); the audit dashboard (M9) groups them. */
export type FlagIssue = 'contrast' | 'small-text' | 'missing-alt' | 'keyboard' | 'motion' | 'layout' | 'other';
export const FLAG_ISSUES: readonly FlagIssue[] = ['contrast', 'small-text', 'missing-alt', 'keyboard', 'motion', 'layout', 'other'];

export interface ElementFlag {
  id: string;
  page: PageKey;
  site: string;
  title: string;
  createdAt: string;
  /** CSS selector of the flagged element, to find it again. */
  selector: string;
  /** Short description, e.g. 'img "Company logo"' or 'button "Subscribe"'. */
  element: string;
  issue: FlagIssue;
  comment: string;
}

export interface Annotations {
  highlights: PageHighlight[];
  flags: ElementFlag[];
}

// ---------------------------------------------------------------------------
// Activity log (M6): shown on the dashboard as "What AdaptLens did and why".

export type ActivityKind =
  | 'suggested' // offered with the suggestion card
  | 'applied' // switched on by itself (automatic level)
  | 'accepted' // the user clicked "Turn on" on a suggestion
  | 'requested' // the user asked for it in the command box (feature C)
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
export type Trait = 'reading-difficulty' | 'attention' | 'low-vision' | 'light-sensitivity';
export const TRAITS: readonly Trait[] = ['reading-difficulty', 'attention', 'low-vision', 'light-sensitivity'];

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

/** How much the Explain card says (feature B): learned per kind of site. */
export type ExplainDepth = 'simple' | 'normal' | 'detailed';
export const EXPLAIN_DEPTHS: readonly ExplainDepth[] = ['simple', 'normal', 'detailed'];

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
  /**
   * Explain card (feature B): how often each depth was kept or switched away
   * from, per kind of site. Optional so older stored models stay valid.
   */
  explainDepth?: Partial<Record<SiteCategory, Partial<Record<ExplainDepth, PreferenceCounts>>>>;
  /**
   * Typed requests (feature C): for a request like "too cluttered", which
   * adaptation this user kept or undid. Optional, present once learned.
   */
  intentPrefs?: Partial<Record<IntentName, Partial<Record<InterventionId, PreferenceCounts>>>>;
}

/** What a typed request asks for (feature C). The classifier is in intelligence/intents.ts. */
export type IntentName =
  | 'declutter'
  | 'focus'
  | 'bigger-text'
  | 'more-contrast'
  | 'easier-reading'
  | 'too-bright'
  | 'read-aloud'
  | 'explain'
  | 'undo'
  | 'restore';

export const INTENT_NAMES: readonly IntentName[] = [
  'declutter',
  'focus',
  'bigger-text',
  'more-contrast',
  'easier-reading',
  'too-bright',
  'read-aloud',
  'explain',
  'undo',
  'restore',
];

/**
 * What the command box's classifier can name: every request above, plus
 * 'study' ("set a timer", "I need to study"), which opens Study sessions.
 * 'study' is not an adaptation, so it has no bandit arm and no intentPrefs.
 */
export type CommandAction = IntentName | 'study';

export const COMMAND_ACTIONS: readonly CommandAction[] = [...INTENT_NAMES, 'study'];

/**
 * A phrase the user typed and then confirmed with "Did you mean…?": a new
 * labelled example for training (ml/train_intents.py reads the export).
 */
export interface IntentExample {
  text: string;
  intent: CommandAction;
  /** ISO date-time. */
  at: string;
}

/** The command box's memory (feature C): recently used actions and confirmed examples. */
export interface CommandMemory {
  /** Command ids, most recent first. */
  recent: string[];
  examples: IntentExample[];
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

export type MigraineTone = 'dim' | 'soft';

export interface MigraineOptions {
  /** "dim": muted light text on a dark warm grey; "soft": muted dark text on a low-glare paper tone. */
  tone: MigraineTone;
  /** Strength of the warm (less blue) tint over the page, 0–40 %. */
  warmthPercent: number;
  /** Lower the brightness of images and video. */
  dimImages: boolean;
}

/** The ruler and the reader view take no options yet. */
export type NoOptions = Record<string, never>;

export interface InterventionOptions {
  'reading-profile': ProfileOptions;
  'focus-mode': FocusOptions;
  'reading-ruler': NoOptions;
  'low-vision': LowVisionOptions;
  migraine: MigraineOptions;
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
  /** Highlights and flags the user made on this page (M8). */
  annotations?: { highlights: number; flags: number };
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
