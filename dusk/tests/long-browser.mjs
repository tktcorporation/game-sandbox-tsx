// Local static build: BASE=http://127.0.0.1:3857/dusk/ IDS=0,6,11 node tests/long-browser.mjs
// Empty local duo-server: PORT=3121 node tests/long-browser.mjs
// LINKS=1 attempts visible gold rings between engagements.
// Known path, 360° visibility check, stops to aim, heals and reloads in cover.
// Only storage at boot and GL draw calls are intercepted. No writes to the simulation.
// Virtual clock + skipped draws give game time, not a performance or player study.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright-core";
import { runApproach } from "./front-input.mjs";
import { presets } from "../raid.js";
const online = !!process.env.PORT;
const base = online
  ? "http://127.0.0.1:" + process.env.PORT + "/dusk/"
  : process.env.BASE || "http://127.0.0.1:3857/dusk/";
const reaction = Number(process.env.REACTION ?? 0.25);
assert(Number.isFinite(reaction) && reaction >= 0);
const shots = process.env.SHOTS;
if (shots) await mkdir(shots, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
async function run(id) {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 }, reducedMotion: "reduce" });
  const errors = [];
  page.on("pageerror", (e) => {
    console.error(e.message);
    errors.push(e.message);
  });
  await page.clock.install({ time: new Date("2026-01-01T00:00:00Z") });
  await page.clock.pauseAt(new Date("2026-01-01T00:01:00Z"));
  await page.addInitScript(
    ({ specs, id, skip, online }) => {
      const victories = {};
      if (!online) for (let i = 0; i < 12; i++) if (i !== id) victories["ai-" + i] = 10;
      localStorage.setItem(
        "keep.dusk.1",
        JSON.stringify({ specs, victories, records: [], settings: { quality: 0 } }),
      );
      if (skip)
        for (const key of ["drawElements", "drawArrays", "drawElementsInstanced", "drawArraysInstanced"]) {
          const draw = WebGL2RenderingContext.prototype[key];
          WebGL2RenderingContext.prototype[key] = function (...args) {
            if (window.raidTestDraw) return draw.apply(this, args);
          };
        }
    },
    { specs: presets[0], id, skip: !process.env.RENDER, online },
  );
  if (!online) await page.route("**/api/dusk/**", (r) => r.abort());
  await page.goto(base);
  await page.locator("#attack").press("Enter");
  const button = page.locator("[data-scout]");
  const target = await button.getAttribute("data-target");
  if (!online) assert.equal(target, "ai-" + id);
  let receipt;
  if (online)
    page.on("response", (r) => {
      if (r.url().endsWith("/verify")) receipt = r;
    });
  let mx = 480,
    my = 270;
  await page.mouse.move(mx, my);
  await button.press("Enter");
  const stats = await runApproach(page, (p, ms) => p.clock.fastForward(ms), {
    reaction,
    full: true,
    shots,
    id,
    target,
    mx,
    my,
  });
  console.log(JSON.stringify(stats));
  await page.locator(".kr-result").waitFor({ state: "attached" });
  if (online) assert(receipt?.ok(), "server did not verify raid");
  const record = online
    ? (await receipt.json()).record
    : await page.evaluate(() => JSON.parse(localStorage.getItem("keep.dusk.1")).records[0]);
  assert.equal(record.win, stats.end === "win");
  assert.equal(record.time, Math.round(stats.time));
  if (record.win) assert((process.env.DIRECT ? !stats.a && !stats.b : stats.a && stats.b) && stats.core === 1);
  console.log(JSON.stringify({ events: record.events }));
  assert.deepEqual(errors, []);
  await page.close();
}
try {
  for (const id of (process.env.IDS || "0").split(",")) await run(Number(id));
} finally {
  await browser.close();
}
