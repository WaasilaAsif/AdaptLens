// The command box (feature C), the part that loads with the content script:
// only the shortcut (Alt+Shift+K, also a Chrome keyboard command) and the
// open/close calls. The box, its list of actions and the intent classifier's
// weights load with a dynamic import() the first time it opens.
import { flagOn } from '../../shared/flags';
import { guarded, safely } from '../../content/guard';
import { selectedRange } from '../read-aloud';
import type { RunIntent } from './box';

let running = false;
let listeners: AbortController | null = null;
let run: RunIntent = () => ({ ok: false });
let isOn: (id: string) => boolean = () => false;
let box: typeof import('./box') | null = null;

export function commandsAvailable(): boolean {
  return running && flagOn('commands');
}

/** Opens the box (shortcut, keyboard command, popup). */
export const openCommandBox = guarded('opening the command box', openUnsafe, closeCommandBox);

async function openUnsafe(): Promise<boolean> {
  if (!commandsAvailable()) return false;
  performance.mark('adaptlens:command-open');
  const range = selectedRange();
  box ??= await import('./box');
  await box.openBox(range, run, isOn);
  performance.measure('adaptlens:command-shown', 'adaptlens:command-open');
  return true;
}

export function closeCommandBox(): void {
  box?.closeBox(false);
}

export function isCommandBoxOpen(): boolean {
  return box?.isBoxOpen() ?? false;
}

function onKeyDown(event: KeyboardEvent): void {
  // Alt+Shift+K: no clash with A (cards), E (explain), H (highlight), R (read aloud), Z (restore) or Chrome's I/T.
  if (!event.altKey || !event.shiftKey || event.ctrlKey || event.metaKey || event.code !== 'KeyK') return;
  if (!commandsAvailable()) return;
  event.preventDefault();
  event.stopPropagation();
  void openCommandBox();
}

export interface CommandOptions {
  run: RunIntent;
  /** Whether an adaptation is on in this tab: the list says so, and its name then switches it off. */
  isOn?: (id: string) => boolean;
}

export function startCommands(options: CommandOptions): void {
  if (running) return;
  running = true;
  run = options.run;
  isOn = options.isOn ?? (() => false);
  listeners = new AbortController();
  document.addEventListener('keydown', guarded('command box shortcut', onKeyDown, closeCommandBox), { signal: listeners.signal, capture: true });
}

export function stopCommands(): void {
  if (!running) return;
  running = false;
  listeners?.abort();
  listeners = null;
  safely('closing the command box', closeCommandBox);
}

/** The flag changed (Developer section): close the box when switched off. */
export function applyCommandsFlag(): void {
  if (!flagOn('commands')) safely('closing the command box', closeCommandBox);
}
