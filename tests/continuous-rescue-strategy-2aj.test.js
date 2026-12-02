import { describe, expect, it } from "vitest";
import Engine from "../src/engine.js";
import { previewStrategyChange } from "../src/systems/strategy-contract.js";

function prepareFinale(world) {
  // Isolate the real rescue transaction, not the balance of reaching it.
  world.level = 4;
  world.xp = 78;
  world.p = 100;
  world.d = 0;
  world.resource = 30;
  world.flags.p65 = true;
  world.flags.p100 = true;
}

describe("2AJ continuous rescue and world identity", () => {
  it("expands from one to three worlds and allows strategy changes on a returning world type", () => {
    const run = Engine.fresh("2aj-rescue-identity", 1, true, "", 0);
    run.autoAdvance = true;
    const original = Engine.byId(run, "lingzai");
    expect(run.worlds.filter((world) => world.status === "running")).toHaveLength(1);
    prepareFinale(original);
    expect(Engine.step(run).ok).toBe(true);
    expect(original.status).toBe("saved");
    expect(run.worldsSavedCount).toBe(1);
    expect(run.worlds.filter((world) => world.status === "running")).toHaveLength(2);
    const second = Engine.byId(run, "zombie");
    expect(second.bornDay).toBe(run.day);
    prepareFinale(second);
    expect(Engine.step(run).ok).toBe(true);
    expect(second.status).toBe("saved");
    expect(run.worldsSavedCount).toBe(2);
    const active = run.worlds.filter((world) => world.status === "running");
    expect(active).toHaveLength(3);
    expect(new Set(active.map((world) => world.id)).size).toBe(3);
    const returning = Engine.byId(run, "lingzai");
    expect(returning.status).toBe("running");
    expect(returning.worldNumber).not.toBe(original.worldNumber);
    expect(returning.bornDay).toBe(run.day);
    const restored = Engine.restore(JSON.parse(JSON.stringify(run)));
    expect(restored.worldsSavedCount).toBe(2);
    expect(restored.worlds.filter((world) => world.status === "running")).toHaveLength(3);
    const live = Engine.byId(restored, "lingzai");
    const archived = restored.worlds.find((world) => world.worldNumber === original.worldNumber);
    const previous = archived.strategy;
    const strategy = live.strategy === "growth" ? "clear" : "growth";
    expect(previewStrategyChange(restored, "lingzai", strategy)).toMatchObject({
      available: true, changed: true,
    });
    expect(Engine.setStrategy(restored, "lingzai", strategy).ok).toBe(true);
    expect(live.strategy).toBe(strategy);
    expect(archived.strategy).toBe(previous);
    expect(archived.status).toBe("saved");
    expect(Engine.step(restored).ok).toBe(true);
    expect(live.lastDecision.day).toBe(run.day);
  });

  it("does not allow changing a world type with only an archived instance", () => {
    const run = Engine.fresh("2aj-archived-only", 1, true, "", 0);
    prepareFinale(Engine.byId(run, "lingzai"));
    expect(Engine.step(run).ok).toBe(true);
    expect(run.worlds.some((world) => world.id === "lingzai" && world.status === "running")).toBe(false);
    const before = JSON.stringify(run);
    expect(previewStrategyChange(run, "lingzai", "clear").available).toBe(false);
    expect(Engine.setStrategy(run, "lingzai", "clear").ok).toBe(false);
    expect(JSON.stringify(run)).toBe(before);
  });
});
