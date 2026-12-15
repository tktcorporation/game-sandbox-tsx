// Chromium touch emulation. Short taps must survive until the next simulation step.
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { presets } from "../raid.js";

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 744, height: 390 },
    hasTouch: true,
    isMobile: true,
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(30000);
  await page.addInitScript((specs) => {
    localStorage.setItem("keep.dusk.1", JSON.stringify({ specs, records: [], settings: { quality: 0 } }));
  }, presets[0]);
  await page.goto(process.env.BASE || "http://127.0.0.1:3000/");
  const turn = async (portrait) => {
    await page.setViewportSize(portrait ? { width: 390, height: 744 } : { width: 744, height: 390 });
    await page.locator("#rotate").waitFor({ state: portrait ? "visible" : "hidden" });
  };
  await page.locator("#attack").tap();
  await page.locator('[data-select="1"]').tap();
  const selected = await page.locator("[data-scout]").getAttribute("data-target");
  await turn(true);
  await page.keyboard.press("Escape");
  assert(await page.locator("#rotate").isVisible());
  await turn(false);
  assert.equal(await page.locator("[data-scout]").getAttribute("data-target"), selected);
  await page.locator("[data-scout]").tap();
  await page.waitForFunction(() => window.game?.p.ammo === 30);

  const tap = async (code) => {
    const button = page.locator('[data-code="' + code + '"]');
    const rect = await button.boundingBox();
    assert.ok(rect, code + " is missing");
    await page.touchscreen.tap(rect.x + rect.width / 2, rect.y + rect.height / 2);
    if (code !== "pause") {
      const now = await page.evaluate(() => game.t);
      await page.waitForFunction((t) => game.t > t + 0.08, now);
    }
  };
  await turn(true);
  const paused = await page.evaluate(() => game.t);
  await page.waitForTimeout(350);
  assert.equal(await page.evaluate(() => game.t), paused);
  await turn(false);
  await page.locator("#resume").tap();
  await page.waitForFunction((t) => game.t > t, paused);
  console.log("Rotation OK: preserved target, stopped time, explicit resume");
  await tap("Fire");
  assert.equal(await page.evaluate(() => game.p.shots), 1, "lost or repeated fire tap");
  await tap("switch");
  assert.equal(await page.evaluate(() => game.p.slot), 2, "lost equipment swap");
  await tap("switch");
  assert.equal(await page.evaluate(() => game.p.slot), 1);
  await tap("KeyQ");
  assert.ok(await page.evaluate(() => game.p.z < 34), "lost dash");
  await tap("Aim");
  await page.waitForFunction(() => game.p.ads > 0.95);
  await tap("pause");
  await page.locator("#resume").tap();
  await page.waitForFunction(() => game.p.ads < 0.05);
  assert.equal(await page.locator('[data-code="Aim"].on').count(), 0, "stale ADS highlight");
  assert.deepEqual(errors, []);
  console.log("Touch OK: tap fire, swap out and back, dash, ADS, pause, resume");
} finally {
  await browser.close();
}
