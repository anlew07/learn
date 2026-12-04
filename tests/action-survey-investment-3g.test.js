import { describe, expect, it } from "vitest";
import Engine from "../src/engine.js";
import { pendingDecisions } from "../src/presentation/decision-attention.js";
import { advanceAutoEncounter, getOwnedAutoEncounterSkills } from "../src/systems/auto-encounter.js";
import { replaySortieProgress } from "../src/systems/sortie-trace.js";
import { selectAdventureOpportunity } from "../src/systems/autonomous-adventure.js";
import { listActionOpportunities } from "../src/systems/action-opportunities.js";
import { previewSurveyInvestment, SURVEY_COST, SURVEY_PROGRESS } from "../src/systems/survey-investment.js";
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

function rescue(run) {
  let actions=0,battles=0,ticks=0,decisions=0;
  const number=run.worlds[0].worldNumber;
  while(run.active&&run.worlds[0].status==="running"&&actions<80){
    const next=pendingDecisions(run)[0];
    if(next){
      const world=Engine.byId(run,next.worldId);
      const args=next.kind==="build"?[world.id,world.build.pending.options[0],false]:
        [world.id,Engine.previewMajorEvent(run,world).options.find(o=>o.available).id];
      expect(command(run,next.kind,args,"rescue-"+(++decisions)).ok).toBe(true);
      continue;
    }
    const option=selectAdventureOpportunity(run);
    expect(option).not.toBeNull();
    const result=execute(run,option);
    run=result.run;actions++;
    if(result.battle){battles++;ticks+=result.battle.survivedSeconds;}
  }
  const first=run.worlds.find(w=>w.worldNumber===number);
  assertRestorableSnapshot({run,profile:null},Engine.VERSION);
  return {run,actions,battles,ticks,decisions,status:first.status,resource:first.resource,danger:first.d};
}

describe("3G exploration investment",()=>{
  it("spends actual earned resources once and improves real exploration without advancing on purchase",()=>{
    const run=naturalBuild("3d-natural-0","thunder");
    const number=run.worlds[0].worldNumber;
    const before=clone(run);
    const args=[number];
    expect(previewSurveyInvestment(run,number).available).toBe(true);
    expect(run).toEqual(before);
    const low=clone(run);low.worlds[0].resource=15.99;
    expect(previewSurveyInvestment(low,number).available).toBe(false);
    expect(previewSurveyInvestment(run,number+99).available).toBe(false);
    const legacy=clone(run);delete legacy.actionMode;
    expect(command(legacy,"investSurvey",args,"legacy").ok).toBe(false);
    const pending=clone(run);pending.worlds[0].pendingEvent={state:"active"};
    expect(previewSurveyInvestment(pending,number).available).toBe(false);
    const fight=listActionOpportunities(run,number).find(o=>o.actionId==="fight");
    const encounter=Engine.executeOpportunity(run,fight);
    expect(encounter.ok).toBe(true);
    expect(command(encounter.run,"investSurvey",args,"fight-locked").ok).toBe(false);
    expect(command(run,"investSurvey",args,"buy").ok).toBe(true);
    expect(run.day).toBe(before.day);
    expect(run.worlds[0].resource).toBeCloseTo(before.worlds[0].resource-SURVEY_COST);
    expect(run.worlds[0].build).toEqual(before.worlds[0].build);
    const snapshot=clone(run);
    expect(command(run,"investSurvey",args,"buy").replayed).toBe(true);
    expect(run).toEqual(snapshot);
    expect(command(run,"investSurvey",args,"buy-again").ok).toBe(false);
    expect(run.worlds[0].resource).toBe(snapshot.worlds[0].resource);
    assertRestorableSnapshot({run,profile:null},Engine.VERSION);
    const restored=Engine.restore(clone(run));
    expect(restored.worlds[0].flags.surveyInvestment).toBe(true);
    const explore=r=>listActionOpportunities(r,number).find(o=>o.actionId==="explore");
    const a=execute(before,explore(before)).run,b=execute(restored,explore(restored)).run;
    expect(b.worlds[0].p-a.worlds[0].p).toBeCloseTo(SURVEY_PROGRESS);
  });
  it("compares entire first rescue and new-world reset across eight naturally earned paired checkpoints",()=>{
    const rows=[];
    for(let i=0;i<8;i++){
      const seed="3d-natural-"+i;
      const run=naturalBuild(seed,"thunder");
      const base=clone(run),candidate=clone(run);
      const number=run.worlds[0].worldNumber;
      expect(command(candidate,"investSurvey",[number],"invest").ok).toBe(true);
      const a=rescue(base),b=rescue(candidate);
      for(const result of [a,b]){
        if(result.status==="saved"){
          const fresh=result.run.worlds.filter(w=>w.status==="running");
          expect(fresh.length).toBe(2);
          expect(fresh.every(w=>!w.flags.surveyInvestment)).toBe(true);
          expect(result.run.worldsSavedCount).toBe(1);
        }
      }
      rows.push({seed,startDay:run.day,startResource:run.worlds[0].resource,
        base:a.status,candidate:b.status,baseActions:a.actions,candidateActions:b.actions,
        savedActions:a.actions-b.actions,battleDelta:b.battles-a.battles,
        resourceDelta:b.resource-a.resource,dangerDelta:b.danger-a.danger,
        baseDecisions:a.decisions,candidateDecisions:b.decisions});
    }
    console.log("3G survey paired "+JSON.stringify(rows));
    expect(rows).toHaveLength(8);
    expect(rows.every(r=>Object.values(r).every(v=>typeof v!=="number"||Number.isFinite(v)))).toBe(true);
  },120000);
});
