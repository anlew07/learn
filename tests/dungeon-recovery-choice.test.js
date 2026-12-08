import { describe, expect, it } from 'vitest';
import { PLAYER } from '../experiments/dungeon-space-combat/engine.js';
import {
  advanceDungeonSession,
  createDungeonSession,
  startDungeonSession,
} from '../experiments/dungeon-space-combat/session.js';
import {
  chooseHealthExperimentBlessing,
  compareHealthPolicies,
} from '../experiments/dungeon-space-combat/health-policy-matrix.mjs';
import {
  checkRecoveryDecision,
  forkEliteChoice,
  recoveryChoiceMatrix,
  summarizeRecoveryChoices,
} from '../experiments/dungeon-space-combat/recovery-choice-matrix.mjs';

function reachEliteChoice() {
  const session = createDungeonSession(1, 'staff');
  expect(startDungeonSession(session)).toBe(true);
  for (let room = 0; room < 2; room += 1) {
    for (let step = 0; step < 18_000 && session.run.phase === 'running'; step += 1) {
      advanceDungeonSession(session, 1 / 60);
    }
    expect(session.run.phase).toBe('choice');
    if (room === 0) {
      expect(chooseHealthExperimentBlessing(
        session, session.run.availableBlessings[0], true,
      )).toBe(true);
    }
  }
  return session;
}

describe('diagnostic recovery vs blessing choice', () => {
  it('requires an actual elite choice boundary and never mutates the prefix', () => {
    const session = reachEliteChoice();
    const snapshot = structuredClone(session);
    const rest = forkEliteChoice(session, 'rest');
    const blessing = session.run.availableBlessings[0];
    const enhanced = forkEliteChoice(session, blessing);
    expect(session).toEqual(snapshot);
    expect(rest.entryHp).toBe(PLAYER.maxHp);
    expect(rest.recovery).toBe(PLAYER.maxHp - snapshot.run.combat.player.hp);
    expect(rest.blessings).toEqual(snapshot.run.blessings);
    expect(rest.fork.run.blessings).toEqual(snapshot.run.blessings);
    expect(enhanced.entryHp).toBe(snapshot.run.combat.player.hp);
    expect(enhanced.blessings).toEqual([...snapshot.run.blessings, blessing]);
    expect(enhanced.fork.run.blessings).toEqual(enhanced.blessings);
    expect(rest.awakenings).toEqual(snapshot.run.awakenings);
    expect(() => forkEliteChoice(session, 'invalid')).toThrow('Unknown blessing option');
    expect(() => forkEliteChoice(createDungeonSession(1), 'rest')).toThrow(
      'Expected completed second room',
    );
    expect(session).toEqual(snapshot);
  });

  it('matches both existing carry-health blessing branches and reproduces the matrix', () => {
    const result = recoveryChoiceMatrix(2);
    expect(result.sessionsStarted).toBe(24);
    expect(result.rows.length).toBeGreaterThan(0);
    expect(result.rows.length).toBeLessThanOrEqual(72);
    const baseline = new Map(compareHealthPolicies(2).map(({ carry }) => [
      [carry.seed, carry.weapon, ...carry.choices, carry.firstReward].join('|'),
      carry,
    ]));
    for (const row of result.rows) {
      expect(checkRecoveryDecision(row)).toBe(true);
      for (const [index, branch] of row.blessings.entries()) {
        const key = [row.seed, row.weapon, row.firstChoice, index, row.firstReward].join('|');
        const reference = baseline.get(key).runs[row.round - 1]?.rooms[2];
        // A different previous-round choice may have ended an entire baseline
        // session early in future balance revisions.
        if (!reference) continue;
        expect(branch.entryHp).toBe(reference.startHp);
        expect(branch.hp).toBe(reference.endHp);
        expect(branch.damageTaken).toBe(reference.damageTaken);
        expect(branch.seconds).toBe(reference.seconds);
        expect(branch.blessings).toEqual(reference.blessings);
      }
    }
    const summary = summarizeRecoveryChoices(result.rows);
    expect(summary).toHaveLength(3);
    expect(summary.reduce((sum, item) => sum + item.decisions, 0)).toBe(result.rows.length);
    expect(recoveryChoiceMatrix(1)).toEqual(recoveryChoiceMatrix(1));
  });
});
