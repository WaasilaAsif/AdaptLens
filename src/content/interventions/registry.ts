// All interventions by id, plus the operations the content script needs:
// toggle one, report state, refresh all after an SPA re-render.
import type {
  ApplyResult,
  InterventionId,
  InterventionOptions,
  InterventionState,
} from '../../shared/types';
import { INTERVENTION_IDS, SHARED_IDS } from '../../shared/types';
import { mergeOptions, type Intervention } from './contract';
import { focusMode } from './focus-mode';
import { lowVision } from './low-vision';
import { readingProfile } from './profiles';
import { readerView } from './reader-view';
import { readingRuler } from './reading-ruler';

type Registry = { [K in InterventionId]: Intervention<InterventionOptions[K]> };

export const interventions: Registry = {
  'reading-profile': readingProfile,
  'focus-mode': focusMode,
  'reading-ruler': readingRuler,
  'low-vision': lowVision,
  'reader-view': readerView,
};

function applyWithOptions<K extends InterventionId>(id: K, rawOptions: unknown): ApplyResult {
  const intervention: Intervention<InterventionOptions[K]> = interventions[id];
  // Start from the options in use, so changing one field keeps the others.
  const base = intervention.currentOptions() ?? intervention.defaults;
  return intervention.apply(mergeOptions(base, rawOptions));
}

/** Turns one intervention on (with optional partial options) or off. */
export function toggleIntervention(id: InterventionId, on: boolean, rawOptions?: unknown): ApplyResult {
  if (!on) {
    interventions[id].undo();
    return { ok: true };
  }
  try {
    return applyWithOptions(id, rawOptions);
  } catch (error) {
    // A page we cannot handle must never be left half-changed.
    interventions[id].undo();
    return { ok: false, reason: `Could not apply: ${String(error)}` };
  }
}

export function activeIds(): InterventionId[] {
  return INTERVENTION_IDS.filter((id) => interventions[id].isActive());
}

export function getInterventionState(): InterventionState {
  const options: Partial<InterventionOptions> = {};
  for (const id of activeIds()) {
    // Each entry is typed by its own id; the cast only tells TypeScript that the pairing holds.
    (options as Record<InterventionId, unknown>)[id] = interventions[id].currentOptions();
  }
  return { active: activeIds(), options };
}

export function refreshActive(): void {
  for (const id of activeIds()) interventions[id].refresh();
}

export function undoAll(): void {
  for (const id of INTERVENTION_IDS) interventions[id].undo();
}

/**
 * Makes this page match the adaptations saved for all tabs: applies saved ones
 * (or updates their options) and undoes ones that are no longer saved.
 * Reader view is per tab and is left alone.
 */
export function syncWithSaved(saved: Partial<InterventionOptions>): void {
  for (const id of SHARED_IDS) {
    const options = saved[id];
    if (options !== undefined) toggleIntervention(id, true, options);
    else if (interventions[id].isActive()) interventions[id].undo();
  }
}
