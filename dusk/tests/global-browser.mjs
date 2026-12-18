// Isolated duo-server with an empty database. Never seed a public service.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { districts } from "../districts.js";
import { mkdir } from "node:fs/promises";
const base = "http://127.0.0.1:" + (process.env.PORT || 3121);
const owners = new Set();
for (const { specs } of districts.slice(0, 7)) {
  const r = await fetch(base + "/api/dusk/publish", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Dusk-Guest": crypto.randomUUID() },
    body: JSON.stringify({ version: 1, specs }),
  });
  assert(r.ok);
  owners.add((await r.json()).id);
}
const b = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
try {
  const p = await b.newPage({ viewport: { width: 1280, height: 720 }, reducedMotion: "reduce" });
  const errors = [],
    requests = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("request", (r) => {
    if (r.method() === "POST") requests.push([r.url().split("/").at(-1), r.postDataJSON()]);
  });
  await p.clock.install({ time: new Date("2026-01-01T00:00:00Z") });
  await p.clock.pauseAt(new Date("2026-01-01T00:01:00Z"));
  const press = (sel) => p.locator(sel).press("Enter");
  const shot = async (name) => {
    if (!process.env.SHOTS) return;
    await mkdir(process.env.SHOTS, { recursive: true });
    await p.clock.fastForward(400);
    await p.clock.fastForward(400);
    await p.screenshot({ path: process.env.SHOTS + "/" + name + ".jpg", quality: 90 });
  };
  await p.goto(base + "/dusk/");
  await p.locator("#public-funds").waitFor();
  await shot("lobby");
  await p.setViewportSize({ width: 844, height: 390 });
  await shot("mobile");
  await press("#attack");
  await shot("opponent");
  assert.equal(await p.locator("[data-select]").count(),0);
  assert.equal(await p.locator("[data-name]").count(),1);
  const seen = new Set();
  let id;
  for (let n = 0; n < owners.size; n++) {
    if (n) await press("[data-next]");
    id = await p.locator("[data-scout]").getAttribute("data-target");
    assert(owners.has(id) && !seen.has(id));
    seen.add(id);
    assert.equal(await p.locator("[data-name]").getAttribute("data-target"), id);
    assert((await p.locator("[data-name]").innerText()).includes(id.slice(0, 6)));
    assert((await p.locator("[data-source]").innerText()).includes("公開"));
    assert.equal(await p.locator(".match-glance canvas").count(), 1);
  }
  assert.deepEqual(requests, []);
  await press("[data-school]");
  await press("[data-action=go]");
  assert.equal(await p.locator("[data-scout]").getAttribute("data-target"), id);
  // Hold begin in transit so Escape can still cancel before deployment.
  let unblock;
  const gate = new Promise((resolve) => { unblock = resolve; });
  await p.route("**/api/dusk/begin", async (route) => {
    await gate;
    await route.continue();
  });
  const begin = p.waitForRequest((r) => r.url().endsWith("/begin"));
  await press("[data-scout]");
  await begin;
  assert.equal(await p.locator("#deploy, .suspend").count(), 0);
  assert.deepEqual(
    requests.map((r) => r[0]),
    ["begin"],
  );
  assert.equal(requests[0][1].id, id);
  const closed = p.waitForResponse((r) => r.url().endsWith("/cancel"));
  await p.keyboard.press("Escape");
  unblock();
  assert.ok((await closed).ok());
  assert.equal(await p.locator("[data-scout]").getAttribute("data-target"), id);
  assert.deepEqual(
    requests.map((r) => r[0]),
    ["begin", "cancel"],
  );
  assert.deepEqual(errors, []);
  console.log("Seven published opponents, skip, training return, correct raid and free cancellation OK");
} finally {
  await b.close();
}
