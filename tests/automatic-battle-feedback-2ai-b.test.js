import { describe, expect, it } from "vitest";
import { getAutomaticBattleFeedback } from "../src/presentation/automatic-battle-feedback.js";

function fixture() {
  const world = {
    id: "lingzai", status: "running", bornDay: 1,
    lastDecision: { day: 4, actionId: "fight" },
  };
  const source = {
    id: "lingzai", status: "running", actionId: "fight",
    resourceDelta: 3, xpDelta: 1.4, pDelta: 2, dDelta: -1.2,
  };
  const run = {
    autoAdvance: true, day: 5, pendingEncounter: null,
    lastEncounter: {
      day: 4, nextDay: 5, battle: { outcome: "won", stones: 5, experience: 2 },
      worlds: [{ id: "lingzai", status: "saved", actionId: null }, source],
    },
  };
  return { run, world, source };
}

describe("2AI-B automatic battle feedback", () => {
  it("uses actual daily changes rather than nominal battle rewards", () => {
    const { run, world } = fixture();
    const before = JSON.stringify({ run, world });
    expect(getAutomaticBattleFeedback(run, world)).toMatchObject({
      day: 4, marker: "排险完成", shortText: "灵石+3 · 经验+1.4",
      description: expect.stringContaining("危机压力-1.2%"),
    });
    expect(JSON.stringify({ run, world })).toBe(before);
  });

  it("shows a failed battle and zero gains without inventing rewards", () => {
    const { run, world, source } = fixture();
    run.lastEncounter.battle.outcome = "lost";
    source.resourceDelta = 0;
    source.xpDelta = 0;
    expect(getAutomaticBattleFeedback(run, world)).toMatchObject({
      marker: "排险未成", shortText: "灵石+0 · 经验+0",
    });
  });

  it("does not reuse a receipt after a new day or a new same-type world", () => {
    const { run, world } = fixture();
    run.day = 6;
    expect(getAutomaticBattleFeedback(run, world)).toBeNull();
    run.day = 5;
    world.bornDay = 5;
    expect(getAutomaticBattleFeedback(run, world)).toBeNull();
  });

  it("ignores other worlds, legacy manual flow, and unsettled encounters", () => {
    const { run, world } = fixture();
    expect(getAutomaticBattleFeedback(run, { ...world, id: "zombie" })).toBeNull();
    run.autoAdvance = false;
    expect(getAutomaticBattleFeedback(run, world)).toBeNull();
    run.autoAdvance = true;
    run.pendingEncounter = {};
    expect(getAutomaticBattleFeedback(run, world)).toBeNull();
  });

  it("does not invent values for incomplete receipts", () => {
    const { run, world, source } = fixture();
    delete source.xpDelta;
    expect(getAutomaticBattleFeedback(run, world)).toBeNull();
  });
});
