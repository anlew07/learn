import { expect, test } from "@playwright/test";
import { getSavedState } from "./helpers/run-fixtures.js";

test("automatic battle pauses, restores and resumes without takeover", async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?debug=1");
  const preview = await page.evaluate(async () => {
    const Engine = (await import("/src/engine.js")).default;
    const { saveRepository } = await import("/src/services/persistence.js");
    const run = Engine.fresh("2ag-preview-fight", 1, true, "", 0);
    Engine.byId(run, "lingzai").strategy = "clear";
    run.autoAdvance = true;
    run.onboardingFocus = true;
    run.paused = true;
    await saveRepository.enqueueSave(run, { runCount: 0, worldsSaved: 0, shards: 0 });
    return Engine.previewNextAction(run, "lingzai");
  });
  expect(preview).toMatchObject({ ok: true, actionId: "fight" });
  await page.reload();
  await page.locator('[data-action="step"]').tap();
  await expect(page.locator("[data-encounter-screen]")).toBeVisible();
  await expect(page.locator("[data-encounter-joystick]")).toHaveCount(0);
  await expect(page.locator('[data-action="encounter-ai-handoff"]')).toHaveCount(0);
  await expect(page.locator('[data-action="encounter-player"]')).toHaveCount(0);
  await expect
    .poll(async () => (await getSavedState(page)).run.pendingEncounter?.actions.length || 0)
    .toBeGreaterThan(0);
  await page.locator('[data-action="encounter-toggle"]').tap();
  await expect.poll(async () => (await getSavedState(page)).run.paused).toBe(true);
  const paused = (await getSavedState(page)).run;
  expect(paused.pendingEncounter.controller).toBe("ai");
  await page.reload();
  await expect(page.locator("[data-encounter-screen]")).toBeVisible();
  await expect(page.locator('[data-action="encounter-toggle"]')).toHaveText("继续战斗");
  expect((await getSavedState(page)).run.pendingEncounter.actions).toEqual(
    paused.pendingEncounter.actions,
  );
  await page.locator('[data-action="encounter-toggle"]').tap();
  await expect.poll(async () => (await getSavedState(page)).run.day, { timeout: 35_000 }).toBe(2);
  const settled = (await getSavedState(page)).run;
  expect(settled.pendingEncounter).toBeNull();
  expect(settled.lastEncounter.battle.outcome).toBe("won");
  expect(settled.worlds[0].metrics.actions.fight).toBe(1);
  await expect(page.locator('[data-action="toggle"]')).toContainText("暂停模拟");
  await expect(page.locator('[data-stage-panel="encounter-result"]')).toHaveCount(0);
  const feedback = page.locator("[data-auto-battle-feedback]");
  await expect(feedback).toBeVisible();
  const source = settled.lastEncounter.worlds.find((world) => world.actionId === "fight");
  const signed = (value) => (value >= 0 ? "+" : "") + value;
  await expect(feedback).toContainText("灵石" + signed(source.resourceDelta));
  await expect(feedback).toContainText("经验" + signed(source.xpDelta));
  await feedback.locator('[data-panel="report"]').tap();
  await expect(page.locator('[data-stage-panel="report"]')).toBeVisible();
  await expect.poll(async () => (await getSavedState(page)).run.paused).toBe(true);
  expect((await getSavedState(page)).run.day).toBe(2);
  await page.locator('.stage-sheet-head [data-action="scene-close"]').tap();
  for (const viewport of [
    { width: 320, height: 568 },
    { width: 430, height: 932 },
  ]) {
    await page.setViewportSize(viewport);
    await expect(feedback).toBeVisible();
    await expect(feedback.locator('[data-panel="report"]')).toBeVisible();
    const layout = await feedback.evaluate((element) => {
      const bounds = element.getBoundingClientRect();
      return {
        fits: bounds.left >= 0 && bounds.right <= window.innerWidth + 1,
        textFits: element.scrollWidth <= element.clientWidth + 1,
      };
    });
    expect(layout).toEqual({ fits: true, textFits: true });
  }
});
