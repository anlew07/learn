import { describe, expect, it } from "vitest";
import Engine from "../src/engine.js";
import { BLESSINGS, BLESSING_LIMIT, drawBlessings, isValidBlessings, activeBlessingCombos, nextBlessingCombos, blessingEffects } from "../src/config/blessings.js";
import { createSortie, stepSortie } from "../src/systems/sortie-sim.js";
import { replaySortieProgress } from "../src/systems/sortie-trace.js";
import { advanceAutoEncounter, getOwnedAutoEncounterSkills } from "../src/systems/auto-encounter.js";
import { listActionOpportunities } from "../src/systems/action-opportunities.js";
import { pendingDecisions } from "../src/presentation/decision-attention.js";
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
  it("combines compatible blessings in actual combat without repeated grants",()=>{
    expect(nextBlessingCombos(["frost"],"orbit").map(c=>c.id)).toEqual(["ice-sword"]);
    expect(nextBlessingCombos(["frost","orbit"],"orbit")).toEqual([]);
    expect(activeBlessingCombos(["ward","renewal"]).map(c=>c.id)).toEqual(["life-seal"]);
    expect(blessingEffects(["magnet","salvage"]).shardStone).toBe(2);
    expect(blessingEffects(["salvage"]).shardStone).toBe(1);
    for(const paired of [false,true]){
      const battle=createSortie("combo",0,0,"safe",{blessings:paired?["orbit","frost","ward","renewal"]:["orbit","renewal"]});
      battle.tick=179;battle.nextShotTick=999;battle.defeated=4;battle.hero.hp=4;
      battle.enemies=[{id:99,kind:"shade",x:battle.hero.x+110,y:battle.hero.y,hp:1}];
      stepSortie(battle);
      expect(battle.defeated).toBe(paired?5:4);
      expect(battle.hero.hp).toBe(paired?6:4);
    }
  });
  it("compares two ordinary random-choice paths across complete first-world runs",()=>{
    const rows=[];
    for(let i=0;i<12;i++)for(const choiceIndex of [0,1]){
      let run=Engine.freshBlessingRun("3h-"+i,1,true,"",0);
      const offers=[],owned=[],combos=[];
      let actions=0,battles=0,losses=0,events=0,decisions=0;
      while(run.active&&run.worlds[0].status==="running"&&actions<80){
        const next=pendingDecisions(run)[0];
        if(next){
          const w=Engine.byId(run,next.worldId);
          let args;
          if(next.kind==="build"){
            const offer=w.build.pending;
            if(offer.kind==="blessing"){
              expect(offer.options).toHaveLength(3);
              expect(offer.options.every(id=>!owned.includes(id))).toBe(true);
              offers.push([...offer.options]);
              const pick=offer.options[choiceIndex];
              owned.push(pick);
              args=[w.id,pick,false];
            }else args=[w.id,offer.options[0],false];
          }else{
            const pick=Engine.previewMajorEvent(run,w).options.find(o=>o.available);
            expect(pick).toBeTruthy();
            args=[w.id,pick.id];events++;
          }
          expect(Engine.applyCommand(run,{operationId:"natural-"+(++decisions),type:next.kind,args}).ok).toBe(true);
          continue;
        }
        const choice=selectAdventureOpportunity(run);
        expect(choice).toBeTruthy();
        run=fight(run,choice);actions++;
        if(run.lastAction?.battle){battles++;if(run.lastAction.battle.outcome!=="won")losses++;}
        if(actions===12)run=Engine.restore(copy(run));
      }
      const w=run.worlds[0];
      expect(w.flags.blessings||[]).toEqual(owned);
      expect(owned.length).toBeLessThanOrEqual(BLESSING_LIMIT);
      expect(new Set(owned).size).toBe(owned.length);
      combos.push(...activeBlessingCombos(owned).map(c=>c.id));
      assertRestorableSnapshot({run,profile:null},Engine.VERSION);
      if(w.status==="saved"){
        expect(run.worlds.filter(x=>x.status==="running")).toHaveLength(2);
        expect(run.worlds.filter(x=>x.status==="running").every(x=>!x.flags.blessings)).toBe(true);
      }
      rows.push({seed:i,choiceIndex,actions,battles,losses,events,offers:offers.length,owned,combos,status:w.status,resource:w.resource,danger:w.d});
    }
    console.log("3H complete builds "+JSON.stringify(rows));
    expect(rows).toHaveLength(24);
    expect(rows.every(r=>r.offers>=2)).toBe(true);
    expect(new Set(rows.map(r=>r.owned.slice().sort().join(","))).size).toBeGreaterThan(12);
  },120000);
  it("keeps old runs and old trace snapshot shape unchanged",()=>{
    const run=Engine.freshActionRun("3h-legacy",1,true,"",0);
    expect(run.blessingMode).toBeUndefined();
    expect(createSortie("legacy").blessings).toBeUndefined();
    expect(replaySortieProgress("legacy",0,[]).ok).toBe(true);
  });
});
