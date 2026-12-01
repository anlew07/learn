import { describe, expect, it } from "vitest";
import { createSortie, chooseSortieSkill, stepSortie, DURATION_TICKS } from "../src/systems/sortie-sim.js";
import { getAutonomousEncounterDecision } from "../src/systems/encounter-controller.js";
import { advanceAutoEncounter, isAutoEncounter } from "../src/systems/auto-encounter.js";
import { replaySortieTrace } from "../src/systems/sortie-trace.js";

function reference(seed, danger) {
  const battle = createSortie(seed, danger);
  const actions = [];
  for (let guard = 0; guard < DURATION_TICKS + 2 && battle.outcome === "running"; guard++) {
    const decision = getAutonomousEncounterDecision(battle);
    if (decision.skillId) {
      expect(chooseSortieSkill(battle, decision.skillId).ok).toBe(true);
      actions.push(["skill", decision.skillId]);
    } else {
      stepSortie(battle, decision.input);
      actions.push(["tick", decision.input.x, decision.input.y]);
    }
  }
  return { battle, actions };
}

describe("2AI visible automatic encounter", () => {
  for (const danger of [0, 45, 80]) {
    it("preserves authoritative AI decisions at danger " + danger, () => {
      const seed = "2ai-parity-" + danger;
      const expected = reference(seed, danger);
      const battle = createSortie(seed, danger);
      const actions = [];
      for (let frame = 0; frame < 5000 && battle.outcome === "running"; frame++) {
        advanceAutoEncounter(battle, actions, [8, 16, 33, 50][frame % 4]);
      }
      expect(battle.outcome).not.toBe("running");
      expect(actions).toEqual(expected.actions);
      expect(battle).toEqual(expected.battle);
      expect(replaySortieTrace(seed, danger, actions, 0, "safe").ok).toBe(true);
    });
  }

  it("does not advance at zero elapsed time and caps long frames", () => {
    const battle = createSortie("2ai-clock", 0);
    const actions = [];
    advanceAutoEncounter(battle, actions, 0);
    expect(battle.tick).toBe(0);
    expect(actions).toEqual([]);
    advanceAutoEncounter(battle, actions, 10000);
    expect(battle.tick).toBe(12);
    expect(actions).toHaveLength(12);
  });

  it("only treats explicit automatic AI sessions as the new foundation", () => {
    expect(isAutoEncounter({ autoAdvance: true, pendingEncounter: { controller: "ai" } })).toBe(true);
    expect(isAutoEncounter({ pendingEncounter: { controller: "ai" } })).toBe(false);
    expect(isAutoEncounter({ autoAdvance: true, pendingEncounter: { controller: "player" } })).toBe(false);
  });
});
