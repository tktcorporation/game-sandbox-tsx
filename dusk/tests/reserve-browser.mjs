// Empty local duo-server only. Three real deployments, movement and retreats.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
const b = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
try {
  const p = await b.newPage({ viewport: { width: 1024, height: 640 }, deviceScaleFactor: 0.5 });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.clock.install({ time: new Date("2026-04-01T00:00Z") });
  await p.clock.pauseAt(new Date("2026-04-01T00:01Z"));
  const press = (s) => p.locator(s).press("Enter");
  await p.goto("http://127.0.0.1:" + (process.env.PORT || 3121) + "/dusk/");
  await press("#attack");
  const ids = new Set();
  for (let i = 0; i < 3; i++) {
    const id = await p.locator("[data-scout]").getAttribute("data-target");
    assert(id.startsWith("cpu:") && !ids.has(id));
    ids.add(id);
    assert.match(await p.locator("[data-source]").innerText(), /運営拠点/);
    assert.match(await p.locator(".mission").innerText(), /追加目標.*50 CR/);
    await press("[data-scout]");
    await p.waitForFunction(() => !!window.game && !game.end);
    assert.equal(await p.locator("#deploy").count(), 0);
    assert.equal(await p.evaluate(() => game.rules), 9);
    const z = await p.evaluate(() => game.p.z);
    await p.keyboard.down("w");
    for (let n = 0; n < 4; n++) await p.clock.fastForward(170);
    await p.keyboard.up("w");
    assert((await p.evaluate(() => game.p.z)) < z - 1);
    await p.keyboard.press("Escape");
    const done = p.waitForResponse((r) => r.url().endsWith("/verify"));
    await press("#exit");
    const receipt = await (await done).json();
    assert.equal(receipt.record.win, false);
    assert.equal(receipt.record.bonus, 0);
    assert(receipt.delta < 0);
    assert.match(
      await p.locator(".kr header small").first().innerText(),
      new RegExp("攻略 " + receipt.delta),
    );
    console.log(id, receipt.delta, receipt.record.cause);
    await press(".kr-next");
  }
  assert.deepEqual(errors, []);
  console.log("Three reserve raids OK");
} finally {
  await b.close();
}
