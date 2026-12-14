// Run against the Dusk Vite dev server. Use a synthetic report to isolate the screens from combat.
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({ viewport: { width: 1240, height: 720 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(6000);
  await page.route("**/fixture.html", (r) =>
    r.fulfill({ contentType: "text/html", body: '<!doctype html><meta charset=utf-8><main id="ui"></main>' }),
  );
  await page.route("**/api/dusk/inbox", (r) => r.fulfill({ status: 503, body: "offline" }));
  await page.goto(new URL("/fixture.html", process.env.BASE || "http://localhost:3000").href);
  await page.evaluate(async () => {
    await import("/shell.css");
    const { options } = await import("/options.js");
    const { load, settle } = await import("/base.js");
    const { result, history } = await import("/history.js");
    const { raid, presets } = await import("/raid.js");
    const db = load(),
      ui = document.querySelector("main");
    window.read = () => load().settings;
    const g = raid(presets[1]);
    g.end = "win";
    g.t = 57;
    g.core = 1;
    g.events = [
      [50, "コア到達"],
      [57, "CORE 制圧"],
    ];
    g.path = [
      [0, 35],
      [2, 10],
      [-3, -8],
      [3, -20],
      [0, -30],
    ];
    settle(db, g, { name: "夕凪町", specs: presets[1] });
    function records() {
      dispose();
      dispose = history(ui, db, { home: () => dispose() });
    }
    function report() {
      dispose();
      dispose = result(ui, db.records[0], { retry: records });
    }
    let dispose = options(ui, db, report, () => (window.resized = true));
  });
  await page.locator("[data-action=KeyW]").click();
  await page.keyboard.press("s");
  await page.locator("[data-action=KeyQ]").click();
  await page.keyboard.press("f");
  await page.locator("[data-opt=quality]").selectOption("1");
  await page.locator("[data-opt=invert]").check();
  await page.locator("[data-opt=fov]").press("ArrowLeft");
  const s = await page.evaluate(() => read());
  assert.deepEqual(s.bind, { KeyW: "KeyS", KeyS: "KeyW", KeyQ: "KeyF", KeyF: "KeyQ" });
  assert.equal(s.fov, 103);
  assert.equal(s.invert, true);
  assert.equal(s.quality, 1);
  assert(await page.evaluate(() => window.resized));
  await page.locator(".ko-reset").click();
  assert.deepEqual(await page.evaluate(() => read().bind), {});
  await page.keyboard.press("Escape");
  await page.getByText("攻略成功", { exact: true }).waitFor();
  await page.getByText("再挑戦").click();
  await page.getByRole("button", { name: "防衛", exact: true }).click();
  await page.getByText(/防衛記録を取得できません/).waitFor();
  await page.getByRole("button", { name: "攻略", exact: true }).click();
  await page.setViewportSize({ width: 390, height: 770 });
  await page.locator(".kr-map canvas").waitFor();
  assert(await page.locator(".kr").evaluate((e) => e.scrollWidth === e.clientWidth));
  assert.deepEqual(errors, []);
  console.log("Settings, rebinding, result callback, offline history and narrow layout OK");
} finally {
  await browser.close();
}
