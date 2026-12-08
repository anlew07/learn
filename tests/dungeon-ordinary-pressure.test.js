import { describe, expect, it } from 'vitest';
import { advanceCombat, createCombat, ENEMY_TYPES, startCombat } from '../experiments/dungeon-space-combat/engine.js';
import { ordinaryPressureMatrix, pressurePositions } from '../experiments/dungeon-space-combat/ordinary-pressure-matrix.mjs';

describe('ordinary melee pressure', () => {
  it('approaches within actual melee reach before starting a stationary windup', () => {
    const combat = createCombat(1, 'chaser', 'shortblade');
    combat.player.x = 160;
    combat.player.y = 137;
    combat.enemy.x = 160;
    combat.enemy.y = 100;
    combat.enemy.cooldown = 0;
    startCombat(combat);
    advanceCombat(combat, 1 / 60);
    expect(combat.enemy.windup).toBe(0);
    expect(combat.enemy.y).toBeGreaterThan(100);
    for (let step = 0; step < 120 && combat.enemy.windup === 0; step += 1) {
      advanceCombat(combat, 1 / 60);
    }
    expect(combat.enemy.windup).toBeGreaterThan(0);
    expect(Math.hypot(combat.player.x - combat.enemy.x, combat.player.y - combat.enemy.y))
      .toBeLessThanOrEqual(ENEMY_TYPES.chaser.reach);
  });

  it('allows a lethal melee impact if the character has no time to dodge', () => {
    const combat = createCombat(1, 'chaser', 'shortblade');
    combat.player.hp = 4;
    combat.player.cooldown = 1;
    combat.enemy.x = combat.player.x;
    combat.enemy.y = combat.player.y - 15;
    combat.enemy.targetX = combat.enemy.x;
    combat.enemy.targetY = combat.enemy.y;
    combat.enemy.windup = 1 / 60;
    startCombat(combat);
    advanceCombat(combat, 1 / 60);
    expect(combat.enemy.hits).toBe(1);
    expect(combat.phase).toBe('lost');
  });

  it('makes close-range dodges real and forces a ranged response to lunges', () => {
    const rows = ordinaryPressureMatrix({ layout: 'fixed' });
    const base = rows.filter(row => row.enemy === 'chaser' && row.blessing === 'none');
    const sword = base.find(row => row.weapon === 'shortblade');
    const staff = base.find(row => row.weapon === 'staff');
    expect(sword.attacks).toBeGreaterThan(0);
    expect(sword.dodges).toBeGreaterThan(0);
    expect(sword.meleeOutOfRange).toBe(0);
    // A gap-closing enemy may deliberately break the preferred minimum spacing.
    expect(staff.lunges).toBeGreaterThan(0);
    expect(staff.dodges).toBeGreaterThan(0);
    expect(staff.lungeHits).toBeLessThan(staff.lunges);
  });

  it('resolves a deterministic position matrix without out-of-range melee windups', () => {
    expect(pressurePositions()).toHaveLength(29);
    const rows = ordinaryPressureMatrix();
    expect(rows).toHaveLength(435);
    for (const row of rows) {
      expect(['won', 'lost']).toContain(row.result);
      expect(row.meleeOutOfRange).toBe(0);
      expect(row.invalidLungeTargets).toBe(0);
      expect(row.lungeHits).toBeLessThanOrEqual(row.lunges);
      expect(row.hits).toBeLessThanOrEqual(row.attacks);
      expect(row.hp).toBeGreaterThanOrEqual(0);
      expect(row.hp).toBeLessThanOrEqual(30);
    }
    expect(ordinaryPressureMatrix()).toEqual(rows);
  });
});
