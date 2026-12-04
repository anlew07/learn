import { WORLDS } from "../config/game-data.js";
import { ACTION_MODE } from "./action-opportunities.js";
import { SORTIE } from "../config/sortie-data.js";

// Candidate price. Upgrade existing real-time skills, not a second build system.
export const SKILL_INVESTMENT_COST = 6;

export function previewSkillInvestment(run, worldNumber, skillId) {
  const unavailable = reason => ({ available: false, reason });
  if (run?.actionMode !== ACTION_MODE || !run.active || run.pendingEncounter || run.pendingAction)
    return unavailable("not-ready");
  if (run.worlds.some(w => w.status === "running" &&
      (w.pendingEvent?.state === "active" || w.build?.pending)))
    return unavailable("decision-pending");
  const world = run.worlds.find(w => w.worldNumber === worldNumber && w.id === "lingzai");
  if (!world || world.status !== "running" || world.bornDay > run.day || world.retreat)
    return unavailable("world-unavailable");
  if (!SORTIE.skills.options.includes(skillId)) return unavailable("unsupported-skill");
  const entry = [...world.build.attack, ...world.build.support].find(p => p.id === skillId);
  if (!entry) return unavailable("not-owned");
  if (entry.lv !== 1) return unavailable("max-level");
  const reserve = WORLDS[world.id].finalCost;
  const after = Math.round((world.resource - SKILL_INVESTMENT_COST) * 100) / 100;
  return { available: Number.isFinite(world.resource) && after >= reserve,
    reason: after >= reserve ? "" : "reserve", worldNumber, skillId,
    from: 1, to: 2, cost: SKILL_INVESTMENT_COST, reserve, after };
}

// This is called only through the engine's idempotent command ledger.
export function investSkill(run, worldNumber, skillId) {
  const preview = previewSkillInvestment(run, worldNumber, skillId);
  if (!preview.available) return { ok: false, error: preview.reason };
  const world = run.worlds.find(w => w.worldNumber === worldNumber);
  const entry = [...world.build.attack, ...world.build.support].find(p => p.id === skillId);
  world.resource = preview.after;
  entry.lv = preview.to;
  return { ok: true, receipt: preview };
}
