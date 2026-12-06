// The contract every intervention follows, plus small helpers they share.
import type { ApplyResult, InterventionId } from '../../shared/types';

export interface Intervention<O> {
  readonly id: InterventionId;
  readonly defaults: O;
  /**
   * True when the intervention changes how the page's text itself is presented
   * (reader view). The controller (M5) never applies these automatically.
   */
  readonly changesText: boolean;
  /**
   * Applies the intervention, or updates it to new options if it is already on.
   * Idempotent: applying the same options twice changes nothing the second time.
   */
  apply(options: O): ApplyResult;
  /** Removes every trace of the intervention from the page. Safe to call when inactive. */
  undo(): void;
  isActive(): boolean;
  /** The options in use, or null when inactive. */
  currentOptions(): O | null;
  /** Re-applies after the page changed its own DOM (called by the SPA observer). */
  refresh(): void;
}

/**
 * Builds a full options object from defaults plus whatever fields a message sent.
 * Fields with the wrong type are ignored, because messages are untrusted input.
 */
export function mergeOptions<O extends object>(base: O, raw: unknown): O {
  const result = { ...base };
  if (typeof raw !== 'object' || raw === null) return result;
  const source = raw as Record<string, unknown>;
  for (const key of Object.keys(base) as (keyof O & string)[]) {
    const value = source[key];
    if (value !== undefined && typeof value === typeof base[key]) {
      result[key] = value as O[keyof O & string];
    }
  }
  return result;
}

export function clamp(value: number, min: number, max: number): number {
  if (Number.isNaN(value)) return min;
  return Math.min(max, Math.max(min, value));
}

// ---------------------------------------------------------------------------
// Change notifications. Interventions can switch themselves off (reader view's
// Close button, the end of a focus session), so the content script listens
// here to update the badge and the SPA observer.

/** endedId is set when an intervention switched itself off (so other tabs can follow). */
type ChangeListener = (endedId?: InterventionId) => void;
const changeListeners = new Set<ChangeListener>();

export function onInterventionsChanged(listener: ChangeListener): () => void {
  changeListeners.add(listener);
  return () => changeListeners.delete(listener);
}

export function notifyInterventionsChanged(endedId?: InterventionId): void {
  for (const listener of changeListeners) listener(endedId);
}
