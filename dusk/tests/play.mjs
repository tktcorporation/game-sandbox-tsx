// Integration test against a running build. Only read the raid state. Real mouse
// and keyboard events drive the browser. This bot knows the layout, checks all
// directions and has no reaction delay. Its score is not a human benchmark.
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { lineClear } from "../combat.js";
import { boxes } from "../map.js";
import { presets } from "../raid.js";

const dir = process.env.SHOTS || "/tmp/keep-play";
await mkdir(dir, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const errors = [];
page.on("pageerror", (e) => {
  errors.push(e.message);
  console.error(e.message);
});
page.on("console", (m) => {
  if (m.type() === "error") console.warn(m.text().slice(0, 256));
});
page.setDefaultTimeout(45000);
const screens = new Set();
async function shot(name) {
  if (screens.has(name)) return;
  screens.add(name);
  await page.screenshot({ path: dir + "/" + name + ".jpg", type: "jpeg", quality: 89 });
}
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const bearing = (a, b) => Math.atan2(a.x - b.x, a.z - b.z);
const delta = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const active = new Set();
async function set(code, on) {
  if (active.has(code) === on) return;
  if (on) active.add(code);
  else active.delete(code);
  const fn = on ? "down" : "up";
  if (code === "left" || code === "right") await page.mouse[fn]({ button: code });
  else await page.keyboard[fn](code);
}
const read = () =>
  page.evaluate(() => {
    const g = window.game;
    if (!g) return null;
    const { p, t, end, core, b } = g;
    const enemies = g.enemies.map(({ x, y, z, h, hp, type, state }) => ({ x, y, z, h, hp, type, state }));
    return { p, t, end, core, b, enemies, lock: !!document.pointerLockElement };
  });
const route = [
  [0, 28],
  [22, 28],
  [22, 0.5],
  [22, -11],
  [25, -14],
  [25, -22],
  [19, -24.8],
  [9, -24.8],
  [9, -29],
  [0, -30],
];
async function pilot() {
  let mx = 480,
    my = 270,
    index = 0,
    last = -1,
    when = 0;
  await page.mouse.move(mx, my);
  while (true) {
    const g = await read();
    if (!g || g.end) return g;
    const { p, t, enemies, b, core } = g;
    if (!g.lock) throw Error("Pointer Lock lost during raid");
    if (t === last) {
      await page.waitForFunction((previous) => !window.game || game.end || game.t !== previous, last);
      continue;
    }
    last = t;
    if (t >= when) {
      console.log(
        t.toFixed(2),
        index,
        p.x.toFixed(2),
        p.z.toFixed(2),
        p.hp,
        p.shield.toFixed(1),
        p.kills,
        p.shots,
        b,
        core.toFixed(2),
      );
      when = t + 1;
    }
    const eye = { x: p.x, y: p.y + p.eye, z: p.z };
    const enemy = enemies
      .filter(
        (e) => e.hp > 0 && dist(p, e) < 23 && lineClear(eye, { x: e.x, y: e.y + e.h * 0.6, z: e.z }, boxes),
      )
      .sort((a, b) => dist(p, a) - dist(p, b))[0];
    const goal = { x: route[index][0], z: route[index][1] };
    const d = dist(p, goal);
    const near = d < (index === 2 ? 1.7 : index === route.length - 1 ? 2.5 : 1.2);
    if (near && (index !== 2 || b) && index < route.length - 1) {
      index++;
      continue;
    }
    const focus = enemy || goal;
    const yaw = bearing(p, focus);
    const pitch = enemy ? Math.atan2(enemy.y + enemy.h * 0.6 - eye.y, dist(p, enemy)) : 0;
    const diff = delta(p.yaw - yaw);
    const sens = 0.002 * (1 - 0.35 * p.ads);
    const dx = Math.round(diff / sens),
      dy = Math.round((p.pitch - pitch) / sens);
    const moving = !enemy && !near && Math.abs(diff) < 0.44;
    const shoot = !!enemy && Math.abs(diff) < 0.09 && Math.abs(p.pitch - pitch) < 0.1;
    const heal = p.med > 0 && p.hp < 68;
    await Promise.all([
      set("w", moving),
      set("Shift", moving && d > 6 && !heal),
      set("e", heal),
      (dx || dy) && (enemy || !near) && page.mouse.move((mx += dx), (my += dy)),
      set("right", !!enemy),
      set("left", shoot && !heal),
    ]);
    if (p.sprint && p.y > 1.5) await shot("sprint");
    if (!b && index === 0 && near) await shot("relay");
    if (p.ads > 0.95 && enemy) await shot("ads");
    if (p.hits > 0 && enemy) await shot("contact");
    if (core > 0.3) await shot("core");
  }
}

try {
  // Low quality is a normal preference to limit SwiftShader cost.
  await page.addInitScript((specs) => {
    if (!localStorage.getItem("keep.dusk.1"))
      localStorage.setItem("keep.dusk.1", JSON.stringify({ specs, records: [], settings: { quality: 0 } }));
  }, presets[0]);
  await page.goto(process.env.BASE || "http://localhost:3000/");
  await page.locator("#attack").waitFor();
  await page.waitForTimeout(480);
  await shot("home");
  await page.locator("#attack").click();
  await page.locator("[data-scout]").waitFor();
  await page.waitForTimeout(480);
  await shot("scout");
  await page.locator('[data-scout]').click();
  await page.waitForFunction(() => window.game?.p?.ammo > 0 && document.pointerLockElement);
  await shot("default-start");
  // Count actual animation callbacks. The application limits physics catch-up
  // after long stalls, so simulation deltas cannot be used to measure frame time.
  await page.evaluate(() => {
    window.sampleTimes = [];
    function collect(now) {
      sampleTimes.push(now);
      if (window.game && !game.end) requestAnimationFrame(collect);
    }
    requestAnimationFrame(collect);
  });
  const end = await pilot();
  await page.locator(".kr-data").waitFor();
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.waitForTimeout(650);
  await shot(end?.end === "win" ? "victory" : "result");
  const perf = await page.evaluate(() => {
    const deltas = sampleTimes.slice(1).map((t, i) => t - sampleTimes[i]);
    const ordered = deltas.slice().sort((a, b) => a - b);
    const frames = window.framesDusk || [];
    const mean = (a) => a.reduce((a, b) => a + b, 0) / a.length;
    return {
      samples: ordered.length,
      avgMs: mean(ordered),
      worstMs: ordered.at(-1),
      p99Ms: ordered[Math.floor(ordered.length * 0.99)],
      fps: 1000 / mean(ordered),
      simMs: mean(frames.map((f) => f[1])),
      drawCalls: mean(frames.map((f) => f[2])),
      triangles: mean(frames.map((f) => f[3])),
      textures: Math.max(...frames.map((f) => f[4])),
    };
  });
  console.log("Chromium / SwiftShader, 960x540 low, including test capture pauses", perf);
  const result = await page.evaluate(() => JSON.parse(localStorage.getItem("keep.dusk.1")).records[0]);
  console.log(
    "outcome",
    result.win,
    result.time,
    result.accuracy,
    result.kills,
    result.reward,
    result.events,
  );
  assert.ok(result.win && result.b && result.core === 1);
  await page.getByRole("button", { name: "再挑戦" }).click();
  await page.waitForFunction(() => game.t < 10 && game.p.hp === 100 && game.p.ammo === 30 && game.core === 0);
  await page.keyboard.press("Escape");
  await page.locator("#exit").click();
  await page.locator(".kr-data").waitFor();
  await page.waitForTimeout(650);
  await shot("retreat");
  const db = await page.evaluate(() => JSON.parse(localStorage.getItem("keep.dusk.1")));
  assert.equal(db.records.length, 2);
  assert.equal(db.records[0].cause, "撤退");
  assert.equal(db.credits, 300 + result.reward);
  assert.deepEqual(errors, []);
} catch (error) {
  console.error((await page.locator("body").innerText()).slice(0, 500), await read().catch(() => null));
  await shot("error").catch(() => {});
  throw error;
} finally {
  await browser.close();
}
