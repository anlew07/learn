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
  selectDungeonSessionWeapon,
} from '../experiments/dungeon-space-combat/session.js';
import { WEAPON_TYPES } from '../experiments/dungeon-space-combat/engine.js';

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

  it.each(Object.keys(WEAPON_TYPES))('completes three real runs and applies both rewards: %s', weapon => {
    const session = createDungeonSession(1, weapon);
    expect(startDungeonSession(session)).toBe(true);
    const step = () => advanceDungeonSession(session, 1 / 60);
    const untilBoundary = () => {
      for (let tick = 0; tick < 6000 && session.run.phase === 'running'; tick += 1) step();
      expect(session.run.phase).not.toBe('running');
      expect(session.run.phase).not.toBe('lost');
    };

    for (let round = 1; round <= 3; round += 1) {
      expect(session.runNumber).toBe(round);
      expect(session.run.seed).toBe(round);
      expect(session.run.combat.player.awakenings).toEqual(
        ['armor_break', 'wind_step'].slice(0, round - 1),
      );
      const combat = session.run.combat;
      for (let tick = 0; tick < 6000 && combat.player.attacks === 0; tick += 1) step();
      expect(combat.player.attacks).toBe(1);
      expect(combat.player.damage).toBe(WEAPON_TYPES[weapon].damage + (round > 1 ? 1 : 0));
      expect(combat.player.cooldown).toBeCloseTo(WEAPON_TYPES[weapon].interval * (round === 3 ? 0.9 : 1));

      for (let room = 0; room < 2; room += 1) {
        untilBoundary();
        expect(session.run.phase).toBe('choice');
        const frozen = structuredClone(session.run);
        expect(step()).toBe(false);
        expect(session.run).toEqual(frozen);
        const choice = session.run.availableBlessings.includes('keen_edge')
          ? 'keen_edge'
          : session.run.availableBlessings[0];
        expect(chooseDungeonSessionBlessing(session, choice)).toBe(true);
      }
      untilBoundary();
      if (round < 3) {
        expect(session.run.phase).toBe('reward');
        expect(chooseDungeonSessionEliteReward(session, round === 1 ? 'armor_break' : 'wind_step')).toBe(true);
        expect(chooseDungeonSessionEliteReward(session, 'armor_break')).toBe(false);
        expect(session.phase).toBe('between-runs');
        expect(session.completedRuns).toBe(round);
        expect(beginNextDungeonSessionRun(session)).toBe(true);
      } else {
        expect(session.run.phase).toBe('won');
        expect(session.run.availableRewards).toEqual([]);
        expect(session.phase).toBe('complete');
        expect(session.completedRuns).toBe(3);
        expect(beginNextDungeonSessionRun(session)).toBe(false);
      }
    }
  });

  it('keeps the selected weapon for the next run without changing a completed fight', () => {
    const session = createDungeonSession(1);
    expect(selectDungeonSessionWeapon(session, 'staff')).toBe(true);
    expect(session.run.combat.player.weapon).toBe('staff');
    expect(selectDungeonSessionWeapon(session, 'invalid')).toBe(false);
    startDungeonSession(session);
    expect(selectDungeonSessionWeapon(session, 'spear')).toBe(false);
    session.run.phase = 'won';
    finishDungeonSessionRun(session);
    expect(selectDungeonSessionWeapon(session, 'spear')).toBe(true);
    expect(session.run.combat.player.weapon).toBe('staff');
    expect(beginNextDungeonSessionRun(session)).toBe(true);
    expect(session.run.combat.player.weapon).toBe('spear');
  });

  it('does not advance a zero-time tick and settles a lethal attack in the same tick', () => {
    const session = createDungeonSession(1);
    startDungeonSession(session);
    const combat = session.run.combat;
    combat.player.hp = 1;
    combat.player.cooldown = 1;
    combat.enemy.x = combat.player.x;
    combat.enemy.y = combat.player.y;
    combat.enemy.targetX = combat.player.x;
    combat.enemy.targetY = combat.player.y;
    combat.enemy.windup = 0.001;
    const snapshot = structuredClone(session);
    expect(advanceDungeonSession(session, 0)).toBe(false);
    expect(session).toEqual(snapshot);
    expect(advanceDungeonSession(session, 1 / 60)).toBe(true);
    expect(session.run.phase).toBe('lost');
    expect(session.phase).toBe('failed');
    expect(session.completedRuns).toBe(0);
  });
});
