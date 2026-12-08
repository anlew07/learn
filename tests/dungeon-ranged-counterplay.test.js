import { describe, expect, it } from 'vitest';
import { advanceCombat, createCombat, ENEMY_TYPES, startCombat } from '../experiments/dungeon-space-combat/engine.js';

function resolve(combat, limit = 18000) {
  startCombat(combat);
  for (let step = 0; step < limit && combat.phase === 'running'; step += 1) {
    advanceCombat(combat, 1 / 60);
  }
  expect(['won', 'lost']).toContain(combat.phase);
  return combat;
}

describe('elite ranged counterplay', () => {
  it('telegraphs a long-range shockwave with a finite automatic dodge window', () => {
    const brute = ENEMY_TYPES.brute;
    expect(brute.engageRange).toBeGreaterThan(104);
    expect(brute.impactReach).toBeGreaterThan(brute.reach);
    expect(brute.dodgeWindow).toBeGreaterThan(0);
    expect(brute.dodgeWindow).toBeLessThan(brute.windup);
  });

  it('forces spear to trade some hits for dodges against the elite', () => {
    const combat = resolve(createCombat(41, 'brute', 'spear'));
    expect(combat.player.dodges).toBeGreaterThan(0);
    expect(combat.enemy.attacks).toBeGreaterThan(0);
    expect(combat.enemy.hits).toBeGreaterThan(0);
    expect(combat.enemy.hits).toBeLessThan(combat.enemy.attacks);
    expect(combat.enemy.damage).toBeGreaterThan(0);
  });

  it('forces staff to reposition under telegraphed pressure even when all strikes are evaded', () => {
    const combat = resolve(createCombat(41, 'brute', 'staff'));
    expect(combat.player.dodges).toBeGreaterThan(0);
    expect(combat.enemy.attacks).toBeGreaterThan(0);
    expect(combat.enemy.hits).toBeLessThan(combat.enemy.attacks);
    expect(combat.enemy.attacks - combat.enemy.hits).toBeGreaterThan(0);
  });

  it('keeps the elite response deterministic for the same loadout', () => {
    const first = resolve(createCombat(41, 'brute', 'staff'));
    const second = resolve(createCombat(41, 'brute', 'staff'));
    expect(second).toEqual(first);
  });
});
