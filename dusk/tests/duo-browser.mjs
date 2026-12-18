import { runApproach } from "./front-input.mjs";
import { westCrossing } from "./street-point.mjs";
// Start duo-server.mjs with an empty local database. Two independent browser
// profiles share only the service. The defender has no open tab during the raid.
import { chromium } from "playwright-core";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
import { presets } from "../raid.js";

const win = process.env.WIN === "1";
const dir = process.env.SHOTS || "/tmp/duo";
const base = "http://127.0.0.1:" + (process.env.PORT || 3121) + "/dusk/";
await mkdir(dir, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
const errors = [];
const viewport = { width: 1120, height: 680 };
const step = (page, ms = 100) => page.clock.fastForward(ms);
const enter = (page, selector) => page.locator(selector).press("Enter");
const wait = (page, selector) => page.locator(selector).waitFor({ state: "attached" });
async function snap(page, name) {
  await step(page);
  await page.evaluate(() => {
    for (const a of document.getAnimations()) {
      if (Number.isFinite(a.effect?.getTiming().iterations)) a.finish();
    }
  });
  await page.screenshot({ path: dir + "/" + name + ".jpg", quality: 90 });
  console.log(name);
}

async function request(page, action, perform) {
  const [response] = await Promise.all([
    page.waitForResponse((r) => r.url().endsWith("/api/dusk/" + action)),
    perform(),
  ]);
  const body = await response.json();
  assert.ok(response.ok(), action + " " + response.status() + " " + JSON.stringify(body));
  console.log(action, response.status());
  return body;
}

async function open(ctx, specs = presets[0]) {
  const page = await ctx.newPage();
  page.setDefaultTimeout(420000);
  page.on("pageerror", (e) => {
    console.error(e);
    errors.push(e.message);
  });
  await page.clock.install({ time: new Date("2026-04-02T00:00:00Z") });
  await page.clock.pauseAt(new Date("2026-04-02T00:10:00Z"));
  await page.addInitScript((specs) => {
    if (!localStorage.getItem("keep.dusk.1"))
      localStorage.setItem("keep.dusk.1", JSON.stringify({ specs, records: [], settings: { quality: 0 } }));
  }, specs);
  const opponents = await request(page, "opponents", () => page.goto(base));
  await wait(page, "#attack");
  await step(page);
  return { page, opponents };
}

// WIN=1 starts at the default spawn, then traverses the alley to join the west route.
// No direct changes to the clocked simulation, result, currency or training.
async function takeCore(b) {
  const { paths } = await import("./map.mjs");
  const run = async () => {
    await b.keyboard.down("Shift");
    await b.keyboard.down("w");
  };
  const stop = async () => {
    await b.keyboard.up("w");
    await b.keyboard.up("Shift");
  };
  await b.setViewportSize({ width: 560, height: 340 });
  if (process.env.FAST) await b.evaluate(() => {
    for (const key of ["drawElements", "drawArrays", "drawElementsInstanced", "drawArraysInstanced"]) {
      const draw = WebGL2RenderingContext.prototype[key];
      WebGL2RenderingContext.prototype[key] = function (...args) {
        if (!window.skipApproachDraw) return draw.apply(this, args);
      };
    }
    window.skipApproachDraw = true;
  });
  const reached = await runApproach(b, step);
  if (process.env.FAST) await b.evaluate(() => { window.skipApproachDraw = false; });
  assert(!reached.end, JSON.stringify(reached));
  await run();
  for (const [x, z] of [[0, 28], ...paths[1].slice(0, 8), [0, -11], [22, -11], ...paths[2]]) {
    for (let i = 0; ; i++) {
      const current = await b.evaluate(
        ([x, z]) => {
          const { p } = game;
          const delta = Math.atan2(p.x - x, p.z - z) - p.yaw;
          const movementX = Math.round(-Math.atan2(Math.sin(delta), Math.cos(delta)) / 0.002);
          dispatchEvent(new MouseEvent("mousemove", { movementX, buttons: 1 }));
          return { dist: Math.hypot(p.x - x, p.z - z), x: p.x, z: p.z, t: game.t };
        },
        [x, z],
      );
      if (current.dist < 0.62) break;
      assert.ok(i < 16, "Stuck toward " + [x, z] + JSON.stringify(current));
      await step(b, Math.min(250, Math.round((current.dist / 7.65) * 1000)));
    }
    console.log("Waypoint", x, z);
    if (z === 0) {
      await stop();
      for (let i = 0; i < 14; i++) await step(b, 250);
      assert.ok(await b.evaluate((x) => (x < 0 ? game.a : game.b), x));
      await run();
    }
  }
  await stop();
  await b.setViewportSize(viewport);
  await snap(b, "raid");
  for (let i = 0; i < 25 && !(await b.evaluate(() => game.end)); i++) await step(b, 250);
  assert.equal(await b.evaluate(() => game.end), "win");
}

async function publish(page) {
  await enter(page, "[data-cmd=save]");
  const result = await request(page, "publish", () => enter(page, "[data-cmd=confirm]"));
  await wait(page, "[data-cmd=save]:enabled");
  return result;
}

try {
  const defender = await browser.newContext({ viewport, deviceScaleFactor: process.env.TINY ? 0.25 : 1 });
  const attacker = await browser.newContext({ viewport, deviceScaleFactor: process.env.TINY ? 0.25 : 1 });
  const { page: a } = await open(defender, win ? [{ ...presets[0][0], x: 22, z: 12 }] : presets[0]);
  await enter(a, "#defense");
  const first = await publish(a);
  await snap(a, "published");
  await a.close();
  assert.equal(defender.pages().length, 0);

  const { page: b, opponents } = await open(attacker);
  assert.ok(opponents.some((t) => t.id === first.id && t.version === first.version));
  assert.equal(await b.locator("#versus").count(), 0);
  await enter(b, "#attack");
  await wait(b, "[data-scout]");
  for (let i = 0; i < 2 && !(await b.locator("[data-raid-player]").count()); i++)
    await enter(b, "[data-next]");
  const selected = () => b.locator("[data-scout]").getAttribute("data-target");
  assert.equal(await selected(), first.id);
  assert.equal(await b.locator("[data-entry]").count(), 0);
  await snap(b, "candidates");
  assert.equal(await b.locator("[data-preview], [data-roster], .match-map").count(), 0);
  assert.equal(await selected(), first.id);
  // One user gesture must produce both receipts without a confirmation.
  await request(b, "deploy", () => request(b, "begin", () => enter(b, "[data-scout]")));
  assert.equal(await b.locator("#deploy").count(), 0);
  await b.waitForFunction(() => !!window.game);
  if (win) {
    const receipt = await request(b, "verify", () => takeCore(b));
    assert.ok(receipt.record.win && receipt.record.a && receipt.record.b && receipt.record.entry === 0);
    console.log("Verified win", receipt.reward, receipt.record.time, receipt.delta);
    await wait(b, ".kr-workshop");
    await snap(b, "win");
    await enter(b, ".kr-workshop");
    const bought = await request(b, "train", () => enter(b, "[data-train=dash]"));
    assert.equal(bought.training.dash, 1);
    assert.equal(bought.credits, 300 + receipt.reward - 150);
    await snap(b, "training");
    await enter(b, "[data-action=units]");
    const unit = await request(b, "train", () => enter(b, "#level"));
    assert.equal(unit.training.Sentinel, 1);
    assert.equal(unit.credits, bought.credits - 100);
    await snap(b, "unit");
  } else {
    const start = await b.evaluate(() => game.p.z);
    await b.keyboard.down("w");
    for (let i = 0; i < 6; i++) await step(b, 200);
    await b.keyboard.up("w");
    assert.ok((await b.evaluate(() => game.p.z)) < start - 2, "W advances the attacker");
    await snap(b, "raid");
    await b.keyboard.press("Escape");
    if (process.env.RECOVER) {
      const position = await b.evaluate(() => game.p.z);
      await b.reload();
      await enter(b, "#pending");
      await enter(b, "#continue");
      assert.equal(await b.evaluate(() => game.p.z), position);
      await b.keyboard.press("Escape");
      await b.route("**/api/dusk/verify", (route) => route.abort());
      await enter(b, "#exit");
      await wait(b, "#resend");
      await b.unroute("**/api/dusk/verify");
      await b.reload();
      await request(b, "verify", () => enter(b, "#pending"));
    } else await request(b, "verify", () => enter(b, "#exit"));
    await snap(b, "retreat");
  }
  await b.close();

  const { page: back } = await open(defender);
  const reports = await request(back, "inbox", () => enter(back, "#history"));
  assert.equal(reports.length, 1);
  assert.equal(reports[0].win, win);
  assert.ok(reports[0].verified);
  assert.ok(reports[0].path.length > 1);
  await back.getByRole("button", { name: "防衛", exact: true }).press("Enter");
  for (const selector of [".kr-context", ".kr-practice", ".kr-edit"]) {
    await wait(back, selector);
    assert.ok(await back.locator(selector).isVisible(), selector);
  }
  await snap(back, "defense");
  await enter(back, ".kr-edit");
  await wait(back, "[data-cmd=save]");
  await step(back);
  const label = back
    .locator(".tac-map span")
    .filter({ hasText: /Sentinel ·|01 歩哨/ })
    .first();
  await label.click({ force: true });
  if (win) {
    // Move the isolated eastern sentry to the west crossing on the highlighted path.
    await westCrossing(back);
  } else await enter(back, "[data-cmd=rotate]");
  await enter(back, "[data-cmd=draft]");
  if (win) await wait(back, ".tac-compare");
  else {
    assert.ok(reports[0].path.every(([,z]) => z > 40));
    assert.equal(await back.locator(".tac-compare").count(), 0, "no invented base sightlines for an outer retreat");
  }
  await snap(back, "compare");
  if (win) {
    const comparison = await back.locator(".tac-compare").textContent();
    console.log(comparison);
    assert.match(comparison, /なし → [0-9.]+秒/);
  }
  if (win) {
    const before = await back.locator(".tac-compare").textContent();
    await enter(back, "[data-cmd=rotate]");
    const changed = await back.locator(".tac-compare").textContent();
    await enter(back, "[data-cmd=play]");
    await step(back);
    assert.equal(await back.evaluate(() => game.entry), 0);
    await back.keyboard.press("Escape");
    await enter(back, "#exit");
    await enter(back, ".kr-scout");
    await step(back);
    assert.equal(await back.locator(".tac-compare").textContent(), changed);
    await back.keyboard.press("Control+z");
    assert.equal(await back.locator(".tac-compare").textContent(), before);
    await snap(back, "restored");
  }
  const updated = await publish(back);
  assert.equal(first.id, updated.id);
  assert.ok(updated.version > first.version);
  const changed = await back.evaluate(() => JSON.parse(localStorage.getItem("keep.dusk.1")).specs);
  assert.notDeepEqual(changed, reports[0].specs);
  await snap(back, "republished");
  await enter(back, "[data-cmd=hide]");
  await request(back, "hide", () => enter(back, "[data-cmd=confirm]"));
  const { page: check, opponents: after } = await open(attacker);
  assert(!after.some((t) => t.id === first.id));
  await check.close();
  assert.deepEqual(errors, []);
  console.log("Two guests, offline defender, movement, settlement, defense report and revised base passed");
} finally {
  await browser.close();
}
