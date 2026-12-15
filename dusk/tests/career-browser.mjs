// Verify the actual menus and settlement. The two wins are fixtures: put the
// player at an uncontested core with one tick of capture left, no score edits.
import { chromium } from "playwright-core";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
import { presets } from "../raid.js";
const dir = process.env.SHOTS || "/tmp/league-shots";
await mkdir(dir, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
const page = await browser.newPage({ viewport: { width: 1120, height: 680 } });
page.setDefaultTimeout(120000);
const errors = [];
page.on("pageerror", (e) => {
  console.log(e.message);
  errors.push(e.message);
});
const step = (ms) => page.clock.fastForward(ms);
const press = (sel) => page.locator(sel).press("Enter");
const snap = async (name) => {
  await page.evaluate(() =>
    document.getAnimations().forEach((a) => {
      if (Number.isFinite(a.effect?.getTiming().iterations)) a.finish();
    }),
  );
  await page.screenshot({ path: dir + "/" + name + ".jpg", quality: 89 });
  console.log(name);
};
const state = () => page.evaluate(() => JSON.parse(localStorage.getItem("keep.dusk.1")));
const won = async () => {
  await press("[data-cmd=play]");
  await page.evaluate(() => {
    game.p.z = -27;
    for (const e of game.enemies) e.hp = 0;
    game.progress[2] = 0.9999;
  });
  await step(100);
  await page.locator(".kr-journey").waitFor({ state: "attached" });
};
try {
  await page.clock.install({ time: new Date("2026-04-02T00:00:00Z") });
  await page.clock.pauseAt(new Date("2026-04-02T00:10:00Z"));
  await page.addInitScript((specs) => {
    if (!localStorage.getItem("keep.dusk.1"))
      localStorage.setItem("keep.dusk.1", JSON.stringify({ specs, records: [], settings: { quality: 0 } }));
  }, presets[0]);
  await page.goto(process.env.BASE || "http://localhost:3000/");
  await page.locator("#attack").waitFor({ state: "attached" });
  await step(100);
  await snap("lobby");
  await press("#leagues");
  await snap("league");
  await press("[data-league='1']");
  assert.equal(await page.locator("[data-base]:disabled").count(), 3);
  await press("[data-league='0']");
  await press("[data-base='ai-0']");
  await step(80);
  await snap("first");
  await won();
  assert.equal((await state()).records[0].journey.total, 10);
  await press(".kr-workshop");
  await press("[data-train=dash]");
  const trained = await state();
  assert.equal(trained.training.dash, 1);
  assert.equal(trained.credits, 300 + trained.records[0].reward - 150);
  await snap("upgrade");
  await press("[data-action=go]");
  assert.match(await page.locator("select option:checked").innerText(), /藍染横丁/);
  await won();
  assert.equal(await page.evaluate(() => game.p.dashCooldown), 4.75);
  assert.equal((await state()).records[0].journey.unlocked, "シルバー");
  await step(80);
  await snap("promotion");
  await page.setViewportSize({ width: 390, height: 844 });
  await step(96);
  await snap("mobile-promotion");
  await press(".kr-next");
  assert.match(await page.locator("select option:checked").innerText(), /標準/);
  await press("[data-cmd=league]");
  await snap("mobile-league");
  await press("[data-grow]");
  await snap("mobile-upgrade");
  await page.reload();
  await page.locator("#leagues").waitFor({ state: "attached" });
  assert.match(await page.locator("#leagues").innerText(), /20/);
  await press("#attack");
  assert.match(await page.locator("select option:checked").innerText(), /標準/);
  assert.equal((await state()).training.dash, 1);
  assert.deepEqual(errors, []);
  console.log("Success: unlock, training, next target, persistence");
} finally {
  await browser.close();
}
