// Feature C: typed requests through the bandit and controller, the command
// box's action list, and what it stores (recent actions, confirmed examples).
import { describe, expect, it } from 'vitest';
import { chooseForIntent, INTENT_CANDIDATES, intentCounts } from '../../src/intelligence/bandit';
import { decide, type ControllerInput } from '../../src/intelligence/controller';
import { INITIAL_STATE, recordIntentOutcome } from '../../src/intelligence/user-model';
import {
  addIntentExample,
  MAX_INTENT_EXAMPLES,
  MAX_RECENT_COMMANDS,
  migrateUserModel,
  rememberCommand,
  sanitiseCommands,
} from '../../src/shared/storage';
import { COMMANDS, exactCommand, INTENT_TEXT, listCommands, turnOffCommand } from '../../src/features/commands/actions';
import { INTENT_NAMES, INTERVENTION_IDS, type CommandMemory, type StoredUserModel } from '../../src/shared/types';
import { requestedText } from '../../src/intelligence/explain';

const empty = (): StoredUserModel => ({ version: 2, traits: [], preferences: {}, blocked: {}, options: {} });

/** A seeded random number generator, so sampling tests are repeatable. */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

function share(model: StoredUserModel, runs = 2000): Record<string, number> {
  const random = seeded(7);
  const counts: Record<string, number> = {};
  for (let i = 0; i < runs; i++) {
    const choice = chooseForIntent(model, { intent: 'declutter', category: 'news', active: [] }, random);
    if (choice) counts[choice.id] = (counts[choice.id] ?? 0) + 1;
  }
  return Object.fromEntries(Object.entries(counts).map(([id, n]) => [id, n / runs]));
}

describe('typed requests in the bandit', () => {
  it('every adaptation request has candidates, and every candidate is a real adaptation', () => {
    for (const intent of ['declutter', 'focus', 'bigger-text', 'more-contrast', 'easier-reading', 'too-bright'] as const) {
      const candidates = INTENT_CANDIDATES[intent] ?? [];
      expect(candidates.length).toBeGreaterThan(0);
      for (const id of candidates) expect(INTERVENTION_IDS).toContain(id);
    }
    // Requests that are not adaptations never reach the bandit.
    expect(INTENT_CANDIDATES['read-aloud']).toBeUndefined();
    expect(INTENT_CANDIDATES.undo).toBeUndefined();
  });

  it('with nothing learned, "too cluttered" usually means focus mode (prior 2:1)', () => {
    const shares = share(empty());
    expect(shares['focus-mode']).toBeGreaterThan(0.55);
    expect(shares['focus-mode']).toBeLessThan(0.8);
    expect(shares['reader-view']).toBeGreaterThan(0.2);
  });

  it('learns per user: after undoing focus mode and keeping reader view, reader view wins', () => {
    let model = empty();
    for (let i = 0; i < 5; i++) {
      model = recordIntentOutcome(model, 'declutter', 'focus-mode', 'undone');
      model = recordIntentOutcome(model, 'declutter', 'reader-view', 'kept');
    }
    expect(intentCounts(model, 'declutter', 'reader-view', false)).toEqual({ kept: 6, undone: 1 });
    expect(share(model)['reader-view']).toBeGreaterThan(0.9);
    // Learning for "too cluttered" does not change the struggle-based preferences.
    expect(model.preferences).toEqual({});
  });

  it('skips adaptations already on; null when everything asked for is on', () => {
    const one = chooseForIntent(empty(), { intent: 'declutter', category: 'news', active: ['focus-mode'] }, seeded(1));
    expect(one?.id).toBe('reader-view');
    expect(chooseForIntent(empty(), { intent: 'declutter', category: 'news', active: ['focus-mode', 'reader-view'] })).toBeNull();
  });

  it('prefers adaptations not blocked here, but a request still works when all are blocked', () => {
    const model: StoredUserModel = { ...empty(), blocked: { news: ['focus-mode'] } };
    for (let i = 0; i < 20; i++) expect(chooseForIntent(model, { intent: 'declutter', category: 'news', active: [] }, seeded(i))?.id).toBe('reader-view');
    const all: StoredUserModel = { ...empty(), blocked: { news: ['low-vision'] } };
    expect(chooseForIntent(all, { intent: 'bigger-text', category: 'news', active: [] })?.id).toBe('low-vision');
  });

  it('"more contrast" is its own request, answered by low-vision mode, and learned separately from "bigger text"', () => {
    expect(chooseForIntent(empty(), { intent: 'more-contrast', category: 'news', active: [] })?.id).toBe('low-vision');
    const model = recordIntentOutcome(empty(), 'more-contrast', 'low-vision', 'kept');
    expect(intentCounts(model, 'more-contrast', 'low-vision', true)).toEqual({ kept: 3, undone: 1 });
    expect(intentCounts(model, 'bigger-text', 'low-vision', true)).toEqual({ kept: 2, undone: 1 });
    expect(migrateUserModel(JSON.parse(JSON.stringify(model))).intentPrefs).toEqual({ 'more-contrast': { 'low-vision': { kept: 1, undone: 0 } } });
  });

  it('an exact command names one adaptation and skips the choice', () => {
    for (let i = 0; i < 10; i++) {
      expect(chooseForIntent(empty(), { intent: 'declutter', category: 'news', active: [], only: 'reader-view' }, seeded(i))?.id).toBe('reader-view');
    }
  });
});

function request(patch: Partial<ControllerInput> = {}): ControllerInput {
  return {
    level: 'manual',
    paused: false,
    struggle: INITIAL_STATE,
    pageDifficulty: null,
    choice: { id: 'focus-mode', sample: 0.6, expected: 0.66, kept: 2, undone: 1 },
    choiceChangesText: false,
    interruption: {
      typing: true,
      ownUiShowing: true,
      mediaPlaying: true,
      msSincePageLoad: 0,
      msSinceLastAction: 0,
      lastWasRejected: true,
      actionsThisPage: 99,
    },
    request: true,
    ...patch,
  };
}

describe('typed requests in the controller', () => {
  it('applies what the user asked for, at any automation level and despite cooldown or limits', () => {
    const decision = decide(request());
    expect(decision.kind).toBe('apply');
    if (decision.kind === 'apply') expect(decision.basis).toBe('request');
  });

  it('still waits on a paused site, or when what was asked for is already on', () => {
    expect(decide(request({ paused: true })).kind).toBe('wait');
    expect(decide(request({ choice: null })).kind).toBe('wait');
  });

  it('the toast quotes the request, shortened when long', () => {
    expect(requestedText('reader-view', 'this is too cluttered')).toBe('Reader view is on for this tab, because you asked: "this is too cluttered".');
    expect(requestedText('focus-mode', 'x'.repeat(100))).toContain('…".');
  });
});

describe('command box actions', () => {
  it('covers every request, with a "Did you mean" wording for each', () => {
    for (const intent of INTENT_NAMES) {
      // An action for it in the list: its own, or the adaptation that answers it (more-contrast → Low-vision mode).
      const candidates = INTENT_CANDIDATES[intent] ?? [];
      expect(COMMANDS.some((command) => command.intent === intent || (command.adaptation !== undefined && candidates.includes(command.adaptation)))).toBe(true);
      expect(INTENT_TEXT[intent].length).toBeGreaterThan(0);
    }
    expect(new Set(COMMANDS.map((command) => command.id)).size).toBe(COMMANDS.length);
  });

  it('an exact action name runs it, in any case and spacing; partial names do not', () => {
    expect(exactCommand('  focus   MODE ')?.id).toBe('focus-mode');
    expect(exactCommand('read aloud')?.intent).toBe('read-aloud');
    expect(exactCommand('focus')).toBeNull();
    expect(exactCommand('Focus mode', COMMANDS.filter((command) => command.id !== 'focus-mode'))).toBeNull();
  });

  it('lists recently used actions first, then the rest; typing filters both', () => {
    const { recent, other } = listCommands('', ['restore', 'reader-view']);
    expect(recent.map((command) => command.id)).toEqual(['restore', 'reader-view']);
    expect(other).toHaveLength(COMMANDS.length - 2);
    const filtered = listCommands('mode', ['restore', 'focus-mode']);
    expect(filtered.recent.map((command) => command.id)).toEqual(['focus-mode']);
    expect(filtered.other.every((command) => command.label.toLowerCase().includes('mode'))).toBe(true);
  });
});

describe('switching off from the command box', () => {
  const off = (text: string) => turnOffCommand(text)?.id ?? null;

  it('finds the named action when the text asks for it off, in all three languages', () => {
    expect(off('turn off focus mode')).toBe('focus-mode');
    expect(off('Focus mode off')).toBe('focus-mode');
    expect(off('ruler off')).toBe('reading-ruler');
    expect(off('switch off the reading ruler')).toBe('reading-ruler');
    expect(off('close reader view')).toBe('reader-view');
    expect(off('disable low vision')).toBe('low-vision');
    expect(off('migraine mode off please')).toBe('migraine');
    expect(off('stop reading')).toBe('read-aloud');
    expect(off('focus mode band karo')).toBe('focus-mode');
    expect(off('ruler hatao')).toBe('reading-ruler');
    expect(off('focus mode ra khamosh kon')).toBe('focus-mode');
  });

  it('leaves everything else to the classifier', () => {
    expect(off('ads hatao please')).toBeNull(); // declutter, not "off"
    expect(off('focus mode')).toBeNull(); // the name alone: a toggle, handled by its exact name
    expect(off('this is too cluttered')).toBeNull();
    expect(off('i keep losing my place')).toBeNull();
    expect(off('turn it off')).toBeNull(); // no name: "undo" is for that
    expect(off('offline reading profile')).toBeNull(); // "off" only as a whole word
  });
});

describe('what the command box stores', () => {
  it('remembers recent actions, most recent first, without repeats, capped', () => {
    let memory: CommandMemory = { recent: [], examples: [] };
    for (const id of ['a', 'b', 'c', 'a', 'd', 'e', 'f']) memory = rememberCommand(memory, id);
    expect(memory.recent).toEqual(['f', 'e', 'd', 'a', 'c'].slice(0, MAX_RECENT_COMMANDS));
  });

  it('keeps confirmed phrases as labelled examples, trimmed and capped', () => {
    let memory = { recent: [], examples: [] } as ReturnType<typeof sanitiseCommands>;
    memory = addIntentExample(memory, '  too much going on  ', 'declutter', new Date('2026-12-19T10:00:00Z'));
    expect(memory.examples).toEqual([{ text: 'too much going on', intent: 'declutter', at: '2026-12-19T10:00:00.000Z' }]);
    expect(addIntentExample(memory, '   ', 'focus')).toBe(memory);
    for (let i = 0; i < MAX_INTENT_EXAMPLES + 5; i++) memory = addIntentExample(memory, `phrase ${i}`, 'focus');
    expect(memory.examples).toHaveLength(MAX_INTENT_EXAMPLES);
    expect(memory.examples.at(-1)?.text).toBe(`phrase ${MAX_INTENT_EXAMPLES + 4}`);
  });

  it('sanitises what is read back: damaged entries are dropped', () => {
    expect(sanitiseCommands(null)).toEqual({ recent: [], examples: [] });
    expect(sanitiseCommands('x')).toEqual({ recent: [], examples: [] });
    const clean = sanitiseCommands({
      recent: ['focus-mode', 7, 'focus-mode', '<script>', 'restore'],
      examples: [
        { text: 'too busy', intent: 'declutter', at: '2026-12-19T10:00:00Z' },
        { text: 'x', intent: 'make-coffee', at: '2026-12-19T10:00:00Z' },
        { text: '', intent: 'focus', at: '2026-12-19T10:00:00Z' },
        { text: 'ok', intent: 'focus', at: 'yesterday' },
        { text: 'y'.repeat(500), intent: 'focus', at: '2026-12-19T10:00:00Z' },
        { text: 'set a timer', intent: 'study', at: '2026-12-19T10:00:00Z' },
        'nope',
      ],
    });
    expect(clean.recent).toEqual(['focus-mode', 'restore']);
    expect(clean.examples.map((example) => example.intent)).toEqual(['declutter', 'focus', 'study']);
    expect(clean.examples[1]?.text).toHaveLength(200);
  });

  it('learned request preferences survive a round trip and damaged ones are dropped', () => {
    const model = recordIntentOutcome(empty(), 'declutter', 'reader-view', 'kept');
    expect(migrateUserModel(JSON.parse(JSON.stringify(model))).intentPrefs).toEqual({ declutter: { 'reader-view': { kept: 1, undone: 0 } } });
    const damaged = migrateUserModel({ ...empty(), intentPrefs: { declutter: { 'reader-view': { kept: -4, undone: 1e9 }, nope: { kept: 1 } }, unknown: {} } });
    expect(damaged.intentPrefs).toEqual({ declutter: { 'reader-view': { kept: 0, undone: 1000 } } });
    // Nothing learned: the field is absent, so older models keep their exact shape.
    expect('intentPrefs' in migrateUserModel(empty())).toBe(false);
  });
});
