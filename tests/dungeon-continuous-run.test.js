import { describe, expect, it } from 'vitest';
import {
  advanceDungeonRun,
  createDungeonRun,
  pauseDungeonRun,
  resumeDungeonRun,
  startDungeonRun,
  DUNGEON_ROOMS,
} from '../experiments/dungeon-space-combat/run.js';
import {
  advanceCombat,
  createCombat,
  ENEMY_TYPES,
  startCombat,
} from '../experiments/dungeon-space-combat/engine.js';

function advanceUntil(run, predicate, limit = 18000) {
  for (let step = 0; step < limit && !predicate(run); step += 1) {
    advanceDungeonRun(run, 1 / 60);
  }
  expect(predicate(run)).toBe(true);
}

describe('continuous dungeon exploration', () => {
  it('automatically enters three distinct encounters and ends after the elite room', () => {
    const run = createDungeonRun(17);
    expect(startDungeonRun(run)).toBe(true);
    expect(startDungeonRun(run)).toBe(false);
    expect(run.combat.enemy.kind).toBe('spitter');

    advanceUntil(run, current => current.combat.phase === 'won' || current.phase === 'lost');
    expect(run.combat.phase).toBe('won');
    expect(run.phase).toBe('running');

    advanceUntil(run, current => current.roomIndex === 1);
    expect(run.combat.phase).toBe('running');
    expect(run.combat.enemy.kind).toBe('chaser');
    expect(run.log).toBe(`穿过通道，进入${DUNGEON_ROOMS[1].name}。`);

    advanceUntil(run, current => current.roomIndex === 2 || current.phase === 'lost');
    expect(run.roomIndex).toBe(2);
    expect(run.combat.enemy.kind).toBe('brute');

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

describe('enemy combat roles', () => {
  it('defines distinct health, speed, attack and telegraph profiles', () => {
    expect(ENEMY_TYPES.spitter.attackMode).toBe('targeted');\n    expect(ENEMY_TYPES.chaser.attackMode).toBe('melee');\n    expect(ENEMY_TYPES.brute.attackMode).toBe('targeted');\n    expect(ENEMY_TYPES.spitter.preferredRange).toBeGreaterThan(ENEMY_TYPES.chaser.reach);
    expect(ENEMY_TYPES.chaser.speed).toBeGreaterThan(ENEMY_TYPES.spitter.speed);
    expect(ENEMY_TYPES.brute.attack).toBeGreaterThan(ENEMY_TYPES.chaser.attack);
    expect(ENEMY_TYPES.brute.windup).toBeGreaterThan(ENEMY_TYPES.spitter.windup);
    expect(ENEMY_TYPES.brute.maxHp).toBeGreaterThan(ENEMY_TYPES.chaser.maxHp);
  });

  it.each(['spitter', 'chaser', 'brute'])('%s encounter resolves deterministically', kind => {
    const first = createCombat(73, kind);
    const second = createCombat(73, kind);
    startCombat(first);
    startCombat(second);

    for (let step = 0; step < 18000 && first.phase === 'running'; step += 1) {
      advanceCombat(first, 1 / 60);
      advanceCombat(second, 1 / 60);
    }

    expect(['won', 'lost']).toContain(first.phase);
    expect(second).toEqual(first);
    expect(first.player.hp).toBeGreaterThanOrEqual(0);
    expect(first.enemy.hp).toBeGreaterThanOrEqual(0);
    expect(first.enemy.attacks).toBeGreaterThan(0);
  });
});
