import { describe, expect, it } from "vitest";
import Engine from "../src/engine.js";
import { BLESSINGS, EXPANDED_BLESSINGS, BLESSING_MODE_V2, drawBlessings, isValidBlessings, activeBlessingCombos, blessingEffects } from "../src/config/blessings.js";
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
  let run=Engine.freshBlessingRunV2(seed,1,true,"",0);
  for(let i=0;i<10&&!run.worlds[0].build.pending;i++){
    const option=selectAdventureOpportunity(run);
    expect(option).not.toBeNull();
    run=fight(run,option);
  }
  expect(run.worlds[0].build.pending.kind).toBe("blessing");
  return run;
}
describe("3J expanded blessing pool",()=>{
  it("preserves v1 draws, excludes owned IDs and weights rare cards",()=>{
    expect(BLESSINGS).toHaveLength(15);
    expect(EXPANDED_BLESSINGS).toHaveLength(21);
    expect(isValidBlessings(["pierce"],"blessings-v1")).toBe(false);
    expect(isValidBlessings(["pierce"],BLESSING_MODE_V2)).toBe(true);
    let seed=123456;
    const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    const counts={};
    for(let i=0;i<10000;i++){
      const ids=drawBlessings([],random,BLESSING_MODE_V2);
      expect(new Set(ids).size).toBe(3);
      for(const id of ids)counts[id]=(counts[id]||0)+1;
    }
    expect(Object.keys(counts)).toHaveLength(21);
    for(const id of ["nova","barrier"]){
      expect(counts[id]).toBeGreaterThan(300);
      expect(counts[id]).toBeLessThan(counts.edge/2);
    }
    expect(drawBlessings(["pierce"],()=>0.99,BLESSING_MODE_V2)).not.toContain("pierce");
    expect(drawBlessings([],()=>0.99).every(id=>BLESSINGS.some(b=>b.id===id))).toBe(true);
    console.log("3J rarity counts "+JSON.stringify(counts));
  });
  it("fires separate shots and pierces different targets without hitting the same enemy twice",()=>{
    const b=createSortie("3j",0,0,"safe",{blessings:["pierce","split"]});
    b.schedule=[];
    b.enemies=[{id:10,kind:"wolf",x:200,y:224,hp:2},{id:11,kind:"wolf",x:240,y:224,hp:2}];
    stepSortie(b);
    expect(b.fired).toBe(2);
    expect(b.shots.every(s=>s.remainingHits===3)).toBe(true);
    b.shots=b.shots.slice(0,1);
    b.nextShotTick=999;
    for(let i=0;i<30;i++)stepSortie(b);
    expect(b.enemies.map(e=>e.hp)).toEqual([1,1]);
    expect(b.shots[0].hitIds).toEqual([10,11]);
    expect(b.shots[0].remainingHits).toBe(1);
    expect(activeBlessingCombos(["pierce","split"]).map(c=>c.id)).toEqual(["twin-pierce"]);
  });
  it("nova targets a cluster and frost extends its real damage radius",()=>{
    for(const combo of [false,true]){
      const b=createSortie("3j",0,0,"safe",{blessings:combo?["nova","frost"]:["nova"]});
      b.schedule=[];b.tick=359;b.nextShotTick=999;
      b.enemies=[{id:10,kind:"shade",x:230,y:224,hp:1},{id:11,kind:"shade",x:230,y:279,hp:1}];
      stepSortie(b);
      expect(b.defeated).toBe(combo?2:1);
      expect(b.blessingPulse.radius).toBe(combo?65:45);
    }
  });
  it("barrier blocks ranged contact once per recharge, not body contact",()=>{
    const b=createSortie("3j",0,0,"safe",{blessings:["barrier"]});
    b.schedule=[];b.nextShotTick=999;
    const shot=()=>({x:b.hero.x,y:b.hero.y,vx:0,vy:0,ttl:2});
    b.hostileShots=[shot()];stepSortie(b);
    expect(b.hurt).toBe(0);expect(b.barrierBlocks).toBe(1);
    b.hostileShots=[shot()];stepSortie(b);
    expect(b.hurt).toBe(1);expect(b.barrierBlocks).toBe(1);
    b.tick=b.barrierNextTick-1;b.hero.invulnerable=0;
    b.enemies=[{id:10,kind:"wolf",x:b.hero.x+10,y:b.hero.y,hp:2}];
    b.hostileShots=[shot()];stepSortie(b);
    expect(b.hurt).toBe(2);expect(b.barrierBlocks).toBe(2);
  });
  it("knockback and actual hurt counterattack respect range and damage semantics",()=>{
    const b=createSortie("3j",0,0,"safe",{blessings:["repulse","reversal"]});
    b.schedule=[];b.tick=239;b.nextShotTick=999;
    b.enemies=[{id:10,kind:"wolf",x:b.hero.x+40,y:b.hero.y,hp:2}];
    stepSortie(b);
    expect(b.enemies[0].x-b.hero.x).toBeGreaterThan(70);
    expect(b.enemies[0].hp).toBe(2);
    b.hostileShots=[{x:b.hero.x,y:b.hero.y,vx:0,vy:0,ttl:2}];
    stepSortie(b);
    expect(b.hurt).toBe(1);
    expect(b.enemies[0].hp).toBe(1);
    expect(b.blessingPulse.radius).toBe(95);
    stepSortie(b);
    expect(b.enemies[0].hp).toBe(1);
    expect(blessingEffects(["reversal"]).reversalRadius).toBe(70);
  });
  it("preserves naturally drawn v2 cards through restore and authoritative settlement",()=>{
    const seen=new Set();
    for(let i=0;i<24;i++){
      const run=firstOffer("3j-offer-"+i),w=run.worlds[0],offer=w.build.pending;
      expect(run.blessingMode).toBe(BLESSING_MODE_V2);
      expect(offer.options).toHaveLength(3);
      offer.options.forEach(id=>seen.add(id));
      const restored=Engine.restore(copy(run));
      expect(restored.worlds[0].build.pending).toEqual(offer);
      const chosen=offer.options.find(id=>!BLESSINGS.some(b=>b.id===id))||offer.options[0];
      expect(Engine.applyCommand(restored,{operationId:"pick",type:"build",args:[w.id,chosen,false]}).ok).toBe(true);
      assertRestorableSnapshot({run:restored,profile:null},Engine.VERSION);
      const next=listActionOpportunities(restored,w.worldNumber).find(o=>o.actionId==="fight");
      expect(next).toBeTruthy();
      const after=fight(restored,next);
      expect(after.worlds[0].flags.blessings).toEqual([chosen]);
      assertRestorableSnapshot({run:after,profile:null},Engine.VERSION);
      if(!BLESSINGS.some(b=>b.id===chosen)){
        const invalid=copy(restored);invalid.blessingMode="blessings-v1";
        expect(()=>assertRestorableSnapshot({run:invalid,profile:null},Engine.VERSION)).toThrow();
      }
    }
    expect([...seen].some(id=>!BLESSINGS.some(b=>b.id===id))).toBe(true);
  },60000);
});
