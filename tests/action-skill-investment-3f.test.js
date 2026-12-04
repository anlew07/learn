import { describe, expect, it } from "vitest";
import Engine from "../src/engine.js";
import { pendingDecisions } from "../src/presentation/decision-attention.js";
import { advanceAutoEncounter, getOwnedAutoEncounterSkills } from "../src/systems/auto-encounter.js";
import { replaySortieProgress } from "../src/systems/sortie-trace.js";
import { selectAdventureOpportunity } from "../src/systems/autonomous-adventure.js";
import { listActionOpportunities } from "../src/systems/action-opportunities.js";
import { previewSkillInvestment, SKILL_INVESTMENT_COST } from "../src/systems/skill-investment.js";
import { assertRestorableSnapshot } from "../src/services/persistence.js";

const clone = x => JSON.parse(JSON.stringify(x));
const command = (run, type, args, operationId) => Engine.applyCommand(run,{type,args,operationId});
function execute(run, option) {
  const started = Engine.executeOpportunity(run,option);
  expect(started.ok).toBe(true);
  if (!started.pending) return { run: started.run, battle:null };
  const next = started.run;
  const p = next.pendingEncounter;
  const replay = replaySortieProgress(p.seed,p.danger,p.actions,p.forgeLevel,p.missionId,"auto",p.combatLevel,p.skillLevels);
  expect(replay.ok).toBe(true);
  const battle = replay.battle;
  const skills = getOwnedAutoEncounterSkills(Engine.byId(next,"lingzai").build);
  for (let i=0;i<5000&&battle.outcome==="running";i++) advanceAutoEncounter(battle,p.actions,50,skills);
  expect(battle.outcome).not.toBe("running");
  const settled = Engine.settleEncounter(next,{sortieId:p.id});
  expect(settled.ok).toBe(true);
  return { run: settled.run, battle:settled.receipt.battle };
}
function naturalBuild(seed, skill) {
  let run = Engine.freshActionRun(seed,1,true,"",0);
  for (let i=0;i<24;i++) {
    const decision = pendingDecisions(run)[0];
    if (decision) {
      const world = Engine.byId(run,decision.worldId);
      if(decision.kind==="build"){
        expect(world.build.pending.options).toContain(skill);
        expect(command(run,"build",[world.id,skill,false],"first-build").ok).toBe(true);
        for(let j=0;j<24&&pendingDecisions(run).length;j++){
          const next=pendingDecisions(run)[0], target=Engine.byId(run,next.worldId);
          const args=next.kind==="build"?[target.id,target.build.pending.options[0],false]:
            [target.id,Engine.previewMajorEvent(run,target).options.find(o=>o.available).id];
          expect(command(run,next.kind,args,"post-build-"+j).ok).toBe(true);
        }
        expect(pendingDecisions(run)).toHaveLength(0);
        return run;
      }
      const pick=Engine.previewMajorEvent(run,world).options.find(o=>o.available);
      expect(command(run,"event",[world.id,pick.id],"event-"+i).ok).toBe(true);
      continue;
    }
    const option=selectAdventureOpportunity(run);
    expect(option).not.toBeNull();
    run=execute(run,option).run;
  }
  throw Error("No natural build");
}

describe("3F existing skill investment",()=>{
  it("protects reserve, identity, pending choices, legacy games and duplicate purchases",()=>{
    const run=naturalBuild("3d-natural-0","thunder");
    const world=Engine.byId(run,"lingzai");
    const number=world.worldNumber;
    const before=clone(run);
    const args=[number,"thunder"];
    expect(previewSkillInvestment(run,...args).available).toBe(true);
    expect(run).toEqual(before);
    expect(previewSkillInvestment(run,number+100,"thunder").available).toBe(false);
    expect(previewSkillInvestment(run,number,"sword").available).toBe(false);
    expect(previewSkillInvestment(run,number,"rune").available).toBe(false);
    const low=clone(run);
    Engine.byId(low,"lingzai").resource=10+SKILL_INVESTMENT_COST-0.01;
    expect(previewSkillInvestment(low,...args).available).toBe(false);
    const pending=clone(run);
    Engine.byId(pending,"lingzai").pendingEvent={state:"active"};
    expect(previewSkillInvestment(pending,...args).available).toBe(false);
    const legacy=clone(run);delete legacy.actionMode;
    expect(command(legacy,"investSkill",args,"legacy").ok).toBe(false);
    expect(command(run,"investSkill",args,"purchase").ok).toBe(true);
    expect(world.resource).toBeCloseTo(before.worlds[0].resource-SKILL_INVESTMENT_COST,5);
    expect(world.build.attack.find(p=>p.id==="thunder").lv).toBe(2);
    expect(world.build.count).toBe(before.worlds[0].build.count);
    expect(run.day).toBe(before.day);
    const saved=clone(run);
    expect(command(run,"investSkill",args,"purchase").replayed).toBe(true);
    expect(run).toEqual(saved);
    expect(command(run,"investSkill",args,"purchase-again").ok).toBe(false);
    expect(world.resource).toBe(saved.worlds[0].resource);
    assertRestorableSnapshot({run,profile:null},Engine.VERSION);
    expect(Engine.byId(Engine.restore(clone(run)),"lingzai").build.attack).toEqual(world.build.attack);
  });
  it("measures actual next-battle and world-settlement changes from natural earnings",()=>{
    const rows=[];
    for(const skill of ["thunder","rune"])for(let i=0;i<8;i++){
      const seed="3d-natural-"+i;
      const run=naturalBuild(seed,skill);
      const w=Engine.byId(run,"lingzai");
      const baseline=clone(run), upgraded=clone(run);
      const preview=previewSkillInvestment(upgraded,w.worldNumber,skill);
      expect(preview.available).toBe(true);
      expect(command(upgraded,"investSkill",[w.worldNumber,skill],"invest").ok).toBe(true);
      const fight=r=>listActionOpportunities(r,w.worldNumber).find(o=>o.actionId==="fight");
      const pending=Engine.executeOpportunity(upgraded,fight(upgraded));
      expect(pending.ok).toBe(true);
      expect(pending.run.pendingEncounter.skillLevels[skill]).toBe(2);
      expect(command(pending.run,"investSkill",[w.worldNumber,skill],"during-battle").ok).toBe(false);
      const a=execute(baseline,fight(baseline)),b=execute(upgraded,fight(upgraded));
      const ba=a.battle,bb=b.battle;
      expect(ba).not.toBeNull();expect(bb).not.toBeNull();
      const afterA=a.run.lastAction.worlds.find(x=>x.worldNumber===w.worldNumber);
      const afterB=b.run.lastAction.worlds.find(x=>x.worldNumber===w.worldNumber);
      rows.push({skill,seed,day:run.day,resource:w.resource,
        before:ba.outcome,after:bb.outcome,
        hitDelta:bb.thunderHits-ba.thunderHits,blockDelta:bb.shieldBlocks-ba.shieldBlocks,
        hpDelta:bb.hpRemaining-ba.hpRemaining,defeatedDelta:bb.defeated-ba.defeated,
        resourceDelta:afterB.resourceDelta-afterA.resourceDelta,
        progressDelta:afterB.pDelta-afterA.pDelta,dangerDelta:afterB.dDelta-afterA.dDelta});
      assertRestorableSnapshot({run:b.run,profile:null},Engine.VERSION);
    }
    console.log("3F natural investment paired "+JSON.stringify(rows));
    expect(rows).toHaveLength(16);
    expect(rows.every(r=>Object.values(r).every(v=>typeof v!=="number"||Number.isFinite(v)))).toBe(true);
  },120000);
});
