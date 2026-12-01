import { describe, expect, it } from "vitest";
import Engine from "../src/engine.js";
import { createSortie, stepSortie, chooseSortieSkill, DURATION_TICKS } from "../src/systems/sortie-sim.js";
import { getAutonomousEncounterDecision } from "../src/systems/encounter-controller.js";

function addHistory(run) {
  const active = run.worlds.slice();
  const history = active.map((world) => ({
    ...JSON.parse(JSON.stringify(world)),
    status: "saved",
    transitionSettled: true,
    resource: 99,
    p: 100,
    d: 0,
  }));
  active.forEach((world, index) => { world.worldNumber = index + 3; });
  run.worldSequence = 4;
  run.worlds = [...history, ...active];
  return history;
}

describe("2AH-A interworld aid after world replacement", () => {
  it("previews and debits the current instances, not archived worlds of the same type", () => {
    const run = Engine.fresh("2ah-a-history", 2, true, "", 1);
    const history = addHistory(run);
    const source = Engine.byId(run, "lingzai");
    const target = Engine.byId(run, "zombie");
    source.resource = 9;
    target.p = 30;
    const archived = JSON.stringify(history);
    const before = JSON.stringify(run);
    expect(Engine.previewAid(run, source.id, target.id, "p")).toMatchObject({
      available: true, actualDelta: 12, sourceAfter: 5,
    });
    expect(JSON.stringify(run)).toBe(before);
    const command = { operationId: "2ah-a:aid", type: "aid", args: [source.id, target.id, "p"] };
    expect(Engine.applyCommand(run, command).ok).toBe(true);
    expect(source.resource).toBe(5);
    expect(target.p).toBe(42);
    expect(run.ap).toBe(1);
    expect(run.soul).toBe(7);
    expect(JSON.stringify(history)).toBe(archived);
    const after = JSON.stringify(run);
    expect(Engine.applyCommand(run, command)).toMatchObject({ ok: true, replayed: true });
    expect(JSON.stringify(run)).toBe(after);
    expect(Engine.previewAid(run, source.id, target.id, "d").available).toBe(false);
  });

  it("does not use archived resources when the current source cannot afford aid", () => {
    const run = Engine.fresh("2ah-a-shortage", 2, true, "", 1);
    addHistory(run);
    Engine.byId(run, "lingzai").resource = 3;
    const preview = Engine.previewAid(run, "lingzai", "zombie", "p");
    expect(preview).toMatchObject({ available: false, sourceAfter: -1 });
    expect(Engine.applyCommand(run, {
      operationId: "2ah-a:shortage", type: "aid", args: ["lingzai", "zombie", "p"],
    }).ok).toBe(false);
    expect(Engine.byId(run, "lingzai").resource).toBe(3);
    expect(run.ap).toBe(2);
  });

  it("rejects aid to a world type with no current instance", () => {
    const run = Engine.fresh("2ah-a-ended", 2, true, "", 1);
    Engine.byId(run, "zombie").status = "saved";
    expect(Engine.previewAid(run, "lingzai", "zombie", "p").available).toBe(false);
  });

  it("turns real formal encounter earnings into a legal aid payment without another day", () => {
    // Locate a deterministic real fight at the affordability boundary; never force an action.
    let run;
    for (let index = 0; index < 40; index++) {
      const candidate = Engine.fresh("2ah-a-fight-" + index, 2, true, "", 1);
      const source = Engine.byId(candidate, "lingzai");
      source.resource = 3;
      source.d = 80;
      source.strategy = "clear";
      const preview = Engine.previewNextAction(candidate, "lingzai");
      if (preview.actionId === "fight" && preview.status === "running" &&
          !preview.pendingEvent && !preview.pendingBuild) {
        run = candidate;
        break;
      }
    }
    expect(run).toBeDefined();
    expect(Engine.previewAid(run, "lingzai", "zombie", "p").available).toBe(false);
    expect(Engine.beginEncounter(run, "lingzai").ok).toBe(true);
    expect(Engine.setEncounterMode(run, "ai").ok).toBe(true);
    const pending = run.pendingEncounter;
    const battle = createSortie(pending.seed, pending.danger, pending.forgeLevel,
      pending.missionId, { combatLevel: pending.combatLevel });
    for (let guard = 0; guard < DURATION_TICKS + 2 && battle.outcome === "running"; guard++) {
      const decision = getAutonomousEncounterDecision(battle);
      if (decision.skillId) {
        expect(chooseSortieSkill(battle, decision.skillId).ok).toBe(true);
        pending.actions.push(["skill", decision.skillId]);
      } else {
        stepSortie(battle, decision.input);
        pending.actions.push(["tick", decision.input.x, decision.input.y]);
      }
    }
    expect(battle.outcome).toBe("won");
    const settled = Engine.settleEncounter(run, { sortieId: pending.id });
    expect(settled.ok).toBe(true);
    expect(settled.receipt.battle.stones).toBeGreaterThan(0);
    const next = settled.run;
    const source = Engine.byId(next, "lingzai");
    const target = Engine.byId(next, "zombie");
    const day = next.day;
    const beforeResource = source.resource;
    const beforeProgress = target.p;
    const beforeActions = JSON.stringify(target.metrics.actions);
    const preview = Engine.previewAid(next, source.id, target.id, "p");
    expect(preview.available).toBe(true);
    expect(Engine.applyCommand(next, {
      operationId: "2ah-a:battle-aid", type: "aid", args: [source.id, target.id, "p"],
    }).ok).toBe(true);
    expect(source.resource).toBeCloseTo(beforeResource - preview.resourceCost, 2);
    expect(target.p).toBeCloseTo(beforeProgress + preview.actualDelta, 2);
    expect(next.day).toBe(day);
    expect(day).toBe(2);
    expect(source.metrics.actions.fight).toBe(1);
    expect(JSON.stringify(target.metrics.actions)).toBe(beforeActions);
    const after = JSON.stringify(next);
    expect(Engine.settleEncounter(next, { sortieId: pending.id })).toMatchObject({ ok: true, replayed: true });
    expect(JSON.stringify(next)).toBe(after);
  });
});
