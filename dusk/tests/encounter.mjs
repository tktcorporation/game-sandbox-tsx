import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";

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
const dir = process.env.SHOTS || "/tmp/keep-encounter";
await mkdir(dir, { recursive: true });
const shot = (name) => page.screenshot({ path: dir + "/" + name + ".png" });
const state = () =>
  page.evaluate(() => {
    const { x, z, hp, shield, hurt, slot, ammo } = window.game.p;
    return {
      x,
      z,
      hp,
      shield,
      hurt,
      slot,
      ammo,
      t: game.t,
      enemies: game.enemies.map(({ type, x, z, state }) => [type, x, z, state]),
    };
  });
page.setDefaultTimeout(45000);
const wait = async (label, predicate, arg) => {
  await page.waitForFunction(predicate, arg);
  const info = await state();
  console.log(
    label,
    JSON.stringify(info, (_, v) => (typeof v === "number" ? Number(v.toFixed(2)) : v)),
  );
  return info;
};
const k = page.keyboard;
try {
  await page.goto(new URL("?encounter", process.env.BASE || "http://localhost:3000/").href);
  await page.locator("#play").click();
  const start = await wait("start", () => window.game?.p?.ammo > 0);
  assert.equal(start.hp, 100);
  assert.equal(start.shield, 75);
  await wait("shield damage", () => game.p.shield < 75);
  await shot("alert");
  await wait("injured", () => game.p.hp < 85);
  await k.down("e");
  const injured = await state();
  await wait("healed", (n) => game.p.hp > n, injured.hp);
  await k.up("e");
  await shot("healed");
  await k.down("2");
  await wait("switch before defeat", () => game.p.slot === 2);
  await k.up("2");
  await page.locator("#retry").waitFor();
  assert.ok((await state()).hp <= 0);
  await shot("death");
  await page.locator("#retry").click();
  const retry = await wait("retry", () => game.p.hp === 100 && game.p.shield === 75 && game.p.ammo > 0);
  assert.equal(retry.slot, 1);
  assert.equal(retry.ammo, 30);
  const second = await wait("second damage", () => game.p.shield < 75);
  assert.ok(second.t < 2, "Retry must reset the shared enemy warning cooldown");
  const m = page.mouse;
  let mx = 480,
    my = 270;
  await m.move(mx, my);
  await m.down({ button: "right" });
  await page.waitForFunction(() => game.p.ads > 0.99);
  await m.down();
  for (let i = 0; i < 280; i++) {
    const { dx, dy, done } = await page.evaluate(async () => {
      await new Promise(requestAnimationFrame);
      const { p, enemies } = game,
        e = enemies[0];
      const yaw = Math.atan2(p.x - e.x, p.z - e.z);
      const pitch = Math.atan2(e.y + e.h * 0.62 - p.y - p.eye, Math.hypot(p.x - e.x, p.z - e.z));
      return {
        dx: Math.round((p.yaw - yaw) / 0.0013),
        dy: Math.round((p.pitch - pitch) / 0.0013),
        done: p.kills > 0 || p.hp <= 0,
      };
    });
    if (done) break;
    await m.move((mx += dx), (my += dy));
  }
  await m.up();
  await m.up({ button: "right" });
  const after = await wait("counter", () => game.p.kills === 1);
  const regen = await wait("regen", () => game.p.shield === 75);
  assert.ok(regen.t - after.t >= after.hurt);
  assert.deepEqual(errors, []);
} catch (e) {
  console.error("failure state", await state().catch(() => null));
  await shot("failure").catch(() => {});
  throw e;
} finally {
  await browser.close();
}
