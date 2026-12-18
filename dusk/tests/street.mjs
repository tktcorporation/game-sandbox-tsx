import { measureUI } from "./measure.mjs";
import { chromium } from "playwright-core";
import { presets } from "../raid.js";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
const dir = process.env.SHOTS || "/tmp/streets";
await mkdir(dir, { recursive: true });
const b = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
try {
  const p = await b.newPage({
    viewport: { width: 1366, height: 768 },
    deviceScaleFactor: Number(process.env.DPR || 1),
    reducedMotion: "reduce",
  });
  const errors = [];
  p.on("pageerror", (e) => {
    errors.push(e.message);
    console.log(e.message);
  });
  p.on("console", (e) => {
    if (e.type() === "error") console.log(e.text().slice(0, 500));
  });
  p.setDefaultTimeout(60000);
  await p.addInitScript((specs) => {
    localStorage.setItem("keep.dusk.1", JSON.stringify({ specs, records: [], settings: { quality: 0 } }));
    const fn = window.fetch;
    window.fetch = (url, o) =>
      typeof url === "string" && url.startsWith("/api/dusk/")
        ? url.endsWith("opponents") ? Promise.reject(new Error("offline")) : Promise.resolve(Response.json(url.endsWith("account") ? { training: {}, credits: 300 } : []))
        : fn(url, o);
  }, presets[0]);
  await p.clock.install({ time: new Date("2026-04-01T00:00:00Z") });
  await p.clock.pauseAt(new Date("2026-04-01T00:03:00Z"));
  if (process.env.DIST)
    await p.route("**/*", (r) => {
      const path = new URL(r.request().url()).pathname;
      return r.fulfill({ path: process.env.DIST + (path === "/" ? "/index.html" : path) });
    });
  await p.goto(process.env.BASE || "http://127.0.0.1:3899/");
  const press = (sel) => p.locator(sel).first().press("Enter");
  const shot = async (name) => {
    await p.clock.fastForward(300);
    await p.clock.fastForward(300);
    await p.evaluate(() =>
      document.getAnimations().forEach((a) => {
        if (Number.isFinite(a.effect?.getTiming().iterations)) a.finish();
      }),
    );
    const measurement = await measureUI(p, (await p.locator(".tac").count()) ? "edit" : "scout");
    console.log(name, measurement.percent, measurement.overflow);
    if (!process.env.NOSHOT) await p.screenshot({ path: dir + "/" + name + ".jpg", quality: 91 });
  };
  if (!process.env.ATTACK) {
    await press("#defense");
    await p.waitForSelector(".tac-map canvas", { state: "attached" });
    await shot("edit");
    await press('[data-unit="0"]');
    await shot("select");
    await p.setViewportSize({ width: 844, height: 390 });
    await shot("small");
    await p.keyboard.press("Escape");
    await press("[data-cmd=home]");
  }
  await press("#attack");
  await p.setViewportSize({ width: 844, height: 390 });
  await shot("targets-small");
  await p.setViewportSize({ width: 1366, height: 768 });
  await shot("targets");
  assert.equal(await p.locator(".match-glance canvas").count(), 1);
  const first = await p.locator("[data-scout]").getAttribute("data-target");
  await press("[data-next]");
  const other = await p.locator("[data-scout]").getAttribute("data-target");
  assert.notEqual(first, other);
  assert.equal(await p.locator("[data-name]").getAttribute("data-target"), other);
  await shot("change");
  assert.equal(
    await p
      .locator(".match-map,[data-preview],[data-pin],[data-compare],[data-rival-unit]")
      .count(),
    0,
  );
  await press("[data-school]");
  await press("[data-action=go]");
  assert.equal(await p.locator("[data-scout]").getAttribute("data-target"), other);
  await press("[data-scout]");
  assert.equal(await p.evaluate(() => game.entry), 0);
  assert.deepEqual(errors, []);
} finally {
  await b.close();
}
