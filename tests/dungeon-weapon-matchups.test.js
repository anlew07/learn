import { describe, expect, it } from 'vitest';
import { advanceCombat, createCombat, startCombat, WEAPON_TYPES, ENEMY_TYPES } from '../experiments/dungeon-space-combat/engine.js';

const WEAPONS = Object.keys(WEAPON_TYPES);
const ENEMIES = Object.keys(ENEMY_TYPES);

function simulateMatchup(weaponKind, enemyKind) {
  const combat = createCombat(1, enemyKind, weaponKind);
  startCombat(combat);
  for (let step = 0; step < 18000 && combat.phase === 'running'; step += 1) {
    advanceCombat(combat, 1 / 60);
  }
  return {
    phase: combat.phase,
    hp: combat.player.hp,
    elapsed: combat.elapsed,
    attacks: combat.player.attacks,
    damage: combat.player.damage,
    received: combat.enemy.damage,
    dodges: combat.player.dodges,
    averageDistance: combat.player.distanceTotal / combat.player.distanceSamples,
    minimumDistance: combat.player.minDistance,
  };
}

describe('weapon and enemy matchup matrix', () => {
  it('resolves every weapon against every enemy and exposes comparable combat metrics', () => {
    const matrix = Object.fromEntries(WEAPONS.map(weapon => [
      weapon,
      Object.fromEntries(ENEMIES.map(enemy => [enemy, simulateMatchup(weapon, enemy)])),
    ]));

    for (const weapon of WEAPONS) {
      for (const enemy of ENEMIES) {
        const result = matrix[weapon][enemy];
        expect(['won', 'lost']).toContain(result.phase);
        expect(result.hp).toBeGreaterThanOrEqual(0);
        expect(result.elapsed).toBeGreaterThan(0);
        expect(result.attacks).toBeGreaterThan(0);
        expect(result.damage).toBeGreaterThan(0);
        expect(result.received).toBeGreaterThanOrEqual(0);
      }
    }

    // Keep the matrix deterministic so later balance changes are reviewable.
    expect(matrix).toEqual(Object.fromEntries(WEAPONS.map(weapon => [
      weapon,
      Object.fromEntries(ENEMIES.map(enemy => [enemy, simulateMatchup(weapon, enemy)])),
    ])));
  });
});

describe('weapon spacing behavior', () => {
  it('uses closer spacing for shortblade, then spear, then staff', () => {
    const shortblade = simulateMatchup('shortblade', 'chaser');
    const spear = simulateMatchup('spear', 'chaser');
    const staff = simulateMatchup('staff', 'chaser');

    expect(WEAPON_TYPES.shortblade.preferredRange).toBe(0);
    expect(WEAPON_TYPES.spear.preferredRange).toBeGreaterThan(WEAPON_TYPES.shortblade.preferredRange);
    expect(WEAPON_TYPES.staff.preferredRange).toBeGreaterThan(WEAPON_TYPES.spear.preferredRange);
    expect(spear.averageDistance).toBeGreaterThan(shortblade.averageDistance);
    expect(staff.averageDistance).toBeGreaterThan(shortblade.averageDistance);
    expect(shortblade.minimumDistance).toBeGreaterThanOrEqual(0);
  });
});
