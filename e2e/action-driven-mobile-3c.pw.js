import { expect, test } from "@playwright/test";
import { getSavedState } from "./helpers/run-fixtures.js";

async function startActionRun(page) {
  await page.goto("/?action=1");
  await page.locator('[data-action="new-run"][data-formal-title-primary]').tap();
  await expect.poll(async () => (await getSavedState(page)).run?.actionMode).toBe(
    "opportunity-v1",
  );
  await expect(page.locator("[data-action-opportunities]")).toBeVisible();
}

async function tapOpportunity(page, action) {
  const button = page.locator('[data-opportunity="' + action + '"]');
  await expect(button).toBeVisible();
  const bounds = await button.boundingBox();
  expect(bounds).not.toBeNull();
  await page.touchscreen.tap(
    bounds.x + bounds.width / 2,
    bounds.y + bounds.height / 2,
  );
}

for (const viewport of [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
]) {
  test(`action preview waits for input at ${viewport.width}px`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await startActionRun(page);
    await expect(page.locator("[data-opportunity]")).toHaveCount(3);
    await expect(page.locator('[data-action="toggle"]')).toHaveCount(0);
    await expect(page.locator(".stage-time-progress")).toHaveCount(0);
    await page.clock.install();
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

test("explicit patrol restores automatic combat without starting another action", async ({
  page,
}) => {
  test.setTimeout(60_000);
  await startActionRun(page);
  await tapOpportunity(page, "fight");
  await expect(page.locator("[data-encounter-screen]")).toBeVisible();
  await expect(page.locator("[data-encounter-joystick]")).toHaveCount(0);
  await expect(page.locator('[data-action="encounter-toggle"]')).toHaveText(
    "暂停战斗",
  );
  await page.locator('[data-action="encounter-toggle"]').tap();
  await expect.poll(async () => (await getSavedState(page)).run.paused).toBe(true);
  const pending = (await getSavedState(page)).run.pendingEncounter;
  expect(pending.actionIntent.actionId).toBe("fight");
  await page.reload();
  await expect(page.locator('[data-action="encounter-toggle"]')).toHaveText(
    "继续战斗",
  );
  expect((await getSavedState(page)).run.pendingEncounter.id).toBe(pending.id);
  await page.locator('[data-action="encounter-toggle"]').tap();
  await expect
    .poll(async () => (await getSavedState(page)).run.pendingEncounter, {
      timeout: 35_000,
    })
    .toBeNull();
  const saved = (await getSavedState(page)).run;
  expect(saved.day).toBe(2);
  expect(saved.paused).toBe(true);
  expect(saved.lastAction.intent.actionId).toBe("fight");
  await expect(page.locator("[data-action-opportunities]")).toBeVisible();
  await page.clock.install();
  await page.clock.fastForward(60_000);
  expect((await getSavedState(page)).run.day).toBe(2);
});
