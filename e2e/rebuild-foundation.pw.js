import { test, expect } from "@playwright/test";

for (const viewport of [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
]) {
  test(`rebuild foundation ${viewport.width}x${viewport.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.clock.install();
    await page.goto("/?mode=rebuild");
    await expect(page.locator("#app")).toHaveAttribute("data-screen", "home");
    await expect(page.getByRole("heading", { name: "同时穿越" })).toBeVisible();
    await page.getByRole("button", { name: "设置", exact: true }).tap();
    await page.getByLabel("大字号").check();
    await page.getByLabel("减少动态效果").check();
    await expect(page.locator("#app")).toHaveAttribute("data-large-text", "true");
    await page.reload();
    await expect(page.locator("#app")).toHaveAttribute(
      "data-reduced-motion",
      "true",
    );
    await page.getByRole("button", { name: "开始新局" }).tap();
    await expect(page.locator("#app")).toHaveAttribute("data-screen", "ready");
    const before = await page.locator("#app").innerText();
    await page.clock.fastForward(60_000);
    expect(await page.locator("#app").innerText()).toBe(before);
    await expect(
      page.getByRole("button", { name: /策略|援助|队伍|战术|帮助/ }),
    ).toHaveCount(0);
    const scrollWidth = await page.evaluate(
      () => document.documentElement.scrollWidth,
    );
    expect(scrollWidth).toBeLessThanOrEqual(viewport.width);
    await page
      .getByRole("button", { name: "返回标题", exact: true })
      .last()
      .tap();
    await page.getByRole("button", { name: "设置", exact: true }).tap();
    await page.getByRole("button", { name: "恢复默认设置" }).tap();
    await expect(page.getByLabel("大字号")).not.toBeChecked();
    await expect(page.getByLabel("减少动态效果")).not.toBeChecked();
    const databaseCount = await page.evaluate(
      async () => (await indexedDB.databases()).length,
    );
    expect(databaseCount).toBe(0);
  });
}
