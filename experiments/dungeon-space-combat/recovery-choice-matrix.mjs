import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { PLAYER, WEAPON_TYPES, ELITE_REWARDS } from './engine.js';
import {
  advanceDungeonSession,
  beginNextDungeonSessionRun,
  chooseDungeonSessionEliteReward,
  createDungeonSession,
  startDungeonSession,
} from './session.js';
import { chooseHealthExperimentBlessing } from './health-policy-matrix.mjs';

const STEP = 1 / 60;
const MAX_STEPS = 18_000;

function requireTransition(ok, message) {
  if (!ok) throw new Error(message);
}

function advanceRoom(session) {
  for (let i = 0; i < MAX_STEPS && session.run.phase === 'running'; i += 1) {
    requireTransition(advanceDungeonSession(session, STEP), 'Room did not advance');
  }
  if (session.run.phase === 'running') throw new Error('Room exceeded step limit');
}

// Diagnostic fork only, at the second room's genuine victory boundary.
// The existing session transition creates the next combat. For rest, remove
// only the newly granted blessing before any tick, then restore HP.
export function forkEliteChoice(session, option) {
  if (session.phase !== 'active' || session.run.phase !== 'choice'
    || session.run.roomIndex !== 1 || session.run.combat.phase !== 'won') {
    throw new Error('Expected completed second room');
  }
  const rest = option === 'rest';
  const offered = session.run.availableBlessings;
  if (!rest && !offered.includes(option)) throw new Error('Unknown blessing option');
  const fork = structuredClone(session);
  const previousBlessings = [...fork.run.blessings];
  const startingHp = fork.run.combat.player.hp;
  requireTransition(
    chooseHealthExperimentBlessing(fork, rest ? offered[0] : option, true),
    'Cannot enter elite room',
  );
  if (rest) {
    fork.run.blessings = [...previousBlessings];
    fork.run.combat.player.blessings = [...previousBlessings];
    fork.run.combat.player.hp = PLAYER.maxHp;
  }
  const combat = fork.run.combat;
  const entryHp = combat.player.hp;
  advanceRoom(fork);
  const result = combat.phase;
  if (!['won', 'lost'].includes(result)) throw new Error('Elite encounter unresolved');
  return {
    fork,
    option,
    startingHp,
    entryHp,
    recovery: entryHp - startingHp,
    blessings: [...combat.player.blessings],
    awakenings: [...combat.player.awakenings],
    result,
    hp: combat.player.hp,
    seconds: combat.elapsed,
    damageTaken: combat.enemy.damage,
  };
}

function metrics({ fork, ...row }) {
  return row;
}

export function checkRecoveryDecision(row) {
  const { blessings, rest, entryHp, prefixBlessings } = row;
  if (blessings.length !== 2 || new Set(blessings.map(x => x.option)).size !== 2) {
    throw new Error('Expected two distinct offered blessings');
  }
  for (const branch of [...blessings, rest]) {
    if (branch.startingHp !== entryHp) throw new Error('Unpaired HP');
    const expected = branch.option === 'rest'
      ? prefixBlessings : [...prefixBlessings, branch.option];
    if (branch.blessings.join(',') !== expected.join(',')) throw new Error('Unexpected blessing grant');
    if (branch.awakenings.join(',') !== row.awakenings.join(',')) throw new Error('Unpaired awakenings');
    if (branch.entryHp !== (branch.option === 'rest' ? PLAYER.maxHp : entryHp)) {
      throw new Error('Unexpected recovery');
    }
    if (branch.hp !== Math.max(0, branch.entryHp - branch.damageTaken)) {
      throw new Error('Invalid damage accounting');
    }
    if ((branch.result === 'won') !== (branch.hp > 0)) throw new Error('Invalid result');
  }
  return true;
}

export function recoveryChoiceMatrix(seedCount = 40) {
  if (!Number.isInteger(seedCount) || seedCount < 1) throw new Error('Invalid seed count');
  const rows = [];
  let sessionsStarted = 0;
  let prefixesFailed = 0;
  for (let seed = 1; seed <= seedCount; seed += 1) {
    for (const weapon of Object.keys(WEAPON_TYPES)) {
      for (const firstChoice of [0, 1]) {
        for (const firstReward of Object.keys(ELITE_REWARDS)) {
          let session = createDungeonSession(seed, weapon);
          sessionsStarted += 1;
          requireTransition(startDungeonSession(session), 'Cannot start session');
          while (session.phase === 'active') {
            advanceRoom(session);
            if (session.phase === 'failed') {
              prefixesFailed += 1;
              break;
            }
            requireTransition(session.run.phase === 'choice' && session.run.roomIndex === 0,
              'Expected first blessing');
            requireTransition(chooseHealthExperimentBlessing(
              session, session.run.availableBlessings[firstChoice], true,
            ), 'Cannot enter second room');
            advanceRoom(session);
            if (session.phase === 'failed') {
              prefixesFailed += 1;
              break;
            }

            const run = session.run;
            const choices = run.availableBlessings.map(option => forkEliteChoice(session, option));
            const rest = forkEliteChoice(session, 'rest');
            const row = {
              seed,
              runSeed: run.seed,
              round: session.runNumber,
              weapon,
              firstChoice,
              firstReward,
              entryHp: run.combat.player.hp,
              prefixBlessings: [...run.blessings],
              awakenings: [...run.awakenings],
              blessings: choices.map(metrics),
              rest: metrics(rest),
            };
            checkRecoveryDecision(row);
            rows.push(row);

            // Continue one fixed blessing-index branch. Rest forks do not
            // manufacture rewards or alter the shared prefix for the next round.
            session = choices[0].fork;
            if (session.run.phase === 'reward') {
              const offered = session.run.availableRewards;
              requireTransition(chooseDungeonSessionEliteReward(
                session, offered.includes(firstReward) ? firstReward : offered[0],
              ), 'Cannot settle reward');
            }
            if (session.phase !== 'between-runs') break;
            requireTransition(beginNextDungeonSessionRun(session), 'Cannot start next run');
          }
        }
      }
    }
  }
  return { sessionsStarted, prefixesFailed, rows };
}

function dominates(a, b) {
  if (a.result !== b.result) return a.result === 'won';
  return a.hp >= b.hp && a.seconds <= b.seconds + 1e-9
    && (a.hp > b.hp || a.seconds < b.seconds - 1e-9);
}

export function summarizeRecoveryChoices(rows) {
  return Object.keys(WEAPON_TYPES).map(weapon => {
    const all = rows.filter(row => row.weapon === weapon);
    const injured = all.filter(row => row.entryHp < PLAYER.maxHp);
    const bestHp = row => Math.max(...row.blessings.map(branch => branch.hp));
    const fastest = row => Math.min(...row.blessings.map(branch => branch.seconds));
    return {
      weapon,
      decisions: all.length,
      injured: injured.length,
      restWinsOnly: all.filter(row =>
        row.rest.result === 'won' && row.blessings.every(branch => branch.result === 'lost')).length,
      anyLoss: all.filter(row => [row.rest, ...row.blessings].some(branch => branch.result === 'lost')).length,
      restMoreHp: injured.filter(row => row.rest.hp > bestHp(row)).length,
      restDominated: injured.filter(row => row.blessings.some(branch => dominates(branch, row.rest))).length,
      restDominatesAll: injured.filter(row => row.blessings.every(branch => dominates(row.rest, branch))).length,
      restHpTimeTradeoff: injured.filter(row =>
        row.rest.hp > bestHp(row) && row.rest.seconds > fastest(row) + 1e-9).length,
      fullHpRestDominated: all.filter(row => row.entryHp === PLAYER.maxHp
        && row.blessings.some(branch => dominates(branch, row.rest))).length,
      restFasterThanBest: all.filter(row => row.rest.seconds < fastest(row) - 1e-9).length,
    };
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const { sessionsStarted, prefixesFailed, rows } = recoveryChoiceMatrix();
  console.log({ sessionsStarted, prefixesFailed, decisions: rows.length, eliteBranches: rows.length * 3 });
  console.table(summarizeRecoveryChoices(rows));
  console.log('Deterministic rule comparisons. Rest is an isolated diagnostic fork, not a playable choice.');
}
