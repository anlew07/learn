import { expect, test } from "@playwright/test";

for (const [width, height] of [[320, 568], [390, 844], [430, 932]]) {
  test(`mark preview predicts next run first hit at ${width}x${height}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height });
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
    await expect(armor.locator(".choice-preview")).toHaveText("选择后 · 伤害 6 → 7");
    await expect(armor.locator(".synergy")).toHaveCount(0);
    await expect(card("wind_step").locator(".choice-preview")).toHaveText("选择后 · 间隔 0.72 → 0.65秒");
    await expect(page.locator("#reward-choice .choice-hint")).toContainText("按当前武器");
    if (width === 320) {
      await info.attach("mark-preview", { body: await page.screenshot(), contentType: "image/png" });
    }
    await armor.tap();
    await page.locator("#start").tap();
    const hp = page.locator("#enemy-hp");
    await expect(hp).toHaveText("生命 24 / 24");
    // Sample faster than a shortblade attack; capture the first hit, not a later total.
    for (let i = 0; i < 60 && (await hp.textContent()) === "生命 24 / 24"; i++) {
      await page.clock.runFor(100);
    }
    await expect(hp).toHaveText("生命 17 / 24");
  });
}
