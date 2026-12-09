import { describe, expect, it } from 'vitest';
import {
  advanceDungeonSession,
  createDungeonSession,
  startDungeonSession,
  summarizeDungeonSession,
} from '../experiments/dungeon-space-combat/session.js';
import { advanceCombat, createCombat, startCombat } from '../experiments/dungeon-space-combat/engine.js';

function hitEnemyWithRemainingHp({ hp, blessings = [], awakenings = [], attacks = 0 }) {
  const combat = createCombat(1, 'spitter', 'shortblade', blessings, awakenings);
  combat.enemy.hp = hp;
  combat.enemy.x = combat.player.x;
  combat.enemy.y = combat.player.y;
  combat.enemy.cooldown = 100;
  combat.player.attacks = attacks;
  startCombat(combat);
  advanceCombat(combat, 1 / 60);
  return combat;
}

describe('dungeon damage recap counts actual enemy HP lost', () => {
  it('records ordinary damage when the target survives', () => {
    const combat = hitEnemyWithRemainingHp({ hp: 24 });
    expect(combat.enemy.hp).toBe(18);
    expect(combat.player.damage).toBe(6);
    expect(combat.player.attacks).toBe(1);
  });

  it('caps the final hit at the target HP without changing the killing blow', () => {
    const combat = hitEnemyWithRemainingHp({
      hp: 1,
      blessings: ['keen_edge'],
      awakenings: ['armor_break'],
      attacks: 2,
    });
    expect(combat.enemy.hp).toBe(0);
    expect(combat.player.attacks).toBe(3);
    expect(combat.player.damage).toBe(1);
    expect(combat.phase).toBe('won');
  });

  it('carries actual damage through room and three-run session summaries', () => {
    const session = createDungeonSession(1, 'shortblade');
    startDungeonSession(session);
    const combat = session.run.combat;
    combat.enemy.hp = 1;
    combat.enemy.x = combat.player.x;
    combat.enemy.y = combat.player.y;
    combat.enemy.cooldown = 100;

    advanceDungeonSession(session, 1 / 60);

    expect(session.run.roomResults[0].damageDealt).toBe(1);
    expect(session.run.roomResults[0].attacks).toBe(1);
    session.runSummaries = [
      { damageDealt: 1, damageTaken: 0, attacks: 1, dodgeAttempts: 0, roomsCleared: 3, roomsTotal: 3, rooms: [{ seconds: 1 }] },
      { damageDealt: 7, damageTaken: 2, attacks: 2, dodgeAttempts: 1, roomsCleared: 3, roomsTotal: 3, rooms: [{ seconds: 2 }] },
      { damageDealt: 9, damageTaken: 1, attacks: 3, dodgeAttempts: 0, roomsCleared: 3, roomsTotal: 3, rooms: [{ seconds: 3 }] },
    ];
    expect(summarizeDungeonSession(session)).toMatchObject({
      damageDealt: 17,
      damageTaken: 3,
      attacks: 6,
      dodgeAttempts: 1,
      roomsCleared: 9,
      roomsTotal: 9,
    });
  });
});
