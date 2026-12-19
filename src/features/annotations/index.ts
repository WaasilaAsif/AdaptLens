// Annotations on one page (M8): wires the selection toolbar, the highlights
// drawn on the page, the note card and "Flag a problem" to storage.
// Started by the content script while AdaptLens runs on the page (consented,
// not paused); stopping removes everything it drew.
import { getAnnotations, onAnnotationsChanged, updateAnnotations, MAX_QUOTE } from '../../shared/storage';
import type { Annotations, HighlightColour, PageHighlight } from '../../shared/types';
import { reportError } from '../../content/guard';
import { buildTextIndex, describeRange, pageKey } from './anchor';
import { describeElement, selectorFor, startFlagging, cancelFlagging, type FlagResult } from './flagger';
import { clearHighlights, highlightAt, renderHighlights } from './highlights';
import { hideNoteCard, hideToolbar, showNoteCard, showToolbar } from './toolbar';
import { readSelection, speechAvailable } from '../read-aloud';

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

const here = () => pageKey(location.href);
const onThisPage = <T extends { page: string }>(items: readonly T[]) => items.filter((item) => item.page === here());

function newId(): string {
  return crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function render(): void {
  renderHighlights(onThisPage(current.highlights));
}

function save(change: (annotations: Annotations) => Annotations): void {
  updateAnnotations(change).catch((error: unknown) => reportError('could not save the highlight or flag', error));
}

// --- selection ---------------------------------------------------------------

/** The selected text on the page as a new highlight, or null if nothing usable is selected. */
function highlightFromSelection(): PageHighlight | null {
  const selection = document.getSelection();
  if (selection === null || selection.isCollapsed || selection.rangeCount === 0 || document.body === null) return null;
  const range = selection.getRangeAt(0);
  if (!document.body.contains(range.commonAncestorContainer)) return null;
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

function addHighlight(withNote: boolean): void {
  const highlight = highlightFromSelection();
  if (highlight === null) return;
  document.getSelection()?.removeAllRanges();
  current = { ...current, highlights: [...current.highlights, highlight] };
  render();
  onCountsChanged();
  save((stored) => ({ ...stored, highlights: [...stored.highlights, highlight] }));
  if (withNote) openNote(highlight);
}

function openNote(highlight: PageHighlight): void {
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
  if (!toolbarEnabled) return;
  // A click inside AdaptLens's own UI (e.g. the toolbar's Read aloud, which keeps
  // the selection) is not the end of a new selection: don't bring the bar back.
  if (event?.target instanceof Element && event.target.closest('adaptlens-ui')) return;
  // After the browser has updated the selection.
  window.setTimeout(() => {
    const selection = document.getSelection();
    if (selection === null || selection.isCollapsed || selection.rangeCount === 0) {
      hideToolbar();
      return;
    }
    const range = selection.getRangeAt(0);
    if (document.body === null || !document.body.contains(range.commonAncestorContainer)) return;
    if (selection.toString().trim().length === 0) return;
    showToolbar(range.getBoundingClientRect(), {
      onHighlight: () => addHighlight(false),
      onNote: () => addHighlight(true),
      // The selection is still there (toolbar buttons keep it), so read aloud reads it.
      onReadAloud: speechAvailable() ? () => void readSelection() : undefined,
    });
  }, 0);
}

function onKeyDown(event: KeyboardEvent): void {
  if (event.altKey && event.shiftKey && event.code === 'KeyH') {
    event.preventDefault();
    hideToolbar();
    addHighlight(false);
  } else if (event.key === 'Escape') {
    hideToolbar();
  }
}

function onClick(event: MouseEvent): void {
  // A plain click on a highlight (not the end of a new selection) opens its note.
  if (!document.getSelection()?.isCollapsed) return;
  const highlight = highlightAt(event.clientX, event.clientY);
  if (highlight !== null) openNote(highlight);
}

// --- flags -----------------------------------------------------------------

/** Starts "Flag a problem" on this page (from the popup). */
export function flagProblem(): boolean {
  if (!running) return false;
  hideToolbar();
  hideNoteCard();
  startFlagging((result: FlagResult | null) => {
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
  });
  return true;
}

// --- lifecycle ---------------------------------------------------------------

export function annotationCounts(): { highlights: number; flags: number } {
  return { highlights: onThisPage(current.highlights).length, flags: onThisPage(current.flags).length };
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
  document.addEventListener('mouseup', onSelectionEnd, { signal });
  document.addEventListener('keyup', (event) => {
    if (event.shiftKey || event.key === 'Shift') onSelectionEnd(event);
  }, { signal });
  document.addEventListener('keydown', onKeyDown, { signal });
  document.addEventListener('click', onClick, { signal });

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
