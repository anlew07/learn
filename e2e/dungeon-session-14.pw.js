import { expect, test } from "@playwright/test";

const viewports = [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
];

// prettier-ignore
for (const viewport of viewports) {
  test(
    "dungeon session UI fits and starts on " + viewport.width + "x" + viewport.height,
    async ({ page }) => {
      const pageErrors = [];
      page.on("pageerror", error => pageErrors.push(error.message));
      await page.setViewportSize(viewport);
      await page.goto("/experiments/dungeon-space-combat/");
      await expect(page.getByRole("heading", { name: "石径遭遇" })).toBeVisible();
      await expect(page.locator("#session-title")).toContainText("第 1 / 3 趟冒险");
      await expect(page.locator("#session-detail")).toContainText("尚无精英刻印");
      await page.locator("#weapon").selectOption("staff");
      await page.getByRole("button", { name: "开始探索" }).click();
      await expect(page.getByRole("button", { name: "暂停" })).toBeEnabled();
      await expect(page.locator(".hud .panel:first-child small")).toContainText("星纹法杖");
      await page.getByRole("button", { name: "暂停" }).click();
      await expect(page.locator("#message")).toContainText("已暂停");
      await page.getByRole("button", { name: "继续" }).click();
      await expect(page.locator("#message")).toContainText("继续冒险");
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
      ).toBeLessThanOrEqual(1);
      expect(pageErrors).toEqual([]);
    },
  );
}
