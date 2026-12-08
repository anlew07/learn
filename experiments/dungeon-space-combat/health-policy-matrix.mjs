import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { PLAYER, WEAPON_TYPES } from './engine.js';
import {
  advanceDungeonSession,
  beginNextDungeonSessionRun,
  chooseDungeonSessionBlessing,
  chooseDungeonSessionEliteReward,
  createDungeonSession,
  startDungeonSession,
} from './session.js';

const STEP = 1 / 60;
const MAX_ROOM_STEPS = 18_000;
const REWARDS = ['armor_break', 'wind_step'];

function requireTransition(result, description) {
  if (!result) throw new Error(description);
}

// Experiment adapter only: the production room transition remains unchanged.
export function chooseHealthExperimentBlessing(session, blessingId, carryHealth) {
  const hp = session.run.combat.player.hp;
  if (!chooseDungeonSessionBlessing(session, blessingId)) return false;
  if (carryHealth) session.run.combat.player.hp = hp;
  return true;
}

export function simulateHealthSession({
  seed,
  weapon,
  choices,
  firstReward,
  carryHealth,
}) {
  const session = createDungeonSession(seed, weapon);
  requireTransition(startDungeonSession(session), 'Cannot start session');
  const runs = [];

  while (session.phase === 'active') {
    const round = { number: session.runNumber, rooms: [], outcome: null };
    runs.push(round);

    for (;;) {
      const run = session.run;
      const combat = run.combat;
      const startHp = combat.player.hp;
      for (let step = 0; step < MAX_ROOM_STEPS && run.phase === 'running'; step += 1) {
        requireTransition(advanceDungeonSession(session, STEP), 'Active room did not advance');
      }
      if (run.phase === 'running') throw new Error('Room exceeded simulation step limit');
      round.rooms.push({
        room: run.roomIndex,
        startHp,
        endHp: combat.player.hp,
        damageTaken: combat.enemy.damage,
        seconds: combat.elapsed,
        blessings: [...run.blessings],
      });

      if (run.phase === 'choice') {
        const choice = run.availableBlessings[choices[run.roomIndex]];
        requireTransition(chooseHealthExperimentBlessing(session, choice, carryHealth), 'Invalid blessing');
        continue;
      }
      if (run.phase === 'reward') {
        const reward = run.availableRewards.includes(firstReward)
          ? firstReward
          : run.availableRewards[0];
        requireTransition(chooseDungeonSessionEliteReward(session, reward), 'Invalid reward');
      }
      round.outcome = session.phase === 'failed' ? 'lost' : 'won';
      if (!['between-runs', 'complete', 'failed'].includes(session.phase)) {
        throw new Error('Unexpected session phase: ' + session.phase);
      }
      break;
    }

    if (session.phase !== 'between-runs') break;
    requireTransition(beginNextDungeonSessionRun(session), 'Cannot start next run');
  }

  return {
    seed,
    weapon,
    choices: [...choices],
    firstReward,
    carryHealth,
    outcome: session.phase,
    runs,
    awakenings: [...session.awakenings],
  };
}

export function compareHealthPolicies(seedCount = 40) {
  if (!Number.isInteger(seedCount) || seedCount < 1) throw new Error('Invalid seed count');
  const pairs = [];
  for (let seed = 1; seed <= seedCount; seed += 1) {
    for (const weapon of Object.keys(WEAPON_TYPES)) {
      for (const a of [0, 1]) {
        for (const b of [0, 1]) {
          for (const firstReward of REWARDS) {
            const args = { seed, weapon, choices: [a, b], firstReward };
            pairs.push({
              reset: simulateHealthSession({ ...args, carryHealth: false }),
              carry: simulateHealthSession({ ...args, carryHealth: true }),
            });
          }
        }
      }
    }
  }
  return pairs;
}

export function summarizeHealthPolicies(pairs) {
  return Object.keys(WEAPON_TYPES).flatMap(weapon =>
    ['reset', 'carry'].map(policy => {
      const sessions = pairs.filter(pair => pair[policy].weapon === weapon).map(pair => pair[policy]);
      const runs = sessions.flatMap(session => session.runs);
      const rooms = runs.flatMap(run => run.rooms);
      const wins = runs.filter(run => run.outcome === 'won');
      const failures = runs.filter(run => run.outcome === 'lost');
      const first = runs.filter(run => run.number === 1);
      return {
        weapon,
        policy,
        sessions: sessions.length,
        completed: sessions.filter(session => session.outcome === 'complete').length,
        runsStarted: runs.length,
        runsWon: wins.length,
        firstRunLost: first.filter(run => run.outcome === 'lost').length,
        failedRooms: [0, 1, 2].map(index =>
          failures.filter(run => run.rooms.at(-1).room === index).length,
        ).join('/'),
        minHp: rooms.length ? Math.min(...rooms.map(room => room.endHp)) : null,
        undamagedRuns: runs.filter(run => run.rooms.every(room => room.damageTaken === 0)).length,
        damagedRooms: [0, 1, 2].map(index =>
          rooms.filter(room => room.room === index && room.damageTaken > 0).length,
        ).join('/'),
        injuredRoomEntries: rooms.filter(room => room.startHp < PLAYER.maxHp).length,
      };
    }),
  );
}

export function checkHealthPair({ reset, carry }) {
  for (const result of [reset, carry]) {
    if (result.runs[0].rooms[0].startHp !== PLAYER.maxHp) throw new Error('First room not full');
    for (const run of result.runs) {
      for (const [index, room] of run.rooms.entries()) {
        const expected = result.carryHealth && index > 0
          ? run.rooms[index - 1].endHp
          : PLAYER.maxHp;
        if (room.startHp !== expected) throw new Error('Incorrect health transition');
        if (room.endHp !== Math.max(0, room.startHp - room.damageTaken)) {
          throw new Error('Unexpected damage accounting');
        }
      }
    }
  }

  // The adapter changes HP only. Up to the candidate's first death, the
  // surviving matching encounters must have identical simulated damage/time.
  for (const [runIndex, run] of carry.runs.entries()) {
    const baseline = reset.runs[runIndex];
    if (!baseline) throw new Error('Carry reached a run that reset did not');
    for (const [roomIndex, room] of run.rooms.entries()) {
      const reference = baseline.rooms[roomIndex];
      if (!reference || room.room !== reference.room) throw new Error('Unpaired room');
      if (room.blessings.join(',') !== reference.blessings.join(',')) {
        throw new Error('Unpaired blessing choices');
      }
      if (room.endHp > reference.endHp) throw new Error('Carry unexpectedly increased HP');
      if (room.endHp > 0 && (room.damageTaken !== reference.damageTaken || room.seconds !== reference.seconds)) {
        throw new Error('Health adapter altered a surviving encounter');
      }
    }
  }
  return true;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const pairs = compareHealthPolicies();
  pairs.forEach(checkHealthPair);
  console.log('Paired deterministic sessions: ' + pairs.length + ' per policy');
  console.log('Failed/damaged rooms: stone path / moss hall / broken sanctum');
  console.table(summarizeHealthPolicies(pairs));
  console.log('Seeds change blessing offers, not enemy randomness. Counts are rule comparisons, not statistical win rates.');
}
