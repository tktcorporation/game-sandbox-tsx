import { runApproach } from "./front-input.mjs";
// Serve production assets at BASE. Inject only a pre-unlocked career before boot.
// Use the usual input handlers, menus, collisions and clocked 120 Hz ticks.
// Fast mode discards GL draws on SwiftShader. Do not infer FPS or visual quality.
// The pilot knows the streets and checks all directions, with a reaction delay.
// It stops to fire, never heals or jumps, and does not aim for interrupts or weak spots.
// Set BASELINE=1 only for builds without district rules.
// IDS=1,2,4 ROUTES=center,A,B SHOTS=/tmp/dusk-raids node tests/raids-browser.mjs
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright-core";
import { districts } from "../districts.js";
import { boxes } from "../map.js";
import { lineClear } from "../combat.js";
import { presets } from "../raid.js";
import { paths } from "./map.mjs";

const routes = {
  center: paths[0],
  A: [[3, 13], [-23, 13], ...paths[1].slice(4)],
  B: [[0, 28.3], [22, 28.3], ...paths[2]],
};
const reaction = Number(process.env.REACTION ?? 0.25);
assert(Number.isFinite(reaction) && reaction >= 0);
const shots = process.env.SHOTS;
if (shots) await mkdir(shots, { recursive: true });
const b = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
const page = await b.newPage({ viewport: { width: 960, height: 540 }, reducedMotion: "reduce" });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const press = (sel) => page.locator(sel).press("Enter");
const step = (ms) => page.clock.fastForward(ms);
const held = new Set();
async function set(code, on) {
  if (held.has(code) === on) return;
  if (on) held.add(code);
  else held.delete(code);
  const fn = on ? "down" : "up";
  if (code === "left" || code === "right") await page.mouse[fn]({ button: code });
  else await page.keyboard[fn](code);
}
async function run(id, route) {
  const path = routes[route];
  assert(path);
  await page.evaluate((id) => {
    const save = JSON.parse(localStorage.getItem("keep.dusk.1"));
    save.victories = Object.fromEntries(Array.from({length:12},(_,i)=>["ai-"+i,10]));
    delete save.victories["ai-"+id];
    delete save.lastTarget;
    localStorage.setItem("keep.dusk.1", JSON.stringify(save));
  },id);
  await page.reload();
  await press("#attack");
  assert.equal(await page.locator("[data-scout]").getAttribute("data-target"), "ai-" + id);
  await press("[data-scout]");
  await page.waitForFunction(() => !!document.pointerLockElement, null, { polling: 50 });
  const district = await page.evaluate(() => !!game.district);
  if (!process.env.BASELINE) assert.equal(district, true);
  if (await page.evaluate(() => game.rules >= 4)) {
    ({ mx, my } = await runApproach(page, (_, ms) => step(ms), { reaction, mx, my }));
  }
  const captured = new Set();
  let pending, firstUplink;
  let index = 0,
    lastTarget = -1,
    ready = 0;
  for (let stepIndex = 0; stepIndex < 3600; stepIndex++) {
    await step(100);
    if (pending) {
      await page.screenshot({ path: shots + "/" + id + "-" + route + "-" + pending + ".jpg", quality: 90 });
      await page.evaluate(() => {
        window.raidTestDraw = false;
      });
      pending = null;
    }
    const { p, t, end, core, a, b, enemies, lock } = await page.evaluate(() => {
      const { p, t, end, core, a, b, enemies } = game;
      return {
        p,
        t,
        end,
        core,
        a,
        b,
        enemies: enemies.map(({ x, y, z, h, hp, state, callAt, shared }) => ({
          x,
          y,
          z,
          h,
          hp,
          state,
          callAt,
          shared,
        })),
        lock: !!document.pointerLockElement,
      };
    });
    if (end) {
      for (const code of [...held]) await set(code, false);
      const r = await page.evaluate(() => JSON.parse(localStorage.getItem("keep.dusk.1")).records[0]);
      assert.equal(r.entry, 0);
      assert.equal(r.name, districts[id].name);
      assert.equal(r.win, end === "win");
      console.log(
        JSON.stringify({
          id,
          route,
          district,
          reaction,
          firstUplink,
          shared: enemies.reduce((sum, e) => sum + (e.shared || 0), 0),
          name: r.name,
          end,
          time: +t.toFixed(2),
          damage: p.taken,
          kills: p.kills || 0,
          shots: p.shots || 0,
          hits: p.hits || 0,
          a,
          b,
          core: +core.toFixed(2),
          index,
          events: r.events,
        }),
      );
      await page.getByRole("button", { name: "ホーム", exact: true }).press("Enter");
      return;
    }
    assert(lock);
    if (enemies.some((e) => e.callAt > t)) firstUplink ??= +t.toFixed(2);
    const eye = { x: p.x, y: p.y + p.eye, z: p.z };
    const dist = (x, z) => Math.hypot(x - p.x, z - p.z);
    let range = 19,
      target = -1;
    for (const [i, e] of enemies.entries()) {
      if (e.hp <= 0 || e.state === "disabled") continue;
      const d = dist(e.x, e.z);
      if (d < range && lineClear(eye, { x: e.x, y: e.y + e.h * 0.62, z: e.z }, boxes)) {
        range = d;
        target = i;
      }
    }
    if (target !== lastTarget) ready = t + reaction;
    lastTarget = target;
    const enemy = enemies[target];
    const [x, z] = path[index];
    const near = dist(x, z) < (index === path.length - 1 ? 2 : 0.72);
    if (near && index < path.length - 1 && (z !== 0 || (route === "A" ? a : b))) index++;
    const yaw = Math.atan2(p.x - (enemy?.x ?? x), p.z - (enemy?.z ?? z));
    const pitch = enemy ? Math.atan2(enemy.y + enemy.h * 0.62 - eye.y, range) : 0;
    const turn = Math.atan2(Math.sin(p.yaw - yaw), Math.cos(p.yaw - yaw));
    const sens = 0.002 * (1 - p.ads * 0.35);
    if (enemy || !near)
      await page.mouse.move((mx += Math.round(turn / sens)), (my += Math.round((p.pitch - pitch) / sens)));
    await set("w", !enemy && !near && Math.abs(turn) < 0.6);
    await set("Shift", !enemy && !near);
    await set("right", !!enemy);
    await set("left", !!enemy && t >= ready);
    if (shots) {
      const stage = enemies.some((e) => e.callAt > t + 0.15)
        ? "uplink"
        : core > 0.2
          ? "core"
          : enemy && p.ads > 0.9
            ? "fight"
            : "";
      if (stage && !captured.has(stage)) {
        captured.add(stage);
        pending = stage;
        await page.evaluate(() => {
          window.raidTestDraw = true;
        });
      }
    }
    if (process.env.TRACE && stepIndex % 10 === 0)
      console.error(t, index, p.x, p.z, p.yaw, p.hp, target, p.shots, core);
  }
  assert.fail("raid did not end");
}
let mx = 480,
  my = 270;
try {
  await page.clock.install({ time: new Date("2026-01-01T00:00:00Z") });
  await page.clock.pauseAt(new Date("2026-01-01T00:01:00Z"));
  await page.addInitScript(
    ({ specs, fast }) => {
      const victories = Object.fromEntries(
        [0, 1, 2, 3, 4, 5, 6, 7].map((i) => ["ai-" + i, i < 3 ? 10 : i < 6 ? 15 : 20]),
      );
      if (!localStorage.getItem("keep.dusk.1")) localStorage.setItem(
        "keep.dusk.1",
        JSON.stringify({ specs, victories, records: [], settings: { quality: 0 } }),
      );
      if (fast)
        for (const fn of ["drawElements", "drawArrays", "drawElementsInstanced", "drawArraysInstanced"]) {
          const draw = WebGL2RenderingContext.prototype[fn];
          WebGL2RenderingContext.prototype[fn] = function (...args) {
            if (window.raidTestDraw) return draw.apply(this, args);
          };
        }
    },
    { specs: presets[0], fast: !process.env.RENDER },
  );
  await page.goto(process.env.BASE || "http://127.0.0.1:3857/dusk/");
  await page.mouse.move(mx, my);
  for (const id of (process.env.IDS || "1,2,4").split(",")) {
    for (const route of (process.env.ROUTES || "center").split(",")) await run(+id, route);
  }
  assert.deepEqual(errors, []);
} finally {
  await b.close();
}
