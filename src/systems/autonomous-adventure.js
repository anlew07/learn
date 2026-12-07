import { WORLDS } from "../config/game-data.js";
import { ACTION_MODE, listActionOpportunities } from "./action-opportunities.js";

// A finite, foreground-only permission to attempt actions. Never persisted.
export const ADVENTURE_LIMIT = 12;
export const ADVENTURE_STEP_MS = 900;
const riskBand = danger => danger >= 90 ? 2 : danger >= 75 ? 1 : 0;

export function createAdventure(run) {
  if (run?.actionMode !== ACTION_MODE || !run.active || run.pendingEncounter ||
      !selectAdventureOpportunity(run)) return null;
  return {
    runId: run.id,
    remaining: ADVENTURE_LIMIT,
    saved: run.worldsSavedCount,
    failed: run.worldsFailedThisRun,
    risk: Object.fromEntries(run.worlds.filter(w => w.status === "running")
      .map(w => [w.worldNumber, riskBand(w.d)])),
  };
}

// Choose a useful legal action from the same authoritative opportunities.
// This is one autonomous policy, not a choice of classes or player strategies.
export function selectAdventureOpportunity(run) {
  if (run?.actionMode !== ACTION_MODE || !run.active) return null;
  const worlds = run.worlds.filter(w => w.status === "running")
    .sort((a,b) => b.d-a.d || a.worldNumber-b.worldNumber);
  for (const world of worlds) {
    const options = listActionOpportunities(run, world.worldNumber);
    if (!options.length) continue;
    const goal = WORLDS[world.id];
    const preferred = world.resource < goal.finalCost ? "gather" :
      world.level < 3 || (world.d >= 65 && world.threat && !world.flags.bossDefeated) ? "fight" :
      world.p < 100 ? "explore" : "fight";
    return options.find(o => o.actionId === preferred) ?? options[0];
  }
  return null;
}

export function consumeAdventureAction(adventure) {
  return adventure ? { ...adventure, remaining: Math.max(0, adventure.remaining-1) } : null;
}

export function adventureStopReason(adventure, run, outcome) {
  if (!adventure) return null;
  if (!run?.active || run.id !== adventure.runId) return "ended";
  if (outcome && outcome !== "won") return "battle";
  if (run.worldsSavedCount !== adventure.saved || run.worldsFailedThisRun !== adventure.failed)
    return "world";
  if (run.worlds.some(w => w.status === "running" &&
      riskBand(w.d) > (adventure.risk[w.worldNumber] ?? 0))) return "risk";
  if (adventure.remaining <= 0) return "limit";
  return null;
}
