import { expect, test } from "@playwright/test";
import { getSavedState } from "./helpers/run-fixtures.js";

async function readRun(page) {
  return (await getSavedState(page)).run;
}

async function tapAtCenter(page, button) {
  await expect(button).toBeVisible();
  const point = await button.evaluate((node) => {
    const box = node.getBoundingClientRect();
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    return { x, y, hit: node.contains(document.elementFromPoint(x, y)) };
  });
  expect(point.hit).toBe(true);
  await page.touchscreen.tap(point.x, point.y);
}

for (const width of [320, 390, 430]) {
  test(`growth blessing survives reload at ${width}px`, async ({ page }) => {
    test.setTimeout(75_000);
    await page.setViewportSize({
      width,
      height: width === 320 ? 568 : width === 390 ? 844 : 932,
    });
    await page.goto("/?blessings=3");
    await page.locator('[data-action="new-run"]').tap();
    const mode = async () => (await readRun(page))?.blessingMode;
    await expect.poll(mode).toBe("blessings-v3");
    const start = page.locator('[data-action="start-adventure"]');
    await tapAtCenter(page, start);
    const offer = page.locator("[data-blessing-offer]");
    await expect(offer).toBeVisible({ timeout: 40_000 });
    await expect(offer.locator("h3")).toContainText("1/6");
    const options = offer.locator('[data-action="build"]');
    await expect(options).toHaveCount(3);
    const saved = (await readRun(page)).worlds[0].build.pending;
    expect(saved.kind).toBe("blessing");
    expect(new Set(saved.options).size).toBe(3);
    await page.reload();
    // Session acquisition and save restoration are asynchronous. The
    // pending decision opens itself; do not tap the nav behind its modal.
    await expect(offer).toBeVisible();
    await expect(options).toHaveCount(3);
    await expect(options.first()).toBeEnabled();
    for (let i = 0; i < 3; i++) {
      const hit = await options.nth(i).evaluate((node) => {
        const box = node.getBoundingClientRect();
        const x = box.x + box.width / 2;
        const y = box.y + box.height / 2;
        return node.contains(document.elementFromPoint(x, y));
      });
      expect(hit).toBe(true);
    }
    expect((await readRun(page)).worlds[0].build.pending).toEqual(saved);
    const index = width === 320 ? 0 : width === 390 ? 1 : 2;
    const chosen = saved.options[index];
    await tapAtCenter(page, options.nth(index));
    const owned = async () => (await readRun(page)).worlds[0].flags.blessings;
    await expect.poll(owned).toEqual([chosen]);
    await expect(offer).toHaveCount(0);
    const team = page.locator('[data-action="scene-panel"][data-panel="team"]');
    await tapAtCenter(page, team);
    await expect(page.locator("[data-owned-blessings]")).toBeVisible();
    await expect(page.locator("[data-owned-blessings]")).toContainText("1/6");
    const close = page.locator('.stage-sheet-head [data-action="scene-close"]');
    await tapAtCenter(page, close);
    await tapAtCenter(page, start);
    const encounter = async () => (await readRun(page)).pendingEncounter;
    await expect.poll(encounter).not.toBeNull();
    expect((await encounter()).blessings).toEqual([chosen]);
    await expect(page.locator("[data-battle-blessings]")).toBeVisible();
  });
}
