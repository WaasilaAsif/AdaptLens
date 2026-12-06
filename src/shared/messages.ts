// Typed messages between the content script, extension pages and the service worker.
// Every message has a `type`; ResponseFor maps each type to what the receiver replies.

export type Message =
  | { type: 'PING' }
  | { type: 'CONTENT_READY'; url: string }
  | { type: 'SET_BADGE'; count: number };

export type MessageType = Message['type'];

export interface ResponseFor {
  PING: { ok: true; from: 'service-worker' };
  CONTENT_READY: { ok: true };
  SET_BADGE: { ok: true };
}

const MESSAGE_TYPES: readonly MessageType[] = ['PING', 'CONTENT_READY', 'SET_BADGE'];

/**
 * Runtime check before trusting a message. chrome.runtime messages are typed `any`,
 * so the service worker validates the shape instead of assuming it.
 */
export function isMessage(value: unknown): value is Message {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Record<string, unknown>;
  if (!MESSAGE_TYPES.includes(candidate.type as MessageType)) return false;

  switch (candidate.type) {
    case 'PING':
      return true;
    case 'CONTENT_READY':
      return typeof candidate.url === 'string';
    case 'SET_BADGE':
      return typeof candidate.count === 'number' && candidate.count >= 0;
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
