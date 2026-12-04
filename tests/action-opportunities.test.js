import { describe, expect, it } from "vitest";
import Engine from "../src/engine.js";
import { listActionOpportunities, validateActionOpportunity } from "../src/systems/action-opportunities.js";

describe("3A action opportunities", () => {
  const fresh = () => Engine.fresh("3a-opportunities", 1, true, "", 0);
  it("projects three concrete actions without changing a real fresh run", () => {
    const run = fresh();
    const before = JSON.stringify(run);
    const options = listActionOpportunities(run, run.worlds[0].worldNumber);
    expect(options.map(o => o.actionId).sort()).toEqual(["explore", "fight", "gather"]);
    expect(options.find(o => o.actionId === "fight").execution).toBe("encounter");
    expect(listActionOpportunities(JSON.parse(before), run.worlds[0].worldNumber)).toEqual(options);
    expect(JSON.stringify(run)).toBe(before);
  });
  it("reconstructs intent and ignores forged client fields", () => {
    const run = fresh();
    const option = listActionOpportunities(run, run.worlds[0].worldNumber)[0];
    expect(validateActionOpportunity(run, { ...option, actionId: "repair", reward: 999 }))
      .toEqual({ ok: true, intent: option });
    expect(validateActionOpportunity(run, { ...option, id: "fake" }).ok).toBe(false);
    run.day++;
    expect(validateActionOpportunity(run, option).ok).toBe(false);
  });
  it("rejects changed resources and replaced world instances", () => {
    const run = fresh();
    const world = run.worlds[0];
    const option = listActionOpportunities(run, world.worldNumber)[0];
    world.resource++;
    expect(validateActionOpportunity(run, option).ok).toBe(false);
    world.worldNumber++;
    expect(listActionOpportunities(run, option.worldNumber)).toEqual([]);
  });
  it.each(["pendingEncounter", "pendingAction"])("blocks during %s", key => {
    const run = fresh();
    run[key] = {};
    expect(listActionOpportunities(run, run.worlds[0].worldNumber)).toEqual([]);
  });
  it("blocks unresolved decisions and unavailable worlds", () => {
    const run = fresh();
    const world = run.worlds[0];
    world.pendingEvent = { state: "active" };
    expect(listActionOpportunities(run, world.worldNumber)).toEqual([]);
    world.pendingEvent = null;
    world.bornDay = run.day + 1;
    expect(listActionOpportunities(run, world.worldNumber)).toEqual([]);
    world.bornDay = run.day;
    world.status = "saved";
    expect(listActionOpportunities(run, world.worldNumber)).toEqual([]);
  });
});
