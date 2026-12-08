import { describe, expect, it } from 'vitest';
import { advanceCombat, createCombat, startCombat } from '../experiments/dungeon-space-combat/engine.js';
import {
  advanceDungeonRun,
  chooseDungeonBlessing,
  chooseEliteReward,
  createDungeonRun,
  startDungeonRun,
} from '../experiments/dungeon-space-combat/run.js';

function advanceUntil(run, predicate, limit = 54000) {
  for (let step = 0; step < limit && !predicate(run); step += 1) {
    if (run.phase === 'choice') chooseDungeonBlessing(run, run.availableBlessings[0]);
    else advanceDungeonRun(run, 1 / 60);
  }
  expect(predicate(run)).toBe(true);
}

describe('elite reward progression', () => {
  it('offers one of two unique rewards after the elite and carries it into the next run', () => {
    const run = createDungeonRun(17);
    startDungeonRun(run);
    advanceUntil(run, current => current.phase === 'reward' || current.phase === 'lost');
    expect(run.phase).toBe('reward');
    expect(run.availableRewards).toHaveLength(2);
    expect(chooseEliteReward(run, 'unknown')).toBe(false);

    expect(chooseEliteReward(run, 'armor_break')).toBe(true);
    expect(run.phase).toBe('won');
    expect(run.awakenings).toEqual(['armor_break']);
    expect(run.availableRewards).toEqual([]);

    const nextRun = createDungeonRun(18, 'shortblade', run.awakenings);
    expect(nextRun.combat.player.awakenings).toEqual(['armor_break']);
  });

  it('does not offer an awakening a second time once collected', () => {
    const run = createDungeonRun(17, 'shortblade', ['armor_break', 'wind_step']);
    startDungeonRun(run);
    advanceUntil(run, current => current.phase === 'reward' || current.phase === 'lost');
    expect(run.phase).toBe('won');
    expect(run.availableRewards).toEqual([]);
    expect(run.awakenings).toEqual(['armor_break', 'wind_step']);
  });

  it('applies armor break damage and wind-step attack tempo in combat', () => {
    const armor = createCombat(7, 'brute', 'shortblade', [], ['armor_break']);
    armor.enemy.cooldown = 999;
    armor.player.x = armor.enemy.x;
    armor.player.y = armor.enemy.y + 40;
    startCombat(armor);
    advanceCombat(armor, 1 / 60);
    expect(armor.player.damage).toBe(7);

    const wind = createCombat(7, 'brute', 'shortblade', [], ['wind_step']);
    wind.enemy.cooldown = 999;
    wind.player.x = wind.enemy.x;
    wind.player.y = wind.enemy.y + 40;
    startCombat(wind);
    advanceCombat(wind, 1 / 60);
    expect(wind.player.cooldown).toBeCloseTo(0.648, 5);
  });
});
