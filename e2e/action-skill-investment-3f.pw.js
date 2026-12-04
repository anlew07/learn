import { expect, test } from "@playwright/test";
import { getSavedState } from "./helpers/run-fixtures.js";

// Earn the test checkpoint using the actual engine and trace settlement.
// Only the checkpoint is accelerated; purchase and restoration use real UI.
async function seedEarnedCheckpoint(page) {
  await page.goto("/?action=1");
  await expect(page.locator('[data-action="new-run"]')).toBeVisible();
  await page.evaluate(async () => {
    const { default: Engine } = await import("/src/engine.js");
    const { selectAdventureOpportunity } =
      await import("/src/systems/autonomous-adventure.js");
    const { pendingDecisions } =
      await import("/src/presentation/decision-attention.js");
    const { advanceAutoEncounter, getOwnedAutoEncounterSkills } =
      await import("/src/systems/auto-encounter.js");
    const { replaySortieProgress } = await import(
      "/src/systems/sortie-trace.js"
    );
    const { saveRepository, assertRestorableSnapshot } =
      await import("/src/services/persistence.js");
    let run = Engine.freshActionRun("3d-natural-0", 1, true, "", 0);
    let awakened = false;
    for (let step = 0; step < 24 && !awakened; step++) {
      const decision = pendingDecisions(run)[0];
      if (decision) {
        const world = Engine.byId(run, decision.worldId);
        const args =
          decision.kind === "build"
            ? [world.id, "thunder", false]
            : [
                world.id,
                Engine.previewMajorEvent(run, world).options.find(
                  (option) => option.available,
                ).id,
              ];
        const result = Engine.applyCommand(run, {
          operationId: "fixture-" + step,
          type: decision.kind,
          args,
        });
        if (!result.ok) throw Error(result.error);
        awakened = decision.kind === "build";
        continue;
      }
      const option = selectAdventureOpportunity(run);
      const started = Engine.executeOpportunity(run, option);
      if (!started.ok) throw Error(started.error);
      run = started.run;
      if (!started.pending) continue;
      const p = run.pendingEncounter;
      const replay = replaySortieProgress(
        p.seed,
        p.danger,
        p.actions,
        p.forgeLevel,
        p.missionId,
        "auto",
        p.combatLevel,
        p.skillLevels,
      );
      if (!replay.ok) throw Error(replay.error);
      const battle = replay.battle;
      const skills = getOwnedAutoEncounterSkills(
        Engine.byId(run, "lingzai").build,
      );
      for (let i = 0; i < 5000 && battle.outcome === "running"; i++)
        advanceAutoEncounter(battle, p.actions, 50, skills);
      const settled = Engine.settleEncounter(run, { sortieId: p.id });
      if (!settled.ok) throw Error(settled.error);
      run = settled.run;
    }
    for (let step = 0; step < 24 && pendingDecisions(run).length; step++) {
      const decision = pendingDecisions(run)[0];
      const world = Engine.byId(run, decision.worldId);
      const args =
        decision.kind === "build"
          ? [world.id, world.build.pending.options[0], false]
          : [
              world.id,
              Engine.previewMajorEvent(run, world).options.find(
                (option) => option.available,
              ).id,
            ];
      const result = Engine.applyCommand(run, {
        operationId: "remaining-" + step,
        type: decision.kind,
        args,
      });
      if (!result.ok) throw Error(result.error);
    }
    if (!awakened || pendingDecisions(run).length)
      throw Error("No unblocked natural awakening");
    const profile = { runCount: 0, worldsSaved: 0, shards: 0 };
    assertRestorableSnapshot({ run, profile }, Engine.VERSION);
    await saveRepository.enqueueSave(run, profile);
  });
  await page.reload();
  await expect(page.locator("[data-adventure-controls]")).toBeVisible();
}

async function tapVisible(page, locator) {
  await expect(locator).toBeVisible();
  const point = await locator.evaluate((button) => {
    const box = button.getBoundingClientRect();
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    return {
      x,
      y,
      hit:
        x >= 0 &&
        x < innerWidth &&
        y >= 0 &&
        y < innerHeight &&
        button.contains(document.elementFromPoint(x, y)),
    };
  });
  expect(point.hit).toBe(true);
  await page.touchscreen.tap(point.x, point.y);
  return point;
}

async function revealPurchase(page, button) {
  // Scroll with a real touch gesture if the small screen clips the button.
  const session = await page.context().newCDPSession(page);
  try {
    for (let attempt = 0; attempt < 4; attempt++) {
      const visible = await button.evaluate((node) => {
        const box = node.getBoundingClientRect();
        return node.contains(
          document.elementFromPoint(
            box.x + box.width / 2,
            box.y + box.height / 2,
          ),
        );
      });
      if (visible) return;
      const sheet = await page.locator(".stage-sheet-body").boundingBox();
      if (!sheet) throw Error("No scrollable skill panel");
      const x = Math.round(sheet.x + sheet.width * 0.45);
      const y = Math.round(sheet.y + sheet.height * 0.8);
      await session.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [{ x, y }],
      });
      for (let i = 1; i <= 8; i++) {
        await session.send("Input.dispatchTouchEvent", {
          type: "touchMove",
          touchPoints: [{ x, y: y - Math.round((sheet.height * i) / 16) }],
        });
      }
      await session.send("Input.dispatchTouchEvent", {
        type: "touchEnd",
        touchPoints: [],
      });
    }
  } finally {
    await session.detach();
  }
}

for (const width of [320, 390]) {
  test(`skill investment uses real touch at ${width}px`, async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({
      width,
      height: width === 320 ? 568 : 844,
    });
    await seedEarnedCheckpoint(page);
    const before = (await getSavedState(page)).run;
    const world = before.worlds.find((w) => w.id === "lingzai");
    expect(world.resource).toBeGreaterThanOrEqual(16);
    const team = page.locator('[data-action="scene-panel"][data-panel="team"]');
    await tapVisible(page, team);
    const button = page.locator(
      '[data-investment-node="thunder"] [data-action="invest-skill"]',
    );
    await expect(button).toBeEnabled();
    await revealPurchase(page, button);
    const point = await tapVisible(page, button);
    await page.touchscreen.tap(point.x, point.y);
    const level = async () =>
      (await getSavedState(page)).run.worlds
        .find((w) => w.worldNumber === world.worldNumber)
        .build.attack.find((p) => p.id === "thunder").lv;
    await expect.poll(level).toBe(2);
    await expect(button).toBeDisabled();
    await expect(button).toHaveText("已强化");
    const after = (await getSavedState(page)).run;
    expect(after.day).toBe(before.day);
    expect(after.worlds[0].resource).toBeCloseTo(world.resource - 6, 5);
    expect(after.worlds[0].build.count).toBe(world.build.count);
    await page.reload();
    await expect(page.locator("[data-adventure-controls]")).toBeVisible();
    await tapVisible(page, team);
    await expect(button).toBeDisabled();
    await expect(button).toHaveText("已强化");
    expect((await getSavedState(page)).run.worlds[0].resource).toBe(
      after.worlds[0].resource,
    );
    const close = page.locator(
      '.stage-sheet-head [data-action="scene-close"]',
    );
    await tapVisible(page, close);
    await tapVisible(page, page.locator('[data-action="start-adventure"]'));
    const encounter = async () =>
      (await getSavedState(page)).run.pendingEncounter;
    await expect.poll(encounter).not.toBeNull();
    expect((await encounter()).skillLevels.thunder).toBe(2);
  });
}
