// Study sessions (feature E): pure helpers, unit-tested. No DOM.
import { DEFAULT_TASK_MINUTES, MAX_TASK_LENGTH, MAX_TASK_MINUTES } from '../../shared/storage';
import type { StudyTask } from '../../shared/types';

/**
 * A short, stable hash of a page address (two 32-bit FNV-1a hashes with
 * different seeds, base 36). Reading positions are stored under it, so the list
 * of positions is not a readable history of the pages visited. It is not
 * encryption: anyone with the address can compute the same hash.
 */
export function pageHash(key: string): string {
  let a = 0x811c9dc5;
  let b = 0x01000193 ^ 0x5bd1e995;
  for (let i = 0; i < key.length; i++) {
    const code = key.charCodeAt(i);
    a = Math.imul(a ^ code, 0x01000193);
    b = Math.imul(b ^ code, 0x01000193);
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36).padStart(7, '0');
}

/** A time at the end of a task line: "25 min", "25m", "(25 minutes)", "- 1 h", "1 hour". */
const TIME_AT_END = /[\s,;:–—-]*\(?\s*(\d{1,3})\s*(m|min|mins|minute|minutes|h|hr|hrs|hour|hours)\s*\)?\s*$/i;

/** "Read chapter 3, 25 min" → { text: "Read chapter 3", minutes: 25 }. No time → minutes null. */
export function parseTask(line: string): { text: string; minutes: number | null } | null {
  const clean = line.replace(/\s+/g, ' ').trim();
  const match = TIME_AT_END.exec(clean);
  let text = clean;
  let minutes: number | null = null;
  if (match && match.index > 0) {
    const amount = Number(match[1]);
    const inHours = /^h/i.test(match[2]!);
    minutes = Math.min(MAX_TASK_MINUTES, Math.max(1, inHours ? amount * 60 : amount));
    text = clean.slice(0, match.index).trim();
  }
  text = text.slice(0, MAX_TASK_LENGTH);
  return text === '' ? null : { text, minutes };
}

/** The timer length for a task. */
export function taskMinutes(task: StudyTask): number {
  return task.minutes ?? DEFAULT_TASK_MINUTES;
}

/** The first unfinished task after this one (wrapping round), other than it. */
export function nextTask(tasks: readonly StudyTask[], afterId: string | null): StudyTask | null {
  const open = tasks.filter((task) => !task.done && task.id !== afterId);
  if (afterId === null) return open[0] ?? null;
  const at = tasks.findIndex((task) => task.id === afterId);
  return open.find((task) => tasks.indexOf(task) > at) ?? open[0] ?? null;
}

/** "Read chapter 3, 25 minutes" for labels and announcements. */
export function taskLabel(task: StudyTask): string {
  return task.minutes === null ? task.text : `${task.text}, ${task.minutes} minutes`;
}

/** Spoken at these minutes left (polite, not every second). */
export const ANNOUNCE_AT_MINUTES = [10, 5, 1] as const;

/** Which announcement, if any, to make as the remaining time passes `previousMs` → `nowMs`. */
export function timeAnnouncement(previousMs: number, nowMs: number): string | null {
  for (const minutes of ANNOUNCE_AT_MINUTES) {
    const mark = minutes * 60_000;
    if (previousMs > mark && nowMs <= mark) return minutes === 1 ? '1 minute left' : `${minutes} minutes left`;
  }
  return null;
}
