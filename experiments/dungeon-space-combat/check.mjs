import assert from 'node:assert/strict';
import { advanceCombat, createCombat, pauseCombat, resumeCombat, startCombat } from './engine.js';

const runToEnd = (seed) => {
  const state = createCombat(seed);
  assert.equal(startCombat(state), true);
  for (let i = 0; i < 1200 && state.phase === 'running'; i += 1) {
    advanceCombat(state, 1 / 60);
  }
  assert.ok(['won', 'lost'].includes(state.phase));
  assert.ok(state.player.hp >= 0 && state.player.hp <= 30);
  assert.ok(state.enemy.hp >= 0 && state.enemy.hp <= 20);
  return state;
};

const first = runToEnd(17);
const second = runToEnd(17);
assert.deepEqual(first, second, 'same seed and fixed steps must reproduce the same encounter');
assert.equal(first.phase, 'won', 'baseline short-sword encounter should be winnable');
assert.equal(first.enemy.hp, 0);
assert.ok(first.player.attacks >= 4);

const paused = createCombat(4);
assert.equal(pauseCombat(paused), false, 'cannot pause before starting');
assert.equal(startCombat(paused), true);
advanceCombat(paused, 0.5);
assert.equal(pauseCombat(paused), true);
const snapshot = structuredClone(paused);
advanceCombat(paused, 0.1);
assert.deepEqual(paused, snapshot, 'paused encounter must not advance');
assert.equal(resumeCombat(paused), true);
assert.equal(startCombat(paused), false, 'cannot start an already active encounter');

const lost = createCombat(5);
lost.player.hp = 4;
lost.enemy.x = lost.player.x;
lost.enemy.y = lost.player.y;
lost.enemy.cooldown = 0;
startCombat(lost);
advanceCombat(lost, 1 / 60);
assert.equal(lost.phase, 'lost', 'lethal contact should end the encounter');

console.log('spatial combat engine checks passed');
