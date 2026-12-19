// Service-worker side of the Explain card (feature B).
//
// 1. Dictionary lookups (layer 1): reads public/wordnet/<letter>.json from the
//    extension itself the first time a letter is needed.
// 2. Gemini Nano (layer 2): runs Chrome's Prompt API here rather than in the
//    content script, so it behaves the same on every site (a page's own
//    permissions policy cannot block it) and one warmed-up session serves
//    every tab. Answers stream to the page over a port; closing the card
//    disconnects the port, which aborts the model at once.
//
// Nothing here uses the network: the model runs inside Chrome on this device.
import { isLetterFile, LetterCache, lookUp, type Definition, type LetterFile } from '../features/explain/dictionary';
import { buildPrompt, capAnswer, WORD_CAP } from '../features/explain/text';
import { checkOnDeviceAi, ENGLISH, languageModel, type AiStatus } from '../shared/on-device-ai';
import type { ExplainReply, ExplainRequest } from '../features/explain/protocol';
export { EXPLAIN_PORT, isExplainRequest } from '../features/explain/protocol';


// --- dictionary ---------------------------------------------------------------

/** Letter files kept in memory: at most 6 (a few MB at worst), least recently used dropped first. */
const letters = new LetterCache<Promise<LetterFile | null>>(6);

function loadLetter(letter: string): Promise<LetterFile | null> {
  if (!/^[a-z]$/.test(letter)) return Promise.resolve(null);
  return letters.get(letter, () =>
    fetch(chrome.runtime.getURL(`wordnet/${letter}.json`))
      .then((response) => (response.ok ? response.json() : null))
      .then((data: unknown) => (isLetterFile(data) ? data : null))
      .catch(() => null),
  );
}

export function defineWord(text: string): Promise<Definition | null> {
  return lookUp(text, loadLetter);
}

// --- Gemini Nano --------------------------------------------------------------

interface Session {
  promptStreaming(input: string, options?: { signal?: AbortSignal }): ReadableStream<string>;
  clone(options?: { signal?: AbortSignal }): Promise<Session>;
  destroy(): void;
}

interface SessionFactory {
  create(options: object): Promise<Session>;
}

/**
 * One base session with the system prompt, created in idle time ("warm-up")
 * and cloned for each answer, so the model is loaded before the first click
 * and each answer starts from a clean conversation.
 */
let base: Promise<Session> | null = null;
/** The API the base session came from (tests swap in a stand-in). */
let baseApi: SessionFactory | null = null;

const SYSTEM = buildPrompt('', '', 'normal').system;

function baseSession(): Promise<Session> {
  const api = languageModel() as SessionFactory | null;
  if (api === null) return Promise.reject(new Error('no built-in AI in this browser'));
  if (api !== baseApi) {
    baseApi = api;
    base = null;
  }
  base ??= api.create({ ...ENGLISH, initialPrompts: [{ role: 'system', content: SYSTEM }] }).catch((error: unknown) => {
    base = null; // try again next time
    throw error;
  });
  return base;
}

/** A one-word prompt run once after loading: the first prompt after a load is slow (about 5 s on the owner's laptop). */
export const PRIME_PROMPT = 'Reply with the word OK.';

/** The base session after one priming prompt: answers start in about 0.3 s from here on. */
let primed: Promise<Session> | null = null;
/** The base session that `primed` belongs to (a new one after the API changed or a load failed). */
let primedFor: Promise<Session> | null = null;
let primedDone = false;

/** True when an answer can start without loading the model first. */
function isWarm(): boolean {
  return primedDone && primedFor !== null && primedFor === baseSession();
}

function readySession(): Promise<Session> {
  const current = baseSession();
  if (primed === null || primedFor !== current) {
    primedFor = current;
    primedDone = false;
    primed = current
      .then(async (session) => {
        const probe = await session.clone();
        try {
          for await (const _ of probe.promptStreaming(PRIME_PROMPT) as unknown as AsyncIterable<string>) {
            // Only the loading matters, not the answer.
          }
        } finally {
          probe.destroy();
        }
        primedDone = true;
        return session;
      })
      .catch((error: unknown) => {
        primed = null;
        throw error;
      });
  }
  return primed;
}

/** Status for the card; only "available" may create a session (no download from a page). */
export async function aiStatus(): Promise<AiStatus> {
  return checkOnDeviceAi();
}

/** Loads the model in idle time once Explain is on, so the first answer is fast. Never starts a download. */
export async function warmUp(): Promise<boolean> {
  if ((await checkOnDeviceAi()).kind !== 'available') return false;
  try {
    await readySession();
    return true;
  } catch {
    return false;
  }
}

/**
 * The prompt for a request: the explanation, or for a follow-up the earlier
 * conversation (the explanation, then at most the last three questions and
 * answers) and the new question. Each answer is labelled as the model's own.
 */
export function turnText(request: ExplainRequest): string[] {
  const first = buildPrompt(request.selection, request.context, request.depth).user;
  if (request.question === undefined) return [first];
  const turns = [first];
  const history = request.history ?? [];
  const steps = history.length > 4 ? [history[0]!, ...history.slice(-3)] : history;
  for (const step of steps) {
    if (step.question) turns.push(`Follow-up question: ${String(step.question).slice(0, 300)}`);
    turns.push(`Your earlier answer: ${String(step.answer).slice(0, 2000)}`);
  }
  turns.push(`Follow-up question: ${request.question.slice(0, 300)}\nAnswer briefly in plain English, about the same text.`);
  return turns;
}

/** Streams one answer to the port. Stops as soon as the port disconnects (card closed). */
export async function streamAnswer(port: chrome.runtime.Port, request: ExplainRequest): Promise<void> {
  const abort = new AbortController();
  port.onDisconnect.addListener(() => abort.abort());
  const send = (reply: ExplainReply) => {
    if (!abort.signal.aborted) port.postMessage(reply);
  };
  const status = await checkOnDeviceAi();
  if (status.kind !== 'available') {
    send({ type: 'error', reason: 'unavailable', message: status.kind });
    return;
  }
  let session: Session | null = null;
  try {
    // Not warmed up yet (Explain used within seconds of opening the page, or the
    // service worker was restarted): say so, so the card can show "Loading…" and
    // start its 8-second first-word limit once the model is ready.
    if (!isWarm()) {
      send({ type: 'loading' });
      await readySession();
      send({ type: 'ready' });
    }
    session = await (await readySession()).clone({ signal: abort.signal });
    const turns = turnText(request);
    // Earlier turns of a follow-up are replayed as context, the last one is answered.
    const input = turns.join('\n\n');
    // Stop at the depth's word cap: the card gets the answer up to there, and
    // the model is stopped (cheaper and quicker than letting it run on).
    const cap = WORD_CAP[request.depth];
    const stopModel = new AbortController();
    abort.signal.addEventListener('abort', () => stopModel.abort());
    let sent = '';
    try {
      for await (const chunk of session.promptStreaming(input, { signal: stopModel.signal }) as unknown as AsyncIterable<string>) {
        const capped = capAnswer(sent + chunk, cap, sent.length);
        const delta = capped.text.slice(sent.length);
        if (delta !== '') send({ type: 'chunk', text: delta });
        sent = capped.text;
        if (capped.stop) {
          stopModel.abort();
          break;
        }
      }
    } catch (error) {
      if (!stopModel.signal.aborted || abort.signal.aborted) throw error;
    }
    send({ type: 'done' });
  } catch (error) {
    if (!abort.signal.aborted) send({ type: 'error', reason: 'failed', message: error instanceof Error ? error.message : String(error) });
  } finally {
    session?.destroy();
  }
}
