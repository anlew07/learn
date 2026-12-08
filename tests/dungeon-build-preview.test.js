import { describe, expect, it } from 'vitest';
import {
  createCombat,
  getCombatBuildStats,
  WEAPON_TYPES,
} from '../experiments/dungeon-space-combat/engine.js';

describe('combat build stat preview', () => {
  it.each(Object.keys(WEAPON_TYPES))('matches the actual base weapon stats: %s', weapon => {
    const combat = createCombat(1, 'spitter', weapon);
    const before = structuredClone(combat.player);
    const stats = getCombatBuildStats(combat.player);
    expect(stats.damage).toBe(WEAPON_TYPES[weapon].damage);
    expect(stats.nextHitDamage).toBe(WEAPON_TYPES[weapon].damage);
    expect(stats.reach).toBe(WEAPON_TYPES[weapon].reach);
    expect(stats.interval).toBe(WEAPON_TYPES[weapon].interval);
    expect(stats.combos).toEqual([]);
    expect(combat.player).toEqual(before);
  });

  it('previews each blessing without mutating the current build', () => {
    const player = createCombat(1, 'spitter', 'staff').player;
    const base = getCombatBuildStats(player);
    expect(getCombatBuildStats({ ...player, blessings: ['keen_edge'] })).toMatchObject({
      damage: base.damage + 1,
      reach: base.reach,
      interval: base.interval,
    });
    expect(getCombatBuildStats({ ...player, blessings: ['long_stride'] })).toMatchObject({
      damage: base.damage,
      reach: base.reach + 14,
      interval: base.interval,
    });
    expect(getCombatBuildStats({ ...player, blessings: ['quick_hands'] })).toMatchObject({
      damage: base.damage,
      reach: base.reach,
      interval: base.interval * 0.88,
    });
    expect(player.blessings).toEqual([]);
  });

  it('previews elite relic damage and attack speed using the same formula as combat', () => {
    const player = createCombat(1, 'brute', 'spear').player;
    const base = getCombatBuildStats(player);
    const armor = getCombatBuildStats({ ...player, awakenings: ['armor_break'] });
    const wind = getCombatBuildStats({ ...player, awakenings: ['wind_step'] });
    expect(armor.damage).toBe(base.damage + 1);
    expect(armor.interval).toBe(base.interval);
    expect(wind.damage).toBe(base.damage);
    expect(wind.interval).toBeCloseTo(base.interval * 0.9);
  });

  it('shows the exact next-hit combo bonus only on the triggering attack', () => {
    const player = createCombat(1, 'chaser', 'shortblade').player;
    player.blessings = ['keen_edge', 'quick_hands'];
    player.attacks = 1;
    expect(getCombatBuildStats(player).nextHitDamage).toBe(
      getCombatBuildStats(player).damage,
    );
    player.attacks = 2;
    const stats = getCombatBuildStats(player);
    expect(stats.nextHitDamage).toBe(stats.damage + 2);
    expect(stats.nextHitCombos.map(combo => combo.name)).toContain('锋速连斩');
  });

  it('requires the elite awakening for the broken-armor combo', () => {
    const player = createCombat(1, 'chaser', 'staff').player;
    player.blessings = ['keen_edge'];
    player.attacks = 2;
    expect(getCombatBuildStats(player).nextHitCombos).toEqual([]);
    player.awakenings = ['armor_break'];
    expect(getCombatBuildStats(player).nextHitDamage).toBe(
      getCombatBuildStats(player).damage + 2,
    );
    expect(getCombatBuildStats(player).nextHitCombos.map(combo => combo.name)).toContain('碎甲连斩');
  });
});
