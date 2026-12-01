import { previewResourceAid } from "../systems/aid-contract.js";

/** Current aid options for a settled formal encounter; never authorize payment. */
export function getEncounterAidView(run) {
  const receipt = run?.lastEncounter;
  if (!run?.active || run.pendingEncounter || !receipt ||
      receipt.nextDay !== run.day || receipt.day + 1 !== run.day) return null;

  const sourceReceipt = receipt.worlds?.find((world) => world.id === "lingzai" && world.actionId === "fight");
  const source = run.worlds.find((world) =>
    world.id === "lingzai" && world.status === "running");
  // An ended source must not be confused with a newly arrived same-type world.
  if (!source || sourceReceipt?.status !== "running" ||
      (source.bornDay || 1) > receipt.day) return null;

  const targets = run.worlds.filter((world) =>
    world.status === "running" && world.id !== source.id);
  return {
    sourceId: source.id,
    resource: source.resource,
    targets: targets.map((target) => {
      const modes = ["p", "d"].map((mode) => previewResourceAid(run, source.id, target.id, mode));
      const available = modes.filter((mode) => mode.available);
      const cost = modes[0];
      const blocked = modes.find((mode) => mode.actualDelta > 0) || cost;
      return {
        id: target.id,
        name: target.name,
        available,
        reason: available.length ? "" : blocked.reason,
        resourceCost: cost.resourceCost,
        apCost: cost.apCost,
        soulCost: cost.soulCost,
        sourceAfter: cost.sourceAfter,
        jeopardizesSourceFinale: cost.jeopardizesSourceFinale,
      };
    }),
  };
}
