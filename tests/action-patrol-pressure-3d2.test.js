import { describe, expect, it } from "vitest";
import { SORTIE } from "../src/config/sortie-data.js";
import { createSortie } from "../src/systems/sortie-sim.js";
import { advanceAutoEncounter } from "../src/systems/auto-encounter.js";
import { replaySortieTrace } from "../src/systems/sortie-trace.js";
import { previewSortieRewards } from "../src/systems/sortie-rewards.js";

const SEEDS = Array.from({ length: 8 }, (_, i) => "3d2-pressure-" + i);
const DANGERS = [0, 45, 80, 100];
const LEVELS = [1, 3];
const SKILLS = ["thunder", "rune"];
const GAINS = [0, 1, 2, 3];
const lastWave = SORTIE.waves.at(-1);
const lastStartTick = lastWave.start * SORTIE.ticksPerSecond;

// Experiment only: vary one factor, final wave arrival density as a function
// of danger. The first two waves, AI, rewards, HP and time are unmodified.
// Do not pass candidate traces to the authoritative settlement endpoint.
function candidateSchedule(battle, gain) {
  const earlier = battle.schedule.filter(spawn => spawn.tick <= lastStartTick);
  const last = battle.schedule.filter(spawn => spawn.tick > lastStartTick);
  if (gain === 0 || battle.danger === 0) return battle.schedule;
  const count = Math.round(last.length * (1 + gain * battle.danger / 100));
  return [...earlier, ...Array.from({ length: count }, (_, i) => ({
    tick: Math.round((lastWave.start + (i + 1) * lastWave.duration / (count + 1)) * SORTIE.ticksPerSecond),
    kind: lastWave.kinds[i % lastWave.kinds.length],
  }))];
}

function play(seed, danger, level, skill, gain) {
  const battle = createSortie(seed, danger, 0, "safe", { combatLevel: level });
  const initial = battle.schedule.slice();
  battle.schedule = candidateSchedule(battle, gain);
  const actions = [];
  const early = battle.schedule.filter(spawn => spawn.tick <= lastStartTick);
  expect(early).toEqual(initial.filter(spawn => spawn.tick <= lastStartTick));
  for (let i = 0; i < 5000 && battle.outcome === "running"; i++) {
    advanceAutoEncounter(battle, actions, 50, [skill]);
  }
  expect(battle.outcome).not.toBe("running");
  const reward = previewSortieRewards(battle);
  if (gain === 0) {
    const replay = replaySortieTrace(seed, danger, actions, 0, "safe", "auto", level);
    expect(replay.ok).toBe(true);
    expect(previewSortieRewards(replay.battle)).toEqual(reward);
  }
  return {
    seed, danger, level, skill, gain, outcome: battle.outcome,
    hpRatio: battle.hero.hp / battle.maxHp, hurt: battle.hurt,
    defeated: battle.defeated, spawned: battle.nextSpawn,
    scheduled: battle.schedule.length, stones: reward.stones,
    xp: reward.experience, progress: reward.progress,
  };
}

function summarize(rows) {
  const mean = key => Number((rows.reduce((total, r) => total + r[key], 0) / rows.length).toFixed(3));
  return {
    samples: rows.length, wins: rows.filter(r => r.outcome === "won").length,
    losses: rows.filter(r => r.outcome === "lost").length,
    nearLoss: rows.filter(r => r.outcome === "won" && r.hpRatio <= 0.25).length,
    untouched: rows.filter(r => r.hurt === 0).length,
    hpRatio: mean("hpRatio"), hurt: mean("hurt"), defeated: mean("defeated"),
    spawned: mean("spawned"), scheduled: mean("scheduled"),
    stones: mean("stones"), xp: mean("xp"), progress: mean("progress"),
  };
}

describe("3D-2 isolated final wave pressure", () => {
  it("compares paired AI battles without changing production rules", () => {
    const rows = GAINS.flatMap(gain => DANGERS.flatMap(danger =>
      LEVELS.flatMap(level => SKILLS.flatMap(skill =>
        SEEDS.map(seed => play(seed, danger, level, skill, gain))))));
    const summary = GAINS.flatMap(gain => DANGERS.map(danger => {
      const group = rows.filter(r => r.gain === gain && r.danger === danger);
      return { gain, danger, ...summarize(group), byBuild: LEVELS.flatMap(level =>
        SKILLS.map(skill => ({ level, skill, ...summarize(group.filter(r => r.level === level && r.skill === skill)) }))) };
    }));
    const baseline = rows.filter(r => r.gain === 0);
    const paired = rows.filter(r => r.gain > 0).map(r => {
      const before = baseline.find(b => b.seed === r.seed && b.danger === r.danger && b.level === r.level && b.skill === r.skill);
      const { gain, ...current } = r;
      const { gain: baselineGain, ...prior } = before;
      expect(baselineGain).toBe(0);
      if (r.danger === 0) expect(current).toEqual(prior);
      return { gain, danger: r.danger, level: r.level, skill: r.skill,
        hpDelta: r.hpRatio - before.hpRatio, stonesDelta: r.stones - before.stones,
        winsLost: Number(before.outcome === "won" && r.outcome === "lost"),
        winsGained: Number(before.outcome === "lost" && r.outcome === "won") };
    });
    const pairedSummary = GAINS.slice(1).flatMap(gain => DANGERS.map(danger => {
      const group = paired.filter(r => r.gain === gain && r.danger === danger);
      const sum = key => group.reduce((n, r) => n + r[key], 0);
      return { gain, danger, samples: group.length, winsLost: sum("winsLost"),
        winsGained: sum("winsGained"), meanHpDelta: sum("hpDelta") / group.length,
        meanStonesDelta: sum("stonesDelta") / group.length };
    }));
    console.log("3D2 pressure summary " + JSON.stringify(summary));
    console.log("3D2 pressure paired " + JSON.stringify(pairedSummary));
    expect(rows).toHaveLength(512);
    expect(paired).toHaveLength(384);
  }, 180_000);
});
