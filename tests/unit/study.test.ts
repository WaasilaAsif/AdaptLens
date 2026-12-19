// Study sessions (feature E): drift score, the nudge decision, the to-do list and storage.
import { describe, expect, it } from 'vitest';
import {
  DRIFT_ENTER,
  driftReason,
  driftScore,
  INITIAL_DRIFT,
  nudgeWelcome,
  updateDrift,
  type DriftSignals,
} from '../../src/intelligence/drift';
import { COOLDOWN_AFTER_NO_MS, COOLDOWN_MS, decideNudge, MAX_NUDGES_PER_SESSION, type NudgeInput } from '../../src/intelligence/controller';
import { nextTask, pageHash, parseTask, taskLabel, taskMinutes, timeAnnouncement } from '../../src/features/study/notes';
import { DEFAULT_TASK_MINUTES, MAX_TASKS, MAX_TASK_MINUTES, rememberPosition, sanitiseStudy, MAX_READING_POSITIONS } from '../../src/shared/storage';
import { COMMANDS, exactCommand } from '../../src/features/commands/actions';
import type { StudySession, StudyTask } from '../../src/shared/types';

const CALM: DriftSignals = { tabSwitches: 0, hiddenFraction: 0, idleFraction: 0, msSinceProgress: 0, msAwayBeforeReturn: 0 };

describe('drift score', () => {
  it('is 0 while reading goes on', () => {
    expect(driftScore(CALM)).toBe(0);
  });

  it('a minute on one dense paragraph is not drifting yet', () => {
    expect(driftScore({ ...CALM, msSinceProgress: 60_000 })).toBe(0);
  });

  it('coming back after 15 s or more away is enough on its own', () => {
    expect(driftScore({ ...CALM, msAwayBeforeReturn: 15_000 })).toBe(1);
    expect(driftScore({ ...CALM, msAwayBeforeReturn: 4_000 })).toBe(0);
    expect(driftScore({ ...CALM, msAwayBeforeReturn: 10_000 })).toBeCloseTo(0.5);
  });

  it('switching tabs, idling and stalling add up', () => {
    const all = driftScore({ tabSwitches: 3, hiddenFraction: 1, idleFraction: 1, msSinceProgress: 180_000, msAwayBeforeReturn: 0 });
    expect(all).toBe(1);
    expect(driftScore({ ...CALM, tabSwitches: 3 })).toBeCloseTo(0.35);
    expect(driftScore({ ...CALM, tabSwitches: 3, idleFraction: 0.8 })).toBeCloseTo(0.51);
  });

  it('broken inputs never give NaN', () => {
    expect(driftScore({ tabSwitches: Number.NaN, hiddenFraction: -1, idleFraction: 5, msSinceProgress: Infinity, msAwayBeforeReturn: Number.NaN })).toBeGreaterThanOrEqual(0);
  });

  it('smoothing and hysteresis: one noisy second does not flip it; each start of drifting is one moment', () => {
    let state = updateDrift(INITIAL_DRIFT, 0.7); // 0.42
    expect(state.drifting).toBe(false);
    state = updateDrift(state, 0.7); // 0.588
    expect(state).toMatchObject({ drifting: true, moments: 1 });
    expect(state.score).toBeGreaterThanOrEqual(DRIFT_ENTER);
    state = updateDrift(state, 0.3); // 0.415: still drifting (leaves below 0.3)
    expect(state.drifting).toBe(true);
    state = updateDrift(updateDrift(state, 0), 0);
    expect(state).toMatchObject({ drifting: false, moments: 1 });
    state = updateDrift(updateDrift(state, 1), 1);
    expect(state).toMatchObject({ drifting: true, moments: 2 });
  });

  it('says why in words', () => {
    expect(driftReason({ ...CALM, msAwayBeforeReturn: 20_000 })).toBe('you were away from this tab for a while');
    expect(driftReason({ ...CALM, tabSwitches: 3 })).toBe('you switched tabs several times');
    expect(driftReason({ ...CALM, msSinceProgress: 180_000 })).toBe('your place on the page has not moved for a few minutes');
  });

  it('"Not now" makes a nudge less welcome; "Back to it" more', () => {
    expect(nudgeWelcome({ kept: 0, undone: 0 })).toBeCloseTo(2 / 3);
    expect(nudgeWelcome({ kept: 0, undone: 3 })).toBeCloseTo(2 / 6);
    expect(nudgeWelcome({ kept: 3, undone: 0 })).toBeCloseTo(5 / 6);
  });
});

describe('nudge decision (initiative controller)', () => {
  const base: NudgeInput = {
    paused: false,
    coachOn: true,
    drift: { score: 0.9, drifting: true },
    welcome: 2 / 3,
    interruption: {
      typing: false,
      ownUiShowing: false,
      mediaPlaying: false,
      msSincePageLoad: 120_000,
      msSinceLastAction: Number.POSITIVE_INFINITY,
      lastWasRejected: false,
      actionsThisPage: 0,
    },
  };
  const at = (patch: Partial<NudgeInput['interruption']>) => ({ ...base, interruption: { ...base.interruption, ...patch } });

  it('nudges a drifting reader when the benefit clears the bar', () => {
    expect(decideNudge(base)).toMatchObject({ kind: 'nudge' });
  });

  it('waits when on track, paused, coach off, typing or another card shows', () => {
    expect(decideNudge({ ...base, drift: { score: 0.4, drifting: false } }).kind).toBe('wait');
    expect(decideNudge({ ...base, paused: true }).kind).toBe('wait');
    expect(decideNudge({ ...base, coachOn: false }).kind).toBe('wait');
    expect(decideNudge(at({ typing: true })).kind).toBe('wait');
    expect(decideNudge(at({ ownUiShowing: true })).kind).toBe('wait');
  });

  it('cools down after a nudge, longer after "Not now", and stops at the per-session limit', () => {
    expect(decideNudge(at({ msSinceLastAction: COOLDOWN_MS - 1 })).kind).toBe('wait');
    expect(decideNudge(at({ msSinceLastAction: COOLDOWN_MS + 1 })).kind).toBe('nudge');
    expect(decideNudge(at({ msSinceLastAction: COOLDOWN_MS + 1, lastWasRejected: true })).kind).toBe('wait');
    expect(decideNudge(at({ msSinceLastAction: COOLDOWN_AFTER_NO_MS + 1, lastWasRejected: true })).kind).toBe('nudge');
    expect(decideNudge(at({ actionsThisPage: MAX_NUDGES_PER_SESSION })).kind).toBe('wait');
  });

  it('a reader who keeps saying "Not now" gets fewer nudges: the benefit falls below the bar', () => {
    const tired = { ...base, drift: { score: 0.6, drifting: true }, welcome: nudgeWelcome({ kept: 0, undone: 4 }) };
    expect(decideNudge(tired)).toMatchObject({ kind: 'wait' });
    expect(decideNudge({ ...tired, welcome: nudgeWelcome({ kept: 0, undone: 0 }) })).toMatchObject({ kind: 'nudge' });
  });

  it('media playing raises the bar', () => {
    const borderline = { ...base, drift: { score: 0.6, drifting: true } };
    expect(decideNudge(borderline).kind).toBe('nudge');
    expect(decideNudge({ ...borderline, interruption: { ...borderline.interruption, mediaPlaying: true } }).kind).toBe('wait');
  });
});

const task = (id: string, extra: Partial<StudyTask> = {}): StudyTask => ({ id, text: `Task ${id}`, minutes: null, done: false, createdAt: 0, ...extra });

const SESSION: StudySession = {
  id: 's1',
  startedAt: Date.parse('2026-12-19T10:00:00Z'),
  page: 'abc',
  taskId: 't1',
  taskEndsAt: Date.parse('2026-12-19T10:25:00Z'),
  driftMoments: 2,
  nudges: 1,
};

describe('to-do list', () => {
  it('one task per line, with an optional time at the end', () => {
    expect(parseTask('Read chapter 3')).toEqual({ text: 'Read chapter 3', minutes: null });
    expect(parseTask('Read chapter 3, 25 min')).toEqual({ text: 'Read chapter 3', minutes: 25 });
    expect(parseTask('  Make notes on section 2   (40 minutes) ')).toEqual({ text: 'Make notes on section 2', minutes: 40 });
    expect(parseTask('Revise - 1 h')).toEqual({ text: 'Revise', minutes: 60 });
    expect(parseTask('Practice 15m')).toEqual({ text: 'Practice', minutes: 15 });
    expect(parseTask('Exercises 9 to 12')).toEqual({ text: 'Exercises 9 to 12', minutes: null });
    expect(parseTask('Revise 9 hours')).toEqual({ text: 'Revise', minutes: MAX_TASK_MINUTES });
    expect(parseTask('25 min')).toEqual({ text: '25 min', minutes: null }); // a time alone is the task's name
    expect(parseTask('   ')).toBeNull();
    expect(parseTask('x'.repeat(300))?.text).toHaveLength(120);
  });

  it('a task without a time gets the default length', () => {
    expect(taskMinutes(task('a'))).toBe(DEFAULT_TASK_MINUTES);
    expect(taskMinutes(task('a', { minutes: 40 }))).toBe(40);
    expect(taskLabel(task('a', { text: 'Read', minutes: 40 }))).toBe('Read, 40 minutes');
    expect(taskLabel(task('a', { text: 'Read' }))).toBe('Read');
  });

  it('after a task, the next unfinished one is offered (wrapping round, never the same one)', () => {
    const tasks = [task('a', { done: true }), task('b'), task('c'), task('d', { done: true }), task('e')];
    expect(nextTask(tasks, null)?.id).toBe('b');
    expect(nextTask(tasks, 'b')?.id).toBe('c');
    expect(nextTask(tasks, 'c')?.id).toBe('e');
    expect(nextTask(tasks, 'e')?.id).toBe('b');
    expect(nextTask([task('a')], 'a')).toBeNull();
    expect(nextTask([], null)).toBeNull();
  });

  it('the timer is announced politely at 10, 5 and 1 minutes left, not every second', () => {
    const said: string[] = [];
    for (let left = 12 * 60_000; left > 0; left -= 1000) {
      const text = timeAnnouncement(left, left - 1000);
      if (text) said.push(text);
    }
    expect(said).toEqual(['10 minutes left', '5 minutes left', '1 minute left']);
  });

  it('page hash: stable, short, different pages differ, no readable address', () => {
    const a = pageHash('https://example.org/article?id=1');
    expect(a).toBe(pageHash('https://example.org/article?id=1'));
    expect(a).not.toBe(pageHash('https://example.org/article?id=2'));
    expect(a).toMatch(/^[0-9a-z]{8,16}$/);
    expect(a).not.toContain('example');
  });
});

describe('study storage', () => {
  const now = Date.parse('2026-12-19T12:00:00Z');

  it('defaults, and damaged values are dropped or clamped', () => {
    expect(sanitiseStudy(undefined, now)).toEqual({ active: null, tasks: [], positions: [], nudge: { kept: 0, undone: 0 } });
    const study = sanitiseStudy(
      {
        active: { ...SESSION, driftMoments: -5, nudges: 'x' },
        tasks: [
          { id: 't1', text: '  Read   chapter 3 '.padEnd(400, 'x'), minutes: 9000, done: 'yes', createdAt: 1 },
          { id: 't2', text: '', minutes: 5 },
          { id: 'bad id with spaces', text: 'x' },
          { id: 't1', text: 'duplicate' },
          { id: 't3', text: 'Notes', minutes: 0.2, done: true },
          'junk',
        ],
        positions: [
          { page: 'p1', quote: 'Coagulation is the first', progress: 7, at: now - 1000 },
          { page: 'p2', quote: 'old', progress: 0.5, at: now - 40 * 86_400_000 },
          { page: 'NOT A HASH', quote: 'x', progress: 0.5, at: now },
        ],
        nudge: { kept: -3, undone: 'many' },
      },
      now,
    );
    expect(study.tasks.map((item) => item.id)).toEqual(['t1', 't3']);
    expect(study.tasks[0]!.text.startsWith('Read chapter 3')).toBe(true);
    expect(study.tasks[0]!.text).toHaveLength(120);
    expect(study.tasks[0]).toMatchObject({ minutes: MAX_TASK_MINUTES, done: false });
    expect(study.tasks[1]).toMatchObject({ minutes: 1, done: true });
    expect(study.active).toMatchObject({ taskId: 't1', driftMoments: 0, nudges: 0 });
    expect(study.positions).toEqual([{ page: 'p1', quote: 'Coagulation is the first', prefix: '', suffix: '', progress: 1, at: now - 1000 }]);
    expect(study.nudge).toEqual({ kept: 0, undone: 0 });
  });

  it('a running task that is no longer on the list is not running', () => {
    const study = sanitiseStudy({ active: SESSION, tasks: [{ id: 't9', text: 'Other' }] }, now);
    expect(study.active).toMatchObject({ taskId: null, taskEndsAt: 0 });
  });

  it('a session without an id, page or start is dropped; unfinished tasks stay', () => {
    const study = sanitiseStudy({ active: { ...SESSION, page: 'NOT A HASH' }, tasks: [{ id: 't1', text: 'Read' }] }, now);
    expect(study.active).toBeNull();
    expect(study.tasks).toHaveLength(1);
  });

  it('the list is bounded', () => {
    const tasks = Array.from({ length: MAX_TASKS + 10 }, (_, i) => ({ id: `t${i}`, text: `Task ${i}` }));
    expect(sanitiseStudy({ tasks }, now).tasks).toHaveLength(MAX_TASKS);
  });

  it('one position per page, newest last, bounded', () => {
    let study = sanitiseStudy(undefined, now);
    study = rememberPosition(study, { page: 'p1', quote: 'one', prefix: '', suffix: '', progress: 0.2, at: now });
    study = rememberPosition(study, { page: 'p2', quote: 'two', prefix: '', suffix: '', progress: 0.2, at: now });
    study = rememberPosition(study, { page: 'p1', quote: 'three', prefix: '', suffix: '', progress: 0.4, at: now });
    expect(study.positions.map((item) => item.quote)).toEqual(['two', 'three']);
    for (let i = 0; i < MAX_READING_POSITIONS + 5; i++) study = rememberPosition(study, { page: `q${i}`, quote: 'x', prefix: '', suffix: '', progress: 0.2, at: now });
    expect(study.positions).toHaveLength(MAX_READING_POSITIONS);
  });
});

describe('command box', () => {
  it('"Start studying" is an action, run by its name', () => {
    expect(exactCommand('start studying')).toMatchObject({ id: 'study', intent: 'study', flag: 'study' });
    expect(COMMANDS.filter((command) => command.intent === 'study')).toHaveLength(1);
  });
});
