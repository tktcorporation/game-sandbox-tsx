// Integration fixture: use an empty plaza and the southern edge to the core.
// Only initial position and enemy HP are seeded. Timer, jump and replay run normally.
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { presets } from "../raid.js";
const out = process.env.SHOTS || "/tmp/dusk-finale";
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
try {
  const p = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const errors = [];
  p.on("pageerror", (e) => {
    errors.push(e.message);
    console.error(e.message);
  });
  await p.addInitScript(
    (specs) =>
      localStorage.setItem("keep.dusk.1", JSON.stringify({ specs, records: [], settings: { quality: 0 } })),
    presets[0],
  );
  await p.goto(process.env.BASE || "http://localhost:3000/");
  const snap = (name) => p.screenshot({ path: out + "/" + name + ".jpg", quality: 91 });
  await p.click("#attack");
  await p.click("[data-cmd=play]");
  await p.waitForFunction(() => window.game?.p.ammo > 0);
  await p.evaluate(() => {
    game.p.z = -26.6;
    game.p.pitch = -0.19;
    for (const e of game.enemies) e.hp = 0;
  });
  await p.waitForFunction(() => game.pulseAt > 0);
  await snap("pulse");
  await p.waitForFunction(() => game.pulseAt - game.t < 0.54);
  await p.keyboard.down("Space");
  await p.waitForFunction(() => !game.pulseAt);
  await p.keyboard.up("Space");
  await snap("jump");
  const data = await p.evaluate(() => ({ hits: game.p.taken, events: game.events }));
  console.log(data);
  await p.waitForSelector(".kr-data");
  await p.waitForTimeout(500);
  await snap("outcome");
  await p.click(".kr-review");
  await p.click(".kr-play");
  await p.waitForTimeout(600);
  await snap("replay");
  await p.click(".kr-scout");
  await p.waitForSelector('[data-entry="2"]');
  assert.equal(data.hits, 0);
  assert(data.events.some((e) => e[1] === "波動回避 加速"));
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
