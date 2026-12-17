// Main raid renderer + simulation, with one legal practice-base placement.
// Only local guest data is staged. All actions use real keyboard/mouse input.
// Advance Chromium's clock between inputs; never modify game state.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright-core";
import { problem } from "../base.js";

const specs = [{ x: 0, z: 21, type: "Hound", yaw: Math.PI, level: 1, patrol: 0 }];
assert.equal(problem(specs), "");
const dir = process.env.SHOTS || "/tmp";
await mkdir(dir, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
const page = await browser.newPage({ viewport: { width: 1120, height: 630 } });
const errors = [];
page.on("pageerror", (e) => {
  errors.push(e.message);
  console.error(e.message);
});
page.setDefaultTimeout(25000);
const shot = (name) => page.screenshot({ path: dir + "/hound-" + name + ".jpg", quality: 92 });
const { keyboard, mouse } = page;
const read = () =>
  page.evaluate(() => {
    const {
      p,
      t,
      enemies: [e],
    } = window.game;
    const { x, y, z, eye, pitch, yaw, shield, taken, evades, cool, kills, hits, charge } = p;
    return {
      t,
      x,
      y,
      z,
      eye,
      pitch,
      yaw,
      shield,
      taken,
      evades,
      cool,
      kills,
      hits,
      charge,
      state: e.state,
      warn: e.warn,
      aim: e.aim,
      ex: e.x,
      ez: e.z,
      hp: e.hp,
    };
  });
async function step(ms) {
  await page.clock.fastForward(ms);
  return read();
}
async function until(test, ms = 120) {
  let state = await read();
  for (let i = 0; i < 25 && !test(state); i++) state = await step(ms);
  assert.ok(test(state), "Unexpected Hound state " + JSON.stringify(state));
  return state;
}
let mx = 560,
  my = 315;
async function aim() {
  const p = await read();
  const yaw = Math.atan2(p.x - p.ex, p.z - p.ez);
  const pitch = Math.atan2(0.61 - p.y - p.eye, Math.hypot(p.x - p.ex, p.z - p.ez));
  await mouse.move((mx += Math.round((p.yaw - yaw) / 0.002)), (my += Math.round((p.pitch - pitch) / 0.002)));
}
try {
  await page.addInitScript((specs) => {
    localStorage.setItem("keep.dusk.1", JSON.stringify({ specs, records: [], settings: { quality: 1 } }));
  }, specs);
  await page.clock.install({ time: new Date("2025-04-02T00:00:00Z") });
  await page.goto(process.env.BASE || "http://127.0.0.1:3000/");
  await page.locator("#defense").click();
  const start = page.locator('[data-cmd="play"]');
  await start.waitFor();
  await page.clock.pauseAt(new Date("2025-04-02T00:02:00Z"));
  await mouse.move(mx, my);
  await start.press("Enter");
  await page.waitForFunction(() => window.game && document.pointerLockElement, null, { polling: 50 });
  await keyboard.press("2");
  await until((p) => p.state === "warn", 160);
  await aim();
  const warning = await step(64);
  await shot("warning");
  assert.ok(warning.warn > 0.4);
  const locked = await until((p) => p.warn < 0.32, 80);
  await shot("locked");
  assert.ok(locked.warn > 0 && locked.taken === 0);
  const launch = await until((p) => p.state === "lunge", 80);
  assert.deepEqual(launch.aim, locked.aim);
  await shot("lunge");
  const hit = await until((p) => p.state === "recover", 64);
  assert.equal(hit.shield, 50);
  assert.equal(hit.taken, 25);
  await shot("hit");
  console.log("Standing", {
    warn: warning.t,
    locked: locked.t,
    launch: launch.t,
    hit: hit.t,
    shield: hit.shield,
  });

  // On its second attack, cross the committed path. A credited dodge returns
  // ten shield and removes two seconds from the movement ability cooldown.
  await until((p) => p.state === "warn");
  const second = await until((p) => p.warn < 0.2, 48);
  await keyboard.down("d");
  await step(64);
  await keyboard.press("q");
  await step(48);
  await keyboard.up("d");
  const avoided = await until((p) => p.state === "recover", 48);
  assert.deepEqual(avoided.aim, second.aim);
  assert.equal(avoided.taken, 25);
  assert.equal(avoided.evades, 1);
  assert.equal(avoided.shield, 60);
  assert.ok(avoided.cool > 2 && avoided.cool < 3);
  await aim();
  await step(64);
  await aim();
  await step(48);
  await shot("recovery");
  await mouse.down();
  await step(176);
  await aim();
  const counter = await step(176);
  assert.equal(counter.state, "recover");
  assert.ok(counter.charge > 0.5);
  await shot("counter");
  await step(144);
  const killed = await step(80);
  await mouse.up();
  await shot("kill");
  assert.equal(killed.kills, 1);
  assert.equal(killed.taken, 25);
  assert.equal(killed.hits, 1);
  console.log("Dodge", {
    t: avoided.t,
    shield: avoided.shield,
    cool: avoided.cool,
    counter: counter.t,
    kill: killed.t,
  });
  assert.deepEqual(errors, []);
} catch (error) {
  console.error(await read().catch(() => null));
  await shot("failure").catch(() => {});
  throw error;
} finally {
  await browser.close();
}
