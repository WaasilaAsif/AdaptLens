// The actions the command box knows (feature C). Typing an action's exact name
// runs it, so the box doubles as a command palette; free text goes to the
// intent classifier (intelligence/intents.ts). Pure data, no DOM.
import type { IntentName, InterventionId } from '../../shared/types';
import type { CommandAction } from '../../intelligence/intents';
import type { FlagId } from '../../shared/flags';

export interface Command {
  id: string;
  /** What the user sees and can type exactly. */
  label: string;
  /** One line on what it does. */
  what: string;
  /** The request it stands for; 'study' is only run by name (the classifier has no phrases for it yet). */
  intent: CommandAction;
  /** For actions that are one adaptation: which one (the bandit is skipped). */
  adaptation?: InterventionId;
  /** Shown only while this feature is switched on. */
  flag?: FlagId;
}

export const COMMANDS: readonly Command[] = [
  { id: 'focus-mode', label: 'Focus mode', what: 'Hide ads, sidebars and pop-ups', intent: 'declutter', adaptation: 'focus-mode', flag: 'focus-mode' },
  { id: 'reader-view', label: 'Reader view', what: 'Just the article, in a clean layout', intent: 'declutter', adaptation: 'reader-view', flag: 'reader-view' },
  { id: 'reading-ruler', label: 'Reading ruler', what: 'A band that helps you keep your place', intent: 'focus', adaptation: 'reading-ruler', flag: 'reading-ruler' },
  { id: 'reading-profile', label: 'Reading profile', what: 'A clearer font, more spacing, shorter lines', intent: 'easier-reading', adaptation: 'reading-profile', flag: 'reading-profile' },
  { id: 'low-vision', label: 'Low-vision mode', what: 'Stronger contrast and bigger text', intent: 'bigger-text', adaptation: 'low-vision', flag: 'low-vision' },
  { id: 'migraine', label: 'Migraine-friendly mode', what: 'Calmer, dimmer colours, no motion', intent: 'too-bright', adaptation: 'migraine', flag: 'migraine' },
  { id: 'read-aloud', label: 'Read aloud', what: 'Read the selected text, or the article', intent: 'read-aloud', flag: 'read-aloud' },
  { id: 'explain', label: 'Explain', what: 'Explain the selected text', intent: 'explain', flag: 'explain' },
  { id: 'study', label: 'Start studying', what: 'A to-do list with a timer for each task, focus mode and a gentle coach', intent: 'study', flag: 'study' },
  { id: 'undo', label: 'Undo last change', what: 'Switch off what AdaptLens just turned on', intent: 'undo' },
  { id: 'restore', label: 'Restore this page', what: 'Switch everything off on this page', intent: 'restore' },
];

/** How a request is named in "Did you mean…?". */
export const INTENT_TEXT: Record<IntentName, string> = {
  declutter: 'Hide the clutter on this page',
  focus: 'Help me keep my place',
  'bigger-text': 'Bigger, clearer text',
  'more-contrast': 'Stronger contrast',
  'easier-reading': 'Text that is easier to read',
  'too-bright': 'Calmer, dimmer colours',
  'read-aloud': 'Read it aloud',
  explain: 'Explain the selected text',
  undo: 'Undo the last change',
  restore: 'Restore this page',
};

const normalise = (text: string): string => text.trim().toLowerCase().replace(/\s+/g, ' ');

/** The action whose name was typed exactly (any case), if any. */
export function exactCommand(text: string, available: readonly Command[] = COMMANDS): Command | null {
  const typed = normalise(text);
  return available.find((command) => normalise(command.label) === typed) ?? null;
}

/**
 * The list under the box: recently used first, then the rest in their usual
 * order. With text typed, only actions whose name contains it.
 */
export function listCommands(text: string, recent: readonly string[], available: readonly Command[] = COMMANDS): { recent: Command[]; other: Command[] } {
  const typed = normalise(text);
  const matching = available.filter((command) => typed === '' || normalise(command.label).includes(typed));
  const recentFirst = recent.map((id) => matching.find((command) => command.id === id)).filter((command): command is Command => command !== undefined);
  return { recent: recentFirst, other: matching.filter((command) => !recentFirst.includes(command)) };
}
