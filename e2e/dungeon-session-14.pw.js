import { expect, test } from "@playwright/test";

const url = "./experiments/dungeon-space-combat/";
const viewports = [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
];

async function tapVisible(page, locator) {
  await expect(locator).toBeVisible();
  await locator.scrollIntoViewIfNeeded();
  const rect = await locator.boundingBox();
  const viewport = page.viewportSize();
  expect(rect).not.toBeNull();
  expect(rect.x).toBeGreaterThanOrEqual(-0.5);
  expect(rect.y).toBeGreaterThanOrEqual(-0.5);
  expect(rect.x + rect.width).toBeLessThanOrEqual(viewport.width + 0.5);
  expect(rect.y + rect.height).toBeLessThanOrEqual(viewport.height + 0.5);
  expect(rect.height).toBeGreaterThanOrEqual(44);
  const x = rect.x + rect.width / 2;
  const y = rect.y + rect.height / 2;
  expect(x).toBeGreaterThan(0);
  expect(y).toBeGreaterThan(0);
  expect(x).toBeLessThan(viewport.width);
  expect(y).toBeLessThan(viewport.height);
  const phase = await page.locator("main").getAttribute("data-phase");
  if (phase === "choice" || phase === "reward") {
    const stage = await page.locator(".stage").boundingBox();
    expect(stage.y).toBeGreaterThanOrEqual(-0.5);
    expect(stage.y + stage.height).toBeLessThanOrEqual(viewport.height + 0.5);
  }
  expect(
    await locator.evaluate(
      (element, point) => element.contains(document.elementFromPoint(point.x, point.y)),
      { x, y },
    ),
  ).toBe(true);
  await page.touchscreen.tap(x, y);
}

// prettier-ignore
for (const viewport of viewports) {
  test("dungeon session mobile entry " + viewport.width + "x" + viewport.height, async ({ page }, testInfo) => {
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.setViewportSize(viewport);
    await page.goto(url);
    await expect(page.locator("#session-title")).toContainText("第 1 / 3 趟冒险");
    await expect(page.locator("#run-track")).toBeVisible();
    await expect(page.locator("#run-track [data-run-step=\"1\"]")).toHaveAttribute("data-state", "active");
    const initialScene = await page.locator("#scene").boundingBox();
    expect(initialScene.width).toBeGreaterThan(viewport.width * 0.55);
    expect(initialScene.width).toBeLessThanOrEqual(viewport.width);
    await expect(page.locator("#session-detail")).toContainText("尚无精英刻印");
    const weaponCards = page.locator("#weapon-comparison .weapon-card");
    await expect(weaponCards).toHaveCount(3);
    await expect(page.locator('#weapon-comparison [data-weapon-card="shortblade"] [data-stat="damage"] strong')).toHaveText("6");
    await expect(page.locator('#weapon-comparison [data-weapon-card="shortblade"] [data-stat="interval"] strong')).toHaveText("0.72s");
    await expect(page.locator('#weapon-comparison [data-weapon-card="shortblade"] [data-stat="reach"] strong')).toHaveText("46px");
    await expect(page.locator('#weapon-comparison [data-weapon-card="spear"] [data-stat="damage"] strong')).toHaveText("6");
    await expect(page.locator('#weapon-comparison [data-weapon-card="spear"] [data-stat="interval"] strong')).toHaveText("0.92s");
    await expect(page.locator('#weapon-comparison [data-weapon-card="spear"] [data-stat="reach"] strong')).toHaveText("72px");
    await expect(page.locator('#weapon-comparison [data-weapon-card="staff"] [data-stat="damage"] strong')).toHaveText("4");
    await expect(page.locator('#weapon-comparison [data-weapon-card="staff"] [data-stat="interval"] strong')).toHaveText("0.78s");
    await expect(page.locator('#weapon-comparison [data-weapon-card="staff"] [data-stat="reach"] strong')).toHaveText("104px");
    await expect(page.locator('#weapon-comparison [data-weapon-card="shortblade"]')).toHaveAttribute("data-selected", "true");
    const cardBounds = await weaponCards.evaluateAll(cards => cards.map(card => {
      const rect = card.getBoundingClientRect();
      return { x: rect.x, right: rect.right, width: rect.width, height: rect.height };
    }));
    for (const rect of cardBounds) {
      expect(rect.x).toBeGreaterThanOrEqual(-0.5);
      expect(rect.right).toBeLessThanOrEqual(viewport.width + 0.5);
      expect(rect.width).toBeGreaterThan(80);
      expect(rect.height).toBeLessThan(100);
    }
    if (viewport.width === 390) {
      await testInfo.attach("weapon-selection-comparison", {
        body: await page.screenshot(),
        contentType: "image/png",
      });
    }
    await page.locator("#weapon").selectOption("staff");
    await expect(page.locator('#weapon-comparison [data-weapon-card="staff"]')).toHaveAttribute("data-selected", "true");
    await expect(page.locator('#weapon-comparison [data-weapon-card="shortblade"]')).toHaveAttribute("data-selected", "false");
    await expect(page.locator('#weapon-comparison [data-weapon-card="staff"] .weapon-card-role')).toHaveText("远程法术 · 已选");
    await tapVisible(page, page.locator("#start"));
    await expect(page.locator("#pause")).toBeEnabled();
    await expect(page.locator("#pause")).toBeVisible();
    await expect(page.locator("#start")).toBeHidden();
    await expect(page.locator("#weapon-select")).toBeHidden();
    await expect(page.locator(".hud .panel:first-child small")).toContainText("星纹法杖");
    await tapVisible(page, page.locator("#pause"));
    await expect(page.locator("#message")).toContainText("已暂停");
    await expect(page.locator("#pause")).toHaveText("继续");
    await tapVisible(page, page.locator("#pause"));
    await expect(page.locator("#pause")).toHaveText("暂停");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    expect(errors).toEqual([]);
  });
}

// prettier-ignore
for (const viewport of viewports) {
test("three genuine adventures on " + viewport.width + "x" + viewport.height, async ({ page }) => {
  test.setTimeout(90_000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.setViewportSize(viewport);
  await page.addInitScript(() => {
    window.dungeonStorageCalls = [];
    for (const [prototype, methods] of [
      [Storage.prototype, ["getItem", "setItem", "removeItem", "clear"]],
      [IDBFactory.prototype, ["open", "deleteDatabase"]],
    ]) {
      for (const method of methods) {
        const original = prototype[method];
        prototype[method] = function (...args) {
          window.dungeonStorageCalls.push(method);
          return original.apply(this, args);
        };
      }
    }
  });
  await page.clock.install({ time: new Date("2026-12-08T00:00:00Z") });
  const response = await page.goto(url);
  expect(response?.ok()).toBe(true);
  await expect(page.getByRole("heading", { name: "石径地牢" })).toBeVisible();
  await page.locator("#weapon").selectOption("staff");
  await tapVisible(page, page.locator("#start"));
  const activeStage = await page.locator(".stage").boundingBox();
  const activeCanvas = await page.locator("#scene").boundingBox();
  const priorRuns = [];
  const recapStat = label => page.locator("#run-recap-stats .run-recap-stat").filter({ has: page.getByText(label, { exact: true }) }).locator("strong");

  for (let round = 1; round <= 3; round += 1) {
    await expect(page.locator("#session-title")).toContainText("第 " + round + " / 3 趟冒险");
    for (let room = 0; room < 2; room += 1) {
      await page.clock.runFor(12_000);
      await expect(page.locator("#blessing-choice")).toBeVisible();
      await expect(page.locator("#message")).toBeHidden();
      await expect(page.locator("#actions")).toBeHidden();
      await expect(page.locator(".hud")).toBeHidden();
      const choiceStage = await page.locator(".stage").boundingBox();
      const choiceCanvas = await page.locator("#scene").boundingBox();
      expect(Math.abs(choiceStage.width - activeStage.width)).toBeLessThanOrEqual(1);
      expect(Math.abs(choiceStage.height - activeStage.height)).toBeLessThanOrEqual(1);
      expect(Math.abs(choiceCanvas.width - activeCanvas.width)).toBeLessThanOrEqual(1);
      expect(Math.abs(choiceCanvas.height - activeCanvas.height)).toBeLessThanOrEqual(1);
      const choiceCards = await page.locator("#blessing-options button").all();
      expect(choiceCards).toHaveLength(2);
      for (const card of choiceCards) {
        await expect(card.locator(".choice-preview")).toContainText("选择后");
        await expect(card.locator(".choice-preview")).toContainText(/伤害|间隔|距离|下一击/);
      }
      for (const card of choiceCards) expect((await card.boundingBox()).height).toBeGreaterThanOrEqual(76);
      await expect(page.locator("#weapon-select")).toBeHidden();
      const choice = page.locator("#blessing-options button").first();
      const original = await choice.elementHandle();
      await page.clock.runFor(500);
      expect(await original.evaluate(element => element.isConnected)).toBe(true);
      await original.dispose();
      await tapVisible(page, choice);
      await expect(page.locator("#blessing-choice")).toBeHidden();
    }
    await page.clock.runFor(12_000);
    if (round < 3) {
      await expect(page.locator("#reward-choice")).toBeVisible();
      await expect(page.locator("#reward-options button[data-choice-id='wind_step'] .choice-preview")).toContainText("间隔");
      await expect(page.locator("#reward-options button")).toHaveCount(round === 1 ? 2 : 1);
      if (round === 1) {
        await expect(page.locator("#reward-options button[data-choice-id='armor_break'] .choice-preview")).toContainText("伤害");
      }
      const rewardStage = await page.locator(".stage").boundingBox();
      const rewardCanvas = await page.locator("#scene").boundingBox();
      expect(Math.abs(rewardStage.width - activeStage.width)).toBeLessThanOrEqual(1);
      expect(Math.abs(rewardStage.height - activeStage.height)).toBeLessThanOrEqual(1);
      expect(Math.abs(rewardCanvas.width - activeCanvas.width)).toBeLessThanOrEqual(1);
      expect(Math.abs(rewardCanvas.height - activeCanvas.height)).toBeLessThanOrEqual(1);
      await expect(page.locator("#message")).toBeHidden();
      await expect(page.locator("#actions")).toBeHidden();
      await expect(page.locator("#hud")).toBeHidden();
      const id = round === 1 ? "armor_break" : "wind_step";
      const choice = page.locator('#reward-options button[data-choice-id="' + id + '"]');
      const original = await choice.elementHandle();
      await page.clock.runFor(500);
      expect(await original.evaluate(element => element.isConnected)).toBe(true);
      await original.dispose();
      await tapVisible(page, choice);
      await expect(page.locator("#reward-choice")).toBeHidden();
      await expect(page.locator("#run-recap")).toBeVisible();
      await expect(page.locator("#run-recap-title")).toHaveText("上一趟战绩");
      await expect(page.locator("#run-recap-rooms .run-recap-room")).toHaveCount(3);
      await expect(recapStat("房间")).toHaveText("3/3");
      priorRuns.push(Number(await recapStat("造成伤害").innerText()));
      await expect(page.locator("#session-title")).toContainText(round + " 趟完成");
      await expect(page.locator("#run-track [data-run-step=\"" + round + "\"]")).toHaveAttribute("data-state", "complete");
      await expect(page.locator("#session-detail")).toContainText("破甲刻印");
      await expect(page.locator("#weapon-select")).toBeVisible();
      await expect(page.locator("#start")).toBeVisible();
      await expect(page.locator("#pause")).toBeHidden();
      if (round === 1) {
        await page.locator("#weapon").selectOption("spear");
        await page.clock.runFor(500);
        await expect(page.locator("#weapon")).toHaveValue("spear");
      }
      await tapVisible(page, page.locator("#start"));
      await expect(page.locator("#run-recap")).toBeHidden();
      await expect(page.locator("#start")).toBeHidden();
      await expect(page.locator("#pause")).toBeVisible();
      await expect(page.locator("#run-track [data-run-step=\"" + (round + 1) + "\"]")).toHaveAttribute("data-state", "active");
      await expect(page.locator(".hud .panel:first-child small")).toContainText("巡林长枪");
      await expect(page.locator(".hud .panel:first-child small")).toContainText("破甲刻印");
    } else {
      await expect(page.locator("#reward-choice")).toBeHidden();
      await expect(page.locator("#session-title")).toContainText("3 趟完成");
      await expect(page.locator("#run-recap")).toBeVisible();
      await expect(page.locator("#run-recap-title")).toHaveText("本次挑战总结");
      await expect(recapStat("房间")).toHaveText("9/9");
      const rows = page.locator("#run-recap-rooms .run-recap-room");
      await expect(rows).toHaveCount(3);
      const outputs = [];
      for (const [i, weapon] of ["星纹法杖", "巡林长枪", "巡林长枪"].entries()) {
        await expect(rows.nth(i)).toContainText(`第 ${i + 1} 趟 · ${weapon}`);
        const match = (await rows.nth(i).innerText()).match(/输出 (\d+) · 承伤/);
        expect(match).not.toBeNull();
        outputs.push(Number(match[1]));
      }
      expect(outputs.slice(0, 2)).toEqual(priorRuns);
      await expect(recapStat("造成伤害")).toHaveText(String(outputs.reduce((a, b) => a + b, 0)));
      await expect(page.locator("#start")).toBeVisible();
      await expect(page.locator("#pause")).toBeHidden();
      await expect(page.locator("#session-detail")).toContainText("三趟冒险完成");
      await expect(page.locator("#session-detail")).toContainText("疾风刻印");
      for (const step of [1, 2, 3]) await expect(page.locator("#run-track [data-run-step=\"" + step + "\"]")).toHaveAttribute("data-state", "complete");
    }
  }
  await tapVisible(page, page.locator("#start"));
  await expect(page.locator("#run-recap")).toBeHidden();
  await expect(page.locator("#session-title")).toContainText("第 1 / 3 趟冒险");
  await expect(page.locator("#session-detail")).toContainText("尚无精英刻印");
  expect(await page.evaluate(() => window.dungeonStorageCalls)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  await page.reload();
  await expect(page.locator("#start")).toHaveText("开始探索");
  await expect(page.locator("#session-detail")).toContainText("尚无精英刻印");
  expect(await page.evaluate(() => window.dungeonStorageCalls)).toEqual([]);
  expect(errors).toEqual([]);
});
}

// prettier-ignore
for (const reducedMotion of ["no-preference", "reduce"]) {
  test("real canvas feedback and pause freeze: " + reducedMotion, async ({ page }, testInfo) => {
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion });
    await page.addInitScript(() => {
      window.dungeonCanvasLabels = new Set();
      const original = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function (value, ...args) {
        window.dungeonCanvasLabels.add(String(value));
        return original.call(this, value, ...args);
      };
    });
    await page.clock.install({ time: new Date("2026-12-08T00:00:00Z") });
    await page.goto(url);
    await page.locator("#weapon").selectOption("staff");
    await tapVisible(page, page.locator("#start"));
    await page.clock.runFor(2500);
    const labels = await page.evaluate(() => [...window.dungeonCanvasLabels]);
    expect(labels.some(value => /^−\d+$/.test(value))).toBe(true);
    expect(labels).toContain("危险区域");
    if (reducedMotion === "no-preference") {
      await testInfo.attach("battle-feedback", { body: await page.screenshot(), contentType: "image/png" });
    }
    await tapVisible(page, page.locator("#pause"));
    const paused = await page.locator("#scene").evaluate(canvas => canvas.toDataURL());
    await page.clock.runFor(1000);
    expect(await page.locator("#scene").evaluate(canvas => canvas.toDataURL())).toBe(paused);
    await tapVisible(page, page.locator("#pause"));
    await page.clock.runFor(12_000);
    await expect(page.locator("#blessing-choice")).toBeVisible();
    if (reducedMotion === "no-preference") {
      await testInfo.attach("room-choice", { body: await page.screenshot(), contentType: "image/png" });
    }
    expect(errors).toEqual([]);
  });
}
