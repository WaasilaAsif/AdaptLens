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
import { flagOn } from '../../shared/flags';
import { CALM_FAILURE, reportError, safely } from '../guard';
import { focusMode } from './focus-mode';
import { lowVision } from './low-vision';
import { migraineMode } from './migraine';
import { readingProfile } from './profiles';
import { readerView } from './reader-view';
import { readingRuler } from './reading-ruler';

type Registry = { [K in InterventionId]: Intervention<InterventionOptions[K]> };

export const interventions: Registry = {
  'reading-profile': readingProfile,
  'focus-mode': focusMode,
  'reading-ruler': readingRuler,
  'low-vision': lowVision,
  migraine: migraineMode,
  'reader-view': readerView,
};

function applyWithOptions<K extends InterventionId>(id: K, rawOptions: unknown): ApplyResult {
  const intervention: Intervention<InterventionOptions[K]> = interventions[id];
  // Start from the options in use, so changing one field keeps the others.
  const base = intervention.currentOptions() ?? intervention.defaults;
  return intervention.apply(mergeOptions(base, rawOptions));
}

/**
 * Adaptations AdaptLens applied by itself on this tab (M5). They are not saved
 * for all tabs, so syncing with the saved adaptations must leave them alone.
 */
const localIds = new Set<InterventionId>();

/** Turns one intervention on (with optional partial options) or off. */
export function toggleIntervention(id: InterventionId, on: boolean, rawOptions?: unknown): ApplyResult {
  if (!on) {
    localIds.delete(id);
    try {
      interventions[id].undo();
      return { ok: true };
    } catch (error) {
      reportError(`could not switch off ${id}`, error);
      return { ok: false, reason: CALM_FAILURE };
    }
  }
  // Switched off in the Developer section (demo phase): never applied, from anywhere.
  if (!flagOn(id)) {
    interventions[id].undo();
    return { ok: false, reason: 'This adaptation is switched off for now.' };
  }
  try {
    return applyWithOptions(id, rawOptions);
  } catch (error) {
    // A page we cannot handle must never be left half-changed: undo what apply() did so far.
    reportError(`could not apply ${id}`, error);
    safely(`could not undo ${id} after a failed apply`, () => interventions[id].undo());
    return { ok: false, reason: CALM_FAILURE };
  }
}

/** Applies an adaptation on this tab only (an automatic change or an accepted suggestion). */
export function applyLocally(id: InterventionId, rawOptions?: unknown): ApplyResult {
  const wasActive = interventions[id].isActive();
  const result = toggleIntervention(id, true, rawOptions);
  // Something already on (e.g. switched on in the popup) stays the user's, not ours.
  if (result.ok && !wasActive) localIds.add(id);
  return result;
}

export function isLocal(id: InterventionId): boolean {
  return localIds.has(id) && interventions[id].isActive();
}

export function activeIds(): InterventionId[] {
  return INTERVENTION_IDS.filter((id) => interventions[id].isActive());
}

export function getInterventionState(paused = false): InterventionState {
  const options: Partial<InterventionOptions> = {};
  for (const id of activeIds()) {
    // Each entry is typed by its own id; the cast only tells TypeScript that the pairing holds.
    (options as Record<InterventionId, unknown>)[id] = interventions[id].currentOptions();
  }
  return {
    active: activeIds(),
    options,
    local: activeIds().filter(isLocal),
    hostname: location.hostname,
    paused,
  };
}

export function refreshActive(): void {
  for (const id of activeIds()) interventions[id].refresh();
}

export function undoAll(): void {
  // Each one on its own: one failing undo must not leave the others on the page.
  for (const id of INTERVENTION_IDS) safely(`could not undo ${id}`, () => interventions[id].undo());
  localIds.clear();
}

/**
 * Makes this page match the adaptations saved for all tabs: applies saved ones
 * (or updates their options) and undoes ones that are no longer saved.
 * Reader view is per tab and is left alone, and so are adaptations AdaptLens
 * applied on this tab only.
 */
export function syncWithSaved(saved: Partial<InterventionOptions>): void {
  for (const id of SHARED_IDS) {
    const options = saved[id];
    if (options !== undefined && flagOn(id)) {
      // Saved for all tabs now: it is the user's choice, no longer a local one.
      localIds.delete(id);
      toggleIntervention(id, true, options);
    } else if (interventions[id].isActive() && !localIds.has(id)) {
      interventions[id].undo();
    }
  }
}
