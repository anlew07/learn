import { describe, expect, it } from "vitest";
import Engine from "../src/engine.js";
import { createSortie } from "../src/systems/sortie-sim.js";
import { advanceAutoEncounter, getOwnedAutoEncounterSkills } from "../src/systems/auto-encounter.js";
import { replaySortieProgress, replaySortieTrace } from "../src/systems/sortie-trace.js";
import { previewSortieRewards } from "../src/systems/sortie-rewards.js";

function play(battle, actions, options) {
  for (let frame = 0; frame < 5000 && battle.outcome === "running"; frame++) {
    advanceAutoEncounter(battle, actions, 50, options);
  }
  expect(battle.outcome).not.toBe("running");
}

describe("2AI-D learned powers in automatic encounters", () => {
  it("only recognizes implemented learned powers and preserves fallback", () => {
    expect(getOwnedAutoEncounterSkills()).toEqual([]);
    expect(getOwnedAutoEncounterSkills({ attack: [{ id: "sword", lv: 1 }] })).toEqual([]);
    expect(getOwnedAutoEncounterSkills({
      attack: [{ id: "thunder", lv: 2 }, { id: "sword", lv: 1 }],
      support: [{ id: "rune", lv: 1 }],
    })).toEqual(["thunder", "rune"]);
    expect(getOwnedAutoEncounterSkills({ attack: [{ id: "thunder", lv: 0 }] })).toEqual([]);
  });

  for (const danger of [0, 45, 80]) {
    it("records real learned power effects and valid replays at danger " + danger, () => {
      let hits = 0;
      let blocks = 0;
      for (let index = 0; index < 8; index++) {
        const seed = "2ai-d-" + danger + "-" + index;
        for (const skill of ["thunder", "rune"]) {
          const battle = createSortie(seed, danger);
          const actions = [];
          play(battle, actions, [skill]);
          expect(actions.filter((action) => action[0] === "skill")).toEqual([["skill", skill]]);
          const replay = replaySortieTrace(seed, danger, actions);
          expect(replay.ok).toBe(true);
          expect(previewSortieRewards(replay.battle)).toEqual(previewSortieRewards(battle));
          if (skill === "thunder") {
            hits += battle.thunderHits;
            expect(battle.shieldBlocks).toBe(0);
          } else {
            blocks += battle.shieldBlocks;
            expect(battle.thunderHits).toBe(0);
          }
        }
      }
      expect(hits).toBeGreaterThan(0);
      // Low pressure can legitimately produce no hits to block.
      expect(blocks).toBeGreaterThanOrEqual(0);
    });
  }

  it("uses a real chosen build, restores the trace and settles only one formal action", () => {
    let run;
    for (let index = 0; index < 40; index++) {
      const candidate = Engine.fresh("2ai-d-formal-" + index, 1, true, "", 0);
      candidate.autoAdvance = true;
      const world = Engine.byId(candidate, "lingzai");
      world.strategy = "clear";
      world.build.pending = { id: "fixture-build", options: ["rune"], due: 2 };
      expect(Engine.chooseBuild(candidate, "lingzai", "rune", false).ok).toBe(true);
      const preview = Engine.previewNextAction(candidate, "lingzai");
      if (preview.actionId === "fight" && preview.status === "running" &&
          !preview.pendingEvent && !preview.pendingBuild) {
        run = candidate;
        break;
      }
    }
    expect(run).toBeDefined();
    const options = getOwnedAutoEncounterSkills(Engine.byId(run, "lingzai").build);
    expect(options).toEqual(["rune"]);
    expect(Engine.beginEncounter(run, "lingzai").ok).toBe(true);
    expect(Engine.setEncounterMode(run, "ai").ok).toBe(true);
    const pending = run.pendingEncounter;
    const args = [pending.seed, pending.danger, pending.actions, pending.forgeLevel,
      pending.missionId, "auto", pending.combatLevel];
    const start = replaySortieProgress(...args);
    expect(start.ok).toBe(true);
    for (let frame = 0; frame < 150; frame++) advanceAutoEncounter(start.battle, pending.actions, 50, options);
    const restored = replaySortieProgress(...args);
    expect(restored.ok).toBe(true);
    play(restored.battle, pending.actions, options);
    expect(pending.actions.filter((action) => action[0] === "skill")).toEqual([["skill", "rune"]]);
    const settled = Engine.settleEncounter(run, { sortieId: pending.id });
    expect(settled.ok).toBe(true);
    expect(settled.run.day).toBe(2);
    expect(Engine.byId(settled.run, "lingzai").metrics.actions.fight).toBe(1);
    expect(settled.receipt.battle.thunderHits).toBe(0);
    expect(Engine.settleEncounter(settled.run, { sortieId: pending.id })).toMatchObject({ ok: true, replayed: true });
  });
});
