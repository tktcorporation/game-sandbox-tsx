import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";

// Input events go through Chromium. The exposed model is only read, never mutated.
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
page.setDefaultTimeout(12000);
const dir = process.env.SHOTS || "/tmp/keep-range";
await mkdir(dir, { recursive: true });
const shot = (name) => page.screenshot({ path: dir + "/" + name + ".png" });
const state = () =>
  page.evaluate(() => {
    const {
      x,
      y,
      z,
      yaw,
      pitch,
      ads,
      sprint,
      slide,
      ground,
      vx,
      vz,
      ammo,
      slot,
      reload,
      kills,
      hits,
      shots,
      cool,
    } = window.game.p;
    return {
      x,
      y,
      z,
      yaw,
      pitch,
      ads,
      sprint,
      slide,
      ground,
      vx,
      vz,
      ammo,
      slot,
      reload,
      kills,
      hits,
      shots,
      cool,
      locked: !!document.pointerLockElement,
    };
  });
const wait = async (label, predicate, arg) => {
  await page.waitForFunction(predicate, arg);
  console.log(
    label,
    JSON.stringify(await state(), (_, v) => (typeof v === "number" ? Number(v.toFixed(3)) : v)),
  );
};
const k = page.keyboard,
  m = page.mouse;
const tap = async (key, label, predicate) => {
  await k.down(key);
  await wait(label, predicate);
  await k.up(key);
};
try {
  await page.goto(new URL("?range", process.env.BASE || "http://localhost:3000/").href);
  await page.locator("#play").click();
  await wait("spawn", () => window.game?.p?.ammo > 0);
  await shot("spawn");
  const start = await state();
  await m.down({ button: "right" });
  await wait("ads", () => game.p.ads > 0.95);
  await shot("ads");
  await m.down();
  await wait("kill", () => game.p.kills >= 1);
  await m.up();
  // Track the moving range target through real mouse deltas. No writes to the model.
  let mx = 480,
    my = 270;
  await m.move(mx, my);
  await m.down();
  for (let i = 0; i < 160; i++) {
    const { dx, dy, shots, hits } = await page.evaluate(async () => {
      await new Promise(requestAnimationFrame);
      const { p, enemies } = game,
        e = enemies[2];
      const yaw = Math.atan2(p.x - e.x, p.z - e.z);
      const pitch = Math.atan2(e.y + e.h * 0.64 - p.y - p.eye, Math.hypot(p.x - e.x, p.z - e.z));
      return {
        dx: Math.round((p.yaw - yaw) / 0.0013),
        dy: Math.round((p.pitch - pitch) / 0.0013),
        shots: p.shots,
        hits: p.hits,
      };
    });
    if (hits >= 14 || shots >= 25) break;
    await m.move((mx += dx), (my += dy));
  }
  await m.up();
  await wait("tracking", () => game.p.hits >= 12);
  const aim = await state();
  await m.move(mx + Math.round(aim.yaw / 0.0013), my + Math.round(aim.pitch / 0.0013));
  await m.up({ button: "right" });
  assert.ok((await state()).hits > 0);
  await wait("hip", () => game.p.ads < 0.05);
  await tap("r", "reload", () => game.p.reload > 0);
  await wait("ready", (n) => game.p.ammo === n, start.ammo);
  await tap("2", "secondary", () => game.p.slot === 2);
  await tap("1", "primary", () => game.p.slot === 1);
  await k.down("a");
  await k.down("s");
  await wait("diagonal", () => game.p.x < -0.4 && game.p.z > 35.4);
  await k.up("s");
  await k.up("a");
  await k.down("d");
  await wait("reverse", () => game.p.x > 4.3);
  await k.up("d");
  await wait("stop", () => Math.hypot(game.p.vx, game.p.vz) < 0.08);
  await k.down("w");
  await m.down();
  await wait("stair & fire", (n) => game.p.y > 0.8 && game.p.shots > n, (await state()).shots);
  await m.up();
  await k.up("w");
  await k.down("d");
  await wait("wall", () => game.p.x >= 7.16);
  await k.down("w");
  await wait("wall slide", (z) => game.p.z < z - 0.7, (await state()).z);
  assert.ok((await state()).x <= 7.18);
  await k.up("d");
  await k.down("Shift");
  await k.down("w");
  await wait("sprint", () => game.p.sprint && game.p.vz < -6);
  await shot("sprint");
  await k.down("c");
  await wait("slide", () => game.p.slide > 0);
  await tap("Space", "jump", () => game.p.y > 0.25);
  await k.up("w");
  await k.up("Shift");
  await k.up("c");
  await wait("land", () => game.p.ground);
  await tap("q", "dash", () => game.p.cool > 0);
  const before = await state();
  await m.move(650, 310);
  await m.move(705, 320);
  await wait("mouse", (p) => game.p.yaw !== p.yaw || game.p.pitch !== p.pitch, before);
  await k.press("Escape");
  await page.locator("#resume").waitFor();
  const paused = await state();
  await page.waitForTimeout(300);
  assert.equal((await state()).cool, paused.cool);
  await page.locator("#resume").click();
  await wait("resume", (c) => game.p.cool < c, paused.cool);
  await k.press("Escape");
  await page.getByRole("button", { name: "リセット" }).click();
  await page.locator("#play").click();
  await wait("reset", () => game.p.kills === 0 && game.p.ammo === 30 && game.p.x === 0 && game.p.z === 35);
  assert.deepEqual(errors, []);
} catch (e) {
  console.error("failure state", await state().catch(() => null));
  await shot("failure").catch(() => {});
  throw e;
} finally {
  await browser.close();
}
