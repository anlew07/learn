import { describe, expect, it } from 'vitest';
import {
  advanceCombat, createCombat, ENEMY_TYPES, pauseCombat,
  resumeCombat, startCombat, WEAPON_TYPES,
} from '../experiments/dungeon-space-combat/engine.js';
import {
  createCombatFeedback, observeCombatFeedback,
} from '../experiments/dungeon-space-combat/combat-feedback.js';
import { renderCombatScene } from '../experiments/dungeon-space-combat/combat-scene.js';

const STEP = 1 / 60;

function begin(enemy = 'spitter', weapon = 'shortblade') {
  const combat = createCombat(1, enemy, weapon);
  const feedback = createCombatFeedback();
  observeCombatFeedback(feedback, combat);
  startCombat(combat);
  return { combat, feedback };
}

describe('read-only dungeon presentation', () => {
  it('follows real attacks, health changes, dodge attempts and combos without changing simulation', () => {
    const totals = { attacks: 0, hits: 0, misses: 0, dodges: 0, combos: 0 };
    for (const weapon of Object.keys(WEAPON_TYPES)) {
      for (const enemy of Object.keys(ENEMY_TYPES)) {
        const args = [1, enemy, weapon, ['keen_edge', 'quick_hands'], ['armor_break']];
        const combat = createCombat(...args);
        const reference = createCombat(...args);
        const feedback = createCombatFeedback();
        observeCombatFeedback(feedback, combat);
        startCombat(combat);
        startCombat(reference);
        for (let step = 0; step < 18_000 && combat.phase === 'running'; step += 1) {
          const before = structuredClone(combat);
          advanceCombat(combat, STEP);
          advanceCombat(reference, STEP);
          observeCombatFeedback(feedback, combat);
          expect(combat).toEqual(reference);
          expect(feedback.effects.length).toBeLessThanOrEqual(24);
          const events = feedback.effects.filter(effect => effect.at === combat.elapsed);
          const attack = events.find(effect => effect.kind === 'attack');
          const impact = events.find(effect => effect.kind === 'impact');
          const dodge = events.find(effect => effect.kind === 'dodge');
          expect(Boolean(attack)).toBe(combat.player.attacks > before.player.attacks);
          expect(Boolean(impact)).toBe(combat.enemy.attacks > before.enemy.attacks);
          expect(Boolean(dodge)).toBe(combat.player.dodges > before.player.dodges);
          if (attack) {
            totals.attacks += 1;
            expect(attack.amount).toBe(before.enemy.hp - combat.enemy.hp);
            if (attack.combos.length) totals.combos += 1;
          }
          if (impact) {
            expect(impact.amount).toBe(before.player.hp - combat.player.hp);
            expect(impact.hit).toBe(combat.enemy.hits > before.enemy.hits);
            const type = ENEMY_TYPES[enemy];
            expect(impact.radius).toBe(type.impactReach ?? type.reach);
            if (impact.hit) totals.hits += 1;
            else totals.misses += 1;
          }
          if (dodge) totals.dodges += 1;
        }
        expect(['won', 'lost']).toContain(combat.phase);
      }
    }
    for (const total of Object.values(totals)) expect(total).toBeGreaterThan(0);
  });

  it('freezes effects when paused, expires them by combat time and resets on room replacement', () => {
    const { combat, feedback } = begin('spitter', 'staff');
    for (let step = 0; step < 600 && combat.player.attacks === 0; step += 1) {
      advanceCombat(combat, STEP);
      observeCombatFeedback(feedback, combat);
    }
    const attack = feedback.effects.find(effect => effect.kind === 'attack');
    expect(attack).toBeDefined();
    pauseCombat(combat);
    const pausedEffects = structuredClone(feedback.effects);
    expect(advanceCombat(combat, 0.1)).toBe(false);
    observeCombatFeedback(feedback, combat);
    expect(feedback.effects).toEqual(pausedEffects);
    resumeCombat(combat);
    for (let step = 0; step < 40; step += 1) {
      advanceCombat(combat, STEP);
      observeCombatFeedback(feedback, combat);
    }
    expect(feedback.effects.some(effect => effect.kind === 'attack' && effect.at === attack.at))
      .toBe(false);
    observeCombatFeedback(feedback, createCombat(2, 'chaser'));
    expect(feedback.effects).toEqual([]);
  });

  it('renders accurate damage text and the real warning radius in both motion modes', () => {
    const { combat, feedback } = begin('brute', 'staff');
    const arcs = [];
    const text = [];
    const ctx = new Proxy({}, {
      get(target, key) {
        if (key === 'arc') return (...args) => arcs.push(args);
        if (key === 'fillText') return value => text.push(value);
        return target[key] ?? (() => {});
      },
    });
    const state = { combat, phase: 'running', roomIndex: 2 };
    let attackObserved = false;
    let warningObserved = false;
    for (let step = 0; step < 600 && combat.phase === 'running'; step += 1) {
      advanceCombat(combat, STEP);
      observeCombatFeedback(feedback, combat);
      if (!combat.enemy.windup && !feedback.effects.some(effect => effect.kind === 'attack')) continue;
      for (const reducedMotion of [false, true]) {
        const before = structuredClone(combat);
        arcs.length = 0;
        text.length = 0;
        renderCombatScene(ctx, state, feedback, reducedMotion);
        expect(combat).toEqual(before);
        const attack = feedback.effects.find(effect => effect.kind === 'attack');
        if (attack) {
          expect(text).toContain('−' + attack.amount);
          attackObserved = true;
        }
        if (combat.enemy.windup > 0 && combat.enemy.hp > 0) {
          expect(arcs.some(([x, y, radius]) => x === combat.enemy.targetX
            && y === combat.enemy.targetY && radius === ENEMY_TYPES.brute.impactReach)).toBe(true);
          warningObserved = true;
        }
      }
      if (attackObserved && warningObserved) break;
    }
    expect(attackObserved && warningObserved).toBe(true);
  });
});
