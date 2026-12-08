import { createDungeonRun } from './run.js';

export const DEFAULT_SESSION_RUN_LIMIT = 3;

function uniqueRewards(rewards) {
  return [...new Set(rewards)];
}

export function createDungeonSession(seed = 1, weaponKind = 'shortblade', options = {}) {
  const runLimit = Math.max(1, Math.floor(options.runLimit ?? DEFAULT_SESSION_RUN_LIMIT));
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
  };
}

export function startDungeonSession(session) {
  if (session.phase !== 'ready') return false;
  if (session.run.phase === 'ready') {
    // The run API owns its own start transition; keep the session as a thin coordinator.
    session.phase = 'active';
    return true;
  }
  return false;
}

export function finishDungeonSessionRun(session) {
  if (session.phase !== 'active' || session.run.phase !== 'won') return false;
  session.awakenings = uniqueRewards([...session.awakenings, ...session.run.awakenings]);
  session.completedRuns += 1;
  session.phase = session.completedRuns >= session.runLimit ? 'complete' : 'between-runs';
  return true;
}

export function beginNextDungeonSessionRun(session, seedOffset = 1) {
  if (session.phase !== 'between-runs') return false;
  session.runNumber += 1;
  session.run = createDungeonRun(
    session.seed + seedOffset * session.runNumber,
    session.weaponKind,
    session.awakenings,
  );
  session.phase = 'active';
  return true;
}

export function failDungeonSessionRun(session) {
  if (session.phase !== 'active' || session.run.phase !== 'lost') return false;
  session.phase = 'failed';
  return true;
}
