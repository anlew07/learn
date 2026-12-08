import { describe, expect, it } from 'vitest';
import { ENEMY_TYPES, WEAPON_TYPES } from '../experiments/dungeon-space-combat/engine.js';
import { buildLoadoutMatrix, DUNGEON_BUILDS, simulateBuild } from '../experiments/dungeon-space-combat/build-matrix.mjs';

describe('dungeon weapon and build matrix', () => {
  it('covers every weapon, enemy and defined build with resolved combat metrics', () => {
    const rows = buildLoadoutMatrix();
    expect(rows).toHaveLength(
      Object.keys(WEAPON_TYPES).length * Object.keys(ENEMY_TYPES).length * DUNGEON_BUILDS.length,
    );

    for (const row of rows) {
      expect(['won', 'lost']).toContain(row.result);
      expect(row.hpRemaining).toBeGreaterThanOrEqual(0);
      expect(row.elapsedSeconds).toBeGreaterThan(0);
      expect(row.attacks).toBeGreaterThan(0);
      expect(row.damageDealt).toBeGreaterThan(0);
      expect(row.damageTaken).toBeGreaterThanOrEqual(0);
      expect(Number.isFinite(row.averageDistance)).toBe(true);
    }
  });

  it('produces identical results for the same weapon, enemy and build', () => {
    const build = DUNGEON_BUILDS.find(item => item.id === 'armor-shatter');
    expect(simulateBuild('shortblade', 'brute', build))
      .toEqual(simulateBuild('shortblade', 'brute', build));
  });

  it('keeps relic and blessing inputs explicit in the report definitions', () => {
    const armor = DUNGEON_BUILDS.find(item => item.id === 'armor-shatter');
    const wind = DUNGEON_BUILDS.find(item => item.id === 'wind-tempo');
    expect(armor.blessings).toEqual(['keen_edge']);
    expect(armor.awakenings).toEqual(['armor_break']);
    expect(wind.blessings).toEqual(['quick_hands']);
    expect(wind.awakenings).toEqual(['wind_step']);
  });
});
