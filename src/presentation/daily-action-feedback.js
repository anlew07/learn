import { WORLDS } from "../config/game-data.js";

const ACTIONS = Object.freeze({
  growth: { marker: "昨日修炼", activity: "training", keys: ["xp", "level"] },
  gather: { marker: "昨日采集", activity: "gathering", keys: ["resource", "xp"] },
  explore: { marker: "昨日探索", activity: "exploring", keys: ["p", "xp"] },
  rescue: { marker: "昨日准备", activity: "rescuing", keys: ["p", "resource"] },
  retreat: { marker: "昨日闭关", activity: "training", keys: ["xp", "level"] },
});
const METRICS = ["resource", "xp", "p", "d", "level"];
const identity = (world) => world.id + ":" + (world.worldNumber ?? world.bornDay ?? 1);
const round = (value) => Math.round(value * 100) / 100;
const signed = (value) => (value >= 0 ? "+" : "") + String(value);

/** UI-only baseline before a real daily transaction. No engine preview or RNG. */
export function captureDailyActionStart(run) {
  if (!run?.active || run.autoAdvance !== true) return null;
  return {
    runId: run.id,
    day: run.day,
    worlds: run.worlds.filter((world) => world.status === "running").map((world) => ({
      key: identity(world),
      values: Object.fromEntries(METRICS.map((key) => [key, world[key]])),
    })),
  };
}

/** Only compare the same world instance after one actual completed day. */
export function settleDailyActionFeedback(before, run) {
  if (!before || !run?.active || before.runId !== run.id || run.day !== before.day + 1) return null;
  const worlds = [];
  for (const world of run.worlds) {
    const action = ACTIONS[world.lastDecision?.actionId];
    if (!action || world.status !== "running" || world.lastDecision.day !== before.day ||
        (world.bornDay || 1) > before.day) continue;
    const original = before.worlds.find((entry) => entry.key === identity(world));
    if (!original || !METRICS.every((key) => Number.isFinite(original.values[key]) && Number.isFinite(world[key]))) continue;
    const delta = Object.fromEntries(METRICS.map((key) => [key, round(world[key] - original.values[key])]));
    const labels = { resource: WORLDS[world.id]?.resourceName || "物资", xp: "经验", p: "准备", d: "危机" };
    const format = (key) => key === "level"
      ? "Lv" + original.values.level + "→" + world.level
      : labels[key] + signed(delta[key]) + (key === "p" || key === "d" ? "%" : "");
    const keys = delta.level > 0
      ? ["level", action.keys[0]]
      : action.keys.filter((key) => key !== "level");
    worlds.push({
      key: identity(world), day: before.day, marker: action.marker, activity: action.activity,
      shortText: keys.map(format).join(" · "),
      description: "第" + before.day + "日" + world.action + "。当日实际变化：" +
        ["resource", "xp", "p", "d"].map(format).join(" · ") +
        (delta.level > 0 ? " · " + format("level") : "") + "。",
    });
  }
  return { runId: run.id, day: before.day, worlds };
}

export function getDailyActionFeedback(run, world, receipt) {
  if (run?.autoAdvance !== true || !run.active || run.pendingEncounter || !receipt ||
      receipt.runId !== run.id || receipt.day !== run.day - 1 ||
      world?.status !== "running" || world.lastDecision?.day !== receipt.day ||
      (world.bornDay || 1) > receipt.day) return null;
  return receipt.worlds.find((entry) => entry.key === identity(world)) || null;
}
