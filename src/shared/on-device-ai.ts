// Chrome's built-in on-device AI (Gemini Nano through the Prompt API,
// `LanguageModel`), feature B step 0: is it there, and in what state?
//
// Nothing here sends anything anywhere. The model runs inside Chrome on this
// device; the only network use is Chrome's own one-time download of the
// model, which Chrome manages and only starts after the user asks for it
// (a click: Chrome requires user activation for that).
//
// Chrome ships no TypeScript types for this API in our setup (the
// @types/dom-chromium-ai package would be a new dependency), so the small part
// we use is declared here.
import { TIMEOUTS, withTimeout } from './async';

/** The states `LanguageModel.availability()` returns (developer.chrome.com/docs/ai/prompt-api). */
export type ModelAvailability = 'unavailable' | 'downloadable' | 'downloading' | 'available';

/** What AdaptLens shows: the API's state, or why it could not be asked. */
export type AiStatus =
  | { kind: 'no-api' }
  | { kind: ModelAvailability }
  | { kind: 'error'; message: string };

interface LanguageModelOptions {
  expectedInputs?: { type: 'text'; languages: string[] }[];
  expectedOutputs?: { type: 'text'; languages: string[] }[];
  monitor?: (monitor: EventTarget) => void;
  signal?: AbortSignal;
}

export interface LanguageModelSession {
  destroy(): void;
}

interface LanguageModelStatic {
  availability(options?: LanguageModelOptions): Promise<ModelAvailability>;
  create(options?: LanguageModelOptions): Promise<LanguageModelSession>;
}

/** English in and out: what the Explain card asks for first. */
export const ENGLISH: LanguageModelOptions = {
  expectedInputs: [{ type: 'text', languages: ['en'] }],
  expectedOutputs: [{ type: 'text', languages: ['en'] }],
};

const STATES: readonly string[] = ['unavailable', 'downloadable', 'downloading', 'available'];

/** The Prompt API, if this browser has it (Chrome 138+ in extensions). */
export function languageModel(scope: object = globalThis): LanguageModelStatic | null {
  const candidate = (scope as { LanguageModel?: unknown }).LanguageModel;
  return typeof candidate === 'function' || (typeof candidate === 'object' && candidate !== null)
    ? (candidate as LanguageModelStatic)
    : null;
}

/** Asks Chrome for the model's state, with a time limit. Never throws. */
export async function checkOnDeviceAi(scope: object = globalThis): Promise<AiStatus> {
  const api = languageModel(scope);
  if (api === null || typeof api.availability !== 'function') return { kind: 'no-api' };
  try {
    const state = await withTimeout(api.availability(ENGLISH), TIMEOUTS.tabReplyMs, 'Checking on-device AI');
    return STATES.includes(state) ? { kind: state } : { kind: 'error', message: `unknown state "${String(state)}"` };
  } catch (error) {
    return { kind: 'error', message: error instanceof Error ? error.message : String(error) };
  }
}

/** One plain line for each state, for the dashboard. */
export function aiStatusText(status: AiStatus): string {
  switch (status.kind) {
    case 'available':
      return 'Ready. Gemini Nano runs on this device; "Explain more" will send nothing anywhere.';
    case 'downloadable':
      return 'This computer can run it, but Chrome has not downloaded the model yet (a one-time download of a few GB, kept on this device).';
    case 'downloading':
      return 'Chrome is downloading the model. It works once the download has finished.';
    case 'unavailable':
      return "Chrome says its on-device model can't run here. Either the computer is below what it needs (more than 4 GB of graphics memory, or 16 GB of memory and 4 processor cores, and 22 GB of free disk space), or this browser has no Gemini Nano (Chromium test builds). Word definitions still work.";
    case 'no-api':
      return "This browser has no built-in AI. It needs Chrome 138 or later on Windows, macOS, Linux or a Chromebook Plus. Word definitions still work.";
    case 'error':
      return `Couldn't check (${status.message}). Word definitions still work.`;
  }
}

/**
 * Starts Chrome's one-time model download. Must run from a click (Chrome
 * requires user activation). Reports progress 0–1; resolves when the model is
 * ready. The session it creates is closed straight away: this only fetches
 * the model.
 */
export async function startModelDownload(onProgress: (loaded: number) => void, signal?: AbortSignal): Promise<void> {
  const api = languageModel();
  if (api === null) throw new Error('no built-in AI in this browser');
  const session = await api.create({
    ...ENGLISH,
    signal,
    monitor(monitor) {
      monitor.addEventListener('downloadprogress', (event) => onProgress((event as Event & { loaded: number }).loaded));
    },
  });
  session.destroy();
}
