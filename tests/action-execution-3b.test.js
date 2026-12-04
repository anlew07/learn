import { describe, expect, it } from "vitest";
import Engine from "../src/engine.js";
import { listActionOpportunities } from "../src/systems/action-opportunities.js";
import { advanceAutoEncounter } from "../src/systems/auto-encounter.js";
import { replaySortieProgress } from "../src/systems/sortie-trace.js";
import { assertRestorableSnapshot } from "../src/services/persistence.js";

const fresh = (saved = 0) => Engine.freshActionRun("3b-action", 1, true, "", saved);
const option = (run, id, world = run.worlds[0]) =>
  listActionOpportunities(run, world.worldNumber).find(o => o.actionId === id);
const roundtrip = run => Engine.restore(JSON.parse(JSON.stringify(run)));

describe("3B explicit action execution", () => {
  it("blocks old day advancement and strategy commands without changing state", () => {
    const run = fresh();
    const before = JSON.stringify(run);
    expect(Engine.step(run).ok).toBe(false);
    expect(Engine.setStrategy(run, "lingzai", "clear").ok).toBe(false);
    expect(Engine.beginEncounter(run, "lingzai").ok).toBe(false);
    expect(JSON.stringify(run)).toBe(before);
    expect(Engine.step(Engine.fresh("legacy", 1, true, "", 0)).ok).toBe(true);
  });

  it.each(["gather", "explore"])("executes %s once on a clone", action => {
    const run = fresh();
    const selection = option(run, action);
    const before = JSON.stringify(run);
    const result = Engine.executeOpportunity(run, selection);
    expect(result.ok).toBe(true);
    expect(JSON.stringify(run)).toBe(before);
    expect(result.run.day).toBe(run.day + 1);
    expect(result.receipt.worlds[0].actionId).toBe(action);
    expect(result.receipt.worlds[0][action === "gather" ? "resourceDelta" : "pDelta"]).toBeGreaterThan(0);
    const restored = roundtrip(result.run);
    expect(restored.lastAction).toEqual(result.receipt);
    expect(Engine.executeOpportunity(restored, selection).ok).toBe(false);
    expect(Engine.step(restored).ok).toBe(false);
  });

  it("settles each other active world once on the same action boundary", () => {
    const run = fresh(1);
    const result = Engine.executeOpportunity(run, option(run, "gather", run.worlds[1]));
    expect(result.ok).toBe(true);
    expect(result.receipt.worlds).toHaveLength(2);
    expect(result.receipt.worlds.every(w => w.decision.day === run.day)).toBe(true);
    expect(result.receipt.worlds[1].actionId).toBe("gather");
    expect(result.run.day).toBe(run.day + 1);
  });

  it("exposes queued decisions before the next choice", () => {
    const run = fresh();
    run.worlds[0].pendingEvent = {
      id: "clue", type: "clue", title: "clue", state: "queued", startDay: 2, expiresDay: 4,
    };
    const result = Engine.executeOpportunity(run, option(run, "gather"));
    expect(result.ok).toBe(true);
    expect(result.run.worlds[0].pendingEvent.state).toBe("active");
    expect(listActionOpportunities(result.run, 1)).toEqual([]);
  });

  it("starts a real automatic fight regardless of the old policy and settles a restored trace once", () => {
    const run = fresh();
    const selection = option(run, "fight");
    const before = JSON.stringify(run);
    const started = Engine.executeOpportunity(run, selection);
    expect(started.ok).toBe(true);
    expect(JSON.stringify(run)).toBe(before);
    expect(started.run.day).toBe(run.day);
    expect(started.pending.controller).toBe("ai");
    expect(started.pending.actionIntent).toEqual(selection);
    expect(Engine.executeOpportunity(started.run, selection).ok).toBe(false);
    expect(Engine.settleEncounter(started.run).ok).toBe(false);
    let active = roundtrip(started.run);
    const pending = active.pendingEncounter;
    expect(() => assertRestorableSnapshot({ run: active, profile: null }, Engine.VERSION)).not.toThrow();
    const invalid = roundtrip(active);
    invalid.pendingEncounter.actionIntent.id = "invalid";
    expect(() => assertRestorableSnapshot({ run: invalid, profile: null }, Engine.VERSION)).toThrow(/RunState/);
    expect(Engine.settleEncounter(invalid).ok).toBe(false);
    const replay = replaySortieProgress(pending.seed, pending.danger, pending.actions,
      pending.forgeLevel, pending.missionId, "auto", pending.combatLevel, pending.skillLevels);
    expect(replay.ok).toBe(true);
    for (let frame = 0; frame < 5000 && replay.battle.outcome === "running"; frame++) {
      advanceAutoEncounter(replay.battle, pending.actions, 50);
    }
    expect(replay.battle.outcome).not.toBe("running");
    active = roundtrip(active);
    const settled = Engine.settleEncounter(active, { sortieId: pending.id });
    expect(settled.ok).toBe(true);
    expect(settled.run.day).toBe(run.day + 1);
    expect(settled.run.pendingEncounter).toBeNull();
    expect(settled.receipt.worlds[0].actionId).toBe("fight");
    expect(settled.run.lastAction.intent).toEqual(selection);
    const duplicate = Engine.settleEncounter(settled.run, { sortieId: pending.id });
    expect(duplicate.replayed).toBe(true);
    expect(duplicate.run).toEqual(settled.run);
    expect(Engine.executeOpportunity(settled.run, selection).ok).toBe(false);
  }, 30000);
});
