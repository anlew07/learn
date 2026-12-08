import { describe, expect, it } from 'vitest';
import {
  advanceCombat,
  createCombat,
  ENEMY_TYPES,
  pauseCombat,
  resumeCombat,
  startCombat,
} from '../experiments/dungeon-space-combat/engine.js';
import { ordinaryPressureMatrix } from '../experiments/dungeon-space-combat/ordinary-pressure-matrix.mjs';

const STEP = 1 / 60;

function startLunge() {
  const combat = createCombat(1, 'chaser', 'staff');
  combat.enemy.x = 160;
  combat.enemy.y = 208;
  combat.enemy.cooldown = 0;
  combat.player.cooldown = 1;
  startCombat(combat);
  advanceCombat(combat, STEP);
  expect(combat.enemy.lunge).not.toBeNull();
  return combat;
}

describe('telegraphed chaser lunge', () => {
  it('locks a bounded destination, waits, then moves to the actual damage circle', () => {
    const combat = startLunge();
    const enemy = combat.enemy;
    const origin = { x: enemy.x, y: enemy.y };
    const target = { x: enemy.targetX, y: enemy.targetY };
    expect(Math.hypot(target.x - origin.x, target.y - origin.y))
      .toBeLessThanOrEqual(ENEMY_TYPES.chaser.lungeDistance + 1e-9);
    for (let step = 0; step < 12; step += 1) advanceCombat(combat, STEP);
    expect([enemy.x, enemy.y]).toEqual([origin.x, origin.y]);
    expect([enemy.targetX, enemy.targetY]).toEqual([target.x, target.y]);

    expect(pauseCombat(combat)).toBe(true);
    const paused = structuredClone(combat);
    expect(advanceCombat(combat, 0.1)).toBe(false);
    expect(combat).toEqual(paused);
    expect(resumeCombat(combat)).toBe(true);

    let movedBeforeImpact = false;
    for (let step = 0; step < 60 && enemy.windup > 0; step += 1) {
      advanceCombat(combat, STEP);
      expect([enemy.targetX, enemy.targetY]).toEqual([target.x, target.y]);
      if (enemy.windup > 0 && Math.hypot(enemy.x - origin.x, enemy.y - origin.y) > 0) {
        movedBeforeImpact = true;
      }
    }
    expect(movedBeforeImpact).toBe(true);
    expect(enemy.lunge).toBeNull();
    expect(enemy.lunges).toBe(1);
    expect(enemy.x).toBeCloseTo(target.x, 9);
    expect(enemy.y).toBeCloseTo(target.y, 9);
    const hit = Math.hypot(combat.player.x - target.x, combat.player.y - target.y)
      <= ENEMY_TYPES.chaser.reach;
    expect(enemy.hits).toBe(hit ? 1 : 0);
    expect(enemy.lungeHits).toBe(enemy.hits);
    expect(combat.player.hp).toBe(hit ? 26 : 30);
  });

  it('cancels the committed attack if the enemy is defeated during its warning', () => {
    const combat = startLunge();
    combat.player.cooldown = 0;
    combat.enemy.hp = 1;
    const position = [combat.enemy.x, combat.enemy.y];
    advanceCombat(combat, STEP);
    expect(combat.phase).toBe('won');
    expect(combat.enemy.lunge).toBeNull();
    expect(combat.enemy.windup).toBe(0);
    expect(combat.enemy.lunges).toBe(0);
    expect([combat.enemy.x, combat.enemy.y]).toEqual(position);
  });

  it('creates real but avoidable ranged pressure and a meaningful blessing choice', () => {
    const rows = ordinaryPressureMatrix({ layout: 'fixed' })
      .filter(row => row.enemy === 'chaser');
    const find = (weapon, blessing = 'none') => rows.find(row =>
      row.weapon === weapon && row.blessing === blessing);
    const sword = find('shortblade');
    const spear = find('spear');
    const staff = find('staff');
    for (const ranged of [spear, staff]) {
      expect(ranged.lunges).toBeGreaterThan(0);
      expect(ranged.lungeHits).toBeGreaterThan(0);
      expect(ranged.lungeHits).toBeLessThan(ranged.lunges);
      expect(ranged.dodges).toBeGreaterThan(0);
    }
    expect(sword.seconds).toBeLessThan(spear.seconds);
    expect(sword.seconds).toBeLessThan(staff.seconds);
    const keenStaff = find('staff', 'keen_edge');
    expect(keenStaff.seconds).toBeLessThan(staff.seconds);
    expect(keenStaff.hp).toBeGreaterThan(staff.hp);
  });
});
