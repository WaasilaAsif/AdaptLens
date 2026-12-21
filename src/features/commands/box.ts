// The command box (feature C): one line where the reader types what they need
// ("this is too cluttered", "read this to me") or the name of an action.
//
// A combobox (WAI-ARIA 1.2 pattern): the input has role="combobox" and owns a
// listbox of actions; ↑/↓ move through it (aria-activedescendant, so focus
// stays in the input), Enter runs the highlighted action or, with none
// highlighted, the typed text; Esc closes and gives focus back to the page.
// Free text goes to the on-device intent classifier; when it is unsure, the
// list becomes "Did you mean…?" with its three best guesses, and the reader's
// pick is kept as a labelled example.
//
// Loaded with a dynamic import() the first time the box opens (index.ts), with
// the classifier's weights (ml/intents/model.json, ~230 kB).
import shippedModel from '../../../ml/intents/model.json' with { type: 'json' };
import { readRequest, isIntentModel, type Intent, type IntentModel, type Ranked } from '../../intelligence/intents';
import { addIntentExample, getCommandMemory, rememberCommand, updateCommandMemory } from '../../shared/storage';
import { flagOn } from '../../shared/flags';
import { ensureShadowRoot, getShadowHost, removeShadowHost } from '../../content/interventions/dom';
import { registerFonts } from '../../content/interventions/fonts';
import { TOKENS_CSS } from '../../content/ui/ui-kit';
import { reportError } from '../../content/guard';
import { COMMANDS, exactCommand, INTENT_TEXT, listCommands, turnOffCommand, type Command } from './actions';

const KEY = 'command-box';
const model: IntentModel | null = isIntentModel(shippedModel) ? shippedModel : null;

export interface RunResult {
  ok: boolean;
  /** Said in the box's status line when something could not be done. */
  message?: string;
}

/** Runs an intent; the content script decides what it means on this page. */
export type RunIntent = (intent: Intent, said: string) => RunResult | Promise<RunResult>;

const CSS = TOKENS_CSS + `
  .box {
    position: fixed; z-index: 2147483647; left: 50%; top: 18vh; transform: translateX(-50%);
    width: min(520px, calc(100vw - 32px)); max-height: 64vh; display: flex; flex-direction: column;
    background: var(--surface); border: 1px solid var(--rule); border-radius: 8px; box-shadow: var(--shadow);
  }
  .head { display: flex; align-items: baseline; gap: 8px; padding: 12px 16px 0; }
  label { display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 700; color: var(--lens); }
  .beta { font-size: 12px; color: var(--muted); }
  label::before { content: ''; width: 10px; height: 10px; border: 2.5px solid currentColor; border-radius: 50%; }
  input {
    margin: 8px 12px 12px; padding: 8px 12px; min-height: 40px; font: inherit; font-size: 16px; color: var(--ink);
    background: var(--surface); border: 1px solid var(--rule); border-radius: 6px;
  }
  input::placeholder { color: var(--muted); }
  input:focus-visible { outline: 3px solid var(--lens); outline-offset: 1px; border-color: var(--lens); }
  .list { margin: 0; padding: 0 0 8px; overflow: auto; border-top: 1px solid var(--rule); }
  .list:empty { display: none; }
  .group { padding: 10px 16px 4px; font-size: 12px; color: var(--muted); }
  .option { display: grid; gap: 1px; padding: 8px 16px; cursor: pointer; }
  .option .name { font-weight: 700; }
  .option .what { font-size: 13px; color: var(--muted); }
  .option:hover { background: var(--lens-soft); }
  .option[aria-selected="true"] { background: var(--lens-soft-hover); box-shadow: inset 0 0 0 2px var(--lens); }
  .hint { margin: 0; padding: 10px 16px 12px; font-size: 13px; color: var(--muted); border-top: 1px solid var(--rule); }
  .group.ask { font-size: 14px; font-weight: 700; color: var(--ink); }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
  @media (prefers-reduced-motion: no-preference) {
    .box { animation: in 160ms ease-out; }
    @keyframes in { from { opacity: 0; transform: translate(-50%, -4px); } to { opacity: 1; transform: translateX(-50%); } }
  }
`;

interface Option {
  id: string;
  name: string;
  what: string;
  activate: () => void;
}

interface BoxState {
  previousFocus: Element | null;
  range: Range | null;
  run: RunIntent;
  isOn: (id: string) => boolean;
  recent: string[];
  options: Option[];
  active: number;
  /** "Did you mean…?" is showing for this text. */
  asking: string | null;
  listeners: AbortController;
}

let state: BoxState | null = null;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> & { testid?: string } = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const { testid, ...rest } = props;
  const element = Object.assign(document.createElement(tag), rest);
  if (testid) element.dataset.testid = testid;
  element.append(...children);
  return element;
}

function part<T extends HTMLElement = HTMLElement>(testid: string): T | null {
  return (getShadowHost(KEY)?.shadowRoot?.querySelector(`[data-testid="${testid}"]`) as T | null) ?? null;
}

const available = (): Command[] => COMMANDS.filter((command) => !command.flag || flagOn(command.flag));

export function isBoxOpen(): boolean {
  return state !== null;
}

/** Opens the box. `range` is the page selection at that moment, put back before an action needs it. */
export async function openBox(range: Range | null, run: RunIntent, isOn: (id: string) => boolean = () => false): Promise<void> {
  if (state) {
    part<HTMLInputElement>('command-input')?.focus();
    return;
  }
  registerFonts();
  const memory = await getCommandMemory().catch(() => ({ recent: [], examples: [] }));
  state = {
    previousFocus: document.activeElement,
    range: range?.cloneRange() ?? null,
    run,
    isOn,
    recent: memory.recent,
    options: [],
    active: -1,
    asking: null,
    listeners: new AbortController(),
  };
  const shadow = ensureShadowRoot(KEY);
  const box = el('div', { className: 'box al', testid: 'command-box' });
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-label', 'Ask AdaptLens');
  const input = el('input', { type: 'text', id: 'al-command', autocomplete: 'off', spellcheck: false, testid: 'command-input' });
  input.placeholder = 'What do you need? For example: this is too cluttered';
  input.maxLength = 200;
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-controls', 'al-command-list');
  input.setAttribute('aria-expanded', 'true');
  input.setAttribute('aria-describedby', 'al-command-hint');
  const label = el('label', { htmlFor: 'al-command', textContent: 'Ask AdaptLens' });
  const list = el('div', { className: 'list', id: 'al-command-list', testid: 'command-list' });
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', 'Actions');
  const hint = el('p', { className: 'hint', id: 'al-command-hint', testid: 'command-hint', textContent: 'Type in your own words or pick an action. Enter runs it, Esc closes.' });
  const status = el('p', { className: 'sr', testid: 'command-status' });
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  const beta = el('span', { className: 'beta', textContent: 'Beta', testid: 'command-beta' });
  beta.title = 'Understands more ways of asking as example phrases are added.';
  box.append(el('div', { className: 'head' }, label, beta), input, list, hint, status);
  shadow.append(el('style', { textContent: CSS }), box);

  const signal = state.listeners.signal;
  input.addEventListener('input', () => {
    if (!state) return;
    state.asking = null;
    renderList(input.value);
  }, { signal });
  input.addEventListener('keydown', onKey, { signal });
  // A click outside the box closes it, like Esc.
  window.addEventListener('pointerdown', (event) => {
    if (!event.composedPath().includes(box)) closeBox(false);
  }, { signal, capture: true });
  renderList('');
  input.focus({ preventScroll: true });
}

function setStatus(text: string): void {
  const status = part('command-status');
  if (status) status.textContent = text;
}

function setOptions(groups: { title: string | null; options: Option[]; asking?: boolean }[]): void {
  const current = state;
  if (!current) return;
  const list = part('command-list');
  const input = part<HTMLInputElement>('command-input');
  if (!list || !input) return;
  list.replaceChildren();
  current.options = [];
  current.active = -1;
  input.removeAttribute('aria-activedescendant');
  groups.forEach((group, g) => {
    if (group.options.length === 0) return;
    const container = el('div');
    container.setAttribute('role', 'group');
    if (group.title) {
      const heading = el('div', { className: group.asking ? 'group ask' : 'group', id: `al-group-${g}`, textContent: group.title });
      container.setAttribute('aria-labelledby', heading.id);
      container.append(heading);
    }
    for (const option of group.options) {
      const index = current.options.length;
      current.options.push(option);
      const row = el('div', { className: 'option', id: option.id, testid: 'command-option' }, el('span', { className: 'name', textContent: option.name }));
      if (option.what) row.append(el('span', { className: 'what', textContent: option.what }));
      row.setAttribute('role', 'option');
      row.setAttribute('aria-selected', 'false');
      row.addEventListener('pointerdown', (event) => event.preventDefault()); // keep focus in the input
      row.addEventListener('click', () => {
        if (state) state.active = index;
        option.activate();
      });
      container.append(row);
    }
    list.append(container);
  });
  input.setAttribute('aria-expanded', String(current.options.length > 0));
}

function commandOption(command: Command): Option {
  // An adaptation that is already on: its name switches it off (a toggle), and the list says so.
  const on = command.adaptation !== undefined && (state?.isOn(command.adaptation) ?? false);
  return {
    id: `al-cmd-${command.id}`,
    name: on ? `${command.label} (on)` : command.label,
    what: on ? 'On here. Enter turns it off.' : command.what,
    activate: () => void runCommand(command),
  };
}

function renderList(text: string): void {
  if (!state) return;
  const { recent, other } = listCommands(text, state.recent, available());
  setOptions([
    { title: recent.length > 0 ? 'Recently used' : null, options: recent.map(commandOption) },
    { title: recent.length > 0 ? 'All actions' : null, options: other.map(commandOption) },
  ]);
  const count = recent.length + other.length;
  const hint = part('command-hint');
  if (hint) {
    hint.textContent =
      text.trim() === ''
        ? 'Type in your own words or pick an action. Enter runs it, Esc closes.'
        : count === 0
          ? 'Press Enter and AdaptLens will work out what you mean.'
          : 'Press Enter to ask in your own words, or pick an action with the arrow keys.';
  }
  setStatus(text.trim() === '' ? '' : `${count} matching ${count === 1 ? 'action' : 'actions'}.`);
}

function highlight(index: number): void {
  if (!state || state.options.length === 0) return;
  const count = state.options.length;
  state.active = ((index % count) + count) % count;
  const input = part<HTMLInputElement>('command-input');
  const rows = getShadowHost(KEY)?.shadowRoot?.querySelectorAll<HTMLElement>('[role="option"]') ?? [];
  rows.forEach((row, i) => row.setAttribute('aria-selected', String(i === state!.active)));
  const option = state.options[state.active];
  if (option && input) {
    input.setAttribute('aria-activedescendant', option.id);
    rows[state.active]?.scrollIntoView({ block: 'nearest' });
  }
}

function onKey(event: KeyboardEvent): void {
  if (!state) return;
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    const step = event.key === 'ArrowDown' ? 1 : -1;
    highlight(state.active === -1 ? (step === 1 ? 0 : -1) : state.active + step);
  } else if (event.key === 'Home' && state.active !== -1) {
    event.preventDefault();
    highlight(0);
  } else if (event.key === 'End' && state.active !== -1) {
    event.preventDefault();
    highlight(-1);
  } else if (event.key === 'Enter') {
    event.preventDefault();
    const option = state.options[state.active];
    if (option) option.activate();
    else void submit((event.target as HTMLInputElement).value);
  } else if (event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    closeBox(true);
  } else if (event.key === 'Tab') {
    // One field: Tab would leave the dialog for the page underneath. Keep it here.
    event.preventDefault();
  }
}

/** Enter on typed text: an exact action name runs it; anything else is classified. */
async function submit(text: string): Promise<void> {
  if (!state || text.trim() === '') return;
  const command = exactCommand(text, available());
  if (command) return runCommand(command);
  // "turn off focus mode", "ruler off", "focus mode band karo": the named action, off.
  const off = turnOffCommand(text, available());
  if (off) return runCommand(off, true);
  if (!model) {
    setStatus("AdaptLens couldn't read requests on this device. Pick an action from the list.");
    return;
  }
  const reading = readRequest(model, text);
  if (reading.kind === 'act') return runIntent(reading.intent, text);
  if (reading.kind === 'ask') askAbout(text, reading.options);
}

/** Not sure: offer the three most likely requests, and "None of these". */
function askAbout(text: string, options: Ranked[]): void {
  if (!state) return;
  state.asking = text;
  const said = text.trim();
  setOptions([
    {
      title: 'Did you mean…?',
      asking: true,
      options: [
        ...options.map(
          (option): Option => ({
            id: `al-intent-${option.action}`,
            name: INTENT_TEXT[option.action],
            what: '',
            activate: () => {
              // The reader's own label for their own words: kept on this device for training.
              updateCommandMemory((memory) => addIntentExample(memory, said, option.action)).catch((error: unknown) =>
                reportError('could not save the example', error),
              );
              void runIntent({ action: option.action, confidence: option.probability, source: 'choice' }, said);
            },
          }),
        ),
        { id: 'al-intent-none', name: 'None of these', what: 'Try other words, or pick an action', activate: () => noneOfThese() },
      ],
    },
  ]);
  const hint = part('command-hint');
  if (hint) hint.textContent = 'Pick one with the arrow keys and Enter, or change what you typed.';
  setStatus('Did you mean one of these? Use the arrow keys.');
  highlight(0);
}

function noneOfThese(): void {
  const input = part<HTMLInputElement>('command-input');
  if (!state || !input) return;
  state.asking = null;
  input.select();
  renderList('');
  setStatus('Try other words, or pick an action from the list.');
}

async function runCommand(command: Command, off = false): Promise<void> {
  if (!state) return;
  state.recent = rememberCommand({ recent: state.recent, examples: [] }, command.id).recent;
  updateCommandMemory((memory) => rememberCommand(memory, command.id)).catch((error: unknown) => reportError('could not save recent actions', error));
  // Typing the name of an adaptation that is on is a toggle: it switches it off.
  const toggleOff = command.adaptation !== undefined && state.isOn(command.adaptation);
  const params = { ...(command.adaptation ? { adaptation: command.adaptation } : {}), ...(off || toggleOff ? { off: true } : {}) };
  await runIntent({ action: command.intent, params, confidence: 1, source: 'command' }, command.label);
}

async function runIntent(intent: Intent, said: string): Promise<void> {
  const current = state;
  if (!current) return;
  // The action may need the reader's selection (Read aloud, Explain): close the
  // box and put the selection back first.
  closeBox(false);
  if (current.range) {
    const selection = document.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(current.range);
  }
  const result = await current.run(intent, said.trim());
  if (!result.ok && result.message) {
    // Nothing visible happened: say why, in the same place the reader looked.
    const { showNotice } = await import('../../content/ui/notice');
    showNotice(result.message);
  }
}

/** Closes the box. With `refocus` (Esc), focus goes back where it was. */
export function closeBox(refocus = true): void {
  if (!state) return;
  const { previousFocus, listeners, range } = state;
  state = null;
  listeners.abort();
  removeShadowHost(KEY);
  if (refocus) {
    if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus({ preventScroll: true });
    if (range) {
      const selection = document.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
    }
  }
}
