// Run after npm run build. Real Worker, isolated SQLite, deterministic frame intervals.
import { readFile, readdir } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import { tsImport } from "tsx/esm/api";
const root = process.env.SHOTS_ROOT ?? ".cloudflare/output/v1/workers/default/assets";
// The Worker's API on an in-memory SQLite, as scripts/keep-shots.mjs serves it.
const { handleApi } = await tsImport("../worker/api.ts", import.meta.url);
const { SqliteD1 } = await tsImport("./sqlite-d1.ts", import.meta.url);
const migrations = new URL("../migrations/", import.meta.url);
const MIGRATIONS = await Promise.all(
  (await readdir(migrations))
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map(async (name) => ({ name, sql: await readFile(new URL(name, migrations), "utf8") })),
);
const apiEnv = { DB: new SqliteD1(new DatabaseSync(":memory:")), MIGRATIONS, KEEP_BOTS: [] };
const api = async (who, method, path, body) => {
  const res = await handleApi(
    new Request(`http://x/api/keep/${path}`, {
      method,
      headers: { authorization: `Bearer ${who}`, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    apiEnv,
  );
  return res.json();
};

for (let i = 0; i < 2; i++) {
  await api(crypto.randomUUID(), "PUT", "defence", {
    name: "守り手" + i,
    soldiers: [{ kind: "heavy", spot: "0:0:-61", level: 1 }],
  });
}

import assert from "node:assert/strict";
import { chromium } from "playwright-core";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({ viewport: { width: 640, height: 400 }, hasTouch: true });
  // Software WebGL may queue both the mirrored and main pass for 80 simulated frames.
  page.setDefaultTimeout(180000);
  const errors = [],
    results = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => {
    let callback, now;
    window.requestAnimationFrame = (fn) => {
      callback = fn;
      return 1;
    };
    window.advance = (n) => {
      now ??= performance.now();
      for (let i = 0; i < n; i++) callback((now += 100));
    };
  });
  await page.route("http://localhost/**", async (route) => {
    const req = route.request(),
      url = new URL(req.url());
    if (url.pathname.startsWith("/api/")) {
      const r = await handleApi(
        new Request(url, { method: req.method(), headers: req.headers(), body: req.postData() ?? undefined }),
        apiEnv,
      );
      if (url.pathname.endsWith("/attacks")) results.push(req.postDataJSON().won);
      return route.fulfill({ status: r.status, contentType: "application/json", body: await r.text() });
    }
    const path = url.pathname === "/keep/" ? "/keep/index.html" : url.pathname;
    if (path.endsWith("favicon.ico")) return route.abort();
    return route.fulfill({ path: root + path });
  });
  await page.goto("http://localhost/keep/");
  await page.locator("#cups").evaluate((e) => e.textContent);
  const click = async (id) => page.locator('[data-id="' + id + '"]').evaluate((b) => b.click());
  const run = (n) => page.evaluate((n) => window.advance(n), n);
  const profile = () => page.evaluate(() => JSON.parse(localStorage.getItem("keep.profile")));
  const raid = async () => {
    await click("attack");
    await click("go");
    await run(1);
  };
  await click("army");
  assert.equal(await page.locator(".grid .portrait").count(), 6);
  await click("home");
  await click("edit");
  await click("pick");
  await click("at2:0:24");
  await click("home");
  assert.equal(Object.keys((await profile()).defence).length, 7);
  await raid();
  await page.keyboard.down("w");
  await run(28);
  await click("ward");
  await run(19);
  assert.equal(await page.locator(".protected").count(), 1);
  await page.keyboard.up("w");
  assert.match(await page.innerText("#aim"), /守備兵/);
  await click("pause");
  await click("leave");
  await page.waitForFunction(() => document.querySelector("#score").textContent.includes("トロフィー"), null, {
    polling: 100,
  });
  await click("home");
  await raid();
  await page.keyboard.down("Space");
  await run(10);
  await page.keyboard.up("Space");
  assert.match(await page.innerText("#goal"), /撃破 1/);
  await page.keyboard.down("w");
  await run(51);
  await page.keyboard.up("w");
  await run(80);
  assert.match(await page.innerText("#aim"), /占領中/);
  await run(22);
  assert.match(await page.innerText("body"), /核を奪取/);
  assert.equal((await profile()).res, 260);
  await page.waitForFunction(() => document.querySelector("#score").textContent.includes("30"), null, { polling: 100 });
  await click("home");
  await click("army");
  await click("uprifle");
  await click("buyrifle");
  assert.equal((await profile()).res, 10);
  assert.equal((await profile()).up.kind, "rifle");
  assert.deepEqual(results, [false, true]);
  assert.deepEqual(errors, []);
  console.log("KEEP client passed: placement, guarded core, retreat, victory, payout and upgrade");
} finally {
  await browser.close();
}
