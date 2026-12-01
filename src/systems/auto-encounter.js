import { SORTIE } from "../config/sortie-data.js";
import { getAutonomousEncounterDecision } from "./encounter-controller.js";
import { stepSortie, chooseSortieSkill } from "./sortie-sim.js";

export const AUTO_ENCOUNTER_SPEED = 4;

/** Advance the same authoritative simulation one decision per tick. */
export function advanceAutoEncounter(battle, actions, elapsedMs) {
  if (battle.outcome !== "running" || !Number.isFinite(elapsedMs) || elapsedMs < 0) return battle;
  const tickMs = 1000 / SORTIE.ticksPerSecond;
  battle.remainderMs += Math.min(elapsedMs, 50) * AUTO_ENCOUNTER_SPEED;
  const ticks = Math.floor((battle.remainderMs + 1e-7) / tickMs);
  battle.remainderMs -= ticks * tickMs;
  for (let index = 0; index < ticks && battle.outcome === "running"; index++) {
    const decision = getAutonomousEncounterDecision(battle);
    if (decision.skillId) {
      const result = chooseSortieSkill(battle, decision.skillId);
      if (!result.ok) throw new Error(result.error);
      actions.push(["skill", decision.skillId]);
    }
    const input = decision.skillId ? getAutonomousEncounterDecision(battle).input : decision.input;
    stepSortie(battle, input);
    actions.push(["tick", input.x, input.y]);
  }
  if (battle.outcome !== "running") battle.remainderMs = 0;
  return battle;
}

export function isAutoEncounter(run) {
  return run?.autoAdvance === true && run.pendingEncounter?.controller === "ai";
}
