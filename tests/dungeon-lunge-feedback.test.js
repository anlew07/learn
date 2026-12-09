import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { createCombat, startCombat, advanceCombat, pauseCombat, resumeCombat } from '../experiments/dungeon-space-combat/engine.js';
import { createCombatFeedback, observeCombatFeedback } from '../experiments/dungeon-space-combat/combat-feedback.js';
import { getLungeCueText, renderLungeCue } from '../experiments/dungeon-space-combat/lunge-cue.js';
import { renderCombatScene } from '../experiments/dungeon-space-combat/combat-scene.js';

const STEP = 1 / 60;

function encounter(blessing = 'keen_edge', mark = 'armor_break', weapon = 'spear') {
  const combat = createCombat(1, 'chaser', weapon, [blessing], [mark]);
  Object.assign(combat.enemy, { x: 92, y: 336 }); // #203 diagnostic position, not a production change.
  startCombat(combat);
  const feedback = createCombatFeedback();
  observeCombatFeedback(feedback, combat);
  return { combat, feedback };
}

function tick(sample) {
  assert.equal(advanceCombat(sample.combat, STEP), true);
  const before = structuredClone(sample.combat);
  observeCombatFeedback(sample.feedback, sample.combat);
  assert.deepEqual(sample.combat, before);
}

function finish(sample) {
  for (let i = 0; i < 1800 && sample.combat.phase === 'running'; i += 1) tick(sample);
  assert.notEqual(sample.combat.phase, 'running');
  return sample;
}

function recordingContext() {
  const labels = [];
  const attributes = new Map();
  const caption = { dataset: {}, style: {}, textContent: '', setAttribute: (key, value) => attributes.set(key, value) };
  const ctx = new Proxy({
    canvas: {
      ownerDocument: { createElement: () => caption },
      parentElement: {},
      after: () => {},
    },
    fillText: text => labels.push(text),
  }, { get: (target, key) => key in target ? target[key] : () => {} });
  return { ctx, labels, attributes, caption };
}

describe('truthful lunge feedback', () => {
  for (const [blessing, mark, kind, hp, ticks] of [
    ['keen_edge', 'armor_break', 'hit', 26, 178],
    ['keen_edge', 'wind_step', 'stopped', 30, 160],
    ['long_stride', 'armor_break', 'stopped', 30, 171],
    ['long_stride', 'wind_step', 'hit', 26, 203],
  ]) {
    it(`${blessing} / ${mark}: preserves the actual last lunge result`, () => {
      const sample = finish(encounter(blessing, mark));
      assert.equal(sample.feedback.lungeCue.kind, kind);
      assert.equal(sample.combat.player.hp, hp);
      assert.equal(Math.round(sample.combat.elapsed * 60), ticks);
      assert.equal(sample.feedback.lungeCue.hpLoss, 30 - hp);
      const cue = structuredClone(sample.feedback.lungeCue);
      for (let i = 0; i < 120; i += 1) observeCombatFeedback(sample.feedback, sample.combat);
      assert.deepEqual(sample.feedback.lungeCue, cue);
    });
  }

  it('separates a real miss from an uncompleted lunge', () => {
    const sample = encounter();
    for (let i = 0; i < 69; i += 1) tick(sample);
    assert.equal(sample.combat.enemy.lunges, 1);
    assert.equal(sample.combat.enemy.lungeHits, 0);
    assert.equal(sample.feedback.lungeCue.kind, 'miss');
    assert.equal(getLungeCueText(sample.feedback, sample.combat), '这次扑击落空');
  });

  it('freezes through pause and never duplicates outcomes on repeated observations', () => {
    const sample = encounter();
    for (let i = 0; i < 40; i += 1) tick(sample);
    assert.equal(sample.feedback.lungeCue.kind, 'warning');
    pauseCombat(sample.combat);
    const cue = structuredClone(sample.feedback.lungeCue);
    const before = structuredClone(sample.combat);
    for (let i = 0; i < 60; i += 1) {
      assert.equal(advanceCombat(sample.combat, STEP), false);
      observeCombatFeedback(sample.feedback, sample.combat);
    }
    assert.deepEqual(sample.combat, before);
    assert.deepEqual(sample.feedback.lungeCue, cue);
    resumeCombat(sample.combat);
    finish(sample);
    assert.equal(sample.feedback.lungeCue.kind, 'hit');
  });

  it('reports actual health loss rather than overkill damage on a fatal lunge', () => {
    const sample = encounter();
    for (let i = 0; i < 176; i += 1) tick(sample);
    sample.combat.player.hp = 1;
    observeCombatFeedback(sample.feedback, sample.combat);
    tick(sample);
    assert.equal(sample.combat.phase, 'lost');
    assert.equal(sample.feedback.lungeCue.kind, 'hit');
    assert.equal(sample.feedback.lungeCue.hpLoss, 1);
    assert.equal(getLungeCueText(sample.feedback, sample.combat), '扑击命中 · 生命 −1');
  });

  it('does not label a normal finishing hit as a stopped lunge; clears on room change', () => {
    const { feedback } = finish(encounter());
    const combat = createCombat(2, 'chaser', 'shortblade');
    Object.assign(combat.enemy, { x: combat.player.x, y: combat.player.y, hp: 1 });
    startCombat(combat);
    assert.equal(getLungeCueText(feedback, combat), '');
    observeCombatFeedback(feedback, combat);
    tick({ combat, feedback });
    assert.equal(combat.phase, 'won');
    assert.equal(feedback.lungeCue, null);
  });

  it('does not change any combat result for three weapons and four builds', () => {
    for (const weapon of ['shortblade', 'spear', 'staff']) {
      for (const blessing of ['keen_edge', 'long_stride']) {
        for (const mark of ['armor_break', 'wind_step']) {
          const observed = encounter(blessing, mark, weapon);
          const control = structuredClone(observed.combat);
          finish(observed);
          for (let i = 0; i < 1800 && control.phase === 'running'; i += 1) advanceCombat(control, STEP);
          assert.deepEqual(observed.combat, control);
        }
      }
    }
  });

  for (const reducedMotion of [false, true]) {
    it(`renders a persistent text caption in choice phase (reduced motion ${reducedMotion})`, () => {
      const { combat, feedback } = finish(encounter('keen_edge', 'wind_step'));
      const { ctx, labels, attributes, caption } = recordingContext();
      renderCombatScene(ctx, { combat, phase: 'choice', roomIndex: 1 }, feedback, reducedMotion);
      assert.ok(labels.includes('房间清理完成'));
      assert.equal(caption.textContent, '抢先击败 · 这次扑击终止');
      assert.equal(caption.hidden, false);
      assert.equal(attributes.get('role'), 'status');
      assert.equal(attributes.get('aria-live'), 'polite');
      assert.ok(caption.style.cssText.includes('12px/1.35'));
      renderLungeCue(ctx.canvas, createCombat(), feedback);
      assert.equal(caption.hidden, true);
      assert.equal(caption.textContent, '');
    });
  }
});
