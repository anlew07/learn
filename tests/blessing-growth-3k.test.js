import { describe, expect, it } from "vitest";
import Engine from "../src/engine.js";
import { BLESSING_MODE_V2, BLESSING_MODE_V3, blessingLimit, blessingPool, drawBlessings, nextBlessingCombos, activeBlessingCombos, isValidBlessings } from "../src/config/blessings.js";
import { replaySortieProgress } from "../src/systems/sortie-trace.js";
import { advanceAutoEncounter, getOwnedAutoEncounterSkills } from "../src/systems/auto-encounter.js";
import { selectAdventureOpportunity } from "../src/systems/autonomous-adventure.js";
import { pendingDecisions } from "../src/presentation/decision-attention.js";
import { assertRestorableSnapshot } from "../src/services/persistence.js";

const copy = value => JSON.parse(JSON.stringify(value));
const rng = seed => () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
};
function pickCard(owned, options, policy) {
  return (policy === "combo" && options.find(id => nextBlessingCombos(owned, id).length)) || options[0];
}

describe("3K blessing growth", () => {
  it("keeps the v2 limit and guides at most one reserved slot without duplicate cards", () => {
    expect(blessingLimit(BLESSING_MODE_V2)).toBe(4);
    expect(blessingLimit(BLESSING_MODE_V3)).toBe(6);
    const six = ["pierce", "split", "ward", "renewal", "edge", "tempo"];
    expect(isValidBlessings(six, BLESSING_MODE_V2)).toBe(false);
    expect(isValidBlessings(six, BLESSING_MODE_V3)).toBe(true);
    expect(isValidBlessings([...six, "orbit"])).toBe(false);
    expect(drawBlessings(six, rng(1), BLESSING_MODE_V3)).toEqual([]);
    expect(drawBlessings(six.slice(0, 4), rng(1), BLESSING_MODE_V2)).toEqual([]);
    for (const card of blessingPool(BLESSING_MODE_V3)) {
      const owned = [card.id];
      const partners = blessingPool(BLESSING_MODE_V3).filter(b => nextBlessingCombos(owned, b.id).length);
      for (let i = 0; i < 40; i++) {
        const offer = drawBlessings(owned, rng(i + 1), BLESSING_MODE_V3);
        expect(new Set(offer).size).toBe(3);
        expect(offer).not.toContain(card.id);
        if (partners.length) expect(offer.some(id => partners.some(b => b.id === id))).toBe(true);
      }
    }
  });
  it("reproduces 40000 complete draft sequences with two choice policies", () => {
    const rows = [];
    for (const mode of [BLESSING_MODE_V2, BLESSING_MODE_V3]) {
      for (const policy of ["first", "combo"]) {
        const random = rng(123456);
        let combined = 0, total = 0, first = 0, rare = 0;
        for (let i = 0; i < 10000; i++) {
          const owned = [];
          let firstAt = 0;
          for (let j = 0; j < blessingLimit(mode); j++) {
            const offer = drawBlessings(owned, random, mode);
            owned.push(pickCard(owned, offer, policy));
            if (!firstAt && activeBlessingCombos(owned).length) firstAt = j + 1;
          }
          const count = activeBlessingCombos(owned).length;
          combined += Number(count > 0); total += count; first += firstAt;
          rare += owned.filter(id => id === "nova" || id === "barrier").length;
        }
        rows.push({ mode, policy, combined, total, first, rare });
      }
    }
    console.log("3K draft matrix " + JSON.stringify(rows));
    expect(rows.map(r => r.combined)).toEqual([1675, 4273, 8282, 9868]);
  });
  it("compares 48 real first-world rescues and measures when combinations actually enter battle", () => {
    const rows = [];
    for (const mode of [BLESSING_MODE_V2, BLESSING_MODE_V3]) {
      for (const policy of ["first", "combo"]) {
        for (let i = 0; i < 12; i++) {
          const fresh = mode === BLESSING_MODE_V3 ? Engine.freshBlessingRunV3 : Engine.freshBlessingRunV2;
          let run = fresh("3j-" + i, 1, true, "", 0);
          let actions = 0, battles = 0, wins = 0, decisions = 0, comboBattles = 0, fullBuildBattles = 0, hurt = 0;
          const picks = [];
          while (run.active && run.worlds[0].status === "running" && actions < 80) {
            const next = pendingDecisions(run)[0];
            if (next) {
              const w = Engine.byId(run, next.worldId);
              let args;
              if (next.kind === "build") {
                const offer = w.build.pending;
                if (offer.kind === "blessing") {
                  const owned = w.flags.blessings || [];
                  expect(offer.options).toHaveLength(3);
                  expect(offer.options.every(id => !owned.includes(id))).toBe(true);
                  const chosen = pickCard(owned, offer.options, policy);
                  picks.push({ action: actions, wins, reason: offer.reason, id: chosen });
                  assertRestorableSnapshot({ run, profile: null }, Engine.VERSION);
                  const restored = Engine.restore(copy(run));
                  expect(restored.worlds[0].build.pending).toEqual(offer);
                  run = restored;
                  args = [w.id, chosen, false];
                } else args = [w.id, offer.options[0], false];
              } else args = [w.id, Engine.previewMajorEvent(run, w).options.find(o => o.available).id];
              const command = { operationId: "3k-" + (++decisions), type: next.kind, args };
              expect(Engine.applyCommand(run, command).ok).toBe(true);
              const saved = copy(run);
              expect(Engine.applyCommand(run, command).replayed).toBe(true);
              expect(run).toEqual(saved);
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
              expect(p.blessings).toEqual(run.worlds[0].flags.blessings || []);
              assertRestorableSnapshot({ run, profile: null }, Engine.VERSION);
              const replay = restore();
              expect(replay.ok).toBe(true);
              const battle = replay.battle;
              const skills = getOwnedAutoEncounterSkills(Engine.byId(run, "lingzai").build);
              for (let tick = 0; tick < 5000 && battle.outcome === "running"; tick++) advanceAutoEncounter(battle, p.actions, 50, skills);
              expect(battle.outcome).not.toBe("running");
              expect(restore().battle).toEqual(battle);
              battles++; wins += Number(battle.outcome === "won"); hurt += battle.hurt;
              comboBattles += Number(activeBlessingCombos(p.blessings).length > 0);
              fullBuildBattles += Number(p.blessings.length === blessingLimit(mode));
              const settled = Engine.settleEncounter(run, { sortieId: p.id });
              expect(settled.ok).toBe(true);
              run = settled.run;
              if (mode === BLESSING_MODE_V3) expect(run.worlds[0].flags.blessingWins || 0).toBe(wins);
            }
            actions++;
          }
          assertRestorableSnapshot({ run, profile: null }, Engine.VERSION);
          const w = run.worlds[0], owned = w.flags.blessings || [];
          expect(owned).toEqual(picks.map(p => p.id));
          expect(isValidBlessings(owned, mode)).toBe(true);
          if (mode === BLESSING_MODE_V3) {
            const invalid = copy(run); invalid.worlds[0].flags.blessingWins = -1;
            expect(() => assertRestorableSnapshot({ run: invalid, profile: null }, Engine.VERSION)).toThrow();
            if (owned.length > 4) {
              const old = copy(run); old.blessingMode = BLESSING_MODE_V2;
              delete old.worlds[0].flags.blessingWins;
              expect(() => assertRestorableSnapshot({ run: old, profile: null }, Engine.VERSION)).toThrow();
            }
          }
          if (w.status === "saved") expect(run.worlds.filter(x => x.status === "running").every(x => !x.flags.blessings && !x.flags.blessingWins)).toBe(true);
          rows.push({ mode, policy, seed: i, actions, battles, wins, hurt, picks, combos: activeBlessingCombos(owned).map(c => c.id), comboBattles, fullBuildBattles, status: w.status, resource: w.resource, danger: w.d });
        }
      }
    }
    console.log("3K natural growth " + JSON.stringify(rows));
    expect(rows).toHaveLength(48);
    expect(rows.every(r => r.battles > 0)).toBe(true);
    expect(rows.some(r => r.mode === BLESSING_MODE_V3 && r.picks.length > 4)).toBe(true);
  }, 180000);
});
