import { test, expect } from "@playwright/test";

for (const viewport of [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
]) {
  test(`rebuild foundation ${viewport.width}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.clock.install();
    await page.goto("/?mode=rebuild");
    const app = page.locator("#app");
    const settings = page.locator('[data-rebuild="settings"]');
    const large = page.locator('[data-setting="largeText"]');
    const motion = page.locator('[data-setting="reducedMotion"]');
    await expect(app).toHaveAttribute("data-screen", "home");
    await expect(page.locator("h1")).toHaveText("同时穿越");
    await settings.tap();
    await large.check();
    await motion.check();
    await expect(app).toHaveAttribute("data-large-text", "true");
    await page.reload();
    await expect(app).toHaveAttribute("data-reduced-motion", "true");
    await page.locator('[data-rebuild="start"]').tap();
    await expect(app).toHaveAttribute("data-screen", "ready");
    const before = await app.innerText();
    await page.clock.fastForward(60_000);
    expect(await app.innerText()).toBe(before);
    const removed = /策略|援助|队伍|战术|帮助/;
    const oldMenu = page.getByRole("button", { name: removed });
    await expect(oldMenu).toHaveCount(0);
    const width = await page.evaluate(() => document.body.scrollWidth);
    expect(width).toBeLessThanOrEqual(viewport.width);
    await page.locator('[data-rebuild="home"]').last().tap();
    await settings.tap();
    await page.locator('[data-rebuild="reset-settings"]').tap();
    await expect(large).not.toBeChecked();
    await expect(motion).not.toBeChecked();
    const dbs = await page.evaluate(() => indexedDB.databases());
    expect(dbs).toHaveLength(0);
  });
}
