// Interrupt every transition. No hardware or frame rate claims.
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { presets } from "../raid.js";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
const page = await browser.newPage({
  viewport: { width: 1024, height: 640 },
  deviceScaleFactor: 0.25,
  reducedMotion: "reduce",
});
const cdp = await page.context().newCDPSession(page);
const errors = [];
page.on("pageerror", (e) => {
  errors.push(e.message);
  console.error(e.message);
});
try {
  await page.route("**/*", (r) =>
    r.fulfill({
      path: process.env.DIST + new URL(r.request().url()).pathname.replace("/dusk/", "/dusk/index.html"),
    }),
  );
  await page.clock.install({ time: new Date("2026-04-01T00:00Z") });
  await page.clock.pauseAt(new Date("2026-04-01T00:01Z"));
  await page.addInitScript((specs) => {
    localStorage.setItem("keep.dusk.1", JSON.stringify({ records: [], specs, settings: { quality: 0 } }));
    const gl = new WeakSet(),
      get = HTMLCanvasElement.prototype.getContext;
    window.contextCount = 0;
    HTMLCanvasElement.prototype.getContext = function (...args) {
      const ctx = get.apply(this, args);
      if (ctx && args[0] === "webgl2" && !gl.has(ctx)) {
        gl.add(ctx);
        window.contextCount++;
      }
      return ctx;
    };
    window.fetch = async (url) => {
      if (url.endsWith("opponents") && !window.normal)
        await new Promise((resolve) => {
          window.finish = () => {
            window.finish = null;
            resolve();
          };
        });
      if (window.disconnect && url.endsWith("opponents")) throw Error("offline");
      return Response.json(
        url.endsWith("opponents")
          ? [
              { id: "1".repeat(64), version: 1, specs, rating: 1000 },
              ...[0, 1].map((i) => ({ id: "cpu:ai-" + i, name: "区画 " + i, version: 1, specs, cpu: true })),
            ]
          : url.endsWith("account")
            ? {
                credits: 300,
                training: {},
                trophies: 0,
                attack: 1000,
                defense: 1000,
                battles: 0,
                defenses: 0,
              }
            : [],
      );
    };
  }, presets[0]);
  await page.goto("http://127.0.0.1/dusk/");
  const press = (sel) => page.locator(sel).first().press("Enter", { timeout: 5000 });
  const target = () => page.locator("[data-scout]").getAttribute("data-target");
  assert.equal(await page.locator(".lobby .word").count(), 0);
  await press('[data-turn="1"]');
  assert.match(await page.locator("[data-machine]").innerText(), /Bastion/);
  await press("#service");
  assert.equal(await page.locator("[data-k][aria-pressed=true]").getAttribute("data-k"), "Bastion");
  await press("#home");
  await press("#attack");
  assert.match(await page.locator("#attack").innerText(), /検索を中止/);
  await page.keyboard.press("Escape");
  assert.match(await page.locator("#attack").innerText(), /グローバルマッチ/);
  await press("#attack");
  assert.equal(await page.locator("[data-local]").count(), 0);
  await page.evaluate(() => {
    window.disconnect = true;
    window.finish();
  });
  const original = await target();
  await press("[data-next]");
  assert.notEqual(await target(), original);
  await press("[data-next]");
  await press("[data-next]");
  assert.equal(await target(), original);
  await page.evaluate(() => {
    window.disconnect = false;
    dispatchEvent(new Event("online"));
    window.finish();
  });
  await page.waitForTimeout(100);
  console.log(await page.locator(".match-status").innerText(), await target());
  assert.equal(await target(), original);
  await press("[data-refresh]");
  await press("[data-next]");
  const other = await target();
  assert.notEqual(other, original);
  await page.evaluate(() => window.finish());
  await page.waitForTimeout(100);
  console.log(await page.locator(".match-status").innerText(), await target());
  assert.equal(await target(), other);
  await press("[data-refresh]");
  await page.evaluate(() => window.finish());
  await page.waitForTimeout(100);
  console.log(await page.locator(".match-status").innerText(), await target());
  for (let i = 0; i < 2 && !(await page.locator("[data-raid-player]").count()); i++)
    await press("[data-next]");
  assert.equal(await page.locator("[data-raid-player]").count(), 1);
  assert.equal(await target(), "1".repeat(64));
  console.log("Late arrival, interrupted refresh and explicit adoption OK", original, other);
  await page.evaluate(() => (window.normal = true));
  await press(".match [data-back]");
  for (let i = 1; i <= 50; i++) {
    await page.evaluate(() => {
      for (const sel of [
        "#attack",
        "[data-next]",
        "[data-next]",
        ".match [data-back]",
        "#grow",
        "[data-action=home]",
      ]) {
        const button = document.querySelector(sel);
        if (!button?.getClientRects().length) throw Error(sel);
        button.click();
      }
    });
    if (i === 1 || i % 10 === 0) {
      await page.clock.fastForward(100);
      await page.clock.fastForward(15000);
      await page.waitForTimeout(150);
      await cdp.send("HeapProfiler.collectGarbage");
      console.log(
        i,
        await cdp.send("Memory.getDOMCounters"),
        "contexts created",
        await page.evaluate(() => window.contextCount),
      );
    }
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
