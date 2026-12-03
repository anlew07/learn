import { describe, expect, it } from "vitest";
import Engine from "../src/engine.js";
import { ADVENTURE_LIMIT, createAdventure, selectAdventureOpportunity, consumeAdventureAction, adventureStopReason } from "../src/systems/autonomous-adventure.js";

const fresh = () => Engine.freshActionRun("3e-adventure", 1, true, "", 0);
describe("bounded autonomous adventure", () => {
  it("selects useful actions without mutating state or asking the player for a route", () => {
    let run = fresh();
    const original = JSON.stringify(run);
    let adventure = createAdventure(run);
    expect(adventure.remaining).toBe(ADVENTURE_LIMIT);
    expect(selectAdventureOpportunity(run).actionId).toBe("gather");
    expect(JSON.stringify(run)).toBe(original);
    for (let i=0;i<2;i++) {
      const selection = selectAdventureOpportunity(run);
      expect(selection.actionId).toBe("gather");
      const outcome = Engine.executeOpportunity(run, selection);
      expect(outcome.ok).toBe(true);
      run = outcome.run;
      adventure = consumeAdventureAction(adventure);
      expect(adventureStopReason(adventure, run)).toBeNull();
    }
    expect(run.day).toBe(3);
    expect(selectAdventureOpportunity(run).actionId).toBe("fight");
    const encounter = Engine.executeOpportunity(run,selectAdventureOpportunity(run));
    expect(encounter.ok).toBe(true);
    expect(encounter.run.pendingEncounter.controller).toBe("ai");
    expect(selectAdventureOpportunity(encounter.run)).toBeNull();
    expect(createAdventure(encounter.run)).toBeNull();
  });
  it("blocks ordinary actions while real build or event choices are pending", () => {
    const run = fresh();
    run.worlds[0].build.pending = { options: ["rune"] };
    expect(selectAdventureOpportunity(run)).toBeNull();
    expect(createAdventure(run)).toBeNull();
    run.worlds[0].build.pending = null;
    run.worlds[0].pendingEvent = { state: "active" };
    expect(selectAdventureOpportunity(run)).toBeNull();
  });
  it("requires renewed authorization after a world transition, risk band or limit", () => {
    const run = fresh();
    let adventure = createAdventure(run);
    expect(adventureStopReason(adventure,run,"lost")).toBe("battle");
    run.worlds[0].d = 75;
    expect(adventureStopReason(adventure,run)).toBe("risk");
    adventure = createAdventure(run);
    expect(adventureStopReason(adventure,run)).toBeNull();
    run.worlds[0].d = 90;
    expect(adventureStopReason(adventure,run)).toBe("risk");
    adventure = createAdventure(run);
    run.worldsSavedCount++;
    expect(adventureStopReason(adventure,run)).toBe("world");
    adventure = createAdventure(run);
    for (let i=0;i<ADVENTURE_LIMIT;i++) adventure = consumeAdventureAction(adventure);
    expect(adventureStopReason(adventure,run)).toBe("limit");
    expect(adventureStopReason(adventure,{...run,active:false})).toBe("ended");
    expect(JSON.stringify(run)).not.toContain('"remaining":');
  });
  it("never selects an archived or not yet arrived instance", () => {
    const run = fresh();
    const original = run.worlds[0];
    run.worlds = [{...original,status:"saved"},{...original,worldNumber:2,bornDay:2}];
    expect(selectAdventureOpportunity(run)).toBeNull();
  });
});
