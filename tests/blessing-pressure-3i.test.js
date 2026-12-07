import { describe, expect, it, vi } from "vitest";
import Engine from "../src/engine.js";
import { SORTIE } from "../src/config/sortie-data.js";
import { createSortie } from "../src/systems/sortie-sim.js";
import { replaySortieProgress, replaySortieTrace } from "../src/systems/sortie-trace.js";
import { advanceAutoEncounter, getOwnedAutoEncounterSkills } from "../src/systems/auto-encounter.js";
import { selectAdventureOpportunity } from "../src/systems/autonomous-adventure.js";
import { pendingDecisions } from "../src/presentation/decision-attention.js";
import { assertRestorableSnapshot } from "../src/services/persistence.js";

// Test-only injection at the actual creation boundary. The engine, AI, trace,
// collisions, settlement and save validation all use the same variant.
const experiment = vi.hoisted(() => ({ density: 1, natural: false }));
function pressureSchedule(danger, density) {
  return SORTIE.waves.flatMap(wave => {
    const count = Math.round((wave.count + (wave.start === 50 ?
      (danger >= 75 ? 6 : danger >= 40 ? 3 : 0) : 0)) * density);
    return Array.from({ length: count }, (_, i) => ({
      tick: Math.round((wave.start + (i + 1) * wave.duration / (count + 1)) * SORTIE.ticksPerSecond),
      kind: wave.kinds[i % wave.kinds.length],
    }));
  });
}
vi.mock("../src/systems/sortie-sim.js", async importOriginal => {
  const original = await importOriginal();
  return {
    ...original,
    createSortie(...args) {
      const battle = original.createSortie(...args);
      const density = experiment.natural ? (battle.danger >= 40 ? 2.5 : 1) : experiment.density;
      if (args[4]?.blessings !== undefined && density !== 1) {
        battle.schedule = pressureSchedule(battle.danger, density);
      }
      return battle;
    },
  };
});

const builds = {
  none: [],
  edge: ["edge"],
  ice: ["orbit", "frost"],
  life: ["ward", "renewal"],
  treasure: ["magnet", "salvage"],
};
function finish(battle, actions, owned = []) {
  for (let i = 0; i < 5000 && battle.outcome === "running"; i++) {
    advanceAutoEncounter(battle, actions, 50, owned);
  }
  if (battle.outcome === "running") throw Error("Battle exceeded tick budget");
  return battle;
}
const mean = (rows, key) => rows.reduce((sum, row) => sum + row[key], 0) / rows.length;
function summarize(rows) {
  return {
    count: rows.length,
    wins: rows.filter(r => r.outcome === "won").length,
    nearDeath: rows.filter(r => r.hero.hp <= 2).length,
    hurt: mean(rows, "hurt"),
    hp: rows.reduce((sum, r) => sum + r.hero.hp, 0) / rows.length,
    defeated: mean(rows, "defeated"),
    shards: mean(rows, "collectedShards"),
    spawned: mean(rows, "nextSpawn"),
  };
}

describe("3I blessing pressure: isolated spawn-density experiment", () => {
  it("reproduces baseline schedule and never changes legacy or early encounters", () => {
    experiment.density = 1;
    for (const danger of [0, 39, 40, 74, 75, 100]) {
      const baseline = createSortie("3i-schedule", danger, 0, "safe", { blessings: [] });
      expect(pressureSchedule(danger, 1)).toEqual(baseline.schedule);
      experiment.natural = true;
      const candidate = createSortie("3i-schedule", danger, 0, "safe", { blessings: [] });
      const legacy = createSortie("3i-schedule", danger);
      expect(legacy.schedule).toEqual(baseline.schedule);
      expect(candidate.schedule).toEqual(danger < 40 ? baseline.schedule : pressureSchedule(danger, 2.5));
      expect(candidate.hero).toEqual(baseline.hero);
      expect(candidate.weaponDamage).toBe(baseline.weaponDamage);
      experiment.natural = false;
    }
  });
  it("runs 40 paired seeds per danger, density and build; replays real traces", () => {
    const rows = [];
    try {
      for (const danger of [45, 80]) {
        for (const density of [1, 2, 2.5, 3]) {
          experiment.density = density;
          for (const [build, blessings] of Object.entries(builds)) {
            const samples = [];
            for (let i = 0; i < 40; i++) {
              const seed = "3i-pressure-" + i;
              const actions = [];
              const battle = finish(createSortie(seed, danger, 0, "safe", { combatLevel: 3, blessings }), actions);
              // Replay every first seed per cell through the actual trace validator.
              if (i === 0) {
                const replay = replaySortieTrace(seed, danger, actions, 0, "safe", "auto", 3, undefined, blessings);
                expect(replay.ok).toBe(true);
                expect(replay.battle).toEqual(battle);
              }
              expect(battle.collectedShards + battle.drops.length).toBe(Math.floor(battle.defeated / SORTIE.rewards.defeatedPerShard));
              expect(battle.nextSpawn).toBeLessThanOrEqual(battle.schedule.length);
              samples.push(battle);
            }
            rows.push({ danger, density, build, ...summarize(samples) });
          }
        }
      }
    } finally {
      experiment.density = 1;
    }
    console.log("3I density matrix " + JSON.stringify(rows));
    expect(rows).toHaveLength(40);
    expect(rows.reduce((sum, r) => sum + r.count, 0)).toBe(1600);
    // Guard the observed direction, not an arbitrary desired failure rate.
    const get = (danger, density, build) => rows.find(r => r.danger === danger && r.density === density && r.build === build);
    expect(get(80, 2.5, "none").hurt).toBeGreaterThan(get(80, 1, "none").hurt);
    expect(get(80, 2.5, "ice").hurt).toBeLessThan(get(80, 2.5, "none").hurt);
    expect(get(80, 2.5, "life").hp).toBeGreaterThan(get(80, 2.5, "none").hp);
  }, 180000);

  it("compares full natural first-world rescue under the same 12 seeds and two card positions", () => {
    const rows = [];
    try {
      for (const candidate of [false, true]) {
        experiment.natural = candidate;
        for (let i = 0; i < 12; i++) for (const choiceIndex of [0, 1]) {
          let run = Engine.freshBlessingRun("3h-" + i, 1, true, "", 0);
          let actions = 0, battles = 0, pressured = 0, losses = 0, decisions = 0;
          let totalHurt = 0, minHp = 100, maxBattleDanger = 0;
          while (run.active && run.worlds[0].status === "running" && actions < 80) {
            const next = pendingDecisions(run)[0];
            if (next) {
              const w = Engine.byId(run, next.worldId);
              const args = next.kind === "build" ?
                [w.id, w.build.pending.options[w.build.pending.kind === "blessing" ? choiceIndex : 0], false] :
                [w.id, Engine.previewMajorEvent(run, w).options.find(o => o.available).id];
              expect(Engine.applyCommand(run, { operationId: "3i-decision-" + (++decisions), type: next.kind, args }).ok).toBe(true);
              continue;
            }
            const selection = selectAdventureOpportunity(run);
            expect(selection).toBeTruthy();
            const started = Engine.executeOpportunity(run, selection);
            expect(started.ok).toBe(true);
            run = started.run;
            if (started.pending) {
              const p = run.pendingEncounter;
              const restore = () => replaySortieProgress(p.seed, p.danger, p.actions, p.forgeLevel, p.missionId, "auto", p.combatLevel, p.skillLevels, p.blessings);
              const restored = restore();
              expect(restored.ok).toBe(true);
              const battle = finish(restored.battle, p.actions, getOwnedAutoEncounterSkills(Engine.byId(run, "lingzai").build));
              expect(restore().battle).toEqual(battle);
              battles++;
              if (candidate && p.danger >= 40) pressured++;
              maxBattleDanger = Math.max(maxBattleDanger, p.danger);
              totalHurt += battle.hurt;
              minHp = Math.min(minHp, battle.hero.hp);
              if (battle.outcome !== "won") losses++;
              const settled = Engine.settleEncounter(run, { sortieId: p.id });
              expect(settled.ok).toBe(true);
              run = settled.run;
            }
            actions++;
            if (actions === 12) run = Engine.restore(JSON.parse(JSON.stringify(run)));
          }
          assertRestorableSnapshot({ run, profile: null }, Engine.VERSION);
          const w = run.worlds[0];
          rows.push({ candidate, seed: i, choiceIndex, actions, battles, pressured, losses, totalHurt, minHp, maxBattleDanger, status: w.status, danger: w.d, resource: w.resource, owned: w.flags.blessings || [] });
        }
      }
    } finally {
      experiment.natural = false;
    }
    console.log("3I natural pressure " + JSON.stringify(rows));
    expect(rows).toHaveLength(48);
    expect(rows.filter(r => !r.candidate && r.status === "saved")).toHaveLength(24);
    // Do not force a positive conclusion: zero exposure, excessive losses or
    // economy inflation are negative results to report, not reasons to hide data.
    expect(rows.every(r => r.battles > 0)).toBe(true);
  }, 180000);
});
