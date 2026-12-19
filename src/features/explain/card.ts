// The Explain card (feature B): a small dialog next to the selected text.
//
//   Layer 1, instant: a short WordNet definition for a word or short phrase.
//   Layer 2, "Explain more": Gemini Nano explains the selection, using its
//   paragraph as context, at the depth the reader prefers (Simple / Normal /
//   Detailed). The answer streams in; the first words must come within 8 s and
//   the whole answer within 30 s. Closing the card cancels it.
//
// Loaded with a dynamic import() the first time Explain is used (index.ts).
// Lives in a shadow root like every AdaptLens surface; page text is only ever
// set with textContent, never parsed as HTML.
import type { ExplainDepth, SiteCategory } from '../../shared/types';
import { EXPLAIN_DEPTHS } from '../../shared/types';
import type { StruggleBucket } from '../../intelligence/user-model';
import { chooseDepth, DEPTH_NAMES, recordDepth } from '../../intelligence/explain-depth';
import { getUserModel, updateUserModel } from '../../shared/storage';
import { sendToBackground } from '../../shared/messages';
import { TIMEOUTS, withTimeout } from '../../shared/async';
import type { AiStatus } from '../../shared/on-device-ai';
import { ensureShadowRoot, getShadowHost, removeShadowHost } from '../../content/interventions/dom';
import { registerFonts } from '../../content/interventions/fonts';
import { TOKENS_CSS } from '../../content/ui/ui-kit';
import { onSafeClick, reportError } from '../../content/guard';
import { flagOn } from '../../shared/flags';
import { readElement, readRange, speechAvailable } from '../read-aloud';
import { EXPLAIN_PORT, type ExplainReply, type ExplainRequest } from './protocol';
import { POS_NAMES, type Definition } from './dictionary';
import { hideToolbar } from '../annotations/toolbar';
import { saveExplanationAsNote } from '../annotations';
import { clean, looksEnglish, MAX_SELECTION, plainAnswer, SHORT_PHRASE_WORDS, wordCount } from './text';

const KEY = 'explain-card';
const WIDTH = 380;
/** The hard-parts rail and the scroll bar sit at the right edge: keep clear of them. */
const RIGHT_GAP = 24;

export interface ExplainContext {
  situation: { category: SiteCategory; bucket: StruggleBucket };
}

const CSS = TOKENS_CSS + `
  .card {
    position: fixed; z-index: 2147483647; width: min(${WIDTH}px, calc(100vw - 16px));
    max-height: calc(100vh - 16px); overflow: auto; overscroll-behavior: contain;
    background: var(--surface); border: 1px solid var(--rule); border-radius: 8px; box-shadow: var(--shadow);
  }
  .card:focus { outline: none; }
  .card:focus-visible { outline: 3px solid var(--lens); outline-offset: 2px; }
  section { padding: 12px 16px; }
  section + section { border-top: 1px solid var(--rule); }
  header { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 8px 8px 16px; }
  h2 { margin: 0; font-size: 15px; display: flex; align-items: center; gap: 8px; }
  h2::before { content: ''; width: 10px; height: 10px; border: 2.5px solid var(--lens); border-radius: 50%; }
  button { min-height: 32px; padding: 4px 12px; border-radius: 6px; font-size: 14px; }
  button:disabled { opacity: 0.55; cursor: default; }
  button:active:not(:disabled) { transform: translateY(1px); }
  .quiet { background: transparent; color: var(--muted); text-decoration: none; }
  .quiet:hover { background: var(--lens-soft); color: var(--ink); }
  /* The text being explained: the card's subject, so in ink on a light tint (grey read as a placeholder). */
  .quote { margin: 0; color: var(--ink); font-size: 14px; background: var(--lens-soft); padding: 6px 10px; border-radius: 6px;
    display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
  .term { margin: 0 0 4px; font-weight: 700; font-size: 16px; }
  .pos { font-weight: 400; color: var(--muted); font-size: 13px; margin-left: 6px; }
  ol { margin: 0; padding-left: 20px; }
  ol.single { list-style: none; padding-left: 0; }
  li + li { margin-top: 4px; }
  .source, .label, .note { margin: 6px 0 0; font-size: 12px; color: var(--muted); }
  .depth { border: 0; margin: 0 0 10px; padding: 0; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .depth legend { float: left; font-size: 13px; color: var(--muted); margin-right: 4px; }
  .seg { display: inline-flex; }
  .seg label { position: relative; }
  .seg input { position: absolute; opacity: 0; inset: 0; margin: 0; cursor: pointer; }
  .seg span { display: block; padding: 7px 12px; font-size: 13px; min-height: 36px; line-height: 20px; border: 1px solid var(--rule); }
  .seg label:first-child span { border-radius: 6px 0 0 6px; }
  .seg label:last-child span { border-radius: 0 6px 6px 0; }
  .seg label + label span { border-left: 0; }
  .seg input:checked + span { background: var(--lens); color: var(--lens-on); font-weight: 700; }
  .seg input:not(:checked):hover + span { background: var(--lens-soft); }
  .seg input:focus-visible + span { outline: 3px solid var(--lens); outline-offset: -3px; }
  .seg input:disabled + span { opacity: 0.55; }
  .answer { margin: 0; white-space: pre-wrap; }
  .answer:empty { display: none; }
  .stage { display: flex; align-items: center; gap: 8px; margin: 8px 0 0; color: var(--muted); font-size: 13px; }
  .ring { width: 20px; height: 20px; flex: none; fill: none; stroke: var(--lens); stroke-width: 2.4; stroke-linecap: round; }
  .ring .track { stroke: var(--lens-soft); }
  .looking { margin: 0; color: var(--muted); font-size: 13px; }
  button[aria-disabled="true"] { opacity: 0.55; cursor: not-allowed; }
  .row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; margin-top: 10px; }
  .row:empty { display: none; }
  .why { margin: 0; color: var(--muted); font-size: 13px; }
  .turn { margin-top: 12px; }
  .q { margin: 0 0 4px; font-weight: 700; font-size: 13px; }
  .follow { margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--rule); }
  .follow label { display: block; font-size: 13px; color: var(--muted); margin-bottom: 4px; }
  .follow .line { display: flex; gap: 8px; }
  .follow input { flex: 1; min-width: 0; min-height: 32px; font: inherit; font-size: 14px; color: var(--ink); background: var(--surface);
    border: 1px solid var(--rule); border-radius: 6px; padding: 4px 8px; }
  .follow input::placeholder { color: var(--muted); }
  .follow input:focus-visible { outline: 3px solid var(--lens); outline-offset: 1px; }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
  [hidden] { display: none !important; }
  @media (prefers-reduced-motion: no-preference) {
    .card { animation: in 160ms ease-out; }
    @keyframes in { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: none; } }
    /* The AdaptLens lens ring draws itself round, then clears, while it works. */
    .ring .draw { stroke-dasharray: 44; animation: draw 1.6s ease-in-out infinite; }
    @keyframes draw { from { stroke-dashoffset: 44; } 55% { stroke-dashoffset: 0; } to { stroke-dashoffset: -44; } }
  }
  @media (prefers-reduced-motion: reduce) {
    /* No moving loader: the stage text alone says what is happening. */
    .ring { display: none; }
    button { transition: background-color 150ms ease-out; }
  }
`;

/** Why "Explain more" cannot run, in plain words. */
export function unavailableText(status: AiStatus): string {
  switch (status.kind) {
    case 'downloadable':
    case 'downloading':
      return "Explain more needs Chrome's on-device model, which isn't downloaded yet. You can start the download in the AdaptLens dashboard, under On-device AI.";
    case 'unavailable':
      return "Explain more needs Chrome's on-device model (Gemini Nano), which can't run on this computer.";
    case 'no-api':
      return 'Explain more needs Chrome 138 or later with its built-in AI.';
    case 'error':
      return "Explain more isn't available right now: Chrome didn't say whether its on-device model can run.";
    case 'available':
      return '';
  }
}

interface CardState {
  range: Range;
  selection: string;
  context: string;
  situation: ExplainContext['situation'];
  depth: ExplainDepth;
  /** The depth of the last answer the reader saw in full, for learning. */
  answered: ExplainDepth | null;
  port: chrome.runtime.Port | null;
  timers: number[];
  previousFocus: Element | null;
  aiReady: boolean;
  listeners: AbortController;
  /** The explanation, and follow-up questions with their answers (kept only in the card). */
  mainAnswer: string;
  turns: { question: string; answer: string }[];
}

let state: CardState | null = null;

// --- page text ----------------------------------------------------------------

const BLOCKS = 'p, li, blockquote, dd, dt, td, th, figcaption, h1, h2, h3, h4, h5, h6';

/** The paragraph around the selection, as context for the model. */
function contextOf(range: Range): string {
  const start = range.startContainer;
  const element = start instanceof Element ? start : start.parentElement;
  const block = element?.closest(BLOCKS) ?? element;
  return clean(block?.textContent ?? '');
}

function languageOf(range: Range): string {
  const start = range.startContainer;
  const element = start instanceof Element ? start : start.parentElement;
  return element?.closest('[lang]')?.getAttribute('lang') ?? document.documentElement.lang ?? '';
}

// --- building the card -----------------------------------------------------------

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> & { testid?: string } = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const { testid, ...rest } = props;
  const element = Object.assign(document.createElement(tag), rest);
  if (testid) element.dataset.testid = testid;
  element.append(...children);
  return element;
}

function button(text: string, className: string, testid: string, onClick: () => void): HTMLButtonElement {
  const element = el('button', { type: 'button', className, textContent: text, testid });
  // A failing handler is logged and closes the card (guard.ts), never leaves it half-working.
  onSafeClick(element, text, onClick, closeCard);
  return element;
}

function root(): ShadowRoot | null {
  return getShadowHost(KEY)?.shadowRoot ?? null;
}

function part<T extends HTMLElement = HTMLElement>(testid: string): T | null {
  return (root()?.querySelector(`[data-testid="${testid}"]`) as T | null) ?? null;
}

/** Places the card under the selection if there is room, otherwise above it; always inside the window. */
function place(card: HTMLElement, range: Range): void {
  const rect = range.getBoundingClientRect();
  const width = Math.min(WIDTH, window.innerWidth - 16);
  const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - RIGHT_GAP));
  card.style.left = `${Math.round(left)}px`;
  const below = window.innerHeight - rect.bottom;
  const height = card.offsetHeight || 220;
  if (below >= Math.min(height, 240) + 16 || below >= rect.top) {
    card.style.top = `${Math.round(Math.min(Math.max(8, rect.bottom + 8), window.innerHeight - 48))}px`;
    card.style.bottom = '';
    card.style.maxHeight = `${Math.max(160, window.innerHeight - Math.max(8, rect.bottom + 8) - 8)}px`;
  } else {
    card.style.top = '';
    card.style.bottom = `${Math.round(Math.max(8, window.innerHeight - rect.top + 8))}px`;
    card.style.maxHeight = `${Math.max(160, rect.top - 16)}px`;
  }
}

/**
 * Opens the card for a selection. The shell with a skeleton shows at once;
 * the definition, the depth and the model's status fill in as they arrive.
 */
export function openCard(range: Range, context: ExplainContext): void {
  closeCard();
  registerFonts();
  const selection = clean(range.toString());
  const short = wordCount(selection) <= SHORT_PHRASE_WORDS && selection.length <= 60;
  const english = looksEnglish(selection, languageOf(range));
  state = {
    range: range.cloneRange(),
    selection,
    context: contextOf(range),
    situation: context.situation,
    depth: 'normal',
    answered: null,
    port: null,
    timers: [],
    previousFocus: document.activeElement,
    aiReady: false,
    listeners: new AbortController(),
    mainAnswer: '',
    turns: [],
  };

  const shadow = ensureShadowRoot(KEY);
  const style = el('style', { textContent: CSS });
  const card = el('div', { className: 'card al', tabIndex: -1, testid: 'explain-card' });
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-labelledby', 'explain-title');
  card.setAttribute('aria-describedby', 'explain-quote');

  const header = el('header', {}, el('h2', { id: 'explain-title', textContent: 'Explain' }), button('Close', 'quiet', 'explain-close', () => closeCard(true)));
  // The selection is quoted for phrases and passages; a single word is shown by its definition instead.
  const quote = el('p', { className: short && english ? 'sr' : 'quote', id: 'explain-quote', textContent: selection.length > MAX_SELECTION ? `${selection.slice(0, 160)}…` : selection, testid: 'explain-quote' });
  const top = el('section', {}, quote);
  if (selection.length > MAX_SELECTION) top.append(el('p', { className: 'note', textContent: 'Long selection: only the first part is explained.' }));
  card.append(header);
  if (short && english) header.append(quote);
  else card.append(top);

  if (short && english) {
    card.append(el('section', { testid: 'explain-definition' }, el('p', { className: 'looking', textContent: 'Looking up the word…' })));
  }
  const status = el('p', { className: 'sr', testid: 'explain-status' });
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');

  if (!english) {
    card.append(languageSection());
  } else {
    card.append(aiSection(!short));
  }
  card.append(status);
  shadow.append(style, card);
  hideToolbar();
  place(card, range);
  card.focus({ preventScroll: true });
  performance.measure('adaptlens:explain-shell', 'adaptlens:explain-open');

  // Follow the selection when the page scrolls; a click elsewhere on the page closes the card.
  const { signal } = state.listeners;
  let frame = 0;
  const follow = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => state && place(card, state.range));
  };
  window.addEventListener('scroll', follow, { passive: true, capture: true, signal });
  window.addEventListener('resize', follow, { passive: true, signal });
  // Esc closes the card first, wherever focus is (it is the topmost AdaptLens
  // surface), before reader view or read aloud see the key.
  window.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopImmediatePropagation();
      closeCard(true);
    },
    { capture: true, signal },
  );
  document.addEventListener(
    'pointerdown',
    (event) => {
      if (!(event.target instanceof Element) || !event.target.closest('adaptlens-ui')) closeCard();
    },
    { capture: true, signal },
  );

  if (short && english) void showDefinition(selection);
  if (english) void prepareAi(!short);
}

const SVG = 'http://www.w3.org/2000/svg';

/**
 * The loader: the AdaptLens mark (a lens with two lines of text in it) whose
 * ring draws itself while Gemini Nano works. Decorative; the stage text next
 * to it says what is happening, and is all that shows under reduced motion.
 */
function ringMark(): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'ring');
  svg.setAttribute('aria-hidden', 'true');
  const shape = (tag: string, attributes: Record<string, string>) => {
    const node = document.createElementNS(SVG, tag);
    for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
    svg.append(node);
  };
  shape('circle', { class: 'track', cx: '10', cy: '10', r: '7' });
  // r = 7 → circumference ≈ 44, the dash length in the CSS. Starts at the top.
  shape('circle', { class: 'draw', cx: '10', cy: '10', r: '7', transform: 'rotate(-90 10 10)' });
  shape('path', { d: 'M15.2 15.2 L20.5 20.5' });
  shape('path', { d: 'M7.5 8.6 H12.5 M7.5 11.4 H12.5' });
  return svg;
}

/** Stage lines, in order. "Loading" only on a cold start. */
const STAGE = {
  loading: 'Loading on-device model…',
  reading: 'Reading the paragraph…',
  question: 'Reading your question…',
  writing: 'Writing…',
};

/** Not English: say so plainly, and still offer Read aloud. */
function languageSection(): HTMLElement {
  const section = el('section', { testid: 'explain-language' }, el('p', { className: 'why', textContent: 'Explain more works in English on this device.' }));
  if (speechAvailable() && flagOn('read-aloud')) {
    section.append(el('div', { className: 'row' }, button('Read aloud', '', 'explain-read-selection', () => state && void readRange(state.range))));
  }
  return section;
}

/** The depth choice, "Explain more" and the answer area. */
function aiSection(autoStart: boolean): HTMLElement {
  const fieldset = el('fieldset', { className: 'depth', testid: 'explain-depth' }, el('legend', { textContent: 'Depth' }));
  const seg = el('div', { className: 'seg' });
  for (const depth of EXPLAIN_DEPTHS) {
    const input = el('input', { type: 'radio', name: 'depth', value: depth, checked: depth === 'normal', disabled: true });
    input.dataset.testid = `explain-depth-${depth}`;
    input.addEventListener('change', () => input.checked && switchDepth(depth));
    seg.append(el('label', {}, input, el('span', { textContent: DEPTH_NAMES[depth] })));
  }
  fieldset.append(seg);
  const more = button('Explain more', 'primary', 'explain-more', () => void ask());
  more.disabled = true;
  more.hidden = autoStart;
  const why = el('p', { className: 'why', testid: 'explain-unavailable', hidden: true });
  const answer = el('p', { className: 'answer', testid: 'explain-answer' });
  answer.setAttribute('aria-busy', 'false');
  const waiting = el(
    'div',
    { className: 'stage', testid: 'explain-waiting', hidden: !autoStart },
    ringMark(),
    el('span', { textContent: STAGE.reading, testid: 'explain-stage' }),
  );
  const label = el('p', { className: 'label', textContent: 'AI-generated, may be wrong.', testid: 'explain-ai-label', hidden: true });
  const after = el('div', { className: 'row', testid: 'explain-after' });
  const thread = el('div', { className: 'thread', testid: 'explain-thread' });
  return el('section', { testid: 'explain-ai' }, fieldset, more, why, answer, thread, waiting, label, after, followUpForm());
}

/** The extra: one line to ask about the same text. Enter or "Ask" sends it. */
function followUpForm(): HTMLElement {
  const form = el('form', { className: 'follow', testid: 'explain-followup', hidden: true });
  const input = el('input', { type: 'text', id: 'explain-question', maxLength: 300, autocomplete: 'off', placeholder: 'For example: why does that matter here?' });
  input.dataset.testid = 'explain-question';
  const label = el('label', { htmlFor: 'explain-question', textContent: 'Ask a follow-up question' });
  const send = el('button', { type: 'submit', textContent: 'Ask', testid: 'explain-ask' });
  form.append(label, el('div', { className: 'line' }, input, send));
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const question = clean(input.value);
    if (question === '') {
      input.focus();
      return;
    }
    input.value = '';
    void ask(question).catch((error: unknown) => reportError('follow-up question failed', error));
  });
  return form;
}

// --- layer 1: definition ------------------------------------------------------------

async function showDefinition(selection: string): Promise<void> {
  const section = part('explain-definition');
  let definition: Definition | null = null;
  try {
    definition = (await withTimeout(sendToBackground({ type: 'DEFINE_WORD', text: selection.slice(0, 200) }), TIMEOUTS.tabReplyMs, 'Looking up the word')).definition;
  } catch (error) {
    reportError('dictionary lookup failed', error);
  }
  if (section === null || state === null || !section.isConnected) return;
  performance.measure('adaptlens:explain-definition', 'adaptlens:explain-open');
  section.replaceChildren();
  if (definition === null) {
    section.append(el('p', { className: 'why', textContent: `No short definition for "${selection}" in the word list.` }));
    return;
  }
  const term = el('p', { className: 'term', textContent: definition.word });
  const pos = definition.senses[0]?.[0];
  if (pos) term.append(el('span', { className: 'pos', textContent: POS_NAMES[pos] ?? pos }));
  const list = el('ol', { className: definition.senses.length === 1 ? 'single' : '' });
  for (const [sensePos, gloss] of definition.senses) {
    const item = el('li', { textContent: gloss });
    if (sensePos !== pos) item.prepend(el('span', { className: 'pos', textContent: `(${POS_NAMES[sensePos] ?? sensePos}) ` }));
    list.append(item);
  }
  section.append(term, list, el('p', { className: 'source', textContent: 'Definition from WordNet 3.1.' }));
  place(part('explain-card')!, state.range);
}

// --- layer 2: Gemini Nano ---------------------------------------------------------------

/** Checks the model and the reader's preferred depth; starts the answer straight away for longer selections. */
async function prepareAi(autoStart: boolean): Promise<void> {
  const current = state;
  if (current === null) return;
  const [status, model] = await Promise.all([
    withTimeout(sendToBackground({ type: 'AI_STATUS' }), TIMEOUTS.tabReplyMs, 'Checking on-device AI')
      .then((reply) => reply.status)
      .catch((error: unknown): AiStatus => ({ kind: 'error', message: String(error) })),
    getUserModel().catch(() => null),
  ]);
  if (state !== current) return;
  if (model) {
    const choice = chooseDepth(model, current.situation.category, current.situation.bucket);
    setDepth(choice.depth);
  }
  if (status.kind !== 'available') {
    part('explain-waiting')?.setAttribute('hidden', '');
    const why = part('explain-unavailable');
    if (why) {
      why.textContent = unavailableText(status);
      why.hidden = false;
    }
    part('explain-depth')?.setAttribute('hidden', '');
    part('explain-more')?.setAttribute('hidden', '');
    return;
  }
  current.aiReady = true;
  for (const input of root()?.querySelectorAll<HTMLInputElement>('input[name="depth"]') ?? []) input.disabled = false;
  const more = part<HTMLButtonElement>('explain-more');
  if (more) more.disabled = false;
  if (autoStart) void ask();
}

function setDepth(depth: ExplainDepth): void {
  if (state === null) return;
  state.depth = depth;
  for (const input of root()?.querySelectorAll<HTMLInputElement>('input[name="depth"]') ?? []) input.checked = input.value === depth;
}

/**
 * The reader picked another depth. If they had an answer at the old depth,
 * that counts as "undone" for it (they wanted something else); the new answer
 * is asked for straight away.
 */
function switchDepth(depth: ExplainDepth): void {
  if (state === null || depth === state.depth) return;
  const previous = state.answered;
  if (previous !== null && previous !== depth) learn(previous, 'undone');
  state.answered = null;
  setDepth(depth);
  if (state.aiReady) void ask();
}

function learn(depth: ExplainDepth, outcome: 'kept' | 'undone'): void {
  if (state === null) return;
  const { category } = state.situation;
  updateUserModel((model) => recordDepth(model, category, depth, outcome)).catch((error: unknown) =>
    reportError('could not save the explain depth', error),
  );
}

function clearTimers(): void {
  for (const timer of state?.timers ?? []) window.clearTimeout(timer);
  if (state) state.timers = [];
}

/** Stops the answer being written (closing, a new depth, a timeout). */
function cancelAnswer(): void {
  clearTimers();
  state?.port?.disconnect();
  if (state) state.port = null;
}

/**
 * Asks Gemini Nano and streams the answer into the card: the explanation, or,
 * with `question`, a follow-up about the same text (the extra). Follow-ups are
 * kept only in the card and are gone when it closes.
 */
async function ask(question?: string): Promise<void> {
  const current = state;
  if (current === null || !current.aiReady) return;
  cancelAnswer();
  const waiting = part('explain-waiting');
  const label = part('explain-ai-label');
  const after = part('explain-after');
  const more = part<HTMLButtonElement>('explain-more');
  const status = part('explain-status');
  const thread = part('explain-thread');
  const followUp = part('explain-followup');
  const main = part('explain-answer');
  if (!main || !waiting || !label || !after || !more || !status || !thread || !followUp) return;

  let answer = main;
  if (question === undefined) {
    // A new explanation (first time, a new depth, or Try again) starts the conversation over.
    current.turns = [];
    thread.replaceChildren();
    main.textContent = '';
  } else {
    const turn = el('div', { className: 'turn' }, el('p', { className: 'q', textContent: question }));
    answer = el('p', { className: 'answer', testid: 'explain-followup-answer' });
    turn.append(answer);
    thread.append(turn);
  }
  answer.setAttribute('aria-busy', 'true');
  label.hidden = true;
  followUp.hidden = true;
  after.replaceChildren();
  waiting.hidden = false;
  // The button is about to hide: keep keyboard focus in the card, not lost on the page.
  if (root()?.activeElement === more || followUp.contains(root()?.activeElement ?? null)) part('explain-card')?.focus({ preventScroll: true });
  more.hidden = true;
  const stage = part('explain-stage');
  const setStage = (text: string) => {
    if (stage) stage.textContent = text;
  };
  setStage(question === undefined ? STAGE.reading : STAGE.question);
  status.textContent = question === undefined ? `Explaining (${DEPTH_NAMES[current.depth]})…` : 'Answering your question…';

  const request: ExplainRequest = { type: 'explain', selection: current.selection, context: current.context, depth: current.depth };
  if (question !== undefined) {
    request.question = question;
    // The explanation first (no question), then earlier follow-ups.
    request.history = [{ question: '', answer: current.mainAnswer }, ...current.turns];
  }
  const port = chrome.runtime.connect({ name: EXPLAIN_PORT });
  current.port = port;
  const askedAt = performance.now();
  performance.mark('adaptlens:explain-ask');
  let text = '';
  let gotFirst = false;

  const fail = (message: string) => {
    cancelAnswer();
    if (state !== current) return;
    waiting.hidden = true;
    answer.setAttribute('aria-busy', 'false');
    const why = el('p', { className: 'why', textContent: message, testid: 'explain-error' });
    after.replaceChildren(why, button('Try again', '', 'explain-retry', () => void ask(question)));
    if (question !== undefined) answer.closest('.turn')?.remove();
    if (text !== '' && question === undefined) label.hidden = false;
    status.textContent = message;
  };

  // 8 s to the first word, counted from when the model is ready (a cold load is
  // reported separately and shown as "Loading…"); 30 s for everything.
  let firstWordTimer = 0;
  const startFirstWordTimer = () => {
    window.clearTimeout(firstWordTimer);
    firstWordTimer = window.setTimeout(() => !gotFirst && fail("Gemini Nano didn't start answering within 8 seconds."), TIMEOUTS.aiFirstTokenMs);
    current.timers.push(firstWordTimer);
  };
  startFirstWordTimer();
  current.timers.push(window.setTimeout(() => fail('Stopped after 30 seconds. The answer may be incomplete.'), TIMEOUTS.aiTotalMs));

  port.onMessage.addListener((reply: ExplainReply) => {
    if (state !== current || current.port !== port) return;
    if (reply.type === 'loading') {
      window.clearTimeout(firstWordTimer);
      setStage(STAGE.loading);
      status.textContent = 'Loading the on-device model. The first time after a while takes up to 10 seconds.';
    } else if (reply.type === 'ready') {
      setStage(question === undefined ? STAGE.reading : STAGE.question);
      performance.measure('adaptlens:explain-model-load', { start: askedAt });
      startFirstWordTimer();
    } else if (reply.type === 'chunk') {
      if (!gotFirst) {
        gotFirst = true;
        // The answer streams in above; the ring keeps going below it until it is done.
        setStage(STAGE.writing);
        performance.measure('adaptlens:explain-first-word', { start: askedAt });
      }
      text += reply.text;
      answer.textContent = plainAnswer(text);
    } else if (reply.type === 'done') {
      waiting.hidden = true;
      clearTimers();
      current.port = null;
      port.disconnect();
      performance.measure('adaptlens:explain-total', { start: askedAt });
      answer.setAttribute('aria-busy', 'false');
      const final = clean(text) === '' ? 'Gemini Nano gave an empty answer.' : plainAnswer(text).trim();
      answer.textContent = final;
      if (question === undefined) current.mainAnswer = final;
      else current.turns.push({ question, answer: final });
      finished(question === undefined);
    } else {
      fail(reply.reason === 'unavailable' ? unavailableText({ kind: reply.message as 'unavailable' }) || 'Explain more is not available right now.' : "Explain more didn't work this time.");
    }
  });
  port.onDisconnect.addListener(() => {
    if (state === current && current.port === port) fail("Explain more didn't work this time.");
  });
  port.postMessage(request);
}

/** Everything the model said in this card, for Copy, Read aloud and Save as note. */
function conversationText(): string {
  if (state === null) return '';
  return [state.mainAnswer, ...state.turns.flatMap((turn) => [`Q: ${turn.question}`, turn.answer])].filter(Boolean).join('\n\n');
}

/** An answer is complete: label it, offer Read aloud, Copy, Save as note and a follow-up question. */
function finished(isExplanation: boolean): void {
  if (state === null) return;
  if (isExplanation) state.answered = state.depth;
  const label = part('explain-ai-label')!;
  const after = part('explain-after')!;
  label.hidden = false;
  const buttons: HTMLButtonElement[] = [];
  if (speechAvailable() && flagOn('read-aloud')) {
    buttons.push(button('Read aloud', '', 'explain-read', () => {
      const answers = root()?.querySelector('[data-testid="explain-ai"]');
      const last = [...(answers?.querySelectorAll<HTMLElement>('.answer') ?? [])].filter((p) => p.textContent).at(-1);
      if (last) void readElement(last);
    }));
  }
  buttons.push(button('Copy', '', 'explain-copy', () => void copy(conversationText())));
  let noteReason: HTMLElement | null = null;
  if (flagOn('highlights')) {
    const save = button('Save as note', '', 'explain-save-note', saveNote);
    if (inReaderView(state.range)) {
      // Reader view shows a copy of the text, so a note could not be pinned to
      // the page. Say so instead of a button that does nothing. aria-disabled
      // keeps it focusable, so keyboard and screen-reader users hear why.
      save.setAttribute('aria-disabled', 'true');
      save.setAttribute('aria-describedby', 'explain-note-reason');
      noteReason = el('p', { className: 'why', textContent: 'Notes can only be saved on the page itself.', testid: 'explain-note-reason' });
      noteReason.id = 'explain-note-reason';
    }
    buttons.push(save);
  }
  after.replaceChildren(...buttons);
  if (noteReason) after.append(noteReason);
  const followUp = part('explain-followup');
  if (followUp && state.turns.length < MAX_FOLLOW_UPS) followUp.hidden = false;
  const status = part('explain-status');
  if (status) status.textContent = isExplanation ? 'Explanation ready.' : 'Answer ready.';
}

/** Follow-ups per card: enough for a short exchange, and keeps the prompt small. */
const MAX_FOLLOW_UPS = 5;

/** True when the explained text is inside AdaptLens's own UI (reader view), not the page. */
function inReaderView(range: Range): boolean {
  return range.startContainer.getRootNode() instanceof ShadowRoot;
}

function saveNote(): void {
  if (state === null || inReaderView(state.range)) return;
  const status = part('explain-status');
  const saveButton = part<HTMLButtonElement>('explain-save-note');
  const saved = saveExplanationAsNote(state.range, `Explained by Gemini Nano (AI-generated, may be wrong):\n${conversationText()}`);
  if (saveButton) {
    saveButton.textContent = saved ? 'Saved as note' : "Couldn't save here";
    saveButton.disabled = true;
  }
  if (status) status.textContent = saved ? 'Saved as a note on the selected text. It is in the dashboard under Highlights and notes.' : "Couldn't save a note on this text.";
}

async function copy(text: string): Promise<void> {
  const status = part('explain-status');
  const copyButton = part<HTMLButtonElement>('explain-copy');
  try {
    await navigator.clipboard.writeText(text);
    if (copyButton) copyButton.textContent = 'Copied';
    if (status) status.textContent = 'Copied the explanation.';
  } catch {
    if (status) status.textContent = "Couldn't copy here. Select the text and press Ctrl+C.";
    if (copyButton) copyButton.textContent = "Couldn't copy";
  }
}

// --- closing ------------------------------------------------------------------------

/**
 * Closes the card and cancels any answer. An answer read in full at the
 * depth shown counts as "kept" for that depth. With `refocus` (Esc, Close),
 * focus goes back to where it was and the selection is restored, so a
 * keyboard reader carries on from the same place.
 */
export function closeCard(refocus = false): void {
  const current = state;
  if (current === null) {
    removeShadowHost(KEY);
    return;
  }
  cancelAnswer();
  current.listeners.abort();
  if (current.answered !== null) learn(current.answered, 'kept');
  state = null;
  removeShadowHost(KEY);
  if (!refocus) return;
  const previous = current.previousFocus;
  if (previous instanceof HTMLElement && previous.isConnected && previous !== document.body) previous.focus();
  try {
    const root = current.range.startContainer.getRootNode() as Document | (ShadowRoot & { getSelection?: () => Selection | null });
    const selection = 'getSelection' in root && typeof root.getSelection === 'function' ? root.getSelection() : document.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(current.range);
  } catch {
    // The text is gone (the page changed): nothing to select again.
  }
}

export function isCardOpen(): boolean {
  return state !== null && getShadowHost(KEY) !== null;
}
