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
  if (process.env.DENY_FULLSCREEN) {
    await page.addInitScript(() => {
      document.documentElement.requestFullscreen = async () => {
        window.deniedRequests = (window.deniedRequests || 0) + 1;
        throw new DOMException("Unavailable", "NotAllowedError");
      };
    });
  }
  await page.goto(process.env.BASE || "http://127.0.0.1:3000/");
  const turn = async (portrait) => {
    await page.setViewportSize(portrait ? { width: 390, height: 744 } : { width: 744, height: 390 });
    await page.locator("#rotate").waitFor({ state: portrait ? "visible" : "hidden" });
  };
  const checkView = async () => {
    await page.waitForFunction(() => {
      const canvas = document.querySelector("body > canvas");
      return canvas && Math.abs(canvas.width - (canvas.height * innerWidth) / innerHeight) < 4;
    });
    const view = await page.evaluate(() => ({
      size: [innerWidth, innerHeight],
      scale: visualViewport.scale,
      selection: getSelection().toString(),
      layers: [...document.querySelectorAll("body > canvas, .keep-overlay, .keep-touch")].map((el) => {
        const { x, y, width, height } = el.getBoundingClientRect();
        return [x, y, width, height];
      }),
    }));
    assert.equal(view.scale, 1);
    assert.equal(view.selection, "");
    assert.equal(view.layers.length, 3);
    for (const box of view.layers) assert.deepEqual(box, [0, 0, ...view.size]);
    console.log("Full viewport", view.size);
  };
  await page.locator("#attack").tap();
  const title = page.locator(".match-title h1");
  await title.tap();
  await title.tap();
  assert.deepEqual(
    await title.evaluate((el) => [
      getComputedStyle(el).userSelect,
      getComputedStyle(el).touchAction,
      visualViewport.scale,
      getSelection().toString(),
      el.dispatchEvent(new Event("selectstart", { bubbles: true, cancelable: true })),
    ]),
    ["none", "manipulation", 1, "", false],
  );
  await page.locator('[data-select="1"]').tap();
  const selected = await page.locator("[data-scout]").getAttribute("data-target");
  await turn(true);
  await page.keyboard.press("Escape");
  assert(await page.locator("#rotate").isVisible());
  await turn(false);
  assert.equal(await page.locator("[data-scout]").getAttribute("data-target"), selected);
  await page.locator("[data-scout]").tap();
  await page.waitForFunction(() => window.game?.p.ammo === 30);

  await checkView();
  const full = await page.evaluate(() => !!document.fullscreenElement);
  console.log("Native fullscreen", full);
  if (process.env.DENY_FULLSCREEN) {
    assert.equal(full, false);
    assert.equal(await page.evaluate(() => window.deniedRequests), 1);
  } else assert.equal(full, await page.evaluate(() => document.fullscreenEnabled));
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
  if (full && (await page.evaluate(() => !!document.fullscreenElement))) {
    await page.tap("#fullscreen");
    await page.waitForFunction(() => !document.fullscreenElement);
    await page.tap("#fullscreen");
    await page.waitForFunction(() => !!document.fullscreenElement);
    console.log("Native fullscreen exit and re-entry OK");
  }
  if (process.env.DENY_FULLSCREEN) {
    await page.tap("#fullscreen");
    await page.getByText("全画面にできませんでした・再試行").waitFor();
    assert.equal(await page.evaluate(() => window.deniedRequests), 2);
  }
  await page.setViewportSize({ width: 844, height: 335 });
  await page.locator("#resume").tap();
  await checkView();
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
