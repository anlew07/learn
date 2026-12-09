import { getCombatBuildStats } from './engine.js';

// Every room starts a fresh hit counter. Only elite marks carry between runs.
export function previewDungeonChoice(run, id) {
  const nextRun = run.phase === 'reward';
  if (!nextRun && run.phase !== 'choice') throw new Error('No pending dungeon choice');
  const offered = nextRun ? run.availableRewards : run.availableBlessings;
  if (!offered.includes(id)) throw new Error(`Choice not offered: ${id}`);
  const base = {
    weapon: run.weaponKind,
    blessings: nextRun ? [] : run.blessings,
    awakenings: run.awakenings,
    attacks: 0,
  };
  const key = nextRun ? 'awakenings' : 'blessings';
  const after = { ...base, [key]: [...base[key], id] };
  return { currentStats: getCombatBuildStats(base), nextStats: getCombatBuildStats(after) };
}
