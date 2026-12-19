// Study sessions (feature E), in the page.
//
// - A session holds a short to-do list. "Start studying" (popup or command box)
//   opens the list as a card bottom-right. Each task is one line, optionally
//   with a time ("Read chapter 3, 25 min").
// - Start a task: focus mode comes on with its timed session, so the existing
//   countdown card shows "Task: Read chapter 3" with Done and Stop. Done checks
//   the task off and offers the next one; Stop ends the timer and keeps the task.
// - The focus coach runs in the tab where the task was started, while its timer
//   runs: once a second it turns signals AdaptLens already measures into a
//   drift score (intelligence/drift.ts). When the reader has drifted, the
//   initiative controller (decideNudge) decides whether a nudge is worth it:
//   "Lost the thread? You were on 'Read chapter 3'." "Back to it" counts as
//   kept, "Not now" as undone, and the coach learns from both.
// - Long pages remember the reading position (M8 text-quote anchor, under a
//   hash of the address); "Continue where you left off" is offered when the page
//   is opened again near the top, with or without a session.
//
// Everything stays in this tab's memory or in chrome.storage.local.
import { decideNudge } from '../../intelligence/controller';
import { driftReason, driftScore, INITIAL_DRIFT, nudgeWelcome, updateDrift, type DriftSignals, type DriftState } from '../../intelligence/drift';
import { flagOn } from '../../shared/flags';
import { getAdaptations, getStudy, MAX_TASKS, MAX_TASK_LENGTH, onStudyChanged, rememberPosition, setAdaptation, updateStudy } from '../../shared/storage';
import { DEFAULT_OPTIONS } from '../../shared/defaults';
import type { ReadingPosition, StudyMemory, StudySession, StudyTask } from '../../shared/types';
import { focusMode, setSessionTask } from '../../content/interventions/focus-mode';
import { ensureStyle, getShadowHost, removeStyle } from '../../content/interventions/dom';
import { currentInteraction, msSinceInput, readingBlocks, visibleParagraphElements } from '../../content/sensing/interaction';
import { isEditable } from '../../content/ui/label-prompt';
import { isSuggestionShown } from '../../content/ui/suggestion-chip';
import { isToastShown } from '../../content/ui/toast';
import { autoHide, isMounted, makeButton, mount, textElement, unmount } from '../../content/ui/ui-kit';
import { pageMarkColours } from '../../content/ui/theme';
import { guarded, reportError } from '../../content/guard';
import { buildTextIndex, CONTEXT_CHARS, pageKey, rangeFor, type TextIndex } from '../annotations/anchor';
import { nextTask, pageHash, parseTask, taskLabel, taskMinutes } from './notes';

const PANEL = 'study-panel';
const NUDGE = 'study-nudge';
const NEXT = 'study-next';
const RESUME = 'study-resume';
const CARDS = [PANEL, NUDGE, NEXT, RESUME];
const FLASH = 'adaptlens-study-here';
const TICK_MS = 1000;
const SAVE_EVERY_MS = 10_000;
const POSITION_EVERY_MS = 5_000;
const NUDGE_SHOW_MS = 30_000;
const RESUME_SHOW_MS = 20_000;
/** A page is "long" from this many screens of height and reading blocks. */
const LONG_SCREENS = 3;
const LONG_BLOCKS = 8;
/** "Continue where you left off" only from this far down. */
const RESUME_FROM = 0.15;
/** A return counts for this long after the tab comes back into view. */
const RETURN_WINDOW_MS = 5_000;
/** The timer counts as run out (not stopped) within this of its end. */
const TIME_UP_SLACK_MS = 2_000;

export interface StudyHooks {
  /** AdaptLens runs on this page (consented, not paused). */
  running: () => boolean;
}

export interface StudyResult {
  ok: boolean;
  reason?: string;
}

let hooks: StudyHooks | null = null;
let stopListening: (() => void) | null = null;
let positionTimer: number | undefined;
let resumeTimer: number | undefined;
let flashTimer: number | undefined;
/** The latest stored study memory. */
let memory: StudyMemory | null = null;

// The focus coach (only in the session's tab, while a task's timer runs).
let coachTimer: number | undefined;
let coachTask: string | null = null;
let coachStartedAt = 0;
let lastTickAt = 0;
let lastSavedAt = 0;
let sawFocus = false;
let drift: DriftState = INITIAL_DRIFT;
let nudges = 0;
let lastNudgeAt = Number.NEGATIVE_INFINITY;
let lastNudgeRejected = false;
let hiddenSince: number | null = null;
let returnedAt = 0;
let awayMs = 0;
let furthest = -1;
let msSinceProgress = 0;
/** The paragraph the reader was on, last time they were on track: where "Back to it" goes. */
let here: Element | null = null;
let blockIndex = new Map<Element, number>();
let blocksCountedAt = 0;

const thisPage = (): string => pageHash(pageKey(location.href));
const newId = (): string => (typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`);
const isSessionTab = (): boolean => memory?.active?.page === thisPage();
const taskById = (id: string | null): StudyTask | null => memory?.tasks.find((task) => task.id === id) ?? null;

function save(change: (study: StudyMemory) => StudyMemory): Promise<StudyMemory> {
  return updateStudy(change).then((next) => {
    memory = next;
    return next;
  });
}

// ---------------------------------------------------------------------------
// Reading position.

function refreshBlocks(now: number): Element[] {
  if (now - blocksCountedAt > 10_000 || blockIndex.size === 0) {
    blockIndex = new Map(readingBlocks().map((element, index) => [element, index]));
    blocksCountedAt = now;
  }
  return [...blockIndex.keys()];
}

/** The top-most reading paragraph at least half on screen. */
function currentParagraph(): Element | null {
  let best: Element | null = null;
  let bestTop = Number.POSITIVE_INFINITY;
  for (const element of visibleParagraphElements()) {
    const top = element.getBoundingClientRect().top;
    if (top < bestTop) {
      best = element;
      bestTop = top;
    }
  }
  return best;
}

function isLongPage(): boolean {
  return document.documentElement.scrollHeight >= LONG_SCREENS * window.innerHeight && refreshBlocks(Date.now()).length >= LONG_BLOCKS;
}

/** The paragraph's first words as an M8 text quote, and how far down the page it is. */
function describeParagraph(element: Element): Omit<ReadingPosition, 'page' | 'at'> | null {
  const index = buildTextIndex(document.body);
  const first = index.nodes.find((entry) => element.contains(entry.node) && entry.node.data.trim() !== '');
  if (!first) return null;
  const start = first.start + (first.node.data.length - first.node.data.trimStart().length);
  const quote = index.text.slice(start, start + 60);
  if (quote.trim().length < 8) return null;
  const top = element.getBoundingClientRect().top + window.scrollY;
  return {
    quote,
    prefix: index.text.slice(Math.max(0, start - CONTEXT_CHARS), start),
    suffix: index.text.slice(start + quote.length, start + quote.length + CONTEXT_CHARS),
    progress: Math.min(1, Math.max(0, top / Math.max(1, document.documentElement.scrollHeight))),
  };
}

let lastSaved: Element | null = null;

function savePosition(): void {
  if (!hooks?.running() || !flagOn('study') || document.visibilityState !== 'visible') return;
  const paragraph = currentParagraph();
  if (paragraph === null || paragraph === lastSaved || !isLongPage()) return;
  const described = describeParagraph(paragraph);
  if (described === null) return;
  lastSaved = paragraph;
  const position: ReadingPosition = { ...described, page: thisPage(), at: Date.now() };
  save((study) => rememberPosition(study, position)).catch((error: unknown) => reportError('could not save the reading position', error));
}

/**
 * Finds a saved position on the page: the M8 text-quote match, but pages repeat
 * their opening words more often than highlights do, so among the matches whose
 * context fits best the one nearest the saved place on the page wins.
 */
function findPosition(index: TextIndex, saved: ReadingPosition): Range | null {
  const shared = (a: string, b: string, fromEnd: boolean) => {
    let count = 0;
    while (count < a.length && count < b.length && (fromEnd ? a[a.length - 1 - count] === b[b.length - 1 - count] : a[count] === b[count])) count++;
    return count;
  };
  const height = Math.max(1, document.documentElement.scrollHeight);
  const candidates: { range: Range; score: number; distance: number }[] = [];
  for (let at = index.text.indexOf(saved.quote); at !== -1; at = index.text.indexOf(saved.quote, at + 1)) {
    const end = at + saved.quote.length;
    const range = rangeFor(index, at, end);
    if (range === null) continue;
    const score =
      shared(index.text.slice(Math.max(0, at - saved.prefix.length), at), saved.prefix, true) +
      shared(index.text.slice(end, end + saved.suffix.length), saved.suffix, false);
    const distance = Math.abs((range.getBoundingClientRect().top + window.scrollY) / height - saved.progress);
    candidates.push({ range, score, distance });
  }
  // Context within 2 characters of the best counts as a tie; then the nearest wins.
  const top = Math.max(-1, ...candidates.map((item) => item.score));
  const close = candidates.filter((item) => item.score >= top - 2).sort((x, y) => x.distance - y.distance);
  return close[0]?.range ?? null;
}

/** Scrolls a paragraph near the top and tints it for a moment (nothing in the page's DOM changes). */
function takeBackTo(target: Element | Range): void {
  const rect = target.getBoundingClientRect();
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  window.scrollTo({ top: Math.max(0, rect.top + window.scrollY - 80), behavior: reduce ? 'auto' : 'smooth' });
  if (typeof CSS === 'undefined' || !('highlights' in CSS) || typeof Highlight === 'undefined') return;
  let range: Range;
  if (target instanceof Range) {
    range = target;
  } else {
    range = document.createRange();
    range.selectNodeContents(target);
  }
  window.clearTimeout(flashTimer);
  ensureStyle('study', `::highlight(${FLASH}) { background-color: ${pageMarkColours().lensTint}; }`);
  CSS.highlights.set(FLASH, new Highlight(range));
  flashTimer = window.setTimeout(clearFlash, 1500);
}

function clearFlash(): void {
  window.clearTimeout(flashTimer);
  if (typeof CSS !== 'undefined' && 'highlights' in CSS) CSS.highlights.delete(FLASH);
  removeStyle('study');
}

/** First words of a paragraph or quote, for the cards. */
function firstWords(text: string, words = 8): string {
  const all = text.replace(/\s+/g, ' ').trim().split(' ');
  return all.slice(0, words).join(' ') + (all.length > words ? '…' : '');
}

/** A small corner card with a polite live region and buttons. Esc runs `onEscape`. */
function cornerCard(key: string, label: string, testid: string, lines: HTMLElement[], buttons: HTMLButtonElement[], onEscape: () => void): HTMLElement {
  const card = document.createElement('div');
  card.className = 'card';
  card.setAttribute('role', 'region');
  card.setAttribute('aria-label', label);
  card.dataset.testid = testid;
  const live = document.createElement('div');
  live.setAttribute('aria-live', 'polite');
  live.append(textElement('div', 'AdaptLens', 'brand'), ...lines);
  const actions = document.createElement('div');
  actions.className = 'actions';
  actions.append(...buttons);
  card.append(live, actions);
  card.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      onEscape();
    }
  });
  mount(key, '', card);
  return card;
}

/** "Continue where you left off": offered once per page load, when the page opens near the top. */
async function offerResume(): Promise<void> {
  if (!hooks?.running() || !flagOn('study') || window.scrollY > window.innerHeight * 0.5 || !isLongPage()) return;
  const study = await getStudy();
  const saved = study.positions.find((position) => position.page === thisPage());
  if (!saved || saved.progress < RESUME_FROM || isMounted(RESUME)) return;
  const range = findPosition(buildTextIndex(document.body), saved);
  if (range === null) return;
  const close = () => unmount(RESUME);
  const card = cornerCard(
    RESUME,
    'Continue reading',
    'study-resume',
    [
      textElement('p', 'Continue where you left off?'),
      textElement('p', `About ${Math.round(saved.progress * 100)} % down: “${firstWords(saved.quote)}”`, 'why'),
    ],
    [
      makeButton('Continue', 'primary', () => {
        close();
        takeBackTo(findPosition(buildTextIndex(document.body), saved) ?? range);
      }, 'study-resume-go'),
      makeButton('Not now', '', close, 'study-resume-dismiss'),
    ],
    close,
  );
  autoHide(card, RESUME_SHOW_MS, close);
}

// ---------------------------------------------------------------------------
// The session and its tasks.

function canStudy(): StudyResult {
  if (!hooks?.running()) return { ok: false, reason: 'AdaptLens is not running on this page.' };
  if (!flagOn('study')) return { ok: false, reason: 'Study sessions are switched off.' };
  if (!flagOn('focus-mode')) return { ok: false, reason: 'Study sessions use focus mode, which is switched off.' };
  return { ok: true };
}

const freshSession = (now: number): StudySession => ({ id: newId(), startedAt: now, page: thisPage(), taskId: null, taskEndsAt: 0, driftMoments: 0, nudges: 0 });

/** "Start studying": begins a session (or brings it to this tab) and opens the to-do list. */
export async function openStudy(): Promise<StudyResult> {
  const allowed = canStudy();
  if (!allowed.ok) return allowed;
  await save((study) => ({ ...study, active: study.active ? { ...study.active, page: thisPage() } : freshSession(Date.now()) }));
  unmount(NEXT);
  panelStatus = '';
  renderPanel(true);
  return { ok: true };
}

export async function addTask(line: string): Promise<StudyResult> {
  const parsed = parseTask(line);
  if (parsed === null) return { ok: false, reason: 'Type a task first, like "Read chapter 3, 25 min".' };
  if ((memory?.tasks.filter((task) => !task.done).length ?? 0) >= MAX_TASKS) return { ok: false, reason: `The list holds at most ${MAX_TASKS} tasks.` };
  await save((study) => ({
    ...study,
    // Finished tasks make room first.
    tasks: [...(study.tasks.length >= MAX_TASKS ? study.tasks.filter((task) => !task.done) : study.tasks), { id: newId(), ...parsed, done: false, createdAt: Date.now() }],
  }));
  return { ok: true };
}

/** Starts a task's timer: focus mode with its countdown (on every tab), and the coach here. */
export async function startTask(id: string): Promise<StudyResult> {
  const allowed = canStudy();
  if (!allowed.ok) return allowed;
  const task = taskById(id);
  if (!task || task.done) return { ok: false, reason: 'That task is not on the list any more.' };
  const now = Date.now();
  const endsAt = now + taskMinutes(task) * 60_000;
  await save((study) => {
    const base = study.active ?? freshSession(now);
    return { ...study, active: { ...base, page: thisPage(), taskId: id, taskEndsAt: endsAt } };
  });
  showTaskOnTimer();
  unmount(PANEL);
  unmount(NEXT);
  startCoach(id);
  const saved = await getAdaptations();
  await setAdaptation('focus-mode', { ...DEFAULT_OPTIONS['focus-mode'], ...saved['focus-mode'], sessionMinutes: taskMinutes(task), sessionEndsAt: endsAt });
  return { ok: true };
}

/** Checks a task off (or back on). Checking off the running task stops its timer and offers the next one. */
export async function setTaskDone(id: string, done: boolean): Promise<void> {
  const wasRunning = memory?.active?.taskId === id;
  await save((study) => ({
    ...study,
    tasks: study.tasks.map((task) => (task.id === id ? { ...task, done } : task)),
    active: study.active && wasRunning && done ? { ...study.active, taskId: null, taskEndsAt: 0 } : study.active,
  }));
  if (wasRunning && done) {
    stopCoach();
    setSessionTask(null);
    if (focusMode.isActive()) await setAdaptation('focus-mode', null);
    offerNext(taskById(id));
  }
}

export async function removeTask(id: string): Promise<void> {
  if (memory?.active?.taskId === id) await stopTaskTimer();
  await save((study) => ({ ...study, tasks: study.tasks.filter((task) => task.id !== id) }));
}

async function stopTaskTimer(): Promise<void> {
  stopCoach();
  setSessionTask(null);
  await save((study) => (study.active ? { ...study, active: { ...study.active, taskId: null, taskEndsAt: 0 } } : study));
  if (focusMode.isActive()) await setAdaptation('focus-mode', null);
}

/** Ends the session. Unfinished tasks stay for next time. */
export async function endStudy(): Promise<void> {
  const running = memory?.active?.taskId != null;
  stopCoach();
  setSessionTask(null);
  for (const key of [PANEL, NUDGE, NEXT]) unmount(key);
  await save((study) => ({ ...study, active: null }));
  if (running && focusMode.isActive()) await setAdaptation('focus-mode', null);
}

/** After a task: offers the next unfinished one. */
function offerNext(finished: StudyTask | null): void {
  if (!memory?.active) return;
  const next = nextTask(memory.tasks, finished?.id ?? null);
  const close = () => unmount(NEXT);
  const lines = [textElement('p', finished ? `Done: ${finished.text}.` : 'Task finished.')];
  const buttons: HTMLButtonElement[] = [];
  if (next) {
    lines.push(textElement('p', `Next: ${taskLabel(next)}?`, 'why'));
    buttons.push(makeButton('Start next', 'primary', () => void startTask(next.id), 'study-start-next'));
    buttons.push(makeButton('Not now', '', close, 'study-next-dismiss'));
  } else {
    lines.push(textElement('p', 'Every task on the list is done.', 'why'));
    buttons.push(makeButton('End session', 'primary', () => void endStudy(), 'study-end-here'));
    buttons.push(makeButton('Add more', '', () => void openStudy(), 'study-add-more'));
  }
  const card = cornerCard(NEXT, 'Next task', 'study-next', lines, buttons, close);
  card.querySelector<HTMLButtonElement>('button')?.focus();
}

/** The task's timer ran out: done, or keep it for later. */
function offerTimeUp(task: StudyTask): void {
  const close = () => unmount(NEXT);
  const card = cornerCard(
    NEXT,
    'Time is up',
    'study-time-up',
    [textElement('p', `Time is up on “${task.text}”.`), textElement('p', 'Is it done?', 'why')],
    [
      makeButton('Done', 'primary', () => {
        close();
        void save((study) => ({ ...study, tasks: study.tasks.map((item) => (item.id === task.id ? { ...item, done: true } : item)) })).then(() => offerNext(task));
      }, 'study-time-up-done'),
      makeButton('Keep it for later', '', close, 'study-time-up-later'),
    ],
    close,
  );
  card.querySelector<HTMLButtonElement>('button')?.focus();
}

/** The running task on the countdown card, in every tab (Done works from any of them). */
function showTaskOnTimer(): void {
  const task = taskById(memory?.active?.taskId ?? null);
  setSessionTask(task ? { text: task.text, onDone: () => void setTaskDone(task.id, true) } : null);
}

/**
 * Called whenever adaptations change on this page: when focus mode has just
 * gone while a task's timer ran, the timer ran out (offer Done) or was stopped
 * (the task stays on the list).
 */
export function checkStudyFocus(): void {
  if (coachTask === null) return;
  if (focusMode.isActive()) {
    sawFocus = true;
    return;
  }
  if (!sawFocus) return;
  const task = taskById(coachTask);
  const timeUp = (memory?.active?.taskEndsAt ?? 0) - Date.now() <= TIME_UP_SLACK_MS;
  void stopTaskTimer().then(() => {
    if (timeUp && task && !task.done) offerTimeUp(task);
  });
}

// ---------------------------------------------------------------------------
// The to-do list card.

const PANEL_CSS = `
  .card { max-height: min(70vh, 560px); overflow: auto; width: min(380px, calc(100vw - 32px)); }
  h2 { font-size: 16px; margin: 2px 0 12px; }
  ul { list-style: none; margin: 0 0 18px; padding: 0; display: grid; gap: 2px; }
  li { display: flex; align-items: center; gap: 6px; padding: 2px 4px 2px 6px; border-radius: 6px; }
  li.running { background: var(--lens-soft); }
  li label { flex: 1; display: flex; align-items: center; gap: 8px; min-height: 36px; cursor: pointer; }
  li.done label span { text-decoration: line-through; color: var(--muted); }
  input[type='checkbox'] { width: 18px; height: 18px; margin: 0; accent-color: var(--lens); flex: none; }
  .state { font-size: 12px; color: var(--ink); font-weight: 700; padding: 0 6px; }
  li button { padding: 6px 10px; font-size: 13px; }
  form { display: grid; gap: 4px; }
  form > label { font-size: 13px; font-weight: 700; }
  .row { display: flex; gap: 6px; }
  input[type='text'] {
    flex: 1; min-width: 0; font: inherit; padding: 7px 10px; min-height: 36px; color: var(--ink); background: var(--paper);
    border: 1px solid var(--rule); border-radius: 6px;
  }
  input:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
  .hint { font-size: 12px; color: var(--muted); margin: 0; }
  .status { font-size: 13px; margin: 6px 0 0; }
  .status:empty { display: none; }
  .empty { color: var(--muted); font-size: 14px; margin: 0 0 18px; }
  .card > .actions { margin-top: 18px; }
`;

let panelStatus = '';

/** Draws (or redraws) the to-do list. Keeps keyboard focus on the same control across redraws. */
function renderPanel(open = false): void {
  if (!open && !isMounted(PANEL)) return;
  const root = getShadowHost(PANEL)?.shadowRoot;
  const previous = root?.activeElement as HTMLElement | null | undefined;
  const focusKey = previous?.dataset.key ?? (open ? 'new-task' : undefined);
  const typed = root?.querySelector<HTMLInputElement>('#study-new-task')?.value ?? '';
  const active = memory?.active ?? null;
  const tasks = memory?.tasks ?? [];

  const card = document.createElement('div');
  card.className = 'card';
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-labelledby', 'study-heading');
  card.dataset.testid = 'study-panel';
  const heading = document.createElement('h2');
  heading.id = 'study-heading';
  heading.textContent = 'Study session';

  const list = document.createElement('ul');
  list.setAttribute('aria-label', 'Tasks');
  list.dataset.testid = 'study-tasks';
  for (const task of tasks) {
    const running = active?.taskId === task.id;
    const item = document.createElement('li');
    item.className = [task.done ? 'done' : '', running ? 'running' : ''].join(' ').trim();
    const label = document.createElement('label');
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = task.done;
    box.dataset.key = `done-${task.id}`;
    box.addEventListener('change', () => void setTaskDone(task.id, box.checked));
    const text = document.createElement('span');
    text.textContent = taskLabel(task);
    label.append(box, text);
    item.append(label);
    if (running) {
      item.append(textElement('div', 'Timer running', 'state'));
    } else if (!task.done) {
      const start = makeButton('Start', 'primary', () => void startTask(task.id).then((result) => !result.ok && setStatus(result.reason ?? '')), 'study-task-start');
      start.setAttribute('aria-label', `Start: ${task.text}`);
      start.dataset.key = `start-${task.id}`;
      item.append(start);
    }
    const remove = makeButton('Remove', 'quiet', () => void removeTask(task.id));
    remove.setAttribute('aria-label', `Remove: ${task.text}`);
    remove.dataset.key = `remove-${task.id}`;
    item.append(remove);
    list.append(item);
  }

  const form = document.createElement('form');
  const formLabel = document.createElement('label');
  formLabel.htmlFor = 'study-new-task';
  formLabel.textContent = 'Add a task';
  const row = document.createElement('div');
  row.className = 'row';
  const input = document.createElement('input');
  input.type = 'text';
  input.id = 'study-new-task';
  input.maxLength = MAX_TASK_LENGTH + 20;
  input.placeholder = 'Read chapter 3, 25 min';
  input.autocomplete = 'off';
  input.dataset.key = 'new-task';
  input.dataset.testid = 'study-new-task';
  input.setAttribute('aria-describedby', 'study-task-hint');
  input.value = typed;
  const add = document.createElement('button');
  add.type = 'submit';
  add.textContent = 'Add';
  add.dataset.key = 'add';
  row.append(input, add);
  const hint = textElement('p', 'One task per line. Add a time at the end if you like (25 min); otherwise 25 minutes.', 'hint');
  hint.id = 'study-task-hint';
  form.append(formLabel, row, hint);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const value = input.value;
    void addTask(value).then((result) => {
      setStatus(result.ok ? `Added: ${parseTask(value)?.text ?? value}.` : (result.reason ?? ''));
      if (result.ok) {
        const field = getShadowHost(PANEL)?.shadowRoot?.querySelector<HTMLInputElement>('#study-new-task');
        if (field) {
          field.value = '';
          field.focus();
        }
      }
    });
  });

  const status = textElement('p', panelStatus, 'status');
  status.setAttribute('role', 'status');
  status.dataset.testid = 'study-status';
  const actions = document.createElement('div');
  actions.className = 'actions';
  const end = makeButton('End session', '', () => void endStudy(), 'study-end');
  end.dataset.key = 'end';
  const close = makeButton('Close', 'quiet', () => unmount(PANEL), 'study-close');
  close.dataset.key = 'close';
  actions.append(end, close);

  card.append(textElement('div', 'AdaptLens', 'brand'), heading);
  card.append(tasks.length === 0 ? textElement('p', 'No tasks yet. Add what you want to get done.', 'empty') : list);
  card.append(form, status, actions);
  card.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      unmount(PANEL);
    }
  });
  mount(PANEL, PANEL_CSS, card);
  if (focusKey) (card.querySelector<HTMLElement>(`[data-key="${CSS.escape(focusKey)}"]`) ?? input).focus();
}

function setStatus(text: string): void {
  panelStatus = text;
  const status = getShadowHost(PANEL)?.shadowRoot?.querySelector<HTMLElement>('.status');
  if (status) status.textContent = text;
}

// ---------------------------------------------------------------------------
// The coach's second-by-second loop.

function startCoach(taskId: string): void {
  stopCoach();
  const active = memory?.active;
  coachTask = taskId;
  drift = { ...INITIAL_DRIFT, moments: active?.driftMoments ?? 0 };
  nudges = active?.nudges ?? 0;
  lastNudgeAt = Number.NEGATIVE_INFINITY;
  lastNudgeRejected = false;
  hiddenSince = document.visibilityState === 'hidden' ? Date.now() : null;
  returnedAt = 0;
  awayMs = 0;
  furthest = -1;
  msSinceProgress = 0;
  here = null;
  sawFocus = focusMode.isActive();
  coachStartedAt = lastTickAt = lastSavedAt = Date.now();
  coachTimer = window.setInterval(guarded('study coach', coachTick, stopCoach, { quiet: true }), TICK_MS);
}

function stopCoach(): void {
  if (coachTask !== null) persistCoach();
  window.clearInterval(coachTimer);
  coachTimer = undefined;
  coachTask = null;
  unmount(NUDGE);
}

function persistCoach(): void {
  const moments = drift.moments;
  const count = nudges;
  save((study) => (study.active ? { ...study, active: { ...study.active, driftMoments: moments, nudges: count } } : study)).catch((error: unknown) =>
    reportError('could not save the study session', error),
  );
}

function coachTick(): void {
  if (coachTask === null || !hooks?.running()) return stopCoach();
  const now = Date.now();
  const elapsed = Math.min(now - lastTickAt, 5 * TICK_MS);
  lastTickAt = now;
  if (focusMode.isActive()) sawFocus = true;
  else if (!sawFocus && now - coachStartedAt > 15_000) return void stopTaskTimer(); // focus mode never came on

  if (document.visibilityState === 'visible') {
    refreshBlocks(now);
    const paragraph = currentParagraph();
    const position = paragraph === null ? -1 : (blockIndex.get(paragraph) ?? -1);
    if (position > furthest) {
      furthest = position;
      msSinceProgress = 0;
    } else {
      msSinceProgress += elapsed;
    }
    const interaction = currentInteraction(now);
    const signals: DriftSignals = {
      tabSwitches: interaction.tabSwitches,
      hiddenFraction: interaction.hiddenFraction,
      idleFraction: interaction.idleFraction,
      msSinceProgress,
      msAwayBeforeReturn: now - returnedAt <= RETURN_WINDOW_MS ? awayMs : 0,
    };
    drift = updateDrift(drift, driftScore(signals));
    if (!drift.drifting && paragraph !== null && msSinceInput() < 60_000) here = paragraph;
    maybeNudge(signals, now);
  }
  if (now - lastSavedAt >= SAVE_EVERY_MS) {
    lastSavedAt = now;
    persistCoach();
  }
}

function ownUiShowing(): boolean {
  return (
    isSuggestionShown() ||
    isToastShown() ||
    [...CARDS, 'command-box', 'explain-card', 'label-prompt', 'reader-view', 'note-card'].some((key) => getShadowHost(key) !== null)
  );
}

function maybeNudge(signals: DriftSignals, now: number): void {
  const task = taskById(coachTask);
  if (!task) return;
  const decision = decideNudge({
    paused: !hooks?.running(),
    coachOn: true,
    drift,
    welcome: nudgeWelcome(memory?.nudge ?? { kept: 0, undone: 0 }),
    interruption: {
      typing: isEditable(document.activeElement),
      ownUiShowing: ownUiShowing(),
      mediaPlaying: [...document.querySelectorAll<HTMLMediaElement>('video, audio')].some((media) => !media.paused && !media.ended),
      msSincePageLoad: now - coachStartedAt + 30_000, // the session itself is not a fresh page
      msSinceLastAction: now - lastNudgeAt,
      lastWasRejected: lastNudgeRejected,
      actionsThisPage: nudges,
    },
  });
  if (decision.kind !== 'nudge') return;
  lastNudgeAt = now;
  lastNudgeRejected = false;
  nudges += 1;
  showNudge(task, driftReason(signals));
  persistCoach();
}

function recordNudge(kept: boolean): void {
  save((study) => ({
    ...study,
    nudge: { kept: study.nudge.kept + (kept ? 1 : 0), undone: study.nudge.undone + (kept ? 0 : 1) },
  })).catch((error: unknown) => reportError('could not save the nudge answer', error));
}

function showNudge(task: StudyTask, because: string): void {
  const target = here;
  const close = () => unmount(NUDGE);
  const notNow = () => {
    close();
    lastNudgeRejected = true;
    recordNudge(false);
  };
  const card = cornerCard(
    NUDGE,
    'AdaptLens focus coach',
    'study-nudge',
    [textElement('p', `Lost the thread? You were on ‘${task.text}’.`), textElement('p', `Why: ${because}.`, 'why')],
    [
      makeButton('Back to it', 'primary', () => {
        close();
        recordNudge(true);
        if (target?.isConnected) takeBackTo(target);
      }, 'study-nudge-back'),
      makeButton('Not now', '', notNow, 'study-nudge-dismiss'),
    ],
    notNow,
  );
  // Ignored: neither kept nor undone.
  autoHide(card, NUDGE_SHOW_MS, close);
}

// ---------------------------------------------------------------------------

function onVisibility(): void {
  const now = Date.now();
  if (document.visibilityState === 'hidden') {
    hiddenSince = now;
    return;
  }
  if (hiddenSince !== null) {
    awayMs = now - hiddenSince;
    returnedAt = now;
    hiddenSince = null;
  }
}

/** Follows the stored session: the task on the countdown card everywhere, the coach in the session's tab. */
function follow(study: StudyMemory): void {
  memory = study;
  showTaskOnTimer();
  const taskId = study.active?.taskId ?? null;
  if (taskId !== null && isSessionTab() && coachTask !== taskId) startCoach(taskId);
  if ((taskId === null || !isSessionTab()) && coachTask !== null) stopCoach();
  renderPanel();
}

/** Picks up a running session and starts remembering reading positions. */
export function startStudyFeature(options: StudyHooks): void {
  if (hooks !== null || !flagOn('study')) return;
  hooks = options;
  document.addEventListener('visibilitychange', onVisibility);
  void getStudy().then(follow);
  stopListening = onStudyChanged(follow);
  positionTimer = window.setInterval(guarded('reading position', savePosition, () => undefined, { quiet: true }), POSITION_EVERY_MS);
  resumeTimer = window.setTimeout(() => void offerResume().catch((error: unknown) => reportError('could not offer to continue reading', error)), 1500);
}

export function stopStudyFeature(): void {
  if (hooks === null) return;
  hooks = null;
  document.removeEventListener('visibilitychange', onVisibility);
  stopListening?.();
  stopListening = null;
  window.clearInterval(positionTimer);
  window.clearTimeout(resumeTimer);
  window.clearInterval(coachTimer);
  coachTimer = undefined;
  coachTask = null;
  setSessionTask(null);
  closeStudyCards();
  lastSaved = null;
}

/** Flag switched in the Developer section. */
export function applyStudyFlag(options: StudyHooks): void {
  if (flagOn('study')) {
    if (hooks === null) startStudyFeature(options);
  } else {
    stopStudyFeature();
  }
}

/** "Restore this page": close the cards (a running task's timer goes with focus mode). */
export function closeStudyCards(): void {
  clearFlash();
  for (const key of CARDS) unmount(key);
}
