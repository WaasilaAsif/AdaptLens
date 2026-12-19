// The read-aloud controls card (bottom-right, like every AdaptLens card).
//
// It does not take focus when it appears, so reading is not interrupted;
// Alt+Shift+R moves focus into it. Escape stops reading. The sentence counter is
// not a live region, because a screen reader announcing every sentence would
// talk over the voice; only state changes (paused, stopped, errors) are announced.
import { makeButton, mount, textElement, unmount, isMounted } from '../../content/ui/ui-kit';
import { getShadowHost } from '../../content/interventions/dom';
import type { PlayerState } from './player';
import { READ_ALOUD_PITCHES, READ_ALOUD_RATES, pitchLabel, rateLabel } from './settings';

export const CONTROLS_KEY = 'read-aloud';

export interface VoiceChoice {
  voiceURI: string;
  label: string;
}

export interface VoiceChoiceGroup {
  label: string;
  voices: VoiceChoice[];
}

export interface ControlsModel {
  rate: number;
  pitch: number;
  /** On-device voices under language headings (see voices.ts groupVoices). */
  voiceGroups: VoiceChoiceGroup[];
  voiceURI: string | null;
}

export interface ControlsHandlers {
  onTogglePause(): void;
  onStop(): void;
  onSkip(step: number): void;
  onRate(rate: number): void;
  onPitch(pitch: number): void;
  onVoice(voiceURI: string): void;
  /** Plays a short sample with the chosen voice, speed and pitch. */
  onPreview(): void;
  /** Tab past the first/last control. Lets reader view take focus back (it is modal). */
  onTabOut?(): void;
}

// Position, colours and buttons come from ui-kit (BASE_CSS / TOKENS_CSS), like every AdaptLens card.
const CSS = `
  h2 { font-size: 15px; margin: 0 0 4px; }
  .status { margin: 0 0 8px; font-variant-numeric: tabular-nums; }
  .row { display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 8px; }
  label { display: flex; flex-direction: column; gap: 2px; font-size: 13px; flex: 1 1 120px; }
  label > div { color: var(--muted); }
  select { font: inherit; min-height: 36px; padding: 4px 8px; border-radius: 10px; border: 1px solid var(--rule);
    background: var(--surface); color: var(--ink); }
  select:focus-visible { outline: 3px solid var(--lens); outline-offset: 2px; }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
  .voice { align-items: flex-end; }
  .voice label { flex: 1 1 180px; }
  .shortcut { font-size: 12px; margin: 0; opacity: 0.85; }`;

let card: HTMLElement | null = null;

/** Options as [value, text] pairs, optionally under <optgroup> headings. */
type OptionList = [string, string][] | { label: string; options: [string, string][] }[];

function optionElements(options: [string, string][]): HTMLOptionElement[] {
  return options.map(([optionValue, text]) => {
    const option = document.createElement('option');
    option.value = optionValue;
    option.textContent = text;
    return option;
  });
}

function select(labelText: string, testId: string, options: OptionList, value: string, onChange: (v: string) => void): HTMLLabelElement {
  const label = document.createElement('label');
  label.append(textElement('div', labelText));
  const element = document.createElement('select');
  element.dataset.testid = testId;
  for (const entry of options) {
    if (Array.isArray(entry)) {
      element.append(...optionElements([entry]));
      continue;
    }
    // Screen readers announce the group label with each option ("English (United Kingdom), Hazel").
    const group = document.createElement('optgroup');
    group.label = entry.label;
    group.append(...optionElements(entry.options));
    element.append(group);
  }
  element.value = value;
  element.addEventListener('change', () => onChange(element.value));
  label.append(element);
  return label;
}

function focusables(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>('button, select')];
}

/** Shows the controls (replacing any earlier card). */
export function showControls(model: ControlsModel, handlers: ControlsHandlers): void {
  const next = document.createElement('div');
  next.className = 'card';
  next.setAttribute('role', 'region');
  next.setAttribute('aria-label', 'AdaptLens read aloud');
  next.dataset.testid = 'read-aloud';

  const status = textElement('p', 'Starting…', 'status');
  status.dataset.testid = 'read-aloud-status';
  const live = document.createElement('div');
  live.className = 'sr';
  live.setAttribute('aria-live', 'polite');
  live.dataset.testid = 'read-aloud-live';

  const heading = document.createElement('h2');
  heading.textContent = 'Read aloud';

  const buttons = document.createElement('div');
  buttons.className = 'row';
  const back = makeButton('Back', '', () => handlers.onSkip(-1), 'read-aloud-back');
  back.setAttribute('aria-label', 'Previous sentence');
  const pause = makeButton('Pause', 'primary', handlers.onTogglePause, 'read-aloud-pause');
  const forward = makeButton('Next', '', () => handlers.onSkip(1), 'read-aloud-next');
  forward.setAttribute('aria-label', 'Next sentence');
  const stop = makeButton('Stop', '', handlers.onStop, 'read-aloud-stop');
  buttons.append(back, pause, forward, stop);

  const settings = document.createElement('div');
  settings.className = 'row';
  settings.append(
    select('Speed', 'read-aloud-rate', READ_ALOUD_RATES.map((r): [string, string] => [String(r), rateLabel(r)]), String(model.rate), (v) =>
      handlers.onRate(Number(v)),
    ),
    select('Pitch', 'read-aloud-pitch', READ_ALOUD_PITCHES.map((p): [string, string] => [String(p), pitchLabel(p)]), String(model.pitch), (v) =>
      handlers.onPitch(Number(v)),
    ),
  );
  const voiceRow = document.createElement('div');
  voiceRow.className = 'row voice';
  voiceRow.append(
    select(
      'Voice (on this computer)',
      'read-aloud-voice',
      model.voiceGroups.map((group) => ({ label: group.label, options: group.voices.map((v): [string, string] => [v.voiceURI, v.label]) })),
      model.voiceURI ?? '',
      handlers.onVoice,
    ),
    makeButton('Try voice', '', handlers.onPreview, 'read-aloud-preview'),
  );

  next.append(textElement('div', 'AdaptLens', 'brand'), heading, status, live, buttons, settings, voiceRow, textElement('p', 'Alt+Shift+R: go to these controls · Esc: stop', 'shortcut'));
  next.addEventListener('keydown', (event) => onCardKey(event, next, handlers));
  card = next;
  mount(CONTROLS_KEY, CSS, next);
}

function onCardKey(event: KeyboardEvent, root: HTMLElement, handlers: ControlsHandlers): void {
  if (event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    handlers.onStop();
    return;
  }
  if (event.key !== 'Tab' || handlers.onTabOut === undefined) return;
  const items = focusables(root);
  const active = root.getRootNode() instanceof ShadowRoot ? (root.getRootNode() as ShadowRoot).activeElement : null;
  const atEdge = event.shiftKey ? active === items[0] : active === items[items.length - 1];
  if (atEdge) {
    event.preventDefault();
    handlers.onTabOut();
  }
}

/** Shown instead of the controls when the computer has no on-device voice. */
export function showNoVoice(onClose: () => void): void {
  const next = document.createElement('div');
  next.className = 'card';
  next.setAttribute('role', 'alert');
  next.dataset.testid = 'read-aloud-no-voice';
  next.append(
    textElement('div', 'AdaptLens', 'brand'),
    textElement(
      'p',
      'Read aloud needs a voice that is installed on this computer. This computer has none, and AdaptLens never sends your text to an online voice.',
    ),
    textElement('p', 'On Windows, add one in Settings › Time & language › Speech › Manage voices, then reload this page.', 'why'),
  );
  const actions = document.createElement('div');
  actions.className = 'actions';
  actions.append(makeButton('OK', 'primary', onClose, 'read-aloud-no-voice-ok'));
  next.append(actions);
  next.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') onClose();
  });
  card = next;
  mount(CONTROLS_KEY, CSS, next);
}

function part<T extends HTMLElement>(testId: string): T | null {
  return card?.querySelector<T>(`[data-testid="${testId}"]`) ?? null;
}

export function updateProgress(index: number, total: number): void {
  const status = part('read-aloud-status');
  if (status) status.textContent = `Sentence ${index + 1} of ${total}`;
}

const STATE_WORDS: Record<PlayerState, string> = { playing: 'Reading', paused: 'Paused', stopped: 'Stopped' };

export function updateState(state: PlayerState): void {
  const pause = part<HTMLButtonElement>('read-aloud-pause');
  if (pause) pause.textContent = state === 'playing' ? 'Pause' : 'Play';
  announce(STATE_WORDS[state]);
}

/** Says something through the polite live region (screen readers announce it). */
export function announce(text: string): void {
  const live = part('read-aloud-live');
  if (live) live.textContent = text;
}

/** Moves keyboard focus to the Play/Pause button. */
export function focusControls(): boolean {
  const target = part<HTMLElement>('read-aloud-pause') ?? card?.querySelector<HTMLElement>('button') ?? null;
  target?.focus();
  return target !== null;
}

export function controlsHaveFocus(): boolean {
  return getShadowHost(CONTROLS_KEY)?.shadowRoot?.activeElement != null;
}

export function hideControls(): void {
  card = null;
  unmount(CONTROLS_KEY);
}

export function controlsShown(): boolean {
  return isMounted(CONTROLS_KEY);
}
