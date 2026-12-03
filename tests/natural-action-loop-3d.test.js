import { describe, expect, it } from "vitest";
import Engine from "../src/engine.js";
import { SORTIE } from "../src/config/sortie-data.js";
import { pendingDecisions } from "../src/presentation/decision-attention.js";
import { listActionOpportunities } from "../src/systems/action-opportunities.js";
import { advanceAutoEncounter, AUTO_ENCOUNTER_SPEED, getOwnedAutoEncounterSkills } from "../src/systems/auto-encounter.js";
import { replaySortieProgress } from "../src/systems/sortie-trace.js";
import { assertRestorableSnapshot } from "../src/services/persistence.js";

const SEEDS = Array.from({ length: 8 }, (_, i) => "3d-natural-" + i);
const ROUTES = {
  gather: ["gather", "gather", "explore", "fight"],
  explore: ["explore", "explore", "gather", "fight"],
  patrol: ["fight", "fight", "explore", "gather"],
  adaptive: null,
};
const MAX_ACTIONS = 100;
const activeWorlds = run => run.worlds.filter(w => w.status === "running");
const copy = value => JSON.parse(JSON.stringify(value));
const ok = (result, label) => {
  if (!result?.ok) throw new Error(label + ": " + result?.error);
  return result;
};

function play(seed, route) {
  let run = Engine.freshActionRun(seed, 1, true, "", 0);
  const stats = {
    seed, route, actions: 0, counts: {}, battles: 0, losses: 0, battleTicks: 0,
    events: 0, builds: 0, aids: 0, aidAvailable: false, maxActive: 1,
    firstFight: null, firstBuild: null, firstRescue: null, secondRescue: null,
    firstRescueSeconds: null, firstWorld: null, error: null, restored: false,
    end: null, actionDeltas: {},
  };
  let commandNumber = 0;
  const command = (type, args) => ok(Engine.applyCommand(run, {
    operationId: "3d-" + (++commandNumber), type, args,
  }), type);
  const note = () => {
    const worlds = activeWorlds(run);
    if (worlds.length > 3 || new Set(worlds.map(w => w.id)).size !== worlds.length)
      throw new Error("active world identity");
    if (new Set(run.worlds.map(w => w.worldNumber)).size !== run.worlds.length)
      throw new Error("instance identity");
    stats.maxActive = Math.max(stats.maxActive, worlds.length);
    if (run.worldsSavedCount >= 1 && stats.firstRescue === null) {
      stats.firstRescue = stats.actions;
      stats.firstRescueSeconds = Math.round(stats.battleTicks / SORTIE.ticksPerSecond / AUTO_ENCOUNTER_SPEED);
    }
    if (run.worldsSavedCount >= 2) stats.secondRescue ??= stats.actions;
    const first = run.worlds.find(w => w.worldNumber === 1);
    if (first && (first.status !== "running" || !stats.firstWorld || stats.firstWorld.status === "running")) {
      stats.firstWorld = { status: first.status, level: first.level, xp: first.xp,
        progress: first.p, danger: first.d, resource: first.resource, reason: first.endReason ?? null };
    }
  };
  function decisions() {
    for (let guard = 0; guard < 24 && run.active; guard++) {
      const next = pendingDecisions(run)[0];
      if (!next) return;
      const world = Engine.byId(run, next.worldId);
      if (next.kind === "build") {
        const ids = world.build.pending.options;
        const preference = route === "patrol" ? "clear" : "defense";
        const pick = ids.find(id => Engine.POWERS[world.id].some(p => p.id === id && p.kind === preference)) ?? ids[0];
        command("build", [world.id, pick, false]);
        stats.builds++;
        stats.firstBuild ??= stats.actions;
      } else {
        const choices = Engine.previewMajorEvent(run, world)?.options.filter(o => o.available) ?? [];
        const pick = ["fight", "safe", "boost", "retreat"].map(id => choices.find(o => o.id === id)).find(Boolean) ?? choices[0];
        if (!pick) throw new Error("event has no legal choice");
        command("event", [world.id, pick.id]);
        stats.events++;
      }
      note();
    }
    if (run.active && pendingDecisions(run).length) throw new Error("decision loop");
  }
  function aid() {
    const worlds = activeWorlds(run);
    for (const target of [...worlds].sort((a,b) => b.d-a.d)) {
      for (const source of worlds) {
        if (source.id === target.id) continue;
        const preview = Engine.previewAid(run, source.id, target.id, "d");
        if (!preview.available) continue;
        stats.aidAvailable = true;
        if (target.d < 60 || preview.sourceAfter < preview.sourceFinalCost) continue;
        command("aid", [source.id, target.id, "d"]);
        stats.aids++;
        return;
      }
    }
  }
  function choose() {
    const worlds = activeWorlds(run).sort((a,b) => b.d-a.d || a.worldNumber-b.worldNumber);
    for (const world of worlds) {
      const options = listActionOpportunities(run, world.worldNumber);
      if (!options.length) continue;
      const pattern = ROUTES[route];
      let wanted = pattern?.[stats.actions % pattern.length];
      if (!wanted) {
        if (world.resource < Engine.WORLDS[world.id].finalCost) wanted = "gather";
        else if (world.level < 3 || (world.d >= 65 && world.threat && !world.flags.bossDefeated)) wanted = "fight";
        else if (world.p < 100) wanted = "explore";
        else wanted = "fight";
      }
      return options.find(o => o.actionId === wanted) ?? options[0];
    }
    return null;
  }
  try {
    expect(activeWorlds(run)).toHaveLength(1);
    while (run.active && stats.actions < MAX_ACTIONS && run.worldsSavedCount < 2) {
      note();
      decisions();
      if (!run.active || run.worldsSavedCount >= 2) break;
      aid();
      note();
      if (!run.active || run.worldsSavedCount >= 2) break;
      const before = JSON.stringify(run);
      const selection = choose();
      if (JSON.stringify(run) !== before) throw new Error("preview mutated run");
      if (!selection) throw new Error("no action after resolving decisions");
      const day = run.day;
      const beforeWorlds = new Set(run.worlds.map(w => w.worldNumber));
      const started = ok(Engine.executeOpportunity(run, selection), "execute");
      if (JSON.stringify(run) !== before) throw new Error("execution mutated source");
      run = started.run;
      if (started.pending) {
        let pending = run.pendingEncounter;
        if (pending.controller !== "ai" || pending.actionIntent.id !== selection.id || run.day !== day)
          throw new Error("invalid battle start");
        const restore = () => ok(replaySortieProgress(pending.seed, pending.danger, pending.actions,
          pending.forgeLevel, pending.missionId, "auto", pending.combatLevel, pending.skillLevels), "replay").battle;
        let battle = restore();
        const skills = getOwnedAutoEncounterSkills(Engine.byId(run, "lingzai").build);
        for (let frame = 0; frame < 5000 && battle.outcome === "running"; frame++) {
          advanceAutoEncounter(battle, pending.actions, 50, skills);
          if (!stats.restored && frame === 80 && battle.outcome === "running") {
            assertRestorableSnapshot({ run, profile: null }, Engine.VERSION);
            const original = JSON.stringify(battle);
            run = Engine.restore(copy(run));
            pending = run.pendingEncounter;
            const restored = restore();
            restored.remainderMs = battle.remainderMs;
            if (JSON.stringify(restored) !== original) throw new Error("battle restore differs");
            battle = restored;
            stats.restored = true;
          }
        }
        if (battle.outcome === "running") throw new Error("battle did not end");
        const id = pending.id;
        const result = ok(Engine.settleEncounter(run, { sortieId: id }), "settle");
        run = result.run;
        if (stats.battles === 0) {
          const duplicate = ok(Engine.settleEncounter(run, { sortieId: id }), "repeat settle");
          if (!duplicate.replayed || JSON.stringify(duplicate.run) !== JSON.stringify(run))
            throw new Error("duplicate battle reward");
        }
        stats.firstFight ??= stats.actions + 1;
        stats.battles++;
        stats.losses += Number(battle.outcome === "lost");
        stats.battleTicks += battle.tick;
      }
      stats.actions++;
      stats.counts[selection.actionId] = (stats.counts[selection.actionId] ?? 0) + 1;
      if (run.pendingEncounter || run.day !== day + Number(run.active))
        throw new Error("action boundary incorrect");
      const receipt = run.lastAction;
      if (receipt?.intent?.id !== selection.id || receipt.day !== day)
        throw new Error("missing action receipt");
      const row = receipt.worlds.find(w => w.worldNumber === selection.worldNumber && w.actionId === selection.actionId);
      if (!row) throw new Error("selected instance not settled");
      const delta = stats.actionDeltas[selection.actionId] ??= { count: 0, xp: 0, resource: 0, progress: 0, danger: 0 };
      delta.count++;
      delta.xp += row.xpDelta; delta.resource += row.resourceDelta;
      delta.progress += row.pDelta; delta.danger += row.dDelta;
      if (Engine.executeOpportunity(run, selection).ok) throw new Error("stale selection accepted");
      for (const world of run.worlds) {
        if (!beforeWorlds.has(world.worldNumber) && world.lastDecision?.day === day)
          throw new Error("new world acted before arrival");
      }
      if (stats.actions % 10 === 0) {
        assertRestorableSnapshot({ run, profile: null }, Engine.VERSION);
        run = Engine.restore(copy(run));
      }
      note();
    }
  } catch (error) {
    stats.error = String(error);
  }
  note();
  stats.end = { day: run.day, saved: run.worldsSavedCount, failed: run.worldsFailedThisRun,
    active: run.active, worlds: activeWorlds(run).map(w => ({ id: w.id, number: w.worldNumber,
      level: w.level, xp: w.xp, progress: w.p, danger: w.d, resource: w.resource })) };
  return stats;
}

describe("3D natural action-driven routes", () => {
  it("compares paired routes and reports real blockers without editing resources", () => {
    const routes = Object.keys(ROUTES);
    const rows = routes.flatMap(route => SEEDS.map(seed => play(seed, route)));
    const sum = (group, key) => group.reduce((n, r) => n + r[key], 0);
    const summary = routes.map(route => {
      const group = rows.filter(r => r.route === route);
      const first = group.filter(r => r.firstRescue !== null);
      const deltas = {};
      for (const r of group) for (const [id, values] of Object.entries(r.actionDeltas)) {
        const total = deltas[id] ??= { count: 0, xp: 0, resource: 0, progress: 0, danger: 0 };
        for (const key of Object.keys(total)) total[key] += values[key];
      }
      return {
        route, samples: group.length, firstRescues: first.length,
        secondRescues: group.filter(r => r.secondRescue !== null).length,
        firstRescueActions: first.map(r => r.firstRescue),
        firstRescueBattleSeconds: first.map(r => r.firstRescueSeconds),
        firstBuildActions: group.map(r => r.firstBuild),
        firstFightActions: group.map(r => r.firstFight),
        threeActive: group.filter(r => r.maxActive === 3).length,
        aidAvailable: group.filter(r => r.aidAvailable).length,
        aids: sum(group, "aids"), battles: sum(group, "battles"), losses: sum(group, "losses"),
        events: sum(group, "events"), builds: sum(group, "builds"), deltas,
        firstWorlds: group.map(r => r.firstWorld),
        errors: group.filter(r => r.error).map(r => ({ seed: r.seed, day: r.end.day, error: r.error })),
      };
    });
    console.log("3D natural action summary " + JSON.stringify(summary));
    console.log("3D natural action samples " + JSON.stringify(rows));
    expect(rows).toHaveLength(32);
    expect(rows.some(r => r.battles > 0)).toBe(true);
    expect(rows.filter(r => r.error).map(r => ({ seed: r.seed, route: r.route, error: r.error }))).toEqual([]);
  }, 240_000);
});
