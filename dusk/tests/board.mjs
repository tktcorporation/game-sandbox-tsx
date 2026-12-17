import { overviewPoint } from "./street-point.mjs";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({ viewport: { width: 680, height: 560 } });
  page.on("pageerror", console.error);
  await page.route("**/fixture.html", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: '<body style="margin:0"><section style="position:relative;height:100vh"></section></body>',
    }),
  );
  await page.goto((process.env.BASE || "http://127.0.0.1:3000") + "/fixture.html");
  await page.evaluate(async () => {
    const { board } = await import("/board.js");
    window.specs = (await import("/raid.js")).presets[1];
    window.view = board(document.querySelector("section"), specs, {
      edit: true,
      entry: 0,
      change: (m) => (window.msg = m),
    });
  });
  const inside = await overviewPoint(page, 10, 1);
  const road = await overviewPoint(page, 0, 12);
  const label = page.getByRole("button", { name: /Wisp/ });
  await label.click();
  assert.equal(await page.evaluate(() => view.selected), 1);
  await page.screenshot({ path: "/tmp/board.png" });
  await page.mouse.click(inside.x, inside.y);
  assert.match(await page.evaluate(() => msg), /侵入/);
  await label.hover();
  await page.mouse.down();
  await page.mouse.move(road.x, road.y, { steps: 5 });
  await page.mouse.up();
  assert.notEqual(await page.evaluate(() => specs[1].x), 2);
  await page.evaluate(() => view.undo());
  assert.equal(await page.evaluate(() => specs[1].x), 2);
  await page.evaluate(() => view.add("Sentinel", 2));
  assert.equal(await page.evaluate(() => specs.at(-1).level), 2);
  await page.mouse.wheel(0, -180);
  await page.evaluate(() => view.destroy());
} finally {
  await browser.close();
}
