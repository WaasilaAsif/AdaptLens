// Messages between the Explain card (content script) and the service worker,
// which runs Gemini Nano. One port per answer: the card disconnects it to cancel.
import { EXPLAIN_DEPTHS, type ExplainDepth } from '../../shared/types';

export const EXPLAIN_PORT = 'adaptlens-explain';

/** What the page sends on the port. */
export interface ExplainRequest {
  type: 'explain';
  selection: string;
  context: string;
  depth: ExplainDepth;
  /** Earlier questions and answers in this card (the follow-up extra). */
  history?: { question: string; answer: string }[];
  question?: string;
}

/** What the service worker sends back: pieces of the answer, then done or an error. */
export type ExplainReply =
  /** The model is being loaded first (cold start); the first-word limit starts at "ready". */
  | { type: 'loading' }
  | { type: 'ready' }
  | { type: 'chunk'; text: string }
  | { type: 'done' }
  | { type: 'error'; reason: 'unavailable' | 'failed'; message: string };

export function isExplainRequest(value: unknown): value is ExplainRequest {
  if (typeof value !== 'object' || value === null) return false;
  const request = value as Record<string, unknown>;
  return (
    request.type === 'explain' &&
    typeof request.selection === 'string' &&
    typeof request.context === 'string' &&
    EXPLAIN_DEPTHS.includes(request.depth as ExplainDepth) &&
    (request.question === undefined || typeof request.question === 'string') &&
    (request.history === undefined || Array.isArray(request.history))
  );
}

