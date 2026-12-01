const signed = (value) => (value >= 0 ? "+" : "") + String(Math.round(value * 100) / 100);

/** A settled daily receipt, not a forecast or a second payout. */
export function getAutomaticBattleFeedback(run, world) {
  const receipt = run?.lastEncounter;
  if (run?.autoAdvance !== true || run.pendingEncounter ||
      world?.id !== "lingzai" || world.status !== "running" ||
      receipt?.day !== run.day - 1 || receipt.nextDay !== run.day ||
      (world.bornDay || 1) > receipt.day ||
      world.lastDecision?.day !== receipt.day || world.lastDecision.actionId !== "fight") {
    return null;
  }
  const source = receipt.worlds?.find((entry) => entry.id === world.id && entry.actionId === "fight");
  const outcome = receipt.battle?.outcome;
  if (!source || source.status !== "running" ||
      ![source.resourceDelta, source.xpDelta, source.pDelta, source.dDelta].every(Number.isFinite) ||
      !["won", "retreated", "lost"].includes(outcome)) return null;

  const marker = outcome === "won" ? "排险完成" : outcome === "retreated" ? "已撤离" : "排险未成";
  const shortText = "灵石" + signed(source.resourceDelta) + " · 经验" + signed(source.xpDelta);
  const description = "第" + receipt.day + "日" + marker + "。当日实际变化：" +
    shortText + " · 救援准备" + signed(source.pDelta) + "% · 危机压力" + signed(source.dDelta) + "%。";
  return { day: receipt.day, marker, shortText, description, outcome };
}
