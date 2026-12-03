// Read-only opportunity projection. No clock, random stream or state mutation.
export const ACTION_MODE = "opportunity-v1";
const ACTIONS = Object.freeze(["gather", "explore", "fight"]);
function hash(value) {
  let n = 2166136261;
  for (const ch of value) {
    n = Math.imul(n ^ ch.charCodeAt(0), 16777619);
  }
  return n >>> 0;
}

export function listActionOpportunities(run, worldNumber) {
  if (!run?.active || !Number.isInteger(run.day) || run.day < 1 ||
      typeof run.id !== "string" || typeof run.seed !== "string" ||
      !Array.isArray(run.worlds) || !Number.isInteger(worldNumber) ||
      run.pendingEncounter || run.pendingAction) return [];
  if (run.worlds.some(w => w.status === "running" &&
      (w.pendingEvent?.state === "active" || w.build?.pending))) return [];
  const world = run.worlds.find(w => w.worldNumber === worldNumber);
  if (!world || world.status !== "running" || world.bornDay > run.day ||
      world.retreat) return [];
  // Instance identity, not world type, prevents archived-world selection.
  const context = JSON.stringify([run.id, run.seed, run.day, worldNumber,
    world.id, world.level, world.resource, world.p, world.d]);
  const order = hash(context) % ACTIONS.length;
  return ACTIONS.map((_, index) => {
    const actionId = ACTIONS[(index + order) % ACTIONS.length];
    return {
      id: JSON.stringify([context, actionId]),
      worldNumber, worldId: world.id, day: run.day, actionId,
      execution: actionId === "fight" && world.id === "lingzai" ? "encounter" : "ordinary",
    };
  }).filter(option => !(option.execution === "encounter" && world.tacticalAssist));
}

// Reconstruct the intent from authoritative state; never trust client rewards.
export function validateActionOpportunity(run, selection) {
  if (!selection || typeof selection.id !== "string") {
    return { ok: false, error: "invalid-selection" };
  }
  const intent = listActionOpportunities(run, selection.worldNumber)
    .find(option => option.id === selection.id);
  return intent ? { ok: true, intent } : { ok: false, error: "stale-or-unavailable" };
}

export function getPendingActionIntent(run) {
  const pending = run?.pendingEncounter;
  if (run?.actionMode !== ACTION_MODE || !pending ||
      pending.controller !== "ai" || pending.missionId !== "safe") return null;
  const result = validateActionOpportunity({ ...run, pendingEncounter: null }, pending.actionIntent);
  if (!result.ok || result.intent.execution !== "encounter" ||
      result.intent.worldId !== pending.worldId || result.intent.day !== pending.day) return null;
  return result.intent;
}
