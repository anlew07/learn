import { describe, expect, it } from 'vitest';
import {
  advanceDungeonRun,
  createDungeonRun,
  pauseDungeonRun,
  resumeDungeonRun,
  startDungeonRun,
  chooseDungeonBlessing,
  chooseEliteReward,
  DUNGEON_ROOMS,
} from '../experiments/dungeon-space-combat/run.js';
import {
  advanceCombat,
  createCombat,
  ENEMY_TYPES,
  WEAPON_TYPES,
  BLESSING_TYPES,
  startCombat,
} from '../experiments/dungeon-space-combat/engine.js';

function advanceUntil(run, predicate, limit = 18000) {
  for (let step = 0; step < limit && !predicate(run); step += 1) {
    advanceDungeonRun(run, 1 / 60);
  }
  expect(predicate(run)).toBe(true);
}

describe('continuous dungeon exploration', () => {
  it('requires a blessing choice between encounters and ends after the elite room', () => {
    const run = createDungeonRun(17);
    expect(startDungeonRun(run)).toBe(true);
    expect(startDungeonRun(run)).toBe(false);
    expect(run.combat.enemy.kind).toBe('spitter');

    advanceUntil(run, current => current.phase === 'choice' || current.phase === 'lost');
    expect(run.phase).toBe('choice');
    expect(run.combat.phase).toBe('won');
    expect(run.availableBlessings).toHaveLength(2);
    expect(chooseDungeonBlessing(run, 'not-offered')).toBe(false);

    const firstChoice = run.availableBlessings[0];
    expect(chooseDungeonBlessing(run, firstChoice)).toBe(true);
    expect(run.blessings).toEqual([firstChoice]);
    expect(run.combat.player.blessings).toEqual([firstChoice]);
    expect(run.combat.enemy.kind).toBe('chaser');

    advanceUntil(run, current => current.phase === 'choice' || current.phase === 'lost');
    expect(run.phase).toBe('choice');
    expect(run.availableBlessings).toHaveLength(2);
    chooseDungeonBlessing(run, run.availableBlessings[0]);
    expect(run.combat.enemy.kind).toBe('brute');

    advanceUntil(run, current => ['reward', 'won', 'lost'].includes(current.phase));
    expect(run.phase).toBe('reward');
    expect(run.availableRewards).toHaveLength(2);
    expect(chooseEliteReward(run, run.availableRewards[0])).toBe(true);
    expect(run.phase).toBe('won');
    expect(run.roomIndex).toBe(DUNGEON_ROOMS.length - 1);
  });

  it('freezes combat while paused and waits for an explicit blessing choice', () => {
    const run = createDungeonRun(17);
    startDungeonRun(run);
    const snapshot = structuredClone(run);
    expect(pauseDungeonRun(run)).toBe(true);
    for (let i = 0; i < 60; i += 1) advanceDungeonRun(run, 1 / 60);
    expect(run).not.toEqual(snapshot);
    const paused = structuredClone(run);
    for (let i = 0; i < 60; i += 1) advanceDungeonRun(run, 1 / 60);
    expect(run).toEqual(paused);
    expect(resumeDungeonRun(run)).toBe(true);

    advanceUntil(run, current => current.phase === 'choice');
    const choiceState = structuredClone(run);
    for (let i = 0; i < 60; i += 1) advanceDungeonRun(run, 1 / 60);
    expect(run).toEqual(choiceState);
    chooseDungeonBlessing(run, run.availableBlessings[0]);
    expect(run.phase).toBe('running');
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
    expect(ENEMY_TYPES.spitter.attackMode).toBe('targeted');
    expect(ENEMY_TYPES.chaser.attackMode).toBe('melee');
    expect(ENEMY_TYPES.brute.attackMode).toBe('targeted');
    expect(ENEMY_TYPES.spitter.preferredRange).toBeGreaterThan(ENEMY_TYPES.chaser.reach);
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

describe('weapon loadouts', () => {
  it('provides three distinct damage, reach and attack-speed tradeoffs', () => {
    expect(Object.keys(WEAPON_TYPES)).toEqual(['shortblade', 'spear', 'staff']);
    expect(WEAPON_TYPES.shortblade.damage).toBe(WEAPON_TYPES.spear.damage);
    expect(WEAPON_TYPES.spear.damage).toBeGreaterThan(WEAPON_TYPES.staff.damage);
    expect(WEAPON_TYPES.shortblade.interval).toBeLessThan(WEAPON_TYPES.spear.interval);
    expect(WEAPON_TYPES.spear.reach).toBeGreaterThan(WEAPON_TYPES.shortblade.reach);
    expect(WEAPON_TYPES.staff.reach).toBeGreaterThan(WEAPON_TYPES.spear.reach);
    expect(WEAPON_TYPES.staff.interval).toBeLessThan(WEAPON_TYPES.spear.interval);
  });

  it.each(['shortblade', 'spear', 'staff'])('%s is preserved through all dungeon rooms', weaponKind => {
    const run = createDungeonRun(53, weaponKind);
    expect(run.combat.player.weapon).toBe(weaponKind);
    startDungeonRun(run);
    for (let step = 0; step < 54000 && !['reward', 'won', 'lost'].includes(run.phase); step += 1) {
      if (run.phase === 'choice') chooseDungeonBlessing(run, run.availableBlessings[0]);
      else advanceDungeonRun(run, 1 / 60);
    }
    expect(run.combat.player.weapon).toBe(weaponKind);
    if (run.phase === 'reward') chooseEliteReward(run, run.availableRewards[0]);
    expect(run.phase).toMatch(/won|lost/);
  });


  it.each([
    ['shortblade', 40, 6],
    ['spear', 60, 6],
    ['staff', 90, 4],
  ])('%s deals its configured damage at its effective range', (weaponKind, distance, damage) => {
    const combat = createCombat(11, 'spitter', weaponKind);
    combat.player.x = combat.enemy.x;
    combat.player.y = combat.enemy.y + distance;
    startCombat(combat);
    advanceCombat(combat, 1 / 60);
    expect(combat.enemy.hp).toBe(ENEMY_TYPES.spitter.maxHp - damage);
    expect(combat.player.damage).toBe(damage);
  });

  it('rejects unknown weapons and blessings', () => {
    expect(() => createCombat(1, 'spitter', 'shortblade', ['unknown'])).toThrow('Unknown blessing: unknown');
    expect(() => createCombat(1, 'spitter', 'unknown')).toThrow('Unknown weapon kind: unknown');
  });
});

describe('inter-room blessings', () => {
  it('offers two deterministic choices and applies their effects to combat', () => {
    const first = createDungeonRun(99);
    const second = createDungeonRun(99);
    startDungeonRun(first);
    startDungeonRun(second);
    advanceUntil(first, run => run.phase === 'choice');
    advanceUntil(second, run => run.phase === 'choice');
    expect(first.availableBlessings).toEqual(second.availableBlessings);
    expect(first.availableBlessings).toHaveLength(2);

    const base = createCombat(1, 'spitter', 'shortblade');
    const keen = createCombat(1, 'spitter', 'shortblade', ['keen_edge']);
    const long = createCombat(1, 'spitter', 'shortblade', ['long_stride']);
    const quick = createCombat(1, 'spitter', 'shortblade', ['quick_hands']);
    for (const combat of [base, keen, long, quick]) {
      combat.player.x = combat.enemy.x;
      combat.player.y = combat.enemy.y + 40;
      startCombat(combat);
      advanceCombat(combat, 1 / 60);
    }
    expect(keen.player.damage).toBe(base.player.damage + 1);
    expect(long.player.damage).toBe(base.player.damage);
    expect(quick.player.damage).toBe(base.player.damage);
    expect(BLESSING_TYPES.long_stride.reach).toBe(14);
    expect(BLESSING_TYPES.quick_hands.intervalMultiplier).toBe(0.88);

    const outsideBaseRange = createCombat(2, 'spitter', 'shortblade');
    const outsideBlessedRange = createCombat(2, 'spitter', 'shortblade', ['long_stride']);
    for (const combat of [outsideBaseRange, outsideBlessedRange]) {
      combat.player.x = combat.enemy.x;
      combat.player.y = combat.enemy.y + 55;
      startCombat(combat);
      advanceCombat(combat, 1 / 60);
    }
    expect(outsideBaseRange.player.attacks).toBe(0);
    expect(outsideBlessedRange.player.attacks).toBe(1);
  });
});
