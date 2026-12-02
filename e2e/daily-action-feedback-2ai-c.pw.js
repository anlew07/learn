import { expect, test } from "@playwright/test";
import { getSavedState } from "./helpers/run-fixtures.js";

test("noncombat automatic day shows actual gains and a timed action replay", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const original = await page.evaluate(async () => {
    const Engine = (await import("/src/engine.js")).default;
    const { saveRepository } = await import("/src/services/persistence.js");
    for (let index = 0; index < 50; index++) {
      const run = Engine.fresh("daily-feedback-" + index, 1, true, "", 0);
      run.autoAdvance = true;
      run.onboardingFocus = true;
      run.speed = 4;
      const preview = Engine.previewNextAction(run, "lingzai");
      if (
        ["growth", "gather", "explore", "rescue"].includes(preview.actionId) &&
        preview.status === "running" &&
        !preview.pendingEvent &&
        !preview.pendingBuild
      ) {
        await saveRepository.enqueueSave(run, { runCount: 0, worldsSaved: 0, shards: 0 });
        return { day: run.day, xp: run.worlds[0].xp };
      }
    }
    return null;
  });
  expect(original).not.toBeNull();
  await page.reload();
  await expect(page.locator("[data-game-stage]")).toBeVisible();
  await page.locator('[data-action="toggle"]').tap();
  const feedback = page.locator("[data-daily-action-feedback]");
  await expect(feedback).toBeVisible({ timeout: 12_000 });
  await expect(page.locator("[data-daily-activity]")).toBeVisible();
  await expect.poll(async () => (await getSavedState(page)).run.day).toBe(original.day + 1);
  await page.locator('[data-action="toggle"]').tap();
  await expect.poll(async () => (await getSavedState(page)).run.paused).toBe(true);
  const settled = (await getSavedState(page)).run;
  expect(settled.day).toBe(original.day + 1);
  expect(settled.pendingEncounter).toBeNull();
  const xp = Math.round((settled.worlds[0].xp - original.xp) * 100) / 100;
  await expect(feedback).toHaveAttribute("title", new RegExp("经验" + (xp >= 0 ? "\\+" : "") + xp));
  await expect(feedback).toContainText("昨日");
  for (const viewport of [
    { width: 320, height: 568 },
    { width: 375, height: 812 },
    { width: 430, height: 932 },
  ]) {
    await page.setViewportSize(viewport);
    await expect(feedback).toBeVisible();
    const fits = await feedback.evaluate((element) => {
      const bounds = element.getBoundingClientRect();
      return bounds.left >= 0 && bounds.right <= window.innerWidth + 1;
    });
    expect(fits).toBe(true);
  }
  await page.reload();
  await expect(page.locator("[data-game-stage]")).toBeVisible();
  await expect(page.locator("[data-daily-action-feedback]")).toHaveCount(0);
  expect((await getSavedState(page)).run.day).toBe(settled.day);
});
