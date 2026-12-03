import { expect, test } from "@playwright/test";
import { getSavedState } from "./helpers/run-fixtures.js";

async function startActionRun(page) {
  await page.clock.install();
  await page.goto("/?action=1");
  const start = page.locator('[data-action="new-run"][data-formal-title-primary]');
  await start.tap();
  const mode = async () => (await getSavedState(page)).run?.actionMode;
  await expect.poll(mode).toBe("opportunity-v1");
  await expect(page.locator("[data-action-opportunities]")).toBeVisible();
}

async function tapOpportunity(page, action) {
  const button = page.locator('[data-opportunity="' + action + '"]');
  await expect(button).toBeVisible();
  const bounds = await button.boundingBox();
  expect(bounds).not.toBeNull();
  const x = bounds.x + bounds.width / 2;
  const y = bounds.y + bounds.height / 2;
  const viewport = page.viewportSize();
  expect(x).toBeGreaterThan(0);
  expect(y).toBeGreaterThan(0);
  expect(x).toBeLessThan(viewport.width);
  expect(y).toBeLessThan(viewport.height);
  await page.touchscreen.tap(x, y);
}

for (const viewport of [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
]) {
  test(`idle and gather at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await startActionRun(page);
    await expect(page.locator("[data-opportunity]")).toHaveCount(3);
    await expect(page.locator('[data-action="toggle"]')).toHaveCount(0);
    await expect(page.locator(".stage-time-progress")).toHaveCount(0);
    await page.clock.fastForward(60_000);
    expect((await getSavedState(page)).run.day).toBe(1);
    await tapOpportunity(page, "gather");
    await expect.poll(async () => (await getSavedState(page)).run.day).toBe(2);
    const saved = (await getSavedState(page)).run;
    expect(saved.lastAction.intent.actionId).toBe("gather");
    await expect(page.locator("[data-action-receipt]")).toContainText("搜寻物资");
    await page.goto("/");
    await expect(page.locator("[data-action-opportunities]")).toBeVisible();
    expect((await getSavedState(page)).run.lastAction).toEqual(saved.lastAction);
    expect((await getSavedState(page)).run.day).toBe(2);
  });
}

test("patrol restores automatic combat and waits after it", async ({ page }) => {
  test.setTimeout(60_000);
  await startActionRun(page);
  await tapOpportunity(page, "fight");
  await expect(page.locator("[data-encounter-screen]")).toBeVisible();
  await expect(page.locator("[data-encounter-joystick]")).toHaveCount(0);
  const toggle = page.locator('[data-action="encounter-toggle"]');
  await expect(toggle).toHaveText("暂停战斗");
  await toggle.tap();
  await expect.poll(async () => (await getSavedState(page)).run.paused).toBe(true);
  const pending = (await getSavedState(page)).run.pendingEncounter;
  expect(pending.actionIntent.actionId).toBe("fight");
  await page.reload();
  await expect(toggle).toHaveText("继续战斗");
  expect((await getSavedState(page)).run.pendingEncounter.id).toBe(pending.id);
  await toggle.tap();
  const encounter = async () => (await getSavedState(page)).run.pendingEncounter;
  await expect.poll(encounter, { timeout: 35_000 }).toBeNull();
  const saved = (await getSavedState(page)).run;
  expect(saved.day).toBe(2);
  expect(saved.paused).toBe(true);
  expect(saved.lastAction.intent.actionId).toBe("fight");
  await expect(page.locator("[data-action-opportunities]")).toBeVisible();
  await page.clock.fastForward(60_000);
  expect((await getSavedState(page)).run.day).toBe(2);
});
