// Typed messages between the content script, extension pages and the service worker.
// Every message has a `type`; ResponseFor maps each type to what the receiver replies.
import { INTERVENTION_IDS, type InterventionId, type InterventionState } from './types';
import type { Definition } from '../features/explain/dictionary';
import type { AiStatus } from './on-device-ai';

// ---------------------------------------------------------------------------
// Messages handled by the service worker (sent with chrome.runtime.sendMessage).

export type Message =
  | { type: 'PING' }
  | { type: 'CONTENT_READY'; url: string }
  | { type: 'SET_BADGE'; count: number; byAdaptLens: number; paused: boolean }
  /** Low-vision magnification for the sender's tab; null gives zoom back to the user. */
  | { type: 'SET_PAGE_ZOOM'; percent: number | null }
  /** Explain card, layer 1: a short definition for a word or short phrase. */
  | { type: 'DEFINE_WORD'; text: string }
  /** Explain card: can Gemini Nano answer right now? */
  | { type: 'AI_STATUS' }
  /** Explain switched on: load the model in idle time (never downloads it). */
  | { type: 'AI_WARM_UP' };

export type MessageType = Message['type'];

export interface ResponseFor {
  PING: { ok: true; from: 'service-worker' };
  CONTENT_READY: { ok: true };
  SET_BADGE: { ok: true };
  SET_PAGE_ZOOM: { ok: boolean };
  DEFINE_WORD: { definition: Definition | null };
  AI_STATUS: { status: AiStatus };
  AI_WARM_UP: { ok: boolean };
}

const MESSAGE_TYPES: readonly MessageType[] = ['PING', 'CONTENT_READY', 'SET_BADGE', 'SET_PAGE_ZOOM', 'DEFINE_WORD', 'AI_STATUS', 'AI_WARM_UP'];

/**
 * Runtime check before trusting a message. chrome.runtime messages are typed `any`,
 * so the receiver validates the shape instead of assuming it.
 */
export function isMessage(value: unknown): value is Message {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Record<string, unknown>;
  if (!MESSAGE_TYPES.includes(candidate.type as MessageType)) return false;

  switch (candidate.type) {
    case 'PING':
    case 'AI_STATUS':
    case 'AI_WARM_UP':
      return true;
    case 'DEFINE_WORD':
      return typeof candidate.text === 'string' && candidate.text.length <= 200;
    case 'CONTENT_READY':
      return typeof candidate.url === 'string';
    case 'SET_BADGE':
      return (
        typeof candidate.count === 'number' &&
        candidate.count >= 0 &&
        typeof candidate.byAdaptLens === 'number' &&
        candidate.byAdaptLens >= 0 &&
        typeof candidate.paused === 'boolean'
      );
    case 'SET_PAGE_ZOOM':
      return (
        candidate.percent === null ||
        (typeof candidate.percent === 'number' && candidate.percent >= 100 && candidate.percent <= 300)
      );
    default:
      return false;
  }
}

/** Sends a message to the service worker and returns its typed reply. */
export async function sendToBackground<M extends Message>(
  message: M,
): Promise<ResponseFor[M['type']]> {
  return (await chrome.runtime.sendMessage(message)) as ResponseFor[M['type']];
}

// ---------------------------------------------------------------------------
// Messages handled by the content script in one tab (sent with chrome.tabs.sendMessage).

export type TabMessage =
  /** "Is the content script running on this tab?" No reply means it is not. */
  | { type: 'PING_CONTENT' }
  | { type: 'GET_INTERVENTIONS' }
  /** Starts "Flag a problem" on the page (M8). */
  | { type: 'START_FLAGGING' }
  /** Panic button (demo phase): undo everything AdaptLens shows on the page, at once. */
  | { type: 'RESTORE_PAGE' }
  /** The "Explain the selection" keyboard command (chrome://extensions/shortcuts). */
  | { type: 'EXPLAIN_SELECTION' }
  /** The "Open the command box" keyboard command (feature C). */
  | { type: 'OPEN_COMMAND_BOX' }
  /** Start studying: open the study session's to-do list on this tab (feature E, popup). */
  | { type: 'OPEN_STUDY' }
  | {
      type: 'TOGGLE_INTERVENTION';
      id: InterventionId;
      on: boolean;
      /** Only the fields to change; the content script fills in the rest. */
      options?: Record<string, unknown>;
    };

export type TabMessageType = TabMessage['type'];

export type TabResponseFor = {
  PING_CONTENT: { ok: true };
  GET_INTERVENTIONS: InterventionState;
  START_FLAGGING: { ok: boolean };
  RESTORE_PAGE: InterventionState & { ok: boolean };
  EXPLAIN_SELECTION: { ok: boolean };
  OPEN_COMMAND_BOX: { ok: boolean };
  OPEN_STUDY: { ok: boolean; reason?: string };
  TOGGLE_INTERVENTION: InterventionState & { ok: boolean; reason?: string };
};

export function isInterventionId(value: unknown): value is InterventionId {
  return INTERVENTION_IDS.includes(value as InterventionId);
}

export function isTabMessage(value: unknown): value is TabMessage {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Record<string, unknown>;

  switch (candidate.type) {
    case 'PING_CONTENT':
    case 'GET_INTERVENTIONS':
    case 'START_FLAGGING':
    case 'RESTORE_PAGE':
    case 'EXPLAIN_SELECTION':
    case 'OPEN_COMMAND_BOX':
      return true;
    case 'OPEN_STUDY':
      return true;
    case 'TOGGLE_INTERVENTION':
      return (
        isInterventionId(candidate.id) &&
        typeof candidate.on === 'boolean' &&
        (candidate.options === undefined ||
          (typeof candidate.options === 'object' && candidate.options !== null))
      );
    default:
      return false;
  }
}

/** Sends a message to the content script in one tab and returns its typed reply. */
export async function sendToTab<M extends TabMessage>(
  tabId: number,
  message: M,
): Promise<TabResponseFor[M['type']]> {
  return (await chrome.tabs.sendMessage(tabId, message)) as TabResponseFor[M['type']];
}
