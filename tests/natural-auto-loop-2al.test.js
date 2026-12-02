import { describe, expect, it } from "vitest";
import Engine from "../src/engine.js";
import { SORTIE } from "../src/config/sortie-data.js";
import { pendingDecisions } from "../src/presentation/decision-attention.js";
import { DAY_DURATION_MS } from "../src/presentation/day-progress.js";
import {
  advanceAutoEncounter,
  AUTO_ENCOUNTER_SPEED,
  getOwnedAutoEncounterSkills,
} from "../src/systems/auto-encounter.js";
import { replaySortieProgress } from "../src/systems/sortie-trace.js";

const SEEDS = Array.from({ length: 12 }, (_, index) => "2al-natural-" + index);
const MODES = ["daily", "automatic", "guided"];
const MAX_DAYS = 120;
const activeWorlds = (run) => run.worlds.filter((world) => world.status === "running");
const requireOk = (result, operation) => {
  if (!result.ok) throw new Error(operation + ": " + result.error);
  return result;
};

// A deliberately simple, reproducible player policy, not a claim of optimal play.
// All decisions use the public engine commands and their existing eligibility rules.
function chooseInterventions(run, stats) {
  for (const decision of pendingDecisions(run)) {
    if (!run.active) break;
    const world = Engine.byId(run, decision.worldId);
    if (world.status !== "running") continue;
    if (decision.kind === "build" && world.build.pending) {
      const kind = { growth: "loot", clear: "clear", rescue: "defense" }[world.strategy];
      const options = world.build.pending.options;
      const id = options.find((option) =>
        Engine.POWERS[world.id].some((power) => power.id === option && power.kind === kind),
      ) ?? options[0];
      requireOk(Engine.chooseBuild(run, world.id, id, false), "build");
      stats.buildChoices++;
    } else if (decision.kind === "event" && world.pendingEvent?.state === "active") {
      const preview = Engine.previewMajorEvent(run, world);
      if (!preview) continue;
      const available = preview.options.filter((option) => option.available);
      const selected = ["fight", "safe", "boost", "retreat"].map((id) =>
        available.find((option) => option.id === id),
      ).find(Boolean) ?? available[0];
      if (selected) {
        requireOk(Engine.resolveEvent(run, world.id, selected.id), "event");
        stats.eventChoices++;
      }
    }
  }
  if (!run.active) return;
  // One optional, legal aid per date; never consume the source's finale reserve.
  const worlds = activeWorlds(run);
  const targets = worlds.filter((world) => world.d >= 60).sort((a, b) => b.d - a.d);
  for (const target of targets) {
    for (const source of worlds) {
      if (source.id === target.id) continue;
      const preview = Engine.previewAid(run, source.id, target.id, "d");
      if (!preview.available || preview.sourceAfter < preview.sourceFinalCost) continue;
      requireOk(Engine.aid(run, source.id, target.id, "d"), "aid");
      stats.aids++;
      return;
    }
  }
}

function play(seed, mode, opening = "default") {
  let run = Engine.fresh(seed, 1, true, "", 0);
  run.autoAdvance = mode !== "daily";
  const stats = {
    seed, mode, opening, days: 0, battles: 0, wins: 0, losses: 0, battleTicks: 0,
    openingSwitches: 0, openingAPSpent: 0, openingBattles: null, firstRescueSecondsAt4x: null,
    firstFightDay: null, firstBuildDay: null, firstDecisionDay: null,
    firstRescueDay: null, secondRescueDay: null, maxActive: 1,
    buildChoices: 0, eventChoices: 0, aids: 0, aidOpportunity: false,
    decisions: 0, actions: {}, encounterFallbacks: 0, restored: false,
    result: null, error: null,
  };
  const seen = new Set();
  const noteState = () => {
    const worlds = activeWorlds(run);
    if (worlds.length > 3 || new Set(worlds.map((w) => w.id)).size !== worlds.length) {
      throw new Error("active world identity violated");
    }
    if (new Set(run.worlds.map((w) => w.worldNumber)).size !== run.worlds.length) {
      throw new Error("world instance identity violated");
    }
    stats.maxActive = Math.max(stats.maxActive, worlds.length);
    if (run.worldsSavedCount >= 1 && stats.firstRescueDay === null) {
      stats.firstRescueDay = run.day;
      stats.openingBattles = stats.battles;
      stats.firstRescueSecondsAt4x = Math.round(
        stats.days * DAY_DURATION_MS[4] / 1000 +
        stats.battleTicks / SORTIE.ticksPerSecond / AUTO_ENCOUNTER_SPEED,
      );
    }
    if (run.worldsSavedCount >= 2) stats.secondRescueDay ??= run.day;
    for (const decision of pendingDecisions(run)) {
      if (seen.has(decision.key)) continue;
      seen.add(decision.key);
      stats.decisions++;
      stats.firstDecisionDay ??= run.day;
      if (decision.kind === "build") stats.firstBuildDay ??= run.day;
    }
    if (!stats.aidOpportunity) {
      stats.aidOpportunity = worlds.some((source) => worlds.some((target) =>
        source.id !== target.id && ["p", "d"].some((mode) =>
          Engine.previewAid(run, source.id, target.id, mode).available,
        ),
      ));
    }
  };
  try {
    if (activeWorlds(run).length !== 1) throw new Error("opening is not one world");
    while (run.active && stats.days < MAX_DAYS && run.worldsSavedCount < 2) {
      noteState();
      if (mode === "guided") chooseInterventions(run, stats);
      if (opening !== "default" && run.worldsSavedCount === 0 && run.active) {
        const world = Engine.byId(run, "lingzai");
        const strategy = opening === "patrol-then-growth"
          ? (stats.battles < 2 && run.day <= 8 ? "clear" : "growth")
          : opening;
        if (world?.status === "running" && world.strategy !== strategy) {
          const beforeAP = run.ap;
          requireOk(Engine.setStrategy(run, "lingzai", strategy), "opening strategy");
          stats.openingSwitches++;
          stats.openingAPSpent += beforeAP - run.ap;
        }
      }
      noteState();
      if (!run.active || run.worldsSavedCount >= 2) break;
      const day = run.day;
      const previousSaved = run.worldsSavedCount;
      const beforeWorlds = new Set(run.worlds.map((world) => world.worldNumber));
      let handled = false;
      if (mode !== "daily") {
        // Match beginEncounterBeforeStep: failed preview/start falls back to the day engine.
        const preview = Engine.previewNextAction(run, "lingzai");
        if (preview.ok && preview.actionId === "fight" && preview.status === "running" &&
            !preview.pendingEvent && !preview.pendingBuild) {
          const started = Engine.beginEncounter(run, "lingzai");
          if (!started.ok) stats.encounterFallbacks++;
          else {
            requireOk(Engine.setEncounterMission(run, "safe"), "safe mission");
            requireOk(Engine.setEncounterMode(run, "ai"), "AI mode");
            let pending = run.pendingEncounter;
            const restore = () => requireOk(replaySortieProgress(
              pending.seed, pending.danger, pending.actions, pending.forgeLevel,
              pending.missionId, "auto", pending.combatLevel, pending.skillLevels,
            ), "restore trace").battle;
            let battle = restore();
            const skills = getOwnedAutoEncounterSkills(Engine.byId(run, "lingzai").build);
            for (let frame = 0; frame < 5000 && battle.outcome === "running"; frame++) {
              advanceAutoEncounter(battle, pending.actions, 50, skills);
              if (!stats.restored && frame === 150 && battle.outcome === "running") {
                const before = JSON.stringify(battle);
                run = Engine.restore(JSON.parse(JSON.stringify(run)));
                pending = run.pendingEncounter;
                const restored = restore();
                // Rendering frame remainder is not part of the authoritative trace.
                restored.remainderMs = battle.remainderMs;
                if (JSON.stringify(restored) !== before) throw new Error("midbattle replay differs");
                battle = restored;
                stats.restored = true;
              }
            }
            if (battle.outcome === "running") throw new Error("battle did not terminate");
            const id = pending.id;
            const settled = requireOk(Engine.settleEncounter(run, { sortieId: id }), "settle encounter");
            run = settled.run;
            if (run.pendingEncounter || settled.receipt.day !== day ||
                !settled.receipt.worlds.some((world) => world.id === "lingzai" &&
                  world.actionId === "fight")) throw new Error("invalid real battle receipt");
            if (stats.battles === 0) {
              const before = JSON.stringify(run);
              const duplicate = requireOk(Engine.settleEncounter(run, { sortieId: id }), "duplicate settle");
              if (!duplicate.replayed || JSON.stringify(duplicate.run) !== before ||
                  JSON.stringify(run) !== before) throw new Error("duplicate changed state");
            }
            stats.battles++;
            stats.firstFightDay ??= day;
            stats.wins += Number(battle.outcome === "won");
            stats.losses += Number(battle.outcome === "lost");
            stats.battleTicks += battle.tick;
            handled = true;
          }
        }
      }
      if (!handled) requireOk(Engine.step(run), "daily step");
      stats.days++;
      if (run.day !== day + Number(run.active)) throw new Error("day advanced incorrectly");
      if (run.worldsSavedCount < previousSaved) throw new Error("rescue count decreased");
      for (const world of run.worlds) {
        if (!beforeWorlds.has(world.worldNumber) && world.lastDecision?.day === day) {
          throw new Error("new world acted on arrival day");
        }
        if (world.lastDecision?.day !== day) continue;
        const action = world.lastDecision.actionId;
        stats.actions[action] = (stats.actions[action] ?? 0) + 1;
      }
      noteState();
    }
  } catch (error) {
    stats.error = String(error);
  }
  stats.result = {
    day: run.day, active: run.active, saved: run.worldsSavedCount,
    failed: run.worldsFailedThisRun, slots: run.worldSlots,
    worlds: activeWorlds(run).map((w) => ({
      id: w.id, level: w.level, progress: w.p, danger: w.d, resource: w.resource,
    })),
  };
  // Foreground clock budget only. Excludes deliberation, pauses, rendering and I/O.
  stats.nominalSecondsAt4x = Math.round(
    stats.days * DAY_DURATION_MS[4] / 1000 +
    stats.battleTicks / SORTIE.ticksPerSecond / AUTO_ENCOUNTER_SPEED,
  );
  return stats;
}

describe("2AL natural opening and repeated rescue", () => {
  it("compares three public-engine policies from untouched new games", () => {
    const rows = MODES.flatMap((mode) => SEEDS.map((seed) => play(seed, mode)));
    const summaries = MODES.map((mode) => {
      const group = rows.filter((row) => row.mode === mode);
      const first = group.filter((row) => row.firstRescueDay !== null);
      const second = group.filter((row) => row.secondRescueDay !== null);
      return {
        mode, runs: group.length, firstRescues: first.length, secondRescues: second.length,
        firstRescueDays: first.map((row) => row.firstRescueDay),
        secondRescueDays: second.map((row) => row.secondRescueDay),
        firstFightDays: group.map((row) => row.firstFightDay),
        firstBuildDays: group.map((row) => row.firstBuildDay),
        firstDecisionDays: group.map((row) => row.firstDecisionDay),
        threeActive: group.filter((row) => row.maxActive === 3).length,
        aidAvailable: group.filter((row) => row.aidOpportunity).length,
        battles: group.reduce((sum, row) => sum + row.battles, 0),
        losses: group.reduce((sum, row) => sum + row.losses, 0),
        aidUses: group.reduce((sum, row) => sum + row.aids, 0),
        buildChoices: group.reduce((sum, row) => sum + row.buildChoices, 0),
        eventChoices: group.reduce((sum, row) => sum + row.eventChoices, 0),
        nominalSecondsAt4x: group.map((row) => row.nominalSecondsAt4x),
        blocked: group.filter((row) => row.error).map((row) => ({
          seed: row.seed, day: row.result.day, error: row.error,
        })),
      };
    });
    console.log("2AL natural loop summary " + JSON.stringify(summaries));
    console.log("2AL natural loop samples " + JSON.stringify(rows));
    expect(rows).toHaveLength(36);
    expect(rows.filter((row) => row.mode === "automatic").some((row) => row.battles > 0)).toBe(true);
    // No target win rate is invented. The first run measures the actual bottleneck.
    expect(rows.filter((row) => row.error).map(({ seed, mode, error }) => ({
      seed, mode, error,
    }))).toEqual([]);
  }, 180_000);
});

describe("2AM opening strategy alternatives", () => {
  it("measures existing player-controlled routes without changing the engine", () => {
    const profiles = ["default", "clear", "rescue", "patrol-then-growth"];
    const seeds = Array.from({ length: 12 }, (_, index) => "2am-opening-" + index);
    const rows = profiles.flatMap((opening) => seeds.map((seed) => play(seed, "guided", opening)));
    const summary = profiles.map((opening) => {
      const group = rows.filter((row) => row.opening === opening);
      const rescued = group.filter((row) => row.firstRescueDay !== null);
      const opened = group.filter((row) => row.firstFightDay !== null && row.firstFightDay <= 8);
      return {
        opening, samples: group.length, earlyBattle: opened.length,
        firstFightDays: group.map((row) => row.firstFightDay),
        firstBuildDays: group.map((row) => row.firstBuildDay),
        firstDecisionDays: group.map((row) => row.firstDecisionDay),
        rescued: rescued.length, rescueDays: rescued.map((row) => row.firstRescueDay),
        battlesBeforeRescue: rescued.map((row) => row.openingBattles),
        rescueSecondsAt4x: rescued.map((row) => row.firstRescueSecondsAt4x),
        secondRescues: group.filter((row) => row.secondRescueDay !== null).length,
        threeActive: group.filter((row) => row.maxActive === 3).length,
        aidUses: group.reduce((sum, row) => sum + row.aids, 0),
        switches: group.reduce((sum, row) => sum + row.openingSwitches, 0),
        switchAP: group.reduce((sum, row) => sum + row.openingAPSpent, 0),
        errors: group.filter((row) => row.error).map((row) => ({ seed: row.seed, error: row.error })),
      };
    });
    console.log("2AM opening routes " + JSON.stringify(summary));
    expect(rows).toHaveLength(48);
    expect(rows.filter((row) => row.error)).toEqual([]);
  }, 180_000);
});
