// Read aloud (M8.5): lifecycle and the glue between the pieces.
//
//   selection / reader-view article ──► sentences.ts (text → sentences + Ranges)
//                                      ──► player.ts (one utterance per sentence)
//                                      ──► highlight.ts (current sentence)  + controls.ts (card)
//
// Started and stopped by the content script with the rest of AdaptLens, so
// "Pause on this site" and missing consent leave the page completely alone.
import { getShadowHost } from '../../content/interventions/dom';
import { failureHooks, guarded, safely } from '../../content/guard';
import { isCancelled, isTimeout, TIMEOUTS, withTimeout } from '../../shared/async';
import { readerHooks } from '../../content/interventions/reader-view';
import { getReadAloud, setReadAloud } from '../../shared/storage';
import { flagOn } from '../../shared/flags';
import { clearSentence, showSentence } from './highlight';
import {
  announce,
  controlsShown,
  focusControls,
  hideControls,
  showControls,
  showNoVoice,
  updateProgress,
  updateState,
} from './controls';
import { ReadAloudPlayer, type UtteranceLike } from './player';
import { sentencesFromRange, type Sentence } from './sentences';
import { DEFAULT_READ_ALOUD, type ReadAloudSettings } from './settings';
import { groupVoices, loadVoices, localVoices, pickVoice, shortVoiceName } from './voices';

/** Reader view's shadow host key (see content/interventions/reader-view.ts). */
const READER_HOST = 'reader-view';

let active = false;
let listeners: AbortController | null = null;
let player: ReadAloudPlayer | null = null;
let sentences: Sentence[] = [];
let prefs: ReadAloudSettings = { ...DEFAULT_READ_ALOUD };
let voices: SpeechSynthesisVoice[] = [];
/**
 * Set while settings and voices load, before the card shows. Stop, Esc, a new
 * read or leaving the page aborts it, so a late answer can never start speech
 * the reader already cancelled.
 */
let loading: AbortController | null = null;
/** Stops reading if the text being read disappears (e.g. reader view closes). */
let watcher: MutationObserver | null = null;

export function speechAvailable(): boolean {
  return typeof speechSynthesis !== 'undefined' && typeof SpeechSynthesisUtterance === 'function';
}

function readerShadow(): ShadowRoot | null {
  return getShadowHost(READER_HOST)?.shadowRoot ?? null;
}

/**
 * The reader's current selection as a Range, or null if nothing is selected.
 * A selection inside reader view lives in a shadow root; document.getSelection()
 * only shows its host there, so the shadow root is asked first (Chrome supports
 * ShadowRoot.getSelection()).
 */
export function selectedRange(): Range | null {
  const shadow = readerShadow() as (ShadowRoot & { getSelection?: () => Selection | null }) | null;
  const candidates = [shadow?.getSelection?.() ?? null, document.getSelection()];
  for (const selection of candidates) {
    if (selection === null || selection.rangeCount === 0 || selection.isCollapsed) continue;
    const range = selection.getRangeAt(0);
    // Ignore selections inside AdaptLens's own cards (and the retargeted reader host).
    const container = range.commonAncestorContainer;
    const element = container instanceof Element ? container : container.parentElement;
    if (element?.closest('adaptlens-ui')) continue;
    if (range.toString().trim() === '') continue;
    return range;
  }
  return null;
}

function pageLanguage(range: Range): string {
  const start = range.startContainer;
  const element = start instanceof Element ? start : start.parentElement;
  return element?.closest('[lang]')?.getAttribute('lang') ?? document.documentElement.lang ?? '';
}

function voiceGroups(lang: string) {
  return groupVoices(voices, lang).map((group) => ({
    label: group.label,
    voices: group.voices.map((voice) => ({ voiceURI: voice.voiceURI, label: shortVoiceName(voice.name) })),
  }));
}

/** The voice the player is using now (kept so "Try voice" uses the same one). */
let currentVoice: SpeechSynthesisVoice | null = null;

/**
 * "Try voice": pauses reading and plays one short sentence with the chosen
 * voice, speed and pitch, so voices can be compared without losing the place.
 * Play continues from the paused sentence.
 */
/**
 * Wraps a control's handler (and the shortcut): if it fails, reading stops
 * completely (speech, highlight and card), the error is logged and the reader
 * gets one calm line. Speech never keeps running behind a broken card.
 */
function safe<A extends unknown[]>(label: string, handler: (...args: A) => void): (...args: A) => void {
  return guarded(label, handler, stopReading);
}

function previewVoice(): void {
  if (currentVoice === null) return;
  player?.pause();
  speechSynthesis.cancel();
  const sample = new SpeechSynthesisUtterance(
    `Hello, I am ${shortVoiceName(currentVoice.name)}. This is how I sound at this speed and pitch.`,
  );
  sample.voice = currentVoice;
  sample.lang = currentVoice.lang;
  sample.rate = prefs.rate;
  sample.pitch = prefs.pitch;
  announce(`Playing a sample of ${shortVoiceName(currentVoice.name)}. Press Play to continue reading.`);
  // Same reason as in player.ts: Chrome can drop a speak() right after cancel().
  window.setTimeout(() => speechSynthesis.speak(sample), 40);
}

function save(patch: Partial<ReadAloudSettings>): void {
  prefs = { ...prefs, ...patch };
  void setReadAloud(prefs);
}

const readRangeSafely = guarded('reading aloud', readRangeUnsafe, stopReading);

/** Reads the text inside `range` from its first sentence. Returns false when there is nothing to read (or it failed). */
export async function readRange(range: Range): Promise<boolean> {
  return (await readRangeSafely(range)) ?? false;
}

async function readRangeUnsafe(range: Range): Promise<boolean> {
  if (!active || !speechAvailable() || !flagOn('read-aloud')) return false;
  const lang = pageLanguage(range);
  const next = sentencesFromRange(range, lang);
  if (next.length === 0) return false;
  stopReading();

  const thisLoad = new AbortController();
  loading = thisLoad;
  try {
    [prefs, voices] = await withTimeout(
      Promise.all([getReadAloud(), loadVoices(speechSynthesis)]),
      TIMEOUTS.readAloudStartMs,
      'loading voices',
      thisLoad.signal,
    );
  } catch (error) {
    if (isCancelled(error)) return false; // Esc, Stop or a newer request: nothing to say.
    if (isTimeout(error)) {
      failureHooks.tell("Reading aloud didn't start: the voices took too long to load. Try again.");
      return false;
    }
    throw error; // anything else: the guard logs it and tidies up
  } finally {
    if (loading === thisLoad) loading = null;
  }
  if (!active || thisLoad.signal.aborted) return false;
  const voice = pickVoice(voices, prefs.voiceURI, lang);
  if (voice === null) {
    showNoVoice(stopReading);
    return true;
  }

  sentences = next;
  currentVoice = voice;
  player = new ReadAloudPlayer(
    sentences.map((s) => s.text),
    {
      synth: speechSynthesis as unknown as { speak(u: UtteranceLike): void; cancel(): void },
      makeUtterance: (text) => new SpeechSynthesisUtterance(text) as unknown as UtteranceLike,
      rate: prefs.rate,
      pitch: prefs.pitch,
      voice,
      lang,
      events: {
        onSentence: (index, total) => {
          const sentence = sentences[index];
          if (sentence?.range && !sentence.range.startContainer.isConnected) return stopReading();
          showSentence(sentence?.range ?? null);
          updateProgress(index, total);
        },
        onState: (state) => {
          updateState(state);
          if (state === 'stopped') clearSentence(shadowRoots());
        },
        onError: (error) => announce(`Reading stopped: the voice reported "${error}".`),
      },
    },
  );
  showControls(
    { rate: prefs.rate, pitch: prefs.pitch, voiceGroups: voiceGroups(lang), voiceURI: voice.voiceURI },
    {
      onTogglePause: safe('pause or play', () => player?.togglePause()),
      onStop: stopReading,
      onSkip: safe('next or back', (step: number) => player?.skip(step)),
      onRate: safe('changing the speed', (rate: number) => {
        save({ rate });
        player?.setRate(rate);
      }),
      onPitch: safe('changing the pitch', (pitch: number) => {
        save({ pitch });
        player?.setPitch(pitch);
      }),
      onPreview: safe('trying a voice', previewVoice),
      onVoice: safe('changing the voice', (voiceURI: string) => {
        const chosen = localVoices(voices).find((v) => v.voiceURI === voiceURI) ?? null;
        if (chosen === null) return;
        save({ voiceURI });
        currentVoice = chosen;
        player?.setVoice(chosen);
      }),
      // Reader view is a modal dialog, so Tab leaving the card goes back into it.
      onTabOut: readerShadow() ? () => readerShadow()?.querySelector<HTMLElement>('.dialog')?.focus() : undefined,
    },
  );
  watchForRemoval(range);
  player.play();
  return true;
}

/** Reads what is selected. Returns false when nothing is selected. */
export function readSelection(): Promise<boolean> {
  const range = selectedRange();
  return range === null ? Promise.resolve(false) : readRange(range);
}

/** Reads a whole element (used by reader view's "Read aloud" button). */
export function readElement(element: Element): Promise<boolean> {
  const range = element.ownerDocument.createRange();
  range.selectNodeContents(element);
  return readRange(range);
}

function shadowRoots(): ShadowRoot[] {
  const shadow = readerShadow();
  return shadow ? [shadow] : [];
}

/** If the text lives in reader view, stop when reader view closes. */
function watchForRemoval(range: Range): void {
  watcher?.disconnect();
  const root = range.startContainer.getRootNode();
  if (!(root instanceof ShadowRoot)) return;
  watcher = new MutationObserver(() => {
    if (!root.host.isConnected) stopReading();
  });
  watcher.observe(document.documentElement, { childList: true });
}

/** Stops speech and removes the highlight and the card. Safe to call any time. */
export function stopReading(): void {
  loading?.abort();
  loading = null;
  // Each step on its own (guard.ts `safely`): whatever fails, speech, highlight and card still go.
  safely('read aloud: stop watching', () => {
    watcher?.disconnect();
    watcher = null;
  });
  const stopping = player;
  player = null;
  currentVoice = null;
  sentences = [];
  safely('read aloud: stop the player', () => stopping?.stop());
  safely('read aloud: cancel speech', () => {
    if (speechAvailable()) speechSynthesis.cancel();
  });
  safely('read aloud: clear the highlight', () => clearSentence(shadowRoots()));
  safely('read aloud: close the card', hideControls);
}

export function isReading(): boolean {
  return player !== null && player.currentState !== 'stopped';
}

/**
 * Alt+Shift+R: read the selection; if nothing is selected and reading is going
 * on, go to the controls. Esc (while the card is shown): stop.
 * Chosen to avoid Alt+Shift+A (AdaptLens cards) and Alt+Shift+H (highlight),
 * and Chrome's own Alt+Shift+I/T.
 */
function onKeyDown(event: KeyboardEvent): void {
  if (event.altKey && event.shiftKey && !event.ctrlKey && !event.metaKey && event.code === 'KeyR') {
    event.preventDefault();
    if (selectedRange() !== null) void readSelection();
    else if (controlsShown()) focusControls();
    return;
  }
  if (event.key === 'Escape' && (controlsShown() || loading !== null)) {
    // Handled before the page (capture), so the first Esc stops reading and a
    // second one reaches the page or reader view as usual.
    event.preventDefault();
    event.stopPropagation();
    stopReading();
  }
}

export function startReadAloud(): void {
  if (active) return;
  active = true;
  listeners = new AbortController();
  document.addEventListener('keydown', safe('read aloud shortcut', onKeyDown), { capture: true, signal: listeners.signal });
  // Speech should not continue on a page the user left (bfcache keeps it alive).
  window.addEventListener('pagehide', stopReading, { signal: listeners.signal });
  if (speechAvailable()) readerHooks.onReadAloud = (article) => void readElement(article);
}

export function stopReadAloud(): void {
  if (!active) return;
  active = false;
  listeners?.abort();
  listeners = null;
  readerHooks.onReadAloud = null;
  stopReading();
}
