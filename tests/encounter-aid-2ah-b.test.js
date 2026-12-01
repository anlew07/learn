import { describe, expect, it } from "vitest";
import Engine from "../src/engine.js";
import { getEncounterAidView } from "../src/presentation/encounter-aid.js";

function settled(saved = 1) {
  const run = Engine.fresh("2ah-b-preview", 2, true, "", saved);
  run.day = 2;
  run.lastEncounter = {
    day: 1, nextDay: 2,
    worlds: [{ id: "lingzai", status: "running", actionId: "fight" }],
  };
  Engine.byId(run, "lingzai").resource = 12;
  if (saved) {
    const target = Engine.byId(run, "zombie");
    target.p = 96;
    target.d = 3;
  }
  return run;
}

describe("2AH-B encounter aid view", () => {
  it("offers capped authoritative gains and warns about the source reserve", () => {
    const run = settled();
    const before = JSON.stringify(run);
    const view = getEncounterAidView(run);
    expect(view).toMatchObject({
      sourceId: "lingzai", resource: 12,
      targets: [{ id: "zombie", sourceAfter: 8, resourceCost: 4, apCost: 1, soulCost: 1,
        jeopardizesSourceFinale: true, available: [
          { mode: "p", actualDelta: 4 }, { mode: "d", actualDelta: 3 },
        ] }],
    });
    expect(JSON.stringify(run)).toBe(before);
  });

  it("shows only active targets and respects current cooldown and affordability", () => {
    const run = settled(2);
    Engine.byId(run, "beast").status = "saved";
    run.aidNext.zombie = 8;
    let view = getEncounterAidView(run);
    expect(view.targets).toHaveLength(1);
    expect(view.targets[0]).toMatchObject({ available: [], reason: expect.stringContaining("8") });
    run.aidNext.zombie = 1;
    Engine.byId(run, "lingzai").resource = 3;
    view = getEncounterAidView(run);
    expect(view.targets[0]).toMatchObject({ available: [], reason: expect.stringContaining("资源不足") });
  });

  it("explains a single world without inventing targets", () => {
    expect(getEncounterAidView(settled(0))).toMatchObject({ resource: 12, targets: [] });
  });

  it("ignores archived receipt rows and refuses a replaced source or stale report", () => {
    const run = settled();
    run.lastEncounter.worlds.unshift({ id: "lingzai", status: "saved", actionId: null });
    expect(getEncounterAidView(run)).not.toBeNull();
    Engine.byId(run, "lingzai").bornDay = 2;
    expect(getEncounterAidView(run)).toBeNull();
    Engine.byId(run, "lingzai").bornDay = 1;
    run.day = 3;
    expect(getEncounterAidView(run)).toBeNull();
    run.day = 2;
    run.pendingEncounter = {};
    expect(getEncounterAidView(run)).toBeNull();
  });
});
