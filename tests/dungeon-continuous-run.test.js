import { describe, expect, it } from 'vitest';
import {
  advanceDungeonRun,
  createDungeonRun,
  pauseDungeonRun,
  resumeDungeonRun,
  startDungeonRun,
  DUNGEON_ROOMS,
} from '../experiments/dungeon-space-combat/run.js';

function advanceUntil(run, predicate, limit = 12000) {
  for (let step = 0; step < limit && !predicate(run); step += 1) {
    advanceDungeonRun(run, 1 / 60);
  }
  expect(predicate(run)).toBe(true);
}

describe('continuous dungeon exploration', () => {
  it('automatically enters the next room and ends only after the final room', () => {
    const run = createDungeonRun(17);
    expect(startDungeonRun(run)).toBe(true);
    expect(startDungeonRun(run)).toBe(false);

    advanceUntil(run, current => current.combat.phase === 'won' || current.phase === 'lost');
    expect(run.combat.phase).toBe('won');
    expect(run.phase).toBe('running');

    advanceUntil(run, current => current.roomIndex === 1);
    expect(run.combat.phase).toBe('running');
    expect(run.log).toBe(`穿过通道，进入${DUNGEON_ROOMS[1].name}。`);

    advanceUntil(run, current => ['won', 'lost'].includes(current.phase));
    expect(run.phase).toBe('won');
    expect(run.roomIndex).toBe(DUNGEON_ROOMS.length - 1);
  });

  it('freezes combat and corridor transitions while paused', () => {
    const run = createDungeonRun(17);
    startDungeonRun(run);
    advanceUntil(run, current => current.combat.phase === 'won');
    advanceDungeonRun(run, 0.1);

    expect(pauseDungeonRun(run)).toBe(true);
    const snapshot = structuredClone(run);
    for (let i = 0; i < 60; i += 1) advanceDungeonRun(run, 1 / 60);
    expect(run).toEqual(snapshot);

    expect(resumeDungeonRun(run)).toBe(true);
    advanceUntil(run, current => current.roomIndex === 1);
    expect(run.combat.phase).toBe('running');
  });

  it('reproduces the same state for the same seed and fixed steps', () => {
    const first = createDungeonRun(31);
    const second = createDungeonRun(31);
    startDungeonRun(first);
    startDungeonRun(second);

    for (let i = 0; i < 180; i += 1) {
      advanceDungeonRun(first, 1 / 60);
      advanceDungeonRun(second, 1 / 60);
    }
    expect(first).toEqual(second);
  });
});
