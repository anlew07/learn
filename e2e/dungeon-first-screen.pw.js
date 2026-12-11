import { expect, test } from "@playwright/test";

const sizes = [
  [320, 568],
  [390, 844],
  [430, 932],
];

// Measuring the element must not scroll it into view. Check the point a finger would hit.
async function visibleCenter(locator, width, height) {
  await expect(locator).toBeVisible();
  const rect = await locator.boundingBox();
  expect(rect).not.toBeNull();
  expect(rect.x).toBeGreaterThanOrEqual(-0.5);
  expect(rect.y).toBeGreaterThanOrEqual(-0.5);
  expect(rect.x + rect.width).toBeLessThanOrEqual(width + 0.5);
  expect(rect.y + rect.height).toBeLessThanOrEqual(height + 0.5);
  const point = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  const hitTarget = (el, p) => el.contains(document.elementFromPoint(p.x, p.y));
  expect(await locator.evaluate(hitTarget, point)).toBe(true);
  return point;
}

for (const [width, height] of sizes) {
  test(`first-screen actions at ${width}x${height}`, async ({ page }, info) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height });
    await page.clock.install();
    await page.goto("./experiments/dungeon-space-combat/");
    const start = page.locator("#start");
    const recap = page.locator("#run-recap");
    await expect(page.locator("main")).toHaveAttribute("data-phase", "ready");
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    const spear = page.locator('[data-weapon-card="spear"]');
    const spearPoint = await visibleCenter(spear, width, height);
    await page.touchscreen.tap(spearPoint.x, spearPoint.y);
    await expect(spear).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#weapon")).toHaveValue("spear");
    const sword = page.locator('[data-weapon-card="shortblade"]');
    const swordPoint = await visibleCenter(sword, width, height);
    await page.touchscreen.tap(swordPoint.x, swordPoint.y);
    await expect(sword).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#weapon")).toHaveValue("shortblade");
    const { x, y } = await visibleCenter(start, width, height);
    expect((await start.boundingBox()).height).toBeGreaterThanOrEqual(44);
    if (width === 320) {
      await info.attach("departure", { body: await page.screenshot(), contentType: "image/png" });
    }
    await page.touchscreen.tap(x, y);
    await expect(page.locator("main")).toHaveAttribute("data-phase", "running");

    for (let run = 1; run <= 3; run++) {
      for (let room = 0; room < 2; room++) {
        await page.clock.runFor(12_000);
        await page.locator("#blessing-options button").first().tap();
      }
      await page.clock.runFor(12_000);
      if (run < 3) await page.locator("#reward-options button").first().tap();
      // Inspect at the natural phase boundary, before touching the next button.
      await visibleCenter(recap, width, height);
      const cleared = recap.getByText(run === 3 ? "9/9" : "3/3", { exact: true });
      await expect(cleared).toBeVisible();
      await expect(page.locator(".stage")).toBeHidden();
      await expect(page.locator(".hud")).toBeHidden();
      await expect(page.locator("#message")).toBeHidden();
      const next = await visibleCenter(start, width, height);
      if (run < 3) {
        await page.touchscreen.tap(next.x, next.y);
        await expect(page.locator(".stage")).toBeVisible();
        await expect(recap).toBeHidden();
      }
    }
    if (width === 320) {
      await info.attach("final-recap", { body: await page.screenshot(), contentType: "image/png" });
    }
    await expect(start).toHaveText("开始全新挑战");
    const restart = await visibleCenter(start, width, height);
    await page.touchscreen.tap(restart.x, restart.y);
    await expect(page.locator(".stage")).toBeVisible();
    await expect(recap).toBeHidden();
    await expect(page.locator("#session-title")).toContainText("第 1 / 3 趟冒险");
  });
}

for (const [width, height] of sizes) {
  test(`title screen starts dungeon at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("./play/");
    await expect(page.getByRole("heading", { name: "石径地牢" })).toBeVisible();
    await expect(page.locator("footer")).toContainText("当前试玩不保存进度");
    const start = page.getByRole("link", { name: "开始游戏" });
    const point = await visibleCenter(start, width, height);
    await page.touchscreen.tap(point.x, point.y);
    await expect(page.locator("main")).toHaveAttribute("data-phase", "ready");
    await expect(page.locator("#start")).toBeVisible();
    const home = page.getByRole("link", { name: "返回游戏首页" });
    const back = await visibleCenter(home, width, height);
    await page.touchscreen.tap(back.x, back.y);
    await expect(page.getByRole("link", { name: "开始游戏" })).toBeVisible();
  });
}

for (const [width, height] of sizes) {
  test(`danger challenge starts at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.clock.install();
    await page.goto("./experiments/dungeon-space-combat/");
    const difficulty = page.locator("#difficulty");
    await expect(difficulty).toHaveValue("normal");
    await difficulty.selectOption("danger");
    await expect(page.locator("#difficulty-hint")).toBeVisible();
    await expect(page.locator("#enemy-hp")).toHaveText("生命 60 / 60");
    const point = await visibleCenter(page.locator("#start"), width, height);
    await page.touchscreen.tap(point.x, point.y);
    await expect(page.locator("main")).toHaveAttribute("data-phase", "running");
    await expect(difficulty).toBeHidden();
    await expect(page.locator("#session-detail")).toContainText("险境挑战");
  });
}
