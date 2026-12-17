// Practice: return to the draft on the same entry, then switch to a real raid.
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
  await p.click('[data-entry="2"]');
  for (let i = 0; i < 2; i++) {
    await p.click("[data-cmd=play]");
    await p.waitForFunction(
      () => window.game?.entry === 2 && game.enemies.length === 5 && game.t > 0 && !game.end,
    );
    await p.keyboard.press("Escape");
    await p.click("#exit");
    await p.getByRole("button", { name: i ? "次の相手" : "配置を見直す" }).click();
  }
  await p.waitForSelector("[data-cmd=look]");
  assert.deepEqual(errors, []);
  console.log("Retained draft, east entry, practice retry and switch to scout OK");
} finally {
  await b.close();
}
