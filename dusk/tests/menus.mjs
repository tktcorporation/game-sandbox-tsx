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
  page.setDefaultTimeout(45000);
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
      [11, "Sentinel 被弾", 0],
      [21, "Wisp 撃破", 1],
      [50, "コア到達"],
      [57, "CORE 制圧"],
    ];
    g.path = Array.from({ length: 115 }, (_, i) => [0, 35 - (65 * i) / 114]);
    g.enemies[2].dealt = 36;
    g.enemies[1].hp = 0;
    g.p.kills = 1;
    settle(db, g, { name: "標準　東雲坂", specs: presets[1] });
    const recent = db.records[0];
    db.records.push(
      { ...recent, id: "prior", time: 73 },
      { ...recent, id: "west", entry: 1, win: false, time: 30 },
      { ...recent, id: "east", entry: 2, time: 28, specs: presets[0] },
    );
    const session = {};
    const west = {
      ...recent,
      entry: 1,
      verified: true,
      version: db.version,
      id: "defense",
      events: [[9, "接触", 0], ...recent.events],
      units: recent.units.map((unit, i) => ({ ...unit, spotted: i !== 3 })),
    };
    window.openDefense = (initial) => {
      dispose();
      dispose = history(ui, db, {
        defense: true,
        session,
        rows: initial ? [west] : undefined,
        home: () => dispose(),
        edit(entry, record, index) {
          window.editSelection = [entry, record.id, index, session.time, session.cameraState?.zoom];
        },
      });
    };
    function records() {
      dispose();
      dispose = history(ui, db, { home: () => dispose() });
    }
    function report() {
      dispose();
      dispose = result(ui, recent, {
        records: db.records,
        retry: records,
        nextName: "別の守り",
        next: () => (window.advanced = true),
      });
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
  await page.getByText("コア奪取", { exact: true }).waitFor();
  assert.equal(await page.locator(".kr-map").count(), 0);
  await page.locator(".kr-review").click();
  await page.getByText("攻略成功", { exact: true }).waitFor();
  assert.match(await page.locator(".kr-call").textContent(), /36ダメージ/);
  assert.match(await page.locator(".kr-route small").textContent(), /00:21/);
  assert.deepEqual(await page.locator(".kr-best strong").allTextContents(), [
    "00:57",
    "00:57",
    "未突破",
    "未挑戦",
  ]);
  assert.match(await page.locator(".kr-best b").textContent(), /16秒短縮/);
  assert.equal(await page.locator(".kr-scout").count(), 0);
  await page.locator(".kr-next").click();
  assert.equal(await page.evaluate(() => window.advanced), true);
  await page.getByText("再生 ×4").click();
  await page.waitForFunction(() => Number(document.querySelector(".kr-seek").value) < 10);
  await page.getByText("一時停止").click();
  await page.locator("[data-second='21']").click();
  assert.equal(await page.locator(".kr-seek").inputValue(), "21");
  await page.locator(".kr-seek").press("ArrowRight");
  assert.equal(await page.locator(".kr-seek").inputValue(), "21.5");
  await page.keyboard.press("Escape");
  await page.locator(".kr-brief").waitFor();
  await page.locator(".kr-review").click();
  assert.equal(await page.locator(".kr-seek").inputValue(), "21.5");
  await page.getByText("再挑戦").click();
  await page.getByRole("button", { name: "防衛", exact: true }).click();
  await page.getByText(/防衛記録を取得できません/).waitFor();
  assert.equal(await page.locator(".kr-best").count(), 0);
  await page.getByRole("button", { name: "攻略", exact: true }).click();
  await page.setViewportSize({ width: 390, height: 770 });
  await page.locator(".kr-map canvas").waitFor();
  assert(await page.locator(".kr").evaluate((e) => e.scrollWidth === e.clientWidth));
  await page.evaluate(() => openDefense(true));
  await page.locator(".kr-context [data-second='9']").click();
  await page.locator(".kr-unused").press("Enter");
  await page.locator(".kr-edit").press("Enter");
  const [entry, id, index, time, zoom] = await page.evaluate(() => window.editSelection);
  assert.deepEqual([entry, id, index, time], [1, "defense", 3, 9]);
  assert(zoom > 0);
  // Still offline. Returning from the editor must keep the same report, unit and cursor.
  await page.evaluate(() => openDefense(false));
  assert.equal(await page.locator(".kr-unit[aria-pressed=true]").getAttribute("data-unit"), "3");
  assert.equal(await page.locator(".kr-seek").inputValue(), "9");
  assert(await page.locator(".kr").evaluate((e) => e.scrollWidth === e.clientWidth));
  assert.deepEqual(errors, []);
  console.log("Settings, rebinding, result callback, offline history and narrow layout OK");
} finally {
  await browser.close();
}
