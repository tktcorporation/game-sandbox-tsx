// Practice: return to the draft with automatic spawn, then switch to a real raid.
import { chromium } from "playwright-core";
import { presets } from "../raid.js";
import assert from "node:assert/strict";
const b = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
try {
  const p = await b.newPage({ viewport: { width: 960, height: 540 } });
  await p.addInitScript(
    (specs) =>
      localStorage.setItem("keep.dusk.1", JSON.stringify({ specs, records: [], settings: { quality: 0 } })),
    presets[0],
  );
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(process.env.BASE || "http://localhost:3000/");
  await p.click("#defense");
  await p.click("[data-add=Wisp]");
  assert.equal(await p.locator("[data-entry]").count(), 0);
  for (let i = 0; i < 2; i++) {
    await p.click("[data-cmd=play]");
    await p.waitForFunction(
      () => window.game?.entry === 0 && game.enemies.length === 5 && game.t > 0 && !game.end,
    );
    await p.keyboard.press("Escape");
    await p.click("#exit");
    await p.getByRole("button", { name: i ? "次の拠点へ" : "配置を見直す" }).click();
  }
  await p.waitForSelector("[data-scout]");
  assert.deepEqual(errors, []);
  console.log("Retained draft, default spawn, practice retry and switch to next opponent OK");
} finally {
  await b.close();
}
