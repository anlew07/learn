import { expect, test } from "@playwright/test";
import { getSavedState } from "./helpers/run-fixtures.js";

test("learned rune survives automatic battle restore", async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?debug=1");
  const preview = await page.evaluate(async () => {
    const Engine = (await import("/src/engine.js")).default;
    const { saveRepository } = await import("/src/services/persistence.js");
    const run = Engine.fresh("2ag-preview-fight", 1, true, "", 0);
    const world = Engine.byId(run, "lingzai");
    world.strategy = "clear";
    world.build.pending = { id: "fixture-build", options: ["rune"], due: 2 };
    if (!Engine.chooseBuild(run, "lingzai", "rune", false).ok) {
      throw new Error("build failed");
    }
    world.build.pending = { id: "fixture-build-level-up", options: ["rune"], due: 3 };
    if (!Engine.chooseBuild(run, "lingzai", "rune", false).ok) {
      throw new Error("level up failed");
    }
    run.autoAdvance = true;
    run.paused = true;
    run.onboardingFocus = true;
    await saveRepository.enqueueSave(run, { runCount: 0, worldsSaved: 0, shards: 0 });
    return Engine.previewNextAction(run, "lingzai");
  });
  expect(preview).toMatchObject({ ok: true, actionId: "fight" });
  await page.reload();
  await page.locator('[data-action="step"]').tap();
  await expect(page.locator("[data-encounter-skill]")).toHaveText("聚灵阵纹 Lv2", {
    timeout: 15_000,
  });
  await expect(page.locator("[data-encounter-joystick]")).toHaveCount(0);
  await page.locator('[data-action="encounter-toggle"]').tap();
  await expect.poll(async () => (await getSavedState(page)).run.paused).toBe(true);
  const saved = (await getSavedState(page)).run;
  expect(saved.pendingEncounter.skillLevels).toEqual({ thunder: 1, rune: 2 });
  const skills = saved.pendingEncounter.actions.filter((action) => action[0] === "skill");
  expect(skills).toEqual([["skill", "rune"]]);
  await page.reload();
  await expect(page.locator("[data-encounter-skill]")).toHaveText("聚灵阵纹 Lv2");
  await expect(page.locator('[data-action="encounter-toggle"]')).toHaveText("继续战斗");
  const restored = (await getSavedState(page)).run.pendingEncounter.actions;
  expect(restored).toEqual(saved.pendingEncounter.actions);
});
