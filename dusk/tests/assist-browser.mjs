import assert from "node:assert/strict";
import { chromium } from "playwright-core";
const base = process.env.BASE || "http://127.0.0.1:3100/dusk/";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
const page = await browser.newPage({ viewport: { width: 1000, height: 620 } });
page.setDefaultTimeout(90000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
try {
  await page.clock.install({ time: new Date("2026-04-02T00:00:00Z") });
  await page.clock.pauseAt(new Date("2026-04-02T00:10:00Z"));
  for (const level of [0, 2]) {
    await page.goto(base);
    await page.locator("#options").press("Enter");
    const selector = page.locator("[data-opt=assist]");
    assert.equal(await selector.inputValue(), level ? "0" : "2");
    await selector.selectOption(String(level));
    await page.clock.fastForward(180);
    if (level) await page.screenshot({ path: "/tmp/assist.jpg" });
    await page.goto(base + "?range");
    await page.locator("#play").press("Enter");
    await page.clock.fastForward(100);
    await page.keyboard.down("KeyD");
    for (let i = 0; i < 3; i++) await page.clock.fastForward(90);
    await page.keyboard.up("KeyD");
    await page.clock.fastForward(160);
    await page.mouse.down({ button: "right" });
    for (let i = 0; i < 4; i++) await page.clock.fastForward(100);
    await page.mouse.down();
    for (let i = 0; i < 9; i++) await page.clock.fastForward(100);
    await page.mouse.up();
    await page.mouse.up({ button: "right" });
    const result = await page.evaluate(() => {
      const { x, yaw, assist, hits, shots } = game.p;
      return { x, yaw, assist, hits, shots };
    });
    console.log(result);
    assert.equal(result.assist, level);
    assert(result.shots >= 8 && result.x > 0.65);
    assert.equal(result.hits, level ? 8 : 0);
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
