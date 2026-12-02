import { describe, expect, it } from "vitest";
import Engine from "../src/engine.js";
import { captureDailyActionStart, settleDailyActionFeedback, getDailyActionFeedback } from "../src/presentation/daily-action-feedback.js";
import { getDailyActionReplayFrame, getWorldActionMotion } from "../src/ui/world-action-motion.js";

describe("2AI-C real daily action feedback", () => {
  it("uses actual engine changes and does not mutate state or consume RNG", () => {
    const actions = new Set();
    for (let seed = 0; seed < 30; seed++) {
      const run = Engine.fresh("daily-2ai-" + seed, 1, true, "", 0);
      run.autoAdvance = true;
      Engine.byId(run, "lingzai").strategy = ["growth", "rescue", "clear"][seed % 3];
      for (let day = 0; day < 4 && run.active; day++) {
        const original = JSON.stringify(run);
        const before = captureDailyActionStart(run);
        expect(JSON.stringify(run)).toBe(original);
        const expected = JSON.parse(original);
        expect(Engine.step(run).ok).toBe(true);
        expect(Engine.step(expected).ok).toBe(true);
        const settled = JSON.stringify(run);
        const receipt = settleDailyActionFeedback(before, run);
        const world = Engine.byId(run, "lingzai");
        const feedback = getDailyActionFeedback(run, world, receipt);
        if (feedback) {
          actions.add(world.lastDecision.actionId);
          const xp = Math.round((world.xp - before.worlds[0].values.xp) * 100) / 100;
          expect(feedback.description).toContain("经验" + (xp >= 0 ? "+" : "") + xp);
          expect(feedback.day).toBe(run.day - 1);
        }
        expect(JSON.stringify(run)).toBe(settled);
        expect(run).toEqual(expected);
      }
    }
    expect(actions.size).toBeGreaterThanOrEqual(2);
  });

  it("does not claim a fresh same-type instance, stale day or legacy run", () => {
    const run = Engine.fresh("daily-2ai-identity", 1, true, "", 0);
    run.autoAdvance = true;
    const before = captureDailyActionStart(run);
    const world = run.worlds[0];
    run.day++;
    world.lastDecision = { day: 1, actionId: "gather" };
    world.resource += 2;
    const receipt = settleDailyActionFeedback(before, run);
    expect(getDailyActionFeedback(run, world, receipt)).toMatchObject({ activity: "gathering" });
    expect(getDailyActionFeedback(run, { ...world, worldNumber: 2, bornDay: 2 }, receipt)).toBeNull();
    run.day++;
    expect(getDailyActionFeedback(run, world, receipt)).toBeNull();
    run.autoAdvance = false;
    expect(captureDailyActionStart(run)).toBeNull();
  });

  it("does not produce feedback for a failed or skipped daily transaction", () => {
    const run = Engine.fresh("daily-2ai-no-step", 1, true, "", 0);
    run.autoAdvance = true;
    const before = captureDailyActionStart(run);
    expect(settleDailyActionFeedback(before, run)).toBeNull();
    run.day += 2;
    expect(settleDailyActionFeedback(before, run)).toBeNull();
  });

  it("fits approach and return in one day at every simulation speed", () => {
    for (const activity of ["gathering", "exploring", "rescuing"]) {
      const frames = [0, 25, 50, 75, 100].map((percent) => getDailyActionReplayFrame(activity, percent));
      expect(frames[0]).toBe(0);
      expect(getWorldActionMotion(activity, frames[4]).offsetX).toBe(0);
      expect(getWorldActionMotion(activity, frames[1]).interacting).toBe(true);
      expect(getWorldActionMotion(activity, frames[2], true).paused).toBe(true);
    }
    expect(getDailyActionReplayFrame("training", 100)).toBe(47);
    expect(getDailyActionReplayFrame("defending", 50)).toBeNull();
  });
});
