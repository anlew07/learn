import { expect, test } from "@playwright/test";
import { getSavedState } from "./helpers/run-fixtures.js";

async function readRun(page) {
  return (await getSavedState(page)).run;
}

async function startActionRun(page) {
  await page.clock.install();
  await page.goto("/?action=1");
  await page.locator('[data-action="new-run"]').tap();
  const mode = async () => (await readRun(page))?.actionMode;
  await expect.poll(mode).toBe("opportunity-v1");
  await expect(page.locator("[data-adventure-controls]")).toBeVisible();
}

async function tapStart(page) {
  const button = page.locator('[data-action="start-adventure"]');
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
  test(`one tap starts adventure at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await startActionRun(page);
    await expect(page.locator("[data-opportunity]")).toHaveCount(0);
    await expect(page.locator('[data-action="toggle"]')).toHaveCount(0);
    await expect(page.locator(".stage-time-progress")).toHaveCount(0);
    await page.clock.fastForward(60_000);
    expect((await readRun(page)).day).toBe(1);
    await tapStart(page);
    const day = async () => (await readRun(page)).day;
    await expect.poll(day).toBeGreaterThan(2);
    const saved = await readRun(page);
    expect(saved.lastAction.intent.actionId).toBe("gather");
    await page.goto("/");
    await page.clock.fastForward(60_000);
    expect((await readRun(page)).day).toBe(saved.day);
    expect((await readRun(page)).lastAction).toEqual(saved.lastAction);
  });
}

test("patrol restores without renewing permission", async ({ page }) => {
  test.setTimeout(60_000);
  await startActionRun(page);
  await tapStart(page);
  await expect(page.locator("[data-encounter-screen]")).toBeVisible();
  await expect(page.locator("[data-encounter-joystick]")).toHaveCount(0);
  const toggle = page.locator('[data-action="encounter-toggle"]');
  await expect(toggle).toHaveText("暂停战斗");
  await toggle.tap();
  await expect.poll(async () => (await readRun(page)).paused).toBe(true);
  const pending = (await readRun(page)).pendingEncounter;
  expect(pending.actionIntent.actionId).toBe("fight");
  const day = (await readRun(page)).day;
  await page.reload();
  await expect(toggle).toHaveText("继续战斗");
  expect((await readRun(page)).pendingEncounter.id).toBe(pending.id);
  await toggle.tap();
  const encounter = async () => (await readRun(page)).pendingEncounter;
  await expect.poll(encounter, { timeout: 35_000 }).toBeNull();
  const saved = await readRun(page);
  expect(saved.day).toBe(day + 1);
  expect(saved.paused).toBe(true);
  expect(saved.lastAction.intent.actionId).toBe("fight");
  await expect(page.locator("[data-adventure-controls]")).toBeVisible();
  await page.clock.fastForward(60_000);
  expect((await readRun(page)).day).toBe(day + 1);
});
