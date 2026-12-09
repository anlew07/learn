import { describe, expect, it } from 'vitest';
import {
  advanceDungeonSession,
  beginNextDungeonSessionRun,
  chooseDungeonSessionBlessing,
  chooseDungeonSessionEliteReward,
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

function completeActiveRun(session) {
  let steps = 0;
  while (session.phase === 'active' && steps < 20_000) {
    if (session.run.phase === 'choice') {
      chooseDungeonSessionBlessing(session, session.run.availableBlessings[0]);
    } else if (session.run.phase === 'reward') {
      chooseDungeonSessionEliteReward(session, session.run.availableRewards[0]);
    } else {
      advanceDungeonSession(session, 0.1);
    }
    steps += 1;
  }
  return session.phase;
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

  it('aggregates actual room damage through three real session runs', () => {
    const session = createDungeonSession(1, 'staff');
    expect(startDungeonSession(session)).toBe(true);

    for (let runIndex = 0; runIndex < 3; runIndex += 1) {
      expect(completeActiveRun(session)).toBe(runIndex === 2 ? 'complete' : 'between-runs');
      if (runIndex < 2) expect(beginNextDungeonSessionRun(session)).toBe(true);
    }

    const summary = summarizeDungeonSession(session);
    const archivedDamage = session.runSummaries.reduce(
      (total, run) => total + run.rooms.reduce((runTotal, room) => runTotal + room.damageDealt, 0),
      0,
    );
    expect(session.runSummaries).toHaveLength(3);
    expect(session.runSummaries.every(run => run.rooms.length === 3)).toBe(true);
    expect(summary.roomsCleared).toBe(9);
    expect(summary.roomsTotal).toBe(9);
    expect(summary.damageDealt).toBe(archivedDamage);
  });
});
