// Feature flags (demo phase, Dec 2026).
//
// One switch per user-visible feature. Every feature checks its flag before it
// runs, so a feature that misbehaves can be switched off without touching code.
// Flags live in chrome.storage.local under `featureFlags`, like everything else, and
// are sanitised on read: a missing or damaged value means "on", so an older
// install keeps working exactly as before.
//
// The hidden Developer section of the dashboard (dashboard#developer) shows the
// switches and the one-click demo profile.

export type FlagId =
  | 'reading-profile'
  | 'focus-mode'
  | 'reading-ruler'
  | 'low-vision'
  | 'migraine'
  | 'reader-view'
  /** The adaptation loop's visible part: suggestion cards and automatic changes. */
  | 'suggestions'
  /** Selection toolbar, highlights and notes (M8). */
  | 'highlights'
  /** "Flag a problem on this page" (M8). */
  | 'flag-problem'
  /** Read aloud, from the toolbar, Alt+Shift+R and reader view (M8.5). */
  | 'read-aloud'
  /** The research feature panel (M3). */
  | 'feature-panel'
  /** Labelling mode's "Is this section hard to read?" question (M3). */
  | 'labelling'
  /** Feature A: the hard-parts map at the right edge, and early suggestions before a hard part. */
  | 'hard-parts'
  /** Feature B: "Explain" on the selection toolbar, Alt+Shift+E, and the Explain card. */
  | 'explain'
  /** Feature C: the command box (Alt+Shift+K) for typed requests. */
  | 'commands'
  /** Feature E: study sessions (to-do list with task timers), the focus coach and "Continue where you left off". */
  | 'study';

export const FLAG_IDS: readonly FlagId[] = [
  'reading-profile',
  'focus-mode',
  'reading-ruler',
  'low-vision',
  'migraine',
  'reader-view',
  'suggestions',
  'highlights',
  'flag-problem',
  'read-aloud',
  'feature-panel',
  'labelling',
  'hard-parts',
  'explain',
  'commands',
  'study',
];

export type FeatureFlags = Record<FlagId, boolean>;

/** Everything on: the behaviour before flags existed. */
export const ALL_ON: FeatureFlags = Object.fromEntries(FLAG_IDS.map((id) => [id, true])) as FeatureFlags;

/** How a feature did when tested for the demo (docs/demo-readiness.md). */
export type FeatureStatus = 'solid' | 'flaky' | 'broken';

/**
 * Result of the Phase 1 inventory (docs/demo-readiness.md). Keep the two in
 * step: the demo profile below is computed from this table.
 */
export const FEATURE_STATUS: Record<FlagId, FeatureStatus> = {
  'reading-profile': 'solid',
  'focus-mode': 'solid',
  'reading-ruler': 'solid',
  'low-vision': 'solid',
  migraine: 'solid',
  'reader-view': 'solid',
  suggestions: 'solid',
  highlights: 'solid',
  'flag-problem': 'solid',
  'read-aloud': 'solid',
  'feature-panel': 'solid',
  labelling: 'solid',
  'hard-parts': 'solid',
  explain: 'solid',
  commands: 'solid',
  study: 'solid',
};

/** The demo profile: only features that tested solid are on. */
export const DEMO_PROFILE: FeatureFlags = Object.fromEntries(
  FLAG_IDS.map((id) => [id, FEATURE_STATUS[id] === 'solid']),
) as FeatureFlags;

/** Names and one-line descriptions for the Developer section. */
export const FLAG_TEXT: Record<FlagId, { name: string; what: string }> = {
  'reading-profile': { name: 'Reading profile', what: 'Font, spacing and line length.' },
  'focus-mode': { name: 'Focus mode', what: 'Hides ads, sidebars and pop-ups; timed sessions.' },
  'reading-ruler': { name: 'Reading ruler', what: 'A band that follows the pointer or keyboard.' },
  'low-vision': { name: 'Low-vision mode', what: 'High contrast and browser zoom.' },
  migraine: { name: 'Migraine-friendly mode', what: 'Dim colours, warm tint, no motion.' },
  'reader-view': { name: 'Reader view', what: 'Just the article, in a dialog on this tab.' },
  suggestions: { name: 'Suggestions and automatic changes', what: 'The suggestion card and the explanation toast.' },
  highlights: { name: 'Highlights and notes', what: 'The selection toolbar, Alt+Shift+H and note cards.' },
  'flag-problem': { name: 'Flag a problem', what: 'The element picker started from the popup.' },
  'read-aloud': { name: 'Read aloud', what: 'Toolbar button, Alt+Shift+R and reader view button.' },
  'feature-panel': { name: 'Feature panel', what: 'Research panel with live numbers (popup, Research tools).' },
  labelling: { name: 'Labelling mode', what: 'The "Is this section hard to read?" question.' },
  'hard-parts': { name: 'Hard-parts map', what: 'Marks at the right edge where the page gets hard; early suggestions.' },
  explain: { name: 'Explain this', what: 'Toolbar button, Alt+Shift+E and the Explain card (definitions and Gemini Nano).' },
  commands: { name: 'Command box', what: 'Alt+Shift+K: ask in your own words ("too cluttered") or type an action.' },
  study: { name: 'Study sessions', what: 'A to-do list with a timer for each task, a focus coach, and "Continue where you left off" on long pages.' },
};

/** Missing or non-boolean entries become "on"; unknown keys are dropped. */
export function sanitiseFlags(stored: unknown): FeatureFlags {
  const raw = typeof stored === 'object' && stored !== null && !Array.isArray(stored) ? (stored as Record<string, unknown>) : {};
  return Object.fromEntries(FLAG_IDS.map((id) => [id, typeof raw[id] === 'boolean' ? raw[id] : true])) as FeatureFlags;
}

// ---------------------------------------------------------------------------
// The flags in force in this script (content script, popup or dashboard).
// Kept in memory so the checks on hot paths cost nothing; the content script
// keeps it in step with storage (see content/index.ts).

let current: FeatureFlags = { ...ALL_ON };

export function setCurrentFlags(flags: FeatureFlags): void {
  current = { ...flags };
}

/** True when the feature may run. */
export function flagOn(id: FlagId): boolean {
  return current[id];
}

/** Flags that are off, in FLAG_IDS order. */
export function flagsOff(flags: FeatureFlags = current): FlagId[] {
  return FLAG_IDS.filter((id) => !flags[id]);
}
