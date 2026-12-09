import { describe, expect, it } from 'vitest';
import { previewDungeonChoice } from '../experiments/dungeon-space-combat/choice-preview.js';
import { getCombatBuildStats } from '../experiments/dungeon-space-combat/engine.js';
import {
  advanceDungeonSession, beginNextDungeonSessionRun, chooseDungeonSessionBlessing,
  chooseDungeonSessionEliteReward, createDungeonSession, startDungeonSession,
} from '../experiments/dungeon-space-combat/session.js';

function tickUntil(session, done) {
  for (let i = 0; i < 1800 && !done(); i++) advanceDungeonSession(session, 1 / 60);
  expect(done()).toBe(true);
}

function playToReward(weapon, owned = []) {
  const session = createDungeonSession(1, weapon, { awakenings: owned });
  startDungeonSession(session);
  for (const blessing of ['quick_hands', 'keen_edge']) {
    tickUntil(session, () => session.run.phase === 'choice');
    const before = structuredClone(session.run);
    const predicted = previewDungeonChoice(session.run, blessing);
    expect(session.run).toEqual(before);
    expect(chooseDungeonSessionBlessing(session, blessing)).toBe(true);
    expect(getCombatBuildStats(session.run.combat.player)).toEqual(predicted.nextStats);
  }
  tickUntil(session, () => session.run.phase === 'reward');
  return session;
}

describe('preview at the room where a choice first applies', () => {
  for (const weapon of ['shortblade', 'spear', 'staff']) {
    for (const reward of ['armor_break', 'wind_step']) {
      it(`${weapon} / ${reward}: matches the next real build and first hit`, () => {
        const session = playToReward(weapon);
        const before = structuredClone(session.run);
        const { currentStats, nextStats } = previewDungeonChoice(session.run, reward);
        expect(session.run).toEqual(before);
        expect(currentStats).toEqual(getCombatBuildStats(createDungeonSession(2, weapon).run.combat.player));
        expect(nextStats.combos).toEqual([]);
        expect(chooseDungeonSessionEliteReward(session, reward)).toBe(true);
        expect(beginNextDungeonSessionRun(session)).toBe(true);
        const { player, enemy } = session.run.combat;
        expect(getCombatBuildStats(player)).toEqual(nextStats);
        const initialHp = enemy.hp;
        tickUntil(session, () => player.attacks === 1);
        expect(initialHp - enemy.hp).toBe(nextStats.nextHitDamage);
      });
    }
  }
  it('keeps an already owned mark, but not either outgoing blessing', () => {
    const session = playToReward('shortblade', ['armor_break']);
    expect(() => previewDungeonChoice(session.run, 'armor_break')).toThrow();
    const preview = previewDungeonChoice(session.run, 'wind_step');
    expect(preview.currentStats.damage).toBe(7);
    expect(preview.currentStats.interval).toBe(0.72);
    expect(preview.nextStats.interval).toBeCloseTo(0.648);
    chooseDungeonSessionEliteReward(session, 'wind_step');
    beginNextDungeonSessionRun(session);
    expect(getCombatBuildStats(session.run.combat.player)).toEqual(preview.nextStats);
  });
});
