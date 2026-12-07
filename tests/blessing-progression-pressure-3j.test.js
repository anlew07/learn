import { describe, expect, it, vi } from "vitest";
import Engine from "../src/engine.js";
import { createSortie } from "../src/systems/sortie-sim.js";
import { SORTIE } from "../src/config/sortie-data.js";
import { replaySortieProgress } from "../src/systems/sortie-trace.js";
import { advanceAutoEncounter, getOwnedAutoEncounterSkills } from "../src/systems/auto-encounter.js";
import { selectAdventureOpportunity } from "../src/systems/autonomous-adventure.js";
import { pendingDecisions } from "../src/presentation/decision-attention.js";
import { assertRestorableSnapshot } from "../src/services/persistence.js";

// Test-only injection at the actual creation boundary. The engine, AI, trace,
// collisions, settlement and save validation all use the same variant.
const experiment = vi.hoisted(() => ({ natural: false }));
function pressureSchedule(danger, density) {
  return SORTIE.waves.flatMap(wave => {
    const count = Math.round((wave.count + (wave.start === 50 ?
      (danger >= 75 ? 6 : danger >= 40 ? 3 : 0) : 0)) * density);
    return Array.from({ length: count }, (_, i) => ({
      tick: Math.round((wave.start + (i + 1) * wave.duration / (count + 1)) * SORTIE.ticksPerSecond),
      kind: wave.kinds[i % wave.kinds.length],
    }));
  });
}
vi.mock("../src/systems/sortie-sim.js", async importOriginal => {
  const original = await importOriginal();
  return {
    ...original,
    createSortie(...args) {
      const battle = original.createSortie(...args);
      const owned = args[4]?.blessings?.length ?? 0;
      const density = experiment.natural ? (owned >= 2 ? 2.5 : owned === 1 ? 2 : 1) : 1;
      if (args[4]?.blessings !== undefined && density !== 1) {
        battle.schedule = pressureSchedule(battle.danger, density);
      }
      return battle;
    },
  };
});

function finish(battle, actions, owned = []) {
  for (let i = 0; i < 5000 && battle.outcome === "running"; i++) {
    advanceAutoEncounter(battle, actions, 50, owned);
  }
  if (battle.outcome === "running") throw Error("Battle exceeded tick budget");
  return battle;
}
describe("3J progression pressure experiment",()=>{
  it("reproduces the 400-battle paired content matrix at a fixed pressure",()=>{
    const builds={none:[],pierce:["pierce"],split:["split"],nova:["nova"],barrier:["barrier"],repulse:["repulse"],reversal:["reversal"],twin:["pierce","split"],ice:["nova","frost"],counter:["repulse","reversal"]};
    const rows=[];
    for(const [build,blessings] of Object.entries(builds)){
      let wins=0,hurt=0,hp=0,defeated=0,shards=0,blocks=0;
      for(let i=0;i<40;i++){
        const battle=createSortie("3j-content-"+i,45,0,"safe",{combatLevel:3,blessings});
        battle.schedule=pressureSchedule(45,2.5);
        finish(battle,[]);
        wins+=Number(battle.outcome==="won");hurt+=battle.hurt;hp+=battle.hero.hp;
        defeated+=battle.defeated;shards+=battle.collectedShards;blocks+=battle.barrierBlocks??0;
        expect(battle.collectedShards+battle.drops.length).toBe(Math.floor(battle.defeated/SORTIE.rewards.defeatedPerShard));
      }
      rows.push({build,wins,hurt:hurt/40,hp:hp/40,defeated:defeated/40,shards:shards/40,blocks:blocks/40});
    }
    console.log("3J content matrix "+JSON.stringify(rows));
    expect(rows).toHaveLength(10);
    expect(rows.find(r=>r.build==="barrier").blocks).toBeGreaterThan(0);
    expect(rows.find(r=>r.build==="split").defeated).toBeGreaterThan(rows[0].defeated);
  },120000);

  it("compares full natural first-world rescue under the same 12 seeds and two card positions", () => {
    const rows = [];
    try {
      for (const candidate of [false, true]) {
        experiment.natural = candidate;
        for (let i = 0; i < 12; i++) for (const choiceIndex of [0, 1]) {
          let run = Engine.freshBlessingRunV2("3j-" + i, 1, true, "", 0);
          let actions = 0, battles = 0, pressured = 0, losses = 0, decisions = 0;
          let totalHurt = 0, minHp = 100, maxBattleDanger = 0;
          while (run.active && run.worlds[0].status === "running" && actions < 80) {
            const next = pendingDecisions(run)[0];
            if (next) {
              const w = Engine.byId(run, next.worldId);
              const args = next.kind === "build" ?
                [w.id, w.build.pending.options[w.build.pending.kind === "blessing" ? choiceIndex : 0], false] :
                [w.id, Engine.previewMajorEvent(run, w).options.find(o => o.available).id];
              expect(Engine.applyCommand(run, { operationId: "3j-decision-" + (++decisions), type: next.kind, args }).ok).toBe(true);
              continue;
            }
            const selection = selectAdventureOpportunity(run);
            expect(selection).toBeTruthy();
            const started = Engine.executeOpportunity(run, selection);
            expect(started.ok).toBe(true);
            run = started.run;
            if (started.pending) {
              const p = run.pendingEncounter;
              const restore = () => replaySortieProgress(p.seed, p.danger, p.actions, p.forgeLevel, p.missionId, "auto", p.combatLevel, p.skillLevels, p.blessings);
              const restored = restore();
              expect(restored.ok).toBe(true);
              const battle = finish(restored.battle, p.actions, getOwnedAutoEncounterSkills(Engine.byId(run, "lingzai").build));
              expect(restore().battle).toEqual(battle);
              battles++;
              if (candidate && p.blessings?.length) pressured++;
              maxBattleDanger = Math.max(maxBattleDanger, p.danger);
              totalHurt += battle.hurt;
              minHp = Math.min(minHp, battle.hero.hp);
              if (battle.outcome !== "won") losses++;
              const settled = Engine.settleEncounter(run, { sortieId: p.id });
              expect(settled.ok).toBe(true);
              run = settled.run;
            }
            actions++;
            if (actions === 12) run = Engine.restore(JSON.parse(JSON.stringify(run)));
          }
          assertRestorableSnapshot({ run, profile: null }, Engine.VERSION);
          const w = run.worlds[0];
          rows.push({ candidate, seed: i, choiceIndex, actions, battles, pressured, losses, totalHurt, minHp, maxBattleDanger, status: w.status, danger: w.d, resource: w.resource, owned: w.flags.blessings || [] });
        }
      }
    } finally {
      experiment.natural = false;
    }
    console.log("3J natural progression pressure " + JSON.stringify(rows));
    expect(rows).toHaveLength(48);
    expect(rows.filter(r => r.candidate).some(r=>r.pressured>0)).toBe(true);
    // Do not force a positive conclusion: zero exposure, excessive losses or
    // economy inflation are negative results to report, not reasons to hide data.
    expect(rows.every(r => r.battles > 0)).toBe(true);
  }, 180000);
});
