import assert from 'node:assert/strict';
import {
  advanceDungeonRun,
  chooseDungeonBlessing,
  chooseEliteReward,
  createDungeonRun,
  pauseDungeonRun,
  resumeDungeonRun,
  startDungeonRun,
  DUNGEON_ROOMS,
} from './run.js';

function advanceUntilBoundary(run) {
  for (let step = 0; step < 18000 && run.phase === 'running'; step += 1) {
    advanceDungeonRun(run, 1 / 60);
  }
  assert.notEqual(run.phase, 'running', 'room must end within the step limit');
}

const run = createDungeonRun(17);
assert.equal(run.phase, 'ready');
assert.equal(startDungeonRun(run), true);
assert.equal(startDungeonRun(run), false);
assert.equal(pauseDungeonRun(run), true);
const paused = structuredClone(run);
advanceDungeonRun(run, 1);
assert.deepEqual(run, paused);
assert.equal(resumeDungeonRun(run), true);

for (let room = 0; room < DUNGEON_ROOMS.length - 1; room += 1) {
  advanceUntilBoundary(run);
  assert.equal(run.roomIndex, room);
  assert.equal(run.phase, 'choice');
  const frozen = structuredClone(run);
  advanceDungeonRun(run, 1);
  assert.deepEqual(run, frozen, 'choosing a blessing must freeze combat');
  assert.equal(chooseDungeonBlessing(run, run.availableBlessings[0]), true);
}
advanceUntilBoundary(run);
assert.equal(run.phase, 'reward');
assert.equal(run.combat.enemy.kind, 'brute');
assert.equal(chooseEliteReward(run, run.availableRewards[0]), true);
assert.equal(run.phase, 'won');
assert.equal(run.roomIndex, DUNGEON_ROOMS.length - 1);
assert.equal(run.awakenings.length, 1);

const first = createDungeonRun(31);
const second = createDungeonRun(31);
startDungeonRun(first);
startDungeonRun(second);
for (let i = 0; i < 180; i += 1) {
  advanceDungeonRun(first, 1 / 60);
  advanceDungeonRun(second, 1 / 60);
}
assert.deepEqual(first, second, 'same seed and fixed steps must produce the same state');
console.log('continuous dungeon run checks passed');
