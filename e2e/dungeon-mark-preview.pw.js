import { expect, test } from "@playwright/test";

const viewports = [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
];

for (const viewport of viewports) {
  test(`mark preview matches first hit at ${viewport.width}px`, async ({ page }, info) => {
    await page.setViewportSize(viewport);
    await page.clock.install();
    await page.goto("./experiments/dungeon-space-combat/");
    await page.locator("#start").tap();
    const card = (id) => page.locator(`[data-choice-id="${id}"]`);
    for (const id of ["quick_hands", "keen_edge"]) {
      await page.clock.runFor(12_000);
      if (id === "keen_edge") await expect(card(id)).toContainText("锋速连斩");
      await card(id).tap();
    }
    await page.clock.runFor(12_000);
    const armor = card("armor_break");
    const wind = card("wind_step");
    await expect(armor.locator(".choice-preview")).toHaveText("选择后 · 伤害 6 → 7");
    await expect(armor.locator(".synergy")).toHaveCount(0);
    await expect(wind.locator(".choice-preview")).toHaveText("选择后 · 间隔 0.72 → 0.65秒");
    await expect(page.locator("#reward-choice .choice-hint")).toContainText("按当前武器");
    if (viewport.width === 320) {
      const body = await page.screenshot();
      await info.attach("mark-preview", { body, contentType: "image/png" });
    }
    await armor.tap();
    await page.locator("#start").tap();
    const hp = page.locator("#enemy-hp");
    await expect(hp).toHaveText("生命 24 / 24");
    // Sample faster than a shortblade attack, so the first hit is not skipped.
    for (let i = 0; i < 60 && (await hp.textContent()) === "生命 24 / 24"; i++) {
      await page.clock.runFor(100);
    }
    await expect(hp).toHaveText("生命 17 / 24");
  });
}
