import { describe, expect, it } from "vitest";
import Engine from "../src/engine.js";
import { BLESSINGS, BLESSING_LIMIT, drawBlessings, isValidBlessings } from "../src/config/blessings.js";
import { createSortie, stepSortie } from "../src/systems/sortie-sim.js";
import { replaySortieProgress } from "../src/systems/sortie-trace.js";
import { advanceAutoEncounter, getOwnedAutoEncounterSkills } from "../src/systems/auto-encounter.js";
import { listActionOpportunities } from "../src/systems/action-opportunities.js";
import { selectAdventureOpportunity } from "../src/systems/autonomous-adventure.js";
import { assertRestorableSnapshot } from "../src/services/persistence.js";

const copy=x=>JSON.parse(JSON.stringify(x));
function fight(run,selection) {
  const started=Engine.executeOpportunity(run,selection);
  expect(started.ok).toBe(true);
  if(!started.pending)return started.run;
  const p=started.run.pendingEncounter;
  const restore=()=>replaySortieProgress(p.seed,p.danger,p.actions,p.forgeLevel,p.missionId,"auto",p.combatLevel,p.skillLevels,p.blessings);
  expect(restore().ok).toBe(true);
  const battle=restore().battle;
  const skills=getOwnedAutoEncounterSkills(Engine.byId(started.run,"lingzai").build);
  for(let i=0;i<5000&&battle.outcome==="running";i++)advanceAutoEncounter(battle,p.actions,50,skills);
  expect(battle.outcome).not.toBe("running");
  const replay=restore();
  expect(replay.ok).toBe(true);
  expect(replay.battle).toEqual(battle);
  const settled=Engine.settleEncounter(started.run,{sortieId:p.id});
  expect(settled.ok).toBe(true);
  return settled.run;
}
function firstOffer(seed) {
  let run=Engine.freshBlessingRun(seed,1,true,"",0);
  for(let i=0;i<10&&!run.worlds[0].build.pending;i++){
    const option=selectAdventureOpportunity(run);
    expect(option).not.toBeNull();
    run=fight(run,option);
  }
  expect(run.worlds[0].build.pending.kind).toBe("blessing");
  return run;
}
describe("3H random blessing content",()=>{
  it("draws unique choices from 15 effects, excluding owned abilities",()=>{
    expect(BLESSINGS).toHaveLength(15);
    expect(new Set(BLESSINGS.map(b=>b.id)).size).toBe(15);
    const draw=drawBlessings(["edge"],()=>0.5);
    expect(draw).toHaveLength(3);
    expect(new Set(draw).size).toBe(3);
    expect(draw).not.toContain("edge");
    expect(drawBlessings(["edge","tempo","range","ward"],()=>0.5)).toEqual([]);
    expect(BLESSING_LIMIT).toBe(4);
    expect(isValidBlessings(["edge","edge"])).toBe(false);
    expect(isValidBlessings(["fake"])).toBe(false);
  });
  it("offers different real first-victory cards across seeds and preserves selection through reload",()=>{
    const offers=[];
    for(let i=0;i<12;i++){
      const run=firstOffer("3h-"+i),w=run.worlds[0],offer=w.build.pending;
      expect(offer.options).toHaveLength(3);
      expect(new Set(offer.options).size).toBe(3);
      offers.push(offer.options);
      const restored=Engine.restore(copy(run));
      expect(restored.worlds[0].build.pending).toEqual(offer);
      expect(Engine.applyCommand(restored,{operationId:"invalid",type:"build",args:[w.id,"invalid",false]}).ok).toBe(false);
      const cmd={operationId:"pick",type:"build",args:[w.id,offer.options[0],false]};
      expect(Engine.applyCommand(restored,cmd).ok).toBe(true);
      expect(restored.worlds[0].flags.blessings).toEqual([offer.options[0]]);
      const saved=copy(restored);
      expect(Engine.applyCommand(restored,cmd).replayed).toBe(true);
      expect(restored).toEqual(saved);
      assertRestorableSnapshot({run:restored,profile:null},Engine.VERSION);
      const selection=listActionOpportunities(restored,w.worldNumber).find(o=>o.actionId==="fight");
      expect(selection).toBeTruthy();
      const started=Engine.executeOpportunity(restored,selection);
      expect(started.ok).toBe(true);
      expect(started.run.pendingEncounter.blessings).toEqual([offer.options[0]]);
      assertRestorableSnapshot({run:started.run,profile:null},Engine.VERSION);
      const forged=copy(started.run);
      forged.pendingEncounter.blessings=[];
      expect(()=>assertRestorableSnapshot({run:forged,profile:null},Engine.VERSION)).toThrow();
      fight(restored,selection);
    }
    console.log("3H first offers "+JSON.stringify(offers));
    expect(new Set(offers.map(o=>[...o].sort().join(","))).size).toBeGreaterThan(5);
    expect(new Set(offers.flat()).size).toBeGreaterThan(8);
    expect(firstOffer("3h-0").worlds[0].build.pending.options).toEqual(offers[0]);
  },60000);
  it("applies actual combat attributes, periodic damage, slow and recovery",()=>{
    const base=createSortie("3h",0),enhanced=createSortie("3h",0,0,"safe",{blessings:["edge","ward","tempo","range"]});
    expect(enhanced.weaponDamage).toBe(base.weaponDamage+1);
    expect(enhanced.hero.hp).toBe(base.hero.hp+2);
    expect(enhanced.blessingEffects.cooldown).toBe(0.8);
    const orbit=createSortie("3h",0,0,"safe",{blessings:["orbit","renewal","frost"]});
    orbit.tick=179;orbit.nextShotTick=999;
    orbit.hero.hp=4;orbit.defeated=4;
    orbit.enemies=[{id:99,kind:"shade",x:orbit.hero.x+70,y:orbit.hero.y,hp:1}];
    stepSortie(orbit);
    expect(orbit.defeated).toBe(5);
    expect(orbit.hero.hp).toBe(5);
    expect(orbit.enemies).toHaveLength(0);
    const a=createSortie("3h",0),b=createSortie("3h",0,0,"safe",{blessings:["frost"]});
    for(const battle of [a,b]){
      battle.nextShotTick=999;
      battle.enemies=[{id:99,kind:"wolf",x:battle.hero.x+80,y:battle.hero.y,hp:2}];
      stepSortie(battle);
    }
    expect(b.enemies[0].x).toBeGreaterThan(a.enemies[0].x);
  });
  it("keeps old runs and old trace snapshot shape unchanged",()=>{
    const run=Engine.freshActionRun("3h-legacy",1,true,"",0);
    expect(run.blessingMode).toBeUndefined();
    expect(createSortie("legacy").blessings).toBeUndefined();
    expect(replaySortieProgress("legacy",0,[]).ok).toBe(true);
  });
});
