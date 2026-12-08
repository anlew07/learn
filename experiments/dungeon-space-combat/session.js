import {
  advanceDungeonRun,
  chooseDungeonBlessing,
  chooseEliteReward,
  createDungeonRun,
  pauseDungeonRun,
  resumeDungeonRun,
  startDungeonRun,
} from './run.js';
import { WEAPON_TYPES } from './engine.js';
import { summarizeDungeonRun } from './run.js';

export const DEFAULT_SESSION_RUN_LIMIT = 3;

function uniqueRewards(rewards) {
  return [...new Set(rewards)];
}

export function createDungeonSession(seed = 1, weaponKind = 'shortblade', options = {}) {
  const requestedLimit = options.runLimit ?? DEFAULT_SESSION_RUN_LIMIT;
  const runLimit = Number.isFinite(requestedLimit)
    ? Math.max(1, Math.floor(requestedLimit))
    : DEFAULT_SESSION_RUN_LIMIT;
  const awakenings = uniqueRewards(options.awakenings ?? []);
  const run = createDungeonRun(seed, weaponKind, awakenings);
  return {
    seed,
    weaponKind,
    runLimit,
    runNumber: 1,
    phase: 'ready',
    awakenings,
    run,
    completedRuns: 0,
    lastRunSummary: null,
  };
}

export function selectDungeonSessionWeapon(session, weaponKind) {
  if (session.phase === 'active' || !Object.hasOwn(WEAPON_TYPES, weaponKind)) return false;
  if (session.phase === 'ready') {
    session.run = createDungeonRun(session.run.seed, weaponKind, session.awakenings);
  }
  session.weaponKind = weaponKind;
  return true;
}

export function startDungeonSession(session) {
  if (session.phase !== 'ready') return false;
  if (!startDungeonRun(session.run)) return false;
  session.phase = 'active';
  return true;
}

export function advanceDungeonSession(session, deltaSeconds) {
  if (session.phase !== 'active') return false;
  const advanced = advanceDungeonRun(session.run, deltaSeconds);
  if (session.run.phase === 'lost') failDungeonSessionRun(session);
  else if (session.run.phase === 'won') finishDungeonSessionRun(session);
  return advanced;
}

export function chooseDungeonSessionBlessing(session, blessingId) {
  if (session.phase !== 'active') return false;
  return chooseDungeonBlessing(session.run, blessingId);
}

export function chooseDungeonSessionEliteReward(session, rewardId) {
  if (session.phase !== 'active' || !chooseEliteReward(session.run, rewardId)) return false;
  return finishDungeonSessionRun(session);
}

export function pauseDungeonSession(session) {
  return session.phase === 'active' && pauseDungeonRun(session.run);
}

export function resumeDungeonSession(session) {
  return session.phase === 'active' && resumeDungeonRun(session.run);
}

export function finishDungeonSessionRun(session) {
  if (session.phase !== 'active' || session.run.phase !== 'won') return false;
  session.awakenings = uniqueRewards([...session.awakenings, ...session.run.awakenings]);
  session.lastRunSummary = summarizeDungeonRun(session.run);
  session.completedRuns += 1;
  session.phase = session.completedRuns >= session.runLimit ? 'complete' : 'between-runs';
  return true;
}

export function beginNextDungeonSessionRun(session, seedOffset = 1) {
  if (session.phase !== 'between-runs') return false;
  const nextRun = createDungeonRun(
    session.run.seed + seedOffset,
    session.weaponKind,
    session.awakenings,
  );
  if (!startDungeonRun(nextRun)) return false;
  session.run = nextRun;
  session.runNumber += 1;
  session.phase = 'active';
  return true;
}

export function failDungeonSessionRun(session) {
  if (session.phase !== 'active' || session.run.phase !== 'lost') return false;
  session.lastRunSummary = summarizeDungeonRun(session.run);
  session.phase = 'failed';
  return true;
}
