import assert from 'node:assert/strict';
import {
  advanceDungeonRun,
  createDungeonRun,
  pauseDungeonRun,
  resumeDungeonRun,
  startDungeonRun,
  DUNGEON_ROOMS,
} from './run.js';

function advanceUntil(run, predicate, limit = 18000) {
  for (let step = 0; step < limit && !predicate(run); step += 1) {
    advanceDungeonRun(run, 1 / 60);
  }
  assert.ok(predicate(run), 'run should reach the expected state within the step limit');
}

const run = createDungeonRun(17);
assert.equal(run.phase, 'ready');
assert.equal(run.roomIndex, 0);
assert.equal(startDungeonRun(run), true);
assert.equal(startDungeonRun(run), false, 'a run cannot be started twice');

advanceUntil(run, current => current.combat.phase === 'won' || current.phase === 'lost');
assert.equal(run.combat.phase, 'won', 'the first room should be cleared');
assert.equal(run.phase, 'running', 'clearing a room must not end the whole run');

advanceDungeonRun(run, 0.1);
assert.equal(pauseDungeonRun(run), true, 'the corridor transition can be paused');
const paused = structuredClone(run);
for (let i = 0; i < 60; i += 1) advanceDungeonRun(run, 1 / 60);
assert.deepEqual(run, paused, 'paused transition must not advance or enter another room');
assert.equal(resumeDungeonRun(run), true);

advanceUntil(run, current => current.roomIndex === 1);
assert.equal(run.combat.phase, 'running', 'the next room starts automatically');
assert.equal(run.log, `穿过通道，进入${DUNGEON_ROOMS[1].name}。`);

advanceUntil(run, current => current.roomIndex === 2 || current.phase === 'lost');
assert.equal(run.roomIndex, 2, 'the final room should be the elite encounter');
assert.equal(run.combat.enemy.kind, 'brute');
advanceUntil(run, current => ['won', 'lost'].includes(current.phase));
assert.equal(run.phase, 'won', 'the run ends only after the final room is cleared');
assert.equal(run.roomIndex, DUNGEON_ROOMS.length - 1);

const first = createDungeonRun(31);
const second = createDungeonRun(31);
startDungeonRun(first);
startDungeonRun(second);
for (let i = 0; i < 180; i += 1) {
  advanceDungeonRun(first, 1 / 60);
  advanceDungeonRun(second, 1 / 60);
}
assert.deepEqual(first, second, 'same seed and fixed steps must produce the same run state');

const interrupted = createDungeonRun(9);
startDungeonRun(interrupted);
advanceDungeonRun(interrupted, 0.25);
assert.equal(pauseDungeonRun(interrupted), true);
const snapshot = structuredClone(interrupted);
advanceDungeonRun(interrupted, 1);
assert.deepEqual(interrupted, snapshot, 'paused combat must freeze');
assert.equal(resumeDungeonRun(interrupted), true);

console.log('continuous dungeon run checks passed');
