import { describe, expect, it, vi } from "vitest";

describe("2AI-F formal loss injury candidate", () => {
  it("uses existing injury only for real losses and never repeats the daily settlement", async () => {
    vi.resetModules();
    vi.doMock("../src/config/sortie-data.js", async (importOriginal) => {
      const original = await importOriginal();
      return {
        ...original,
        SORTIE: {
          ...original.SORTIE,
          waves: original.SORTIE.waves.map((wave, index) => ({
            ...wave, count: wave.count + [8, 16, 18][index],
          })),
        },
      };
    });
    try {
      const Engine = (await import("../src/engine.js")).default;
      const { replaySortieProgress } = await import("../src/systems/sortie-trace.js");
      const { advanceAutoEncounter } = await import("../src/systems/auto-encounter.js");
      let total = 0;
      let losses = 0;
      let wins = 0;
      const followups = [];
      for (let index = 0; index < 160 && total < 40; index++) {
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
        const started = replaySortieProgress(pending.seed, pending.danger, pending.actions,
          pending.forgeLevel, pending.missionId, "auto", pending.combatLevel);
        expect(started.ok).toBe(true);
        for (let frame = 0; frame < 5000 && started.battle.outcome === "running"; frame++) {
          advanceAutoEncounter(started.battle, pending.actions, 50);
        }
        const settled = Engine.settleEncounter(run, { sortieId: pending.id });
        expect(settled.ok).toBe(true);
        expect(settled.run.day).toBe(run.day + 1);
        const after = Engine.byId(settled.run, "lingzai");
        if (settled.receipt.battle.outcome === "lost") {
          losses++;
          expect(after.injuryUntil).toBe(run.day + 3);
          expect(Engine.info(settled.run, after).injured).toBe(true);
          expect(Engine.info({ ...settled.run, day: run.day + 4 }, after).injured).toBe(false);
          // Compare the same actual post-loss snapshot with and without injury.
          for (const level of [1, 2, 3, 4]) {
            const paired = [true, false].map((injured) => {
              const next = JSON.parse(JSON.stringify(settled.run));
              const target = Engine.byId(next, "lingzai");
              target.level = level;
              if (!injured) target.injuryUntil = 0;
              const days = [];
              for (let offset = 0; offset < 3 && next.active; offset++) {
                const current = Engine.byId(next, "lingzai");
                if (current.status !== "running") break;
                const before = next.day;
                const action = Engine.previewNextAction(next, "lingzai");
                const ready = Engine.info(next, current).injured;
                const result = Engine.step(next);
                if (!result.ok || next.day === before) break;
                days.push({ day: before, action: action.actionId, injured: ready,
                  danger: current.d, resource: current.resource, progress: current.p,
                  status: current.status });
              }
              return days;
            });
            followups.push({ seed: run.seed, level, injured: paired[0], control: paired[1] });
          }
        } else {
          wins++;
          expect(settled.receipt.battle.outcome).toBe("won");
          expect(after.injuryUntil).toBe(world.injuryUntil);
        }
        expect(Engine.settleEncounter(settled.run, { sortieId: pending.id })).toMatchObject({
          ok: true, replayed: true,
        });
        total++;
      }
      expect(total).toBe(40);
      expect(losses).toBeGreaterThan(0);
      expect(wins).toBeGreaterThan(0);
      console.log("2AI-F injury receipts", JSON.stringify({ total, losses, wins, followups }));
    } finally {
      vi.doUnmock("../src/config/sortie-data.js");
      vi.resetModules();
    }
  }, 60000);
});
