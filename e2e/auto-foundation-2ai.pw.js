import { expect, test } from "@playwright/test";
import { getSavedState } from "./helpers/run-fixtures.js";

test("automatic foundation runs, pauses, restores and continues without takeover", async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?debug=1");
  const preview = await page.evaluate(async () => {
    const Engine = (await import("/src/engine.js")).default;
    const { saveRepository } = await import("/src/services/persistence.js");
    const run = Engine.fresh("2ag-preview-fight", 1, true, "", 0);
    Engine.byId(run, "lingzai").strategy = "clear";
    run.autoAdvance = true;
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
  await page.locator('[data-action="toggle"]').tap();
  await expect.poll(async () => (await getSavedState(page)).run.paused).toBe(true);
});
