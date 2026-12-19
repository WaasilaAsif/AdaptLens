// Default and preset options for each intervention. Shared by the content
// script (to fill in missing fields) and the popup (to show the controls).
import type {
  FlagIssue,
  FocusOptions,
  InterventionOptions,
  LowVisionOptions,
  MigraineOptions,
  ProfileOptions,
} from './types';

export type ProfilePresetName = 'comfortable' | 'spacious' | 'dyslexia-friendly';

/**
 * Values follow common readability guidance (e.g. the British Dyslexia
 * Association style guide: line spacing 1.5 or more, ~60–70 characters per
 * line, extra letter/word spacing, an off-white background).
 */
export const PROFILE_PRESETS: Record<ProfilePresetName, ProfileOptions> = {
  comfortable: {
    font: 'atkinson',
    letterSpacingEm: 0.02,
    wordSpacingEm: 0.06,
    lineHeight: 1.6,
    maxLineCh: 72,
    softContrast: false,
  },
  spacious: {
    font: 'atkinson',
    letterSpacingEm: 0.05,
    wordSpacingEm: 0.16,
    lineHeight: 1.9,
    maxLineCh: 65,
    softContrast: false,
  },
  'dyslexia-friendly': {
    font: 'opendyslexic',
    letterSpacingEm: 0.06,
    wordSpacingEm: 0.2,
    lineHeight: 2.0,
    maxLineCh: 60,
    softContrast: true,
  },
};

export const DEFAULT_FOCUS: FocusOptions = { hideStickyHeaders: false, sessionMinutes: 0, sessionEndsAt: 0 };

export const DEFAULT_LOW_VISION: LowVisionOptions = { theme: 'dark', zoomPercent: 150 };

export const DEFAULT_MIGRAINE: MigraineOptions = { tone: 'dim', warmthPercent: 15, dimImages: true };

export const DEFAULT_OPTIONS: InterventionOptions = {
  'reading-profile': PROFILE_PRESETS.comfortable,
  'focus-mode': DEFAULT_FOCUS,
  'reading-ruler': {},
  'low-vision': DEFAULT_LOW_VISION,
  migraine: DEFAULT_MIGRAINE,
  'reader-view': {},
};

export const INTERVENTION_LABELS: Record<keyof InterventionOptions, string> = {
  'reading-profile': 'Reading profile',
  'focus-mode': 'Focus mode',
  'reading-ruler': 'Reading ruler',
  'low-vision': 'Low-vision mode',
  migraine: 'Migraine-friendly mode',
  'reader-view': 'Reader view',
};

/** Kinds of problem a reader can flag (M8), in their words. */
export const FLAG_ISSUE_TEXT: Record<FlagIssue, string> = {
  contrast: 'Text is hard to see (low contrast)',
  'small-text': 'Text is too small',
  'missing-alt': 'Image has no description',
  keyboard: "Can't use it with the keyboard",
  motion: 'Moving or flashing content',
  layout: 'Confusing or cluttered layout',
  other: 'Something else',
};
