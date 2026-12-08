import { describe, expect, it } from 'vitest';
import { PLAYER } from '../experiments/dungeon-space-combat/engine.js';
import {
  advanceDungeonSession,
  createDungeonSession,
  startDungeonSession,
} from '../experiments/dungeon-space-combat/session.js';
import {
  checkHealthPair,
  chooseHealthExperimentBlessing,
  compareHealthPolicies,
  summarizeHealthPolicies,
} from '../experiments/dungeon-space-combat/health-policy-matrix.mjs';

describe('dungeon room health policy experiment', () => {
  it.each([false, true])('handles an injured room transition, carry=%s', carryHealth => {
    const session = createDungeonSession(1, 'staff');
    expect(startDungeonSession(session)).toBe(true);
    for (let i = 0; i < 18_000 && session.run.phase === 'running'; i += 1) {
      advanceDungeonSession(session, 1 / 60);
    }
    expect(session.run.phase).toBe('choice');
    // Positive control: real first-room victory, then inject injury only.
    session.run.combat.player.hp = 17;
    const snapshot = structuredClone(session);
    expect(chooseHealthExperimentBlessing(session, 'invalid', carryHealth)).toBe(false);
    expect(session).toEqual(snapshot);
    expect(chooseHealthExperimentBlessing(session, session.run.availableBlessings[0], carryHealth)).toBe(true);
    expect(session.run.roomIndex).toBe(1);
    expect(session.run.combat.player.hp).toBe(carryHealth ? 17 : PLAYER.maxHp);
  });

  it('pairs two seeds across all weapon, blessing and reward policies', () => {
    const pairs = compareHealthPolicies(2);
    expect(pairs).toHaveLength(48);
    for (const pair of pairs) {
      expect(checkHealthPair(pair)).toBe(true);
      expect(pair.reset.seed).toBe(pair.carry.seed);
      expect(pair.reset.weapon).toBe(pair.carry.weapon);
      expect(pair.reset.choices).toEqual(pair.carry.choices);
      expect(pair.reset.firstReward).toBe(pair.carry.firstReward);
      expect(pair.reset.carryHealth).toBe(false);
      expect(pair.carry.carryHealth).toBe(true);
    }
    const summary = summarizeHealthPolicies(pairs);
    expect(summary).toHaveLength(6);
    for (const row of summary) {
      expect(row.sessions).toBe(16);
      expect(row.completed).toBeLessThanOrEqual(row.sessions);
      expect(row.runsWon).toBeLessThanOrEqual(row.runsStarted);
    }
    expect(compareHealthPolicies(1)).toEqual(compareHealthPolicies(1));
  });
});
