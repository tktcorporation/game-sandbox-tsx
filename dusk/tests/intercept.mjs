// Stage one valid opponent in practice mode. Aim at the helper's reported
// sensor using real mouse movement. The browser clock controls render cadence,
// and the game state is read only. No network opponent is required.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright-core";
import { problem } from "../base.js";
import { counterTarget } from "../combat.js";

const specs = [{ x: 0, z: 21, type: "Sentinel", yaw: Math.PI, level: 1, patrol: 0 }];
assert.equal(problem(specs), "");
const dir = process.env.SHOTS || "/tmp/four";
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
page.setDefaultTimeout(120000);
const { keyboard, mouse } = page;
const shot = (name) => page.screenshot({ path: dir + "/intercept-" + name + ".jpg", quality: 92 });
const read = () =>
  page.evaluate(() => {
    const {
      t,
      p,
      boxes,
      enemies: [enemy],
      events,
    } = window.game;
    const { x, y, z, yaw, pitch, eye, shield, taken, hits, shots, counters, ads, slide, crouch, vx, vz } = p;
    return {
      t,
      p: { x, y, z, yaw, pitch, eye, shield, taken, hits, shots, counters, ads, slide, crouch, vx, vz },
      enemy,
      boxes,
      events,
    };
  });
async function step(ms) {
  await page.clock.fastForward(ms);
  return read();
}
async function until(test, ms = 112) {
  let state = await read();
  for (let i = 0; i < 18 && !test(state); i++) state = await step(ms);
  assert.ok(test(state), "Missing transition at " + state.t + ": " + state.enemy.state);
  return state;
}
const optic = ({ p, enemy, boxes }) => counterTarget(enemy, { x: p.x, y: p.y + p.eye, z: p.z }, boxes);
let mx = 560,
  my = 315;
async function point({ p }, target) {
  const yaw = Math.atan2(p.x - target.x, p.z - target.z);
  const pitch = Math.atan2(target.y - p.y - p.eye, Math.hypot(p.x - target.x, p.z - target.z));
  const scale = 0.002 * (1 - 0.35 * p.ads);
  await mouse.move((mx += Math.round((p.yaw - yaw) / scale)), (my += Math.round((p.pitch - pitch) / scale)));
}
try {
  await page.addInitScript((specs) => {
    localStorage.setItem("keep.dusk.1", JSON.stringify({ specs, records: [], settings: { quality: 0 } }));
  }, specs);
  await page.clock.install({ time: new Date("2025-04-02T00:00:00Z") });
  // Freeze before navigation to avoid rendering idle background frames in SwiftShader.
  await page.clock.pauseAt(new Date("2025-04-02T00:05:00Z"));
  await page.goto(process.env.BASE || "http://127.0.0.1:3000/");
  await page.locator("#defense").press("Enter");
  const start = page.locator('[data-cmd="play"]');
  await start.waitFor({ state: "attached" });
  await mouse.move(mx, my);
  await start.press("Enter");
  for (let i = 0; i < 12; i++) {
    if (await page.evaluate(() => !!document.pointerLockElement)) break;
    await page.waitForTimeout(100);
  }
  assert.ok(await page.evaluate(() => !!document.pointerLockElement), "Pointer lock");
  console.log("Started practice");

  // Accept the first attack to give the shield refund a measurable effect.
  const hit = await until((g) => g.p.taken > 0, 144);
  assert.equal(hit.p.shield, 53);
  await keyboard.down("Shift");
  await keyboard.down("w");
  await step(192);
  await step(144);
  await keyboard.down("c");
  const sliding = await step(112);
  assert.ok(sliding.p.slide > 0 && -sliding.p.vz > 8);
  await shot("slide");
  await keyboard.up("w");
  await keyboard.up("Shift");
  await keyboard.down("d");
  await mouse.down({ button: "right" });
  const brake = await step(192);
  assert.ok(brake.p.ads > 0.93 && brake.p.crouch && !brake.p.slide);
  assert.ok(brake.p.vx > 1 && Math.abs(brake.p.vz) < 1 && sliding.p.z - brake.p.z < 1);
  await keyboard.up("d");
  await shot("brake");
  const charging = await until((g) => g.enemy.warn > 0.35, 64);
  assert.equal(optic(charging), null);
  const locked = await until((g) => !!optic(g), 80);
  const target = optic(locked);
  await shot("prompt");
  await point(locked, target);
  const aligned = await step(64);
  await point(aligned, target);
  await step(48);
  await shot("aligned");
  await mouse.down();
  await mouse.up();
  const interrupted = await step(48);
  await shot("success");
  assert.equal(interrupted.enemy.state, "interrupted");
  assert.equal(interrupted.p.counters, 1);
  assert.equal(interrupted.p.shield, 59);
  assert.equal(interrupted.p.hits, 1);
  assert.equal(interrupted.p.shots, 1);
  assert.equal(interrupted.enemy.warn, 0);
  assert.equal(interrupted.enemy.aim, null);
  await step(128);
  await shot("feedback");
  await step(176);
  const safe = await step(128);
  assert.equal(safe.p.taken, 22);
  assert.equal(safe.enemy.state, "interrupted");
  // An equally accurate repeat tap during the next warning must not chain-stun.
  const lockedOut = await until((g) => g.enemy.warn > 0 && g.enemy.warn < 0.3);
  assert.equal(optic(lockedOut), null);
  assert.ok(lockedOut.enemy.counterLocked);
  await point(lockedOut, target);
  await step(48);
  await shot("immune");
  await mouse.down();
  await mouse.up();
  const second = await step(48);
  assert.equal(second.p.hits, 2);
  assert.equal(second.p.counters, 1);
  const returned = await until((g) => g.p.taken > 22, 64);
  assert.equal(returned.p.shield, 37);
  assert.equal(returned.enemy.counterLocked, false);
  console.log({
    peak: -sliding.p.vz,
    brakingDistance: sliding.p.z - brake.p.z,
    lateral: brake.p.vx,
    ads: brake.p.ads,
    shield: [hit.p.shield, interrupted.p.shield, returned.p.shield],
    events: returned.events,
  });
  assert.deepEqual(errors, []);
} catch (error) {
  console.error(error.message);
  const g = await read().catch(() => null);
  console.error(g?.t, g?.p, g?.enemy);
  await shot("failure").catch(() => {});
  throw error;
} finally {
  await browser.close();
}
