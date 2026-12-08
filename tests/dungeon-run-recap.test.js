import { describe, expect, it } from 'vitest';
import {
  advanceDungeonSession,
  chooseDungeonSessionBlessing,
  chooseDungeonSessionEliteReward,
  createDungeonSession,
  startDungeonSession,
} from '../experiments/dungeon-space-combat/session.js';

function advanceUntilBoundary(session) {
  for (let tick = 0; tick < 18_000 && session.run.phase === 'running'; tick += 1) {
    advanceDungeonSession(session, 1 / 60);
  }
  expect(session.run.phase).not.toBe('running');
}

describe('dungeon run recap', () => {
  it('records each real room once and summarizes the actual three-room run', () => {
    const session = createDungeonSession(1, 'staff');
    expect(startDungeonSession(session)).toBe(true);

    for (let room = 0; room < 3; room += 1) {
      advanceUntilBoundary(session);
      if (room < 2) {
        expect(session.run.phase).toBe('choice');
        expect(session.run.roomResults).toHaveLength(room + 1);
        expect(advanceDungeonSession(session, 1 / 60)).toBe(false);
        expect(session.run.roomResults).toHaveLength(room + 1);
        expect(chooseDungeonSessionBlessing(session, session.run.availableBlessings[0])).toBe(true);
      } else {
        expect(session.run.phase).toBe('reward');
        expect(session.run.roomResults).toHaveLength(3);
        expect(chooseDungeonSessionEliteReward(session, session.run.availableRewards[0])).toBe(true);
      }
    }

    const summary = session.lastRunSummary;
    expect(session.phase).toBe('between-runs');
    expect(summary.roomsCleared).toBe(3);
    expect(summary.roomsTotal).toBe(3);
    expect(summary.rooms).toHaveLength(3);
    expect(summary.rooms.every(room => room.result === 'won')).toBe(true);
    expect(summary.damageDealt).toBe(summary.rooms.reduce((sum, room) => sum + room.damageDealt, 0));
    expect(summary.damageTaken).toBe(summary.rooms.reduce((sum, room) => sum + room.damageTaken, 0));
    expect(summary.attacks).toBe(summary.rooms.reduce((sum, room) => sum + room.attacks, 0));
    expect(summary.dodgeAttempts).toBe(summary.rooms.reduce((sum, room) => sum + room.dodgeAttempts, 0));
    expect(summary.elapsedSeconds).toBe(Number(summary.rooms.reduce((sum, room) => sum + room.seconds, 0).toFixed(1)));
    expect(summary.blessings).toEqual(session.run.blessings);
    expect(summary.awakenings).toEqual(session.run.awakenings);
  });

  it('records the failed room and keeps the earned run prefix for the failure recap', () => {
    const session = createDungeonSession(1, 'shortblade');
    expect(startDungeonSession(session)).toBe(true);
    const combat = session.run.combat;
    combat.player.hp = 1;
    combat.player.cooldown = 1;
    combat.enemy.x = combat.player.x;
    combat.enemy.y = combat.player.y;
    combat.enemy.targetX = combat.player.x;
    combat.enemy.targetY = combat.player.y;
    combat.enemy.windup = 1 / 60;
    expect(advanceDungeonSession(session, 1 / 60)).toBe(true);
    expect(session.phase).toBe('failed');
    expect(session.lastRunSummary.rooms).toHaveLength(1);
    expect(session.lastRunSummary.rooms[0].result).toBe('lost');
    expect(session.lastRunSummary.roomsCleared).toBe(0);
    expect(session.lastRunSummary.damageTaken).toBeGreaterThan(0);
  });

  it('does not mutate the run when a summary is read', () => {
    const session = createDungeonSession(7, 'spear');
    const before = structuredClone(session.run);
    expect(session.lastRunSummary).toBeNull();
    expect(session.run.roomResults).toEqual([]);
    expect(session.run).toEqual(before);
  });
});
