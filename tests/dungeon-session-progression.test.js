import { describe, expect, it } from 'vitest';
import {
  advanceDungeonSession,
  beginNextDungeonSessionRun,
  chooseDungeonSessionBlessing,
  chooseDungeonSessionEliteReward,
  pauseDungeonSession,
  resumeDungeonSession,
  createDungeonSession,
  failDungeonSessionRun,
  finishDungeonSessionRun,
  startDungeonSession,
} from '../experiments/dungeon-space-combat/session.js';

describe('multi-run dungeon session progression', () => {
  it('carries unique elite rewards across three explicitly started runs', () => {
    const session = createDungeonSession(23, 'staff');
    expect(session.runNumber).toBe(1);
    expect(startDungeonSession(session)).toBe(true);
    expect(session.run.phase).toBe('running');
    expect(startDungeonSession(session)).toBe(false);

    session.run.awakenings.push('armor_break');
    session.run.phase = 'won';
    expect(finishDungeonSessionRun(session)).toBe(true);
    expect(finishDungeonSessionRun(session)).toBe(false);
    expect(session.phase).toBe('between-runs');
    expect(session.awakenings).toEqual(['armor_break']);

    expect(beginNextDungeonSessionRun(session)).toBe(true);
    expect(session.runNumber).toBe(2);
    expect(session.run.phase).toBe('running');
    expect(session.run.combat.player.awakenings).toEqual(['armor_break']);

    session.run.awakenings.push('armor_break', 'wind_step');
    session.run.phase = 'won';
    expect(finishDungeonSessionRun(session)).toBe(true);
    expect(session.awakenings).toEqual(['armor_break', 'wind_step']);

    expect(beginNextDungeonSessionRun(session)).toBe(true);
    expect(session.runNumber).toBe(3);
    expect(session.run.phase).toBe('running');
    expect(session.run.combat.player.awakenings).toEqual(['armor_break', 'wind_step']);

    session.run.phase = 'won';
    expect(finishDungeonSessionRun(session)).toBe(true);
    expect(session.phase).toBe('complete');
    expect(session.completedRuns).toBe(3);
    expect(beginNextDungeonSessionRun(session)).toBe(false);
  });

  it('preserves earned rewards after a failed run without advancing the run counter', () => {
    const session = createDungeonSession(9, 'spear', { awakenings: ['wind_step'] });
    startDungeonSession(session);
    session.run.phase = 'lost';
    expect(failDungeonSessionRun(session)).toBe(true);
    expect(session.phase).toBe('failed');
    expect(session.awakenings).toEqual(['wind_step']);
    expect(session.runNumber).toBe(1);
    expect(beginNextDungeonSessionRun(session)).toBe(false);
  });

  it('rejects out-of-order transitions and supports a one-run test session', () => {
    const session = createDungeonSession(5, 'shortblade', { runLimit: 1 });
    expect(finishDungeonSessionRun(session)).toBe(false);
    expect(beginNextDungeonSessionRun(session)).toBe(false);
    startDungeonSession(session);
    session.run.phase = 'won';
    expect(finishDungeonSessionRun(session)).toBe(true);
    expect(session.phase).toBe('complete');
  });
  it('routes room choices and elite reward settlement through the session API', () => {
    const session = createDungeonSession(33, 'spear', { runLimit: 2 });
    expect(startDungeonSession(session)).toBe(true);
    expect(pauseDungeonSession(session)).toBe(true);
    expect(advanceDungeonSession(session, 0.5)).toBe(false);
    expect(resumeDungeonSession(session)).toBe(true);

    session.run.phase = 'choice';
    session.run.availableBlessings = ['keen_edge', 'quick_hands'];
    expect(chooseDungeonSessionBlessing(session, 'invalid')).toBe(false);
    expect(chooseDungeonSessionBlessing(session, 'keen_edge')).toBe(true);
    expect(session.run.phase).toBe('running');
    expect(session.run.blessings).toEqual(['keen_edge']);

    session.run.phase = 'reward';
    session.run.availableRewards = ['armor_break', 'wind_step'];
    expect(chooseDungeonSessionEliteReward(session, 'invalid')).toBe(false);
    expect(chooseDungeonSessionEliteReward(session, 'armor_break')).toBe(true);
    expect(session.phase).toBe('between-runs');
    expect(session.completedRuns).toBe(1);
    expect(session.awakenings).toEqual(['armor_break']);
  });

  it('advances real run ticks and automatically records failure in the session', () => {
    const session = createDungeonSession(81, 'shortblade');
    expect(startDungeonSession(session)).toBe(true);
    expect(advanceDungeonSession(session, 1 / 60)).toBe(true);
    expect(session.run.combat.elapsed).toBeGreaterThan(0);
    session.run.phase = 'lost';
    expect(advanceDungeonSession(session, 1 / 60)).toBe(false);
    expect(session.phase).toBe('failed');
  });

});
