// Labelling mode (research tool, off by default). After every N seconds of
// active reading (N = settings.labellingIntervalSec, normally 60) it asks
// "Is this section hard to read?". A Yes/No answer is stored with the feature
// vector of that moment, giving the labelled pilot data the classifier (M4) is
// trained on. Nothing leaves the device; the dashboard exports it as JSON.
import { reportError } from '../guard';
import { FEATURE_VERSION } from '../../shared/feature-schema';
import { addLabel } from '../../shared/storage';
import type { InterventionId, LabelledSample } from '../../shared/types';
import { activeIds } from '../interventions/registry';
import { ensureShadowRoot, getShadowHost, removeShadowHost } from '../interventions/dom';
import { computeVectorNow, type FeatureVector } from '../sensing/features';
import { msSinceInput } from '../sensing/interaction';

const KEY = 'label-prompt';
/** A reader with no input for longer than this is not "reading" for the clock. */
export const ACTIVE_INPUT_MS = 30_000;
/** An unanswered question goes away by itself, so it never sits on the page. */
const AUTO_HIDE_MS = 30_000;

// ---------------------------------------------------------------------------
// When to ask (pure, unit-tested).

export interface ClockInput {
  visible: boolean;
  msSinceInput: number;
  /** The user is typing in a field: never interrupt that. */
  editing: boolean;
  /** A question is already on screen. */
  showing: boolean;
}

/** Seconds of active reading after one more 1-second tick. */
export function tickActiveSeconds(activeSec: number, input: ClockInput): number {
  if (input.showing || !input.visible || input.msSinceInput > ACTIVE_INPUT_MS) return activeSec;
  return activeSec + 1;
}

/** Ask once enough active seconds have passed, unless the user is typing. */
export function shouldAsk(activeSec: number, intervalSec: number, input: ClockInput): boolean {
  return !input.showing && !input.editing && activeSec >= intervalSec;
}

export function isEditable(element: Element | null): boolean {
  if (element === null) return false;
  if (element instanceof HTMLTextAreaElement || element instanceof HTMLSelectElement) return true;
  if (element instanceof HTMLInputElement) {
    return !['button', 'checkbox', 'radio', 'submit', 'reset', 'range', 'color', 'file', 'image'].includes(element.type);
  }
  // === true: some DOMs (jsdom) leave isContentEditable undefined.
  return element instanceof HTMLElement && element.isContentEditable === true;
}

/** The sample stored for one answer: numbers and the hostname only, never page text. */
export function makeSample(
  vector: FeatureVector,
  label: 0 | 1,
  site: string,
  adaptations: InterventionId[],
  now = new Date(),
): LabelledSample {
  return {
    id: crypto.randomUUID(),
    createdAt: now.toISOString(),
    site,
    label,
    featureVersion: FEATURE_VERSION,
    features: [...vector.normalised],
    raw: { ...vector.raw },
    activeAdaptations: adaptations,
  };
}

// ---------------------------------------------------------------------------
// The prompt itself (shadow root, keyboard-operable, non-modal dialog).

const CSS = `
  .prompt {
    position: fixed; right: 16px; bottom: 16px; z-index: 2147483647;
    max-width: 300px; padding: 12px 14px;
    font: 14px/1.4 system-ui, sans-serif; color: #111; background: #fff;
    border: 2px solid #1a5fd0; border-radius: 10px; box-shadow: 0 6px 20px rgb(0 0 0 / 0.25);
  }
  h2 { font-size: 15px; margin: 0 0 4px; }
  p { margin: 0 0 10px; color: #333; font-size: 13px; }
  .actions { display: flex; gap: 8px; flex-wrap: wrap; }
  button { font: inherit; padding: 6px 14px; border-radius: 6px; border: 1px solid #555; background: #f3f3f3; color: #111; cursor: pointer; }
  button.primary { background: #1a5fd0; border-color: #1a5fd0; color: #fff; }
  button.quiet { background: transparent; border-color: transparent; text-decoration: underline; }
  button:focus-visible { outline: 3px solid #1a5fd0; outline-offset: 2px; }
  @media (prefers-color-scheme: dark) {
    .prompt { background: #1e1e1e; color: #eee; border-color: #7fb0ff; }
    p { color: #ccc; }
    button { background: #333; color: #eee; border-color: #999; }
    button.primary { background: #7fb0ff; border-color: #7fb0ff; color: #111; }
    button.quiet { background: transparent; color: #eee; }
  }
`;

let intervalSec = 60;
let activeSec = 0;
let clockTimer: number | undefined;
let hideTimer: number | undefined;
let previousFocus: Element | null = null;

function isShowing(): boolean {
  return getShadowHost(KEY) !== null;
}

function close(): void {
  window.clearTimeout(hideTimer);
  removeShadowHost(KEY);
  activeSec = 0;
  // Give focus back to where the reader was, if it is still on the page.
  if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus({ preventScroll: true });
  previousFocus = null;
}

function answer(vector: FeatureVector, label: 0 | 1): void {
  close();
  addLabel(makeSample(vector, label, location.hostname, activeIds())).catch((error: unknown) =>
    reportError('could not save the answer', error),
  );
}

function button(text: string, className: string, onClick: () => void): HTMLButtonElement {
  const element = document.createElement('button');
  element.type = 'button';
  element.className = className;
  element.textContent = text;
  element.addEventListener('click', onClick);
  return element;
}

function show(vector: FeatureVector): void {
  const root = ensureShadowRoot(KEY);
  const style = document.createElement('style');
  style.textContent = CSS;

  const dialog = document.createElement('div');
  dialog.className = 'prompt';
  // Non-modal: the page stays usable; the reader can ignore the question.
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'false');
  dialog.setAttribute('aria-labelledby', 'q');
  dialog.setAttribute('aria-describedby', 'why');

  const heading = document.createElement('h2');
  heading.id = 'q';
  heading.textContent = 'Is this section hard to read?';
  const why = document.createElement('p');
  why.id = 'why';
  why.textContent = 'AdaptLens labelling mode. Your answer is saved on this device with reading measurements (no page text).';

  const yes = button('Yes', 'primary', () => answer(vector, 1));
  const no = button('No', '', () => answer(vector, 0));
  const later = button('Not now', 'quiet', close);
  const actions = document.createElement('div');
  actions.className = 'actions';
  actions.append(yes, no, later);

  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      close();
    }
  });
  dialog.append(heading, why, actions);
  root.append(style, dialog);

  // Only called when the reader is not typing, so taking focus interrupts nothing
  // and makes the question reachable by keyboard and announced by screen readers.
  previousFocus = document.activeElement;
  yes.focus({ preventScroll: true });
  hideTimer = window.setTimeout(close, AUTO_HIDE_MS);
}

function tick(): void {
  const input: ClockInput = {
    visible: document.visibilityState === 'visible',
    msSinceInput: msSinceInput(),
    editing: isEditable(document.activeElement),
    showing: isShowing(),
  };
  activeSec = tickActiveSeconds(activeSec, input);
  if (!shouldAsk(activeSec, intervalSec, input)) return;
  const vector = computeVectorNow();
  // Nothing to read on screen (e.g. a video or a form): ask later instead.
  if (vector.visibleWords === 0) return;
  show(vector);
}

export function startLabelling(everySec: number): void {
  intervalSec = Math.max(1, everySec);
  if (clockTimer !== undefined) return;
  activeSec = 0;
  clockTimer = window.setInterval(tick, 1000);
}

export function stopLabelling(): void {
  window.clearInterval(clockTimer);
  clockTimer = undefined;
  if (isShowing()) close();
}
