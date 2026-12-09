import { expect, test } from "@playwright/test";

const viewports = [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
];

async function tapInViewport(page, selector) {
  const locator = page.locator(selector);
  await expect(locator).toBeVisible();
  const rect = await locator.boundingBox();
  const viewport = page.viewportSize();
  expect(rect).not.toBeNull();
  expect(rect.x).toBeGreaterThanOrEqual(0);
  expect(rect.y).toBeGreaterThanOrEqual(0);
  expect(rect.x + rect.width).toBeLessThanOrEqual(viewport.width + 1);
  expect(rect.y + rect.height).toBeLessThanOrEqual(viewport.height + 1);
  const point = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  expect(
    await locator.evaluate((node, p) => node.contains(document.elementFromPoint(p.x, p.y)), point),
  ).toBe(true);
  await page.touchscreen.tap(point.x, point.y);
}

// prettier-ignore
for (const viewport of viewports) {
  for (const weapon of ["spear", "staff"]) {
    for (const reducedMotion of ["no-preference", "reduce"]) {
      test(`lunge outcome ${weapon} ${viewport.width}px ${reducedMotion}`, async ({ page }, info) => {
        const errors = [];
        page.on("pageerror", error => errors.push(error.message));
        await page.setViewportSize(viewport);
        await page.emulateMedia({ reducedMotion });
        await page.clock.install();
        await page.goto("./experiments/dungeon-space-combat/");
        await page.locator("#weapon").selectOption(weapon);
        await tapInViewport(page, "#start");
        await page.clock.runFor(12_000);
        await tapInViewport(page, '[data-choice-id="quick_hands"]');
        const scene = page.locator("#scene");
        const stage = page.locator(".stage");
        const originalScene = await scene.boundingBox();
        const originalStage = await stage.boundingBox();
        const cue = page.locator("[data-lunge-cue]");
        await page.clock.runFor(900);
        await expect(cue).toHaveText("扑击预警 · 落点已锁定");
        await expect(cue).toHaveAttribute("role", "status");
        expect(await cue.evaluate(node => parseFloat(getComputedStyle(node).fontSize))).toBeGreaterThanOrEqual(12);
        await tapInViewport(page, "#pause");
        const frozen = await scene.evaluate(node => node.toDataURL());
        await page.clock.runFor(2_000);
        expect(await scene.evaluate(node => node.toDataURL())).toBe(frozen);
        await expect(cue).toHaveText("扑击预警 · 落点已锁定");
        await tapInViewport(page, "#pause");
        await page.clock.runFor(12_000);
        const text = weapon === "spear" ? "抢先击败 · 这次扑击终止" : "扑击命中 · 生命 −4";
        await expect(page.locator("#blessing-choice")).toBeVisible();
        await expect(cue).toHaveText(text);
        await expect(page.locator("#player-hp")).toHaveText(weapon === "spear" ? "生命 30 / 30" : "生命 26 / 30");
        const bounds = await cue.boundingBox();
        expect(bounds.y).toBeGreaterThanOrEqual(0);
        expect(bounds.y + bounds.height).toBeLessThan(viewport.height);
        expect(bounds.x).toBeGreaterThanOrEqual(0);
        expect(bounds.x + bounds.width).toBeLessThanOrEqual(viewport.width);
        for (const [element, before] of [[scene, originalScene], [stage, originalStage]]) {
          const after = await element.boundingBox();
          expect(Math.abs(after.width - before.width)).toBeLessThanOrEqual(1);
          expect(Math.abs(after.height - before.height)).toBeLessThanOrEqual(1);
        }
        await page.clock.runFor(5_000);
        await expect(cue).toHaveText(text);
        if (viewport.width === 320 && reducedMotion === "no-preference") {
          await info.attach(`lunge-${weapon}-320`, { body: await page.screenshot(), contentType: "image/png" });
        }
        await tapInViewport(page, "#blessing-options button:first-child");
        await expect(cue).toBeHidden();
        await expect(cue).toHaveText("");
        expect(errors).toEqual([]);
      });
    }
  }
}
