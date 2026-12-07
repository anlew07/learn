import { describe, expect, it } from "vitest";
import Engine from "../src/engine.js";
import { pendingDecisions } from "../src/presentation/decision-attention.js";
import { advanceAutoEncounter, getOwnedAutoEncounterSkills } from "../src/systems/auto-encounter.js";
import { replaySortieProgress } from "../src/systems/sortie-trace.js";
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
  it("runs real actions until a meaningful choice, then continues with the same permission", () => {
    let run = Engine.freshActionRun("3d-natural-0", 1, true, "", 0);
    let adventure = createAdventure(run);
    let battles = 0;
    let actions = 0;
    while (adventure.remaining > 0 && !pendingDecisions(run).length) {
      const opportunity = selectAdventureOpportunity(run);
      expect(opportunity).not.toBeNull();
      const started = Engine.executeOpportunity(run,opportunity);
      expect(started.ok).toBe(true);
      run = started.run;
      let outcome;
      if (started.pending) {
        const pending = run.pendingEncounter;
        const replay = replaySortieProgress(pending.seed,pending.danger,pending.actions,
          pending.forgeLevel,pending.missionId,"auto",pending.combatLevel,pending.skillLevels);
        expect(replay.ok).toBe(true);
        const battle = replay.battle;
        const skills = getOwnedAutoEncounterSkills(Engine.byId(run,"lingzai").build);
        for (let i=0;i<5000&&battle.outcome==="running";i++)
          advanceAutoEncounter(battle,pending.actions,50,skills);
        expect(battle.outcome).toBe("won");
        const settled = Engine.settleEncounter(run,{sortieId:pending.id});
        expect(settled.ok).toBe(true);
        run = settled.run;
        outcome = battle.outcome;
        battles++;
      }
      actions++;
      adventure = consumeAdventureAction(adventure);
      expect(adventureStopReason(adventure,run,outcome)).toBeNull();
    }
    expect(actions).toBeGreaterThan(2);
    expect(battles).toBeGreaterThan(0);
    expect(adventure.remaining).toBeGreaterThan(0);
    expect(pendingDecisions(run).length).toBeGreaterThan(0);
    expect(selectAdventureOpportunity(run)).toBeNull();
    for (let i=0;i<24&&pendingDecisions(run).length;i++) {
      const next = pendingDecisions(run)[0];
      const world = Engine.byId(run,next.worldId);
      const args = next.kind==="build" ? [world.id,world.build.pending.options[0],false] :
        [world.id,Engine.previewMajorEvent(run,world).options.find(o=>o.available).id];
      expect(Engine.applyCommand(run,{operationId:"3e-decision-"+i,type:next.kind,args}).ok).toBe(true);
    }
    expect(pendingDecisions(run)).toHaveLength(0);
    expect(adventureStopReason(adventure,run)).toBeNull();
    expect(selectAdventureOpportunity(run)).not.toBeNull();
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
    expect(run).not.toHaveProperty("adventure");
  });
  it("never selects an archived or not yet arrived instance", () => {
    const run = fresh();
    const original = run.worlds[0];
    run.worlds = [{...original,status:"saved"},{...original,worldNumber:2,bornDay:2}];
    expect(selectAdventureOpportunity(run)).toBeNull();
  });
});
