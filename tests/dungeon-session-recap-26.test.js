import { describe, expect, it } from 'vitest';
import {
  advanceDungeonSession,
  beginNextDungeonSessionRun,
  chooseDungeonSessionBlessing,
  chooseDungeonSessionEliteReward,
  createDungeonSession,
  failDungeonSessionRun,
  finishDungeonSessionRun,
  selectDungeonSessionWeapon,
  startDungeonSession,
  summarizeDungeonSession,
} from '../experiments/dungeon-space-combat/session.js';

function clearCurrentRun(session) {
  for (let tick = 0; tick < 18_000 && session.phase === 'active'; tick += 1) {
    const run = session.run;
    if (run.phase === 'choice') chooseDungeonSessionBlessing(session, run.availableBlessings[0]);
    else if (run.phase === 'reward') chooseDungeonSessionEliteReward(session, run.availableRewards[0]);
    else advanceDungeonSession(session, 1 / 60);
  }
  expect(session.run.phase).toBe('won');
}

describe('dungeon challenge recap', () => {
  it('reconciles all nine rooms and keeps the weapon that actually entered each run', () => {
    const weapons = ['staff', 'spear', 'shortblade'];
    const session = createDungeonSession(1, weapons[0]);
    const rooms = [];
    for (const [index, weapon] of weapons.entries()) {
      expect(selectDungeonSessionWeapon(session, weapon)).toBe(true);
      expect(index ? beginNextDungeonSessionRun(session) : startDungeonSession(session)).toBe(true);
      clearCurrentRun(session);
      rooms.push(...structuredClone(session.run.roomResults));
      expect(finishDungeonSessionRun(session)).toBe(false);
      expect(chooseDungeonSessionEliteReward(session, 'armor_break')).toBe(false);
      expect(session.runSummaries).toHaveLength(index + 1);
      expect(session.lastRunSummary.rooms).toHaveLength(3);
    }
    expect(session.phase).toBe('complete');
    expect(rooms).toHaveLength(9);
    expect(session.runSummaries.map(s => s.weaponKind)).toEqual(weapons);
    expect(session.runSummaries.map(s => s.runNumber)).toEqual([1, 2, 3]);
    const totals = summarizeDungeonSession(session);
    expect(totals.roomsCleared).toBe(9);
    expect(totals.roomsTotal).toBe(9);
    for (const key of ['attacks', 'dodgeAttempts', 'damageDealt', 'damageTaken']) {
      expect(totals[key]).toBe(rooms.reduce((n, room) => n + room[key], 0));
    }
    const ticks = rooms.reduce((n, room) => n + Math.round(room.seconds * 100), 0);
    expect(totals.elapsedSeconds).toBe(Math.round(ticks / 10) / 10);
    expect(totals.damageDealt).toBeGreaterThan(session.lastRunSummary.damageDealt);
    const fresh = createDungeonSession(2, 'spear');
    expect(fresh.lastRunSummary).toBeNull();
    expect(summarizeDungeonSession(fresh).roomsTotal).toBe(0);
  });

  it('archives one failed run on a cloned branch without changing the successful prefix', () => {
    const original = createDungeonSession(1, 'shortblade');
    startDungeonSession(original);
    clearCurrentRun(original);
    const session = structuredClone(original);
    expect(beginNextDungeonSessionRun(session)).toBe(true);
    const { player, enemy } = session.run.combat;
    player.hp = 1;
    player.cooldown = 1;
    enemy.x = enemy.targetX = player.x;
    enemy.y = enemy.targetY = player.y;
    enemy.windup = 1 / 60;
    advanceDungeonSession(session, 1 / 60);
    expect(session.phase).toBe('failed');
    expect(failDungeonSessionRun(session)).toBe(false);
    expect(session.completedRuns).toBe(1);
    expect(session.runSummaries).toHaveLength(2);
    expect(session.lastRunSummary.rooms).toHaveLength(1);
    expect(session.lastRunSummary.rooms[0].result).toBe('lost');
    expect(original.runSummaries).toHaveLength(1);
    expect(original.lastRunSummary.roomsCleared).toBe(3);
    const retry = createDungeonSession(3, 'staff', { awakenings: session.awakenings });
    expect(retry.awakenings).toEqual(original.awakenings);
    expect(retry.runSummaries).toEqual([]);
  });

  it('rounds once from room centiseconds rather than summing rounded run times', () => {
    const session = { runSummaries: [0, 1, 2].map(() => ({
      roomsCleared: 1, roomsTotal: 1, attacks: 1, dodgeAttempts: 0,
      damageDealt: 6, damageTaken: 0, elapsedSeconds: 1,
      rooms: [{ seconds: 1.04 }],
    })) };
    expect(summarizeDungeonSession(session).elapsedSeconds).toBe(3.1);
  });
});
