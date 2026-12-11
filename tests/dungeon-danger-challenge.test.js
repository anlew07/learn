import { describe, expect, it } from 'vitest';
import { ELITE_REWARDS, PLAYER, WEAPON_TYPES } from '../experiments/dungeon-space-combat/engine.js';
import {
  advanceDungeonSession, beginNextDungeonSessionRun, chooseDungeonSessionBlessing,
  chooseDungeonSessionEliteReward, createDungeonSession, selectDungeonSessionWeapon,
  startDungeonSession,
} from '../experiments/dungeon-space-combat/session.js';

function play(difficulty, seed, weapon, firstChoice, secondChoice, reward) {
  const session = createDungeonSession(seed, weapon, { difficulty });
  expect(startDungeonSession(session)).toBe(true);
  while (session.phase === 'active') {
    const run = session.run;
    expect(run.difficulty).toBe(difficulty);
    const combat = run.combat;
    const expectedHp = [24, 28, 42][run.roomIndex];
    const multiplier = [2.5, 1.25, 2.75][run.roomIndex];
    expect(combat.enemy.maxHp).toBe(difficulty === 'danger' ? Math.round(expectedHp * multiplier) : expectedHp);
    for (let i = 0; i < 18_000 && run.phase === 'running'; i += 1) {
      advanceDungeonSession(session, 1 / 60);
    }
    expect(run.phase).not.toBe('running');
    if (run.phase === 'choice') {
      const hp = combat.player.hp;
      const choice = run.availableBlessings[run.roomIndex === 0 ? firstChoice : secondChoice];
      expect(chooseDungeonSessionBlessing(session, choice)).toBe(true);
      expect(run.combat.player.hp).toBe(difficulty === 'danger' ? hp : PLAYER.maxHp);
      continue;
    }
    if (run.phase === 'reward') {
      expect(chooseDungeonSessionEliteReward(session,
        run.availableRewards.includes(reward) ? reward : run.availableRewards[0])).toBe(true);
    }
    if (session.phase === 'between-runs') {
      expect(beginNextDungeonSessionRun(session)).toBe(true);
      expect(session.run.combat.player.hp).toBe(PLAYER.maxHp);
    }
  }
  expect(['complete', 'failed']).toContain(session.phase);
  return session.phase;
}

describe('optional danger challenge', () => {
  it('defaults to normal and keeps difficulty when equipping a weapon', () => {
    expect(createDungeonSession().difficulty).toBe('normal');
    const session = createDungeonSession(1, 'shortblade', { difficulty: 'danger' });
    expect(selectDungeonSessionWeapon(session, 'staff')).toBe(true);
    expect(session.run.combat.player.weapon).toBe('staff');
    expect(session.run.combat.enemy.hp).toBe(60);
    expect(session.run.difficulty).toBe('danger');
    expect(() => createDungeonSession(1, 'staff', { difficulty: 'invalid' })).toThrow('Unknown dungeon difficulty');
  });

  it('keeps normal approachable while all danger weapons can win or fail', () => {
    for (const weapon of Object.keys(WEAPON_TYPES)) {
      const results = [];
      for (let seed = 1; seed <= 8; seed += 1) {
        for (const first of [0, 1]) for (const second of [0, 1]) {
          for (const reward of Object.keys(ELITE_REWARDS)) {
            expect(play('normal', seed, weapon, first, second, reward)).toBe('complete');
            results.push(play('danger', seed, weapon, first, second, reward));
          }
        }
      }
      expect(results).toContain('complete');
      expect(results).toContain('failed');
    }
  }, 30_000);
});
