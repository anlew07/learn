import { describe, expect, it } from 'vitest';
import {
  advanceCombat,
  BLESSING_COMBOS,
  createCombat,
  startCombat,
} from '../experiments/dungeon-space-combat/engine.js';

function advanceUntilAttacks(combat, attacks, limit = 12000) {
  for (let step = 0; step < limit && combat.player.attacks < attacks; step += 1) {
    advanceCombat(combat, 1 / 60);
  }
  expect(combat.player.attacks).toBeGreaterThanOrEqual(attacks);
}

describe('blessing combo: keen edge + quick hands', () => {
  it('adds a clearly signalled bonus hit on every third attack', () => {
    const combo = BLESSING_COMBOS.keen_edge_quick_hands;
    expect(combo.bonusEvery).toBe(3);
    expect(combo.bonusDamage).toBe(2);

    const combat = createCombat(5, 'brute', 'shortblade', ['keen_edge', 'quick_hands']);
    combat.enemy.cooldown = 999;
    startCombat(combat);
    advanceUntilAttacks(combat, 3);

    expect(combat.player.damage).toBe(23);
    expect(combat.log).toContain('锋速连斩触发');
  });

  it('does not trigger when either required blessing is missing', () => {
    const combat = createCombat(5, 'brute', 'shortblade', ['keen_edge']);
    combat.enemy.cooldown = 999;
    startCombat(combat);
    advanceUntilAttacks(combat, 3);

    expect(combat.player.damage).toBe(21);
    expect(combat.log).not.toContain('锋速连斩');
  });

  it('keeps the combo deterministic for the same loadout and fixed steps', () => {
    const first = createCombat(19, 'brute', 'shortblade', ['keen_edge', 'quick_hands']);
    const second = createCombat(19, 'brute', 'shortblade', ['keen_edge', 'quick_hands']);
    first.enemy.cooldown = 999;
    second.enemy.cooldown = 999;
    startCombat(first);
    startCombat(second);

    for (let step = 0; step < 6000; step += 1) {
      advanceCombat(first, 1 / 60);
      advanceCombat(second, 1 / 60);
      if (first.phase !== 'running' && second.phase !== 'running') break;
    }
    expect(second).toEqual(first);
  });
});
