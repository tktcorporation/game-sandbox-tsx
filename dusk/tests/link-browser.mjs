// Set up an uncontested approach once. All aiming, shots and jumping use input events.
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { presets } from "../raid.js";
const out = process.env.SHOTS || "/tmp/four";
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
page.setDefaultTimeout(120000);
const errors = [];
page.on("pageerror", (e) => {
  errors.push(e.message);
  console.log(e.message);
});
const snap = (name) => page.screenshot({ path: out + "/" + name + ".jpg", quality: 91 });
const step = (ms) => page.clock.fastForward(ms);
const read = () =>
  page.evaluate(() => {
    const { p, t, link, pulseAt, core, events, end } = game;
    return {
      t,
      core,
      events,
      pulseAt,
      end,
      link,
      x: p.x,
      y: p.y + p.eye,
      z: p.z,
      yaw: p.yaw,
      pitch: p.pitch,
      shots: p.shots,
      hits: p.hits,
      shield: p.shield,
    };
  });
try {
  await page.clock.install({ time: new Date("2025-04-02T00:00:00Z") });
  await page.addInitScript(
    (specs) =>
      localStorage.setItem("keep.dusk.1", JSON.stringify({ specs, records: [], settings: { quality: 0 } })),
    presets[0],
  );
  await page.clock.pauseAt(new Date("2025-04-02T00:05:00Z"));
  await page.goto(process.env.BASE || "http://localhost:3000/");
  await page.locator("#attack").press("Enter");

  let mx = 480,
    my = 270;
  await page.mouse.move(mx, my);
  await page.locator("[data-cmd=play]").press("Enter");
  await page.waitForFunction(() => window.game && document.pointerLockElement, null, { polling: 50 });
  console.log("entered");
  await page.evaluate(() => {
    game.p.z = -26.6;
    for (const e of game.enemies) e.hp = 0;
  });
  for (let i = 0; i < 3; i++) await step(185);
  for (let i = 0; i < 2; i++) {
    const p = await read();
    assert.equal(p.link.index, i);
    const point = p.link.points[i];
    const yaw = Math.atan2(p.x - point.x, p.z - point.z),
      pitch = Math.atan2(point.y - p.y, Math.hypot(point.x - p.x, point.z - p.z));
    await snap("link-" + i);
    await page.mouse.move(
      (mx += Math.round((p.yaw - yaw) / 0.002)),
      (my += Math.round((p.pitch - pitch) / 0.002)),
    );
    await step(80);
    await page.mouse.down();
    await step(42);
    await page.mouse.up();
    await step(172);
    assert.equal((await read()).hits, i + 1);
    await step(208);
  }
  const after = await read();
  assert.equal(after.shots, 2);
  assert.ok(after.pulseAt > after.t);
  while ((await read()).pulseAt - (await read()).t > 0.37) await step(120);
  await page.keyboard.press("Space");
  await step(210);
  await step(188);
  await snap("link-jump");
  for (let i = 0; i < 28 && !(await read()).end; i++) await step(200);
  const final = await read();
  console.log(final.events, final.t, final.shield);
  assert.equal(final.end, "win");
  assert.ok(final.t < 4.86 && final.shield === 75);
  assert.deepEqual(errors, []);
} catch (e) {
  console.log(await read().catch(() => null));
  await snap("fail").catch(() => {});
  throw e;
} finally {
  await browser.close();
}
