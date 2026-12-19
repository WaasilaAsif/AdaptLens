// Focus coach (feature E): how likely the reader has drifted away from what
// they set out to study, from signals AdaptLens already measures.
//
// Four signals, each scaled 0–1:
//   - coming back to the tab after a stretch away (5 s → 0, 15 s or more → 1);
//   - switching tabs in the last minute (3 or more → 1);
//   - time on the tab with no mouse, key or scroll input (idle share of the last minute);
//   - dwell without progress: on the tab, but the reading position has not moved
//     forward for a while (60 s → 0, 3 min → 1). A dense paragraph can take a
//     minute, so the stall starts counting only after that.
//
//     raw = max(return, 0.35 × switches + 0.2 × hidden share + 0.2 × idle + 0.25 × stall)
//
// Coming back after a stretch away is the clearest sign on its own; the others
// add up. The raw score is smoothed (60 % new, 40 % old) with hysteresis: the
// reader counts as drifting from 0.5 and as back on track below 0.3, so one
// noisy second does not flip it. Each start of drifting is a "drift moment".
// Pure functions: everything is passed in, so every rule is unit-tested.

export interface DriftSignals {
  /** Tab switches in the last minute. */
  tabSwitches: number;
  /** Share of the last minute the tab was hidden, 0–1. */
  hiddenFraction: number;
  /** Share of the visible time with no input for 10 s or more, 0–1. */
  idleFraction: number;
  /** Visible time since the reading position last moved forward. */
  msSinceProgress: number;
  /** When the tab came back into view in the last few seconds: how long it was away. Otherwise 0. */
  msAwayBeforeReturn: number;
}

export interface DriftState {
  /** Smoothed score, 0–1. */
  score: number;
  drifting: boolean;
  /** How many times the reader started drifting in this session. */
  moments: number;
}

export const DRIFT_WEIGHTS = { switches: 0.35, hidden: 0.2, idle: 0.2, stall: 0.25 } as const;
export const DRIFT_ENTER = 0.5;
export const DRIFT_LEAVE = 0.3;
export const SMOOTHING = 0.6;
export const RETURN_FROM_MS = 5_000;
export const RETURN_FULL_MS = 15_000;
export const STALL_FROM_MS = 60_000;
export const STALL_FULL_MS = 180_000;
export const SWITCHES_FULL = 3;

export const INITIAL_DRIFT: DriftState = { score: 0, drifting: false, moments: 0 };

const clamp01 = (value: number): number => (Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0);
const ramp = (value: number, from: number, full: number): number => clamp01((value - from) / (full - from));

/** The parts of the score, for the explanation and the feature panel. */
export function driftParts(signals: DriftSignals): { return: number; switches: number; hidden: number; idle: number; stall: number } {
  return {
    return: ramp(signals.msAwayBeforeReturn, RETURN_FROM_MS, RETURN_FULL_MS),
    switches: clamp01(signals.tabSwitches / SWITCHES_FULL),
    hidden: clamp01(signals.hiddenFraction),
    idle: clamp01(signals.idleFraction),
    stall: ramp(signals.msSinceProgress, STALL_FROM_MS, STALL_FULL_MS),
  };
}

export function driftScore(signals: DriftSignals): number {
  const parts = driftParts(signals);
  const added =
    DRIFT_WEIGHTS.switches * parts.switches +
    DRIFT_WEIGHTS.hidden * parts.hidden +
    DRIFT_WEIGHTS.idle * parts.idle +
    DRIFT_WEIGHTS.stall * parts.stall;
  return clamp01(Math.max(parts.return, added));
}

/** One step (about a second): smooth the raw score and update drifting with hysteresis. */
export function updateDrift(state: DriftState, raw: number): DriftState {
  const score = clamp01(SMOOTHING * clamp01(raw) + (1 - SMOOTHING) * state.score);
  if (!state.drifting && score >= DRIFT_ENTER) return { score, drifting: true, moments: state.moments + 1 };
  if (state.drifting && score < DRIFT_LEAVE) return { score, drifting: false, moments: state.moments };
  return { score, drifting: state.drifting, moments: state.moments };
}

/** The strongest reason, in words, for the nudge's "why" line. */
export function driftReason(signals: DriftSignals): string {
  const parts = driftParts(signals);
  if (parts.return >= 0.5) return 'you were away from this tab for a while';
  const weighted: [number, string][] = [
    [DRIFT_WEIGHTS.switches * parts.switches, 'you switched tabs several times'],
    [DRIFT_WEIGHTS.hidden * parts.hidden, 'this tab was in the background for a while'],
    [DRIFT_WEIGHTS.idle * parts.idle, 'there was no scrolling or typing for a while'],
    [DRIFT_WEIGHTS.stall * parts.stall, 'your place on the page has not moved for a few minutes'],
  ];
  weighted.sort((a, b) => b[0] - a[0]);
  return weighted[0]![1];
}

/**
 * How likely a nudge is welcome for this reader: the mean of Beta(kept + 2, undone + 1).
 * It starts at 2/3 (most people starting a session with the coach on want it),
 * and every "Not now" lowers it.
 */
export function nudgeWelcome(counts: { kept: number; undone: number }): number {
  return (counts.kept + 2) / (counts.kept + counts.undone + 3);
}
