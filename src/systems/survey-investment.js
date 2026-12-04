import { WORLDS } from "../config/game-data.js";
import { ACTION_MODE } from "./action-opportunities.js";

export const SURVEY_COST = 6;
export const SURVEY_PROGRESS = 1.7;
export function previewSurveyInvestment(run, worldNumber) {
  const no = reason => ({ available: false, reason });
  if (run?.actionMode !== ACTION_MODE || !run.active || run.pendingEncounter || run.pendingAction)
    return no("not-ready");
  if (run.worlds.some(w => w.status === "running" &&
      (w.pendingEvent?.state === "active" || w.build?.pending))) return no("decision-pending");
  const world = run.worlds.find(w => w.worldNumber === worldNumber);
  if (!world || world.id !== "lingzai" || world.status !== "running" ||
      world.bornDay > run.day || world.retreat) return no("world-unavailable");
  if (world.flags.surveyInvestment === true) return no("already-invested");
  if (world.level < 2 || !world.build.count || world.p >= 100) return no("not-unlocked");
  const reserve = WORLDS.lingzai.finalCost;
  const after = Math.round((world.resource - SURVEY_COST)*100)/100;
  if (!Number.isFinite(world.resource) || after < reserve) return no("reserve");
  return { available:true, worldNumber, cost:SURVEY_COST, after, reserve,
    bonus:SURVEY_PROGRESS };
}

// Existing world-local flags are reset naturally on a new instance.
export function surveyProgressBonus(run, world) {
  return run?.actionMode === ACTION_MODE && world?.id === "lingzai" &&
    world.flags?.surveyInvestment === true ? SURVEY_PROGRESS : 0;
}
export function investSurvey(run, worldNumber) {
  const preview = previewSurveyInvestment(run,worldNumber);
  if (!preview.available) return {ok:false,error:preview.reason};
  const world = run.worlds.find(w => w.worldNumber === worldNumber);
  world.resource = preview.after;
  world.flags.surveyInvestment = true;
  return {ok:true,receipt:preview};
}
