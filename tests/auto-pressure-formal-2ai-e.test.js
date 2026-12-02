import { describe, expect, it, vi } from "vitest";

async function sample(dense) {
  vi.resetModules();
  vi.doUnmock("../src/config/sortie-data.js");
  if (dense) {
    vi.doMock("../src/config/sortie-data.js", async (importOriginal) => {
      const original = await importOriginal();
      return {
        ...original,
        SORTIE: {
          ...original.SORTIE,
          // High-danger fixtures only: existing final-wave +6 completes D4.
          waves: original.SORTIE.waves.map((wave, index) => ({
            ...wave, count: wave.count + [8, 16, 18][index],
          })),
        },
      };
    });
  }
  const Engine = (await import("../src/engine.js")).default;
  const { replaySortieProgress } = await import("../src/systems/sortie-trace.js");
  const { advanceAutoEncounter } = await import("../src/systems/auto-encounter.js");
  const results = [];
  for (let index = 0; index < 160 && results.length < 40; index++) {
    const run = Engine.fresh("2ai-e-independent-" + index, 2, true, "", 1);
    run.autoAdvance = true;
    const world = Engine.byId(run, "lingzai");
    world.d = 80;
    world.strategy = "clear";
    const preview = Engine.previewNextAction(run, "lingzai");
    if (preview.actionId !== "fight" || preview.status !== "running" ||
        preview.pendingEvent || preview.pendingBuild) continue;
    expect(Engine.beginEncounter(run, "lingzai").ok).toBe(true);
    expect(Engine.setEncounterMode(run, "ai").ok).toBe(true);
    const pending = run.pendingEncounter;
    const args = [pending.seed, pending.danger, pending.actions, pending.forgeLevel,
      pending.missionId, "auto", pending.combatLevel];
    const initial = replaySortieProgress(...args);
    expect(initial.ok).toBe(true);
    for (let frame = 0; frame < 150; frame++) {
      advanceAutoEncounter(initial.battle, pending.actions, 50, ["thunder"]);
    }
    const restored = replaySortieProgress(...args);
    expect(restored.ok).toBe(true);
    expect(restored.battle.tick).toBe(initial.battle.tick);
    for (let frame = 0; frame < 5000 && restored.battle.outcome === "running"; frame++) {
      advanceAutoEncounter(restored.battle, pending.actions, 50, ["thunder"]);
    }
    expect(restored.battle.outcome).not.toBe("running");
    const before = JSON.stringify(run);
    const settled = Engine.settleEncounter(run, { sortieId: pending.id });
    expect(settled.ok).toBe(true);
    expect(JSON.stringify(run)).toBe(before);
    expect(settled.run.day).toBe(run.day + 1);
    expect(settled.run.pendingEncounter).toBeNull();
    expect(Engine.settleEncounter(settled.run, { sortieId: pending.id })).toMatchObject({
      ok: true, replayed: true,
    });
    const source = settled.receipt.worlds.find((item) => item.id === "lingzai");
    expect(source.actionId).toBe("fight");
    results.push({
      seed: run.seed, outcome: settled.receipt.battle.outcome,
      hurt: settled.receipt.battle.hurt, stones: settled.receipt.battle.stones,
      resource: source.resourceDelta, progress: source.pDelta, danger: source.dDelta,
      status: source.status,
    });
  }
  expect(results).toHaveLength(40);
  return results;
}

describe("2AI-E independent high-pressure formal settlement experiment", () => {
  it("compares paired real daily receipts without changing production rules", async () => {
    try {
      const baseline = await sample(false);
      const dense = await sample(true);
      expect(dense.map((item) => item.seed)).toEqual(baseline.map((item) => item.seed));
      const summarize = (rows) => ({
        wins: rows.filter((item) => item.outcome === "won").length,
        ended: rows.filter((item) => item.status !== "running").length,
        ...Object.fromEntries(["hurt", "stones", "resource", "progress", "danger"].map(
          (key) => [key, rows.reduce((sum, item) => sum + item[key], 0)],
        )),
      });
      console.log("2AI-E formal receipts", JSON.stringify({
        baseline: summarize(baseline), dense: summarize(dense),
      }));
    } finally {
      vi.doUnmock("../src/config/sortie-data.js");
      vi.resetModules();
    }
  }, 60000);
});
