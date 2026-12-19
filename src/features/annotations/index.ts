// Annotations on one page (M8): wires the selection toolbar, the highlights
// drawn on the page, the note card and "Flag a problem" to storage.
// Started by the content script while AdaptLens runs on the page (consented,
// not paused); stopping removes everything it drew.
import { getAnnotations, onAnnotationsChanged, updateAnnotations, MAX_NOTE, MAX_QUOTE } from '../../shared/storage';
import type { Annotations, HighlightColour, PageHighlight } from '../../shared/types';
import { guarded, reportError, safely } from '../../content/guard';
import { buildTextIndex, describeRange, pageKey } from './anchor';
import { describeElement, selectorFor, startFlagging, cancelFlagging, type FlagResult } from './flagger';
import { clearHighlights, highlightAt, renderHighlights } from './highlights';
import { hideNoteCard, hideToolbar, showNoteCard, showToolbar } from './toolbar';
import { readSelection, speechAvailable } from '../read-aloud';
import { flagOn } from '../../shared/flags';
import { explainAvailable, explainSelection, isExplainOpen } from '../explain';

/** Re-anchor after the page changes (SPAs re-render), at most this often. */
const REANCHOR_DELAY_MS = 1000;

let running = false;
let toolbarEnabled = true;
let current: Annotations = { highlights: [], flags: [] };
let listeners: AbortController | null = null;
let unsubscribe: (() => void) | null = null;
let observer: MutationObserver | null = null;
let reanchorTimer: number | undefined;
let onCountsChanged: () => void = () => {};
/** "Restore this page" hides the highlights on this page until it is reloaded or a new one is made. */
let hiddenUntilReload = false;

const here = () => pageKey(location.href);
const onThisPage = <T extends { page: string }>(items: readonly T[]) => items.filter((item) => item.page === here());

function newId(): string {
  return crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function render(): void {
  // Highlights switched off (Developer section): draw none; they are still saved.
  renderHighlights(flagOn('highlights') && !hiddenUntilReload ? onThisPage(current.highlights) : []);
}

function save(change: (annotations: Annotations) => Annotations): void {
  updateAnnotations(change).catch((error: unknown) => reportError('could not save the highlight or flag', error));
}

// --- selection ---------------------------------------------------------------

/** The selected text on the page as a new highlight, or null if nothing usable is selected. */
function highlightFromSelection(): PageHighlight | null {
  const selection = document.getSelection();
  if (selection === null || selection.isCollapsed || selection.rangeCount === 0) return null;
  return highlightFromRange(selection.getRangeAt(0));
}

/** A new highlight for text on the page itself (not inside AdaptLens's own views, e.g. reader view). */
function highlightFromRange(range: Range): PageHighlight | null {
  if (document.body === null || !document.body.contains(range.commonAncestorContainer)) return null;
  const quote = describeRange(buildTextIndex(document.body), range, MAX_QUOTE);
  if (quote === null) return null;
  return {
    id: newId(),
    page: here(),
    site: location.hostname,
    title: document.title.slice(0, 200),
    createdAt: new Date().toISOString(),
    ...quote,
    colour: 'yellow',
    note: '',
  };
}

/** Takes away anything half-shown after a failed action. Saved highlights are drawn again from `current`. */
function tidyUp(): void {
  hideToolbar();
  hideNoteCard();
  render();
}

const addHighlight = guarded('highlighting the selection', addHighlightUnsafe, tidyUp);

function addHighlightUnsafe(withNote: boolean): void {
  if (!flagOn('highlights')) return;
  const highlight = highlightFromSelection();
  if (highlight === null) return;
  document.getSelection()?.removeAllRanges();
  hiddenUntilReload = false; // a new highlight brings the others back too
  current = { ...current, highlights: [...current.highlights, highlight] };
  render();
  onCountsChanged();
  save((stored) => ({ ...stored, highlights: [...stored.highlights, highlight] }));
  if (withNote) openNote(highlight);
}

/**
 * Explain card's "Save as note" (feature B extra): highlights the explained
 * text with the explanation as its note, like Add note would. Returns false
 * when the text cannot be anchored (e.g. it is inside reader view).
 */
export function saveExplanationAsNote(range: Range, note: string): boolean {
  if (!running || !flagOn('highlights')) return false;
  const highlight = highlightFromRange(range);
  if (highlight === null) return false;
  const saved = { ...highlight, colour: 'blue' as const, note: note.slice(0, MAX_NOTE) };
  hiddenUntilReload = false;
  current = { ...current, highlights: [...current.highlights, saved] };
  render();
  onCountsChanged();
  save((stored) => ({ ...stored, highlights: [...stored.highlights, saved] }));
  return true;
}

const openNote = guarded('opening the note', openNoteUnsafe, hideNoteCard);

function openNoteUnsafe(highlight: PageHighlight): void {
  showNoteCard(highlight, {
    onSave: (note: string, colour: HighlightColour) =>
      save((stored) => ({
        ...stored,
        highlights: stored.highlights.map((item) => (item.id === highlight.id ? { ...item, note, colour } : item)),
      })),
    onDelete: () =>
      save((stored) => ({ ...stored, highlights: stored.highlights.filter((item) => item.id !== highlight.id) })),
  });
}

/** Shows the toolbar after a mouse or keyboard selection ends. */
function onSelectionEnd(event?: Event): void {
  if (!toolbarEnabled || !flagOn('highlights')) return;
  // A click inside AdaptLens's own UI (e.g. the toolbar's Read aloud, which keeps
  // the selection) is not the end of a new selection: don't bring the bar back.
  if (event?.target instanceof Element && event.target.closest('adaptlens-ui')) return;
  // After the browser has updated the selection. Quiet when it fails: the reader
  // only selected text, so a missing toolbar is better than a message each time.
  window.setTimeout(guarded('showing the selection toolbar', () => {
    const selection = document.getSelection();
    if (selection === null || selection.isCollapsed || selection.rangeCount === 0) {
      hideToolbar();
      return;
    }
    const range = selection.getRangeAt(0);
    if (document.body === null || !document.body.contains(range.commonAncestorContainer)) return;
    if (selection.toString().trim().length === 0) return;
    // The Explain card already sits next to this selection (e.g. the keys of Alt+Shift+E being released).
    if (isExplainOpen()) return;
    showToolbar(range.getBoundingClientRect(), {
      onHighlight: () => addHighlight(false),
      onNote: () => addHighlight(true),
      // The selection is still there (toolbar buttons keep it), so read aloud reads it.
      onReadAloud: speechAvailable() && flagOn('read-aloud') ? () => void readSelection() : undefined,
      // Explain keeps the selection too: the card opens next to it.
      onExplain: explainAvailable() ? () => void explainSelection() : undefined,
    });
  }, hideToolbar, { quiet: true }), 0);
}

function onKeyDown(event: KeyboardEvent): void {
  if (event.altKey && event.shiftKey && event.code === 'KeyH' && flagOn('highlights')) {
    event.preventDefault();
    hideToolbar();
    addHighlight(false);
  } else if (event.key === 'Escape') {
    hideToolbar();
  }
}

function onClick(event: MouseEvent): void {
  // A plain click on a highlight (not the end of a new selection) opens its note.
  if (!document.getSelection()?.isCollapsed || !flagOn('highlights')) return;
  const highlight = highlightAt(event.clientX, event.clientY);
  if (highlight !== null) openNote(highlight);
}

// --- flags -----------------------------------------------------------------

/** Starts "Flag a problem" on this page (from the popup). */
export function flagProblem(): boolean {
  if (!running || !flagOn('flag-problem')) return false;
  hideToolbar();
  hideNoteCard();
  startFlagging(guarded('saving the flag', (result: FlagResult | null) => {
    if (result === null) return;
    const flag = {
      id: newId(),
      page: here(),
      site: location.hostname,
      title: document.title.slice(0, 200),
      createdAt: new Date().toISOString(),
      selector: selectorFor(result.element),
      element: describeElement(result.element),
      issue: result.issue,
      comment: result.comment,
    };
    current = { ...current, flags: [...current.flags, flag] };
    onCountsChanged();
    save((stored) => ({ ...stored, flags: [...stored.flags, flag] }));
  }, cancelFlagging));
  return true;
}

// --- lifecycle ---------------------------------------------------------------

export function annotationCounts(): { highlights: number; flags: number } {
  return { highlights: onThisPage(current.highlights).length, flags: onThisPage(current.flags).length };
}

/**
 * "Restore this page": close the toolbar, note card and flag picker, and stop
 * drawing highlights here. Nothing is deleted: the dashboard still lists them
 * and they are drawn again after a reload.
 */
export function clearAnnotationsFromPage(): void {
  // Drop the selection too, or releasing Shift after Alt+Shift+Z would bring the toolbar straight back.
  safely('clearing the selection', () => document.getSelection()?.removeAllRanges());
  safely('closing the selection toolbar', hideToolbar);
  safely('closing the note card', hideNoteCard);
  safely('stopping flag a problem', cancelFlagging);
  hiddenUntilReload = true;
  safely('removing highlights', clearHighlights);
}

/** A feature flag changed: hide what was switched off, draw again what came back. */
export function applyAnnotationFlags(): void {
  if (!running) return;
  if (!flagOn('highlights')) {
    hideToolbar();
    hideNoteCard();
  }
  if (!flagOn('flag-problem')) cancelFlagging();
  render();
}

export function setSelectionToolbar(enabled: boolean): void {
  toolbarEnabled = enabled;
  if (!enabled) hideToolbar();
}

export async function startAnnotations(options: { toolbar: boolean; onCounts: () => void }): Promise<void> {
  if (running) return;
  running = true;
  toolbarEnabled = options.toolbar;
  onCountsChanged = options.onCounts;
  listeners = new AbortController();
  const signal = listeners.signal;
  // Every listener runs inside a guard (content/guard.ts): a fault tidies up and is logged.
  document.addEventListener('mouseup', guarded('selection', onSelectionEnd, tidyUp, { quiet: true }), { signal });
  document.addEventListener('keyup', guarded('selection', (event: KeyboardEvent) => {
    if (event.shiftKey || event.key === 'Shift') onSelectionEnd(event);
  }, tidyUp, { quiet: true }), { signal });
  document.addEventListener('keydown', guarded('highlight shortcut', onKeyDown, tidyUp), { signal });
  document.addEventListener('click', guarded('opening a note', onClick, tidyUp), { signal });

  unsubscribe = onAnnotationsChanged((annotations) => {
    current = annotations;
    render();
    onCountsChanged();
  });
  current = await getAnnotations();
  if (!running) return; // stopped while loading
  render();
  onCountsChanged();

  // Pages that re-render (SPAs, comments loading) replace the highlighted text nodes.
  observer = new MutationObserver(() => {
    if (onThisPage(current.highlights).length === 0) return;
    window.clearTimeout(reanchorTimer);
    reanchorTimer = window.setTimeout(render, REANCHOR_DELAY_MS);
  });
  if (document.body) observer.observe(document.body, { childList: true, subtree: true, characterData: true });
}

export function stopAnnotations(): void {
  if (!running) return;
  running = false;
  listeners?.abort();
  listeners = null;
  unsubscribe?.();
  unsubscribe = null;
  observer?.disconnect();
  observer = null;
  window.clearTimeout(reanchorTimer);
  hideToolbar();
  hideNoteCard();
  cancelFlagging();
  clearHighlights();
}
