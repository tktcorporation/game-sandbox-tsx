// Isolated empty duo-server. Freeze compositor time to inspect intermediate
// frames; these samples do not measure input latency or hardware performance.
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
const out = process.env.SHOTS || "/tmp/crossing";
await mkdir(out, { recursive: true });
const b = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
try {
  const p = await b.newPage({
    viewport: { width: 1120, height: 630 },
    hasTouch: true,
    deviceScaleFactor: 0.75,
  });
  await p.clock.install({ time: new Date("2026-04-01T00:00Z") });
  await p.clock.pauseAt(new Date("2026-04-01T00:01Z"));
  p.setDefaultTimeout(60000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.addInitScript(() => {
    const move = Element.prototype.animate;
    Element.prototype.animate = function (...args) {
      const a = move.apply(this, args);
      if (this.closest(".match")) {
        a.pause();
        a.currentTime = 0;
      }
      return a;
    };
  });
  const shot = async (name, time) => {
    await p.clock.fastForward(150);
    if (time !== undefined)
      await p.evaluate((t) => {
        for (const a of document.getAnimations())
          if (!a.animationName && !a.transitionProperty) a.currentTime = t;
      }, time);
    await p.screenshot({ path: out + "/" + name + ".jpg", quality: 90 });
    console.log(name);
  };
  const press = (sel) => p.locator(sel).press("Enter");
  const target = () => p.locator("[data-scout]").getAttribute("data-target");
  await p.goto("http://127.0.0.1:" + (process.env.PORT || 3121) + "/dusk/");
  await p.locator("#public-funds").waitFor();
  await shot("home");
  await press("#attack");
  await p.clock.fastForward(160);
  assert(await p.evaluate(() => document.querySelector(".match")?.style.getPropertyValue("--core-x")));
  assert.equal(await p.locator("[data-select]").count(), 0);
  const first = await target();
  await shot("enter1", 40);
  await shot("enter2", 175);
  await shot("enter3", 360);
  await shot("match", 850);
  await press("[data-next]");
  assert.notEqual(await target(), first);
  await shot("skip", 115);
  assert.equal(await p.locator(".match-glance").evaluate((el) => getComputedStyle(el).opacity), "1");
  await p.keyboard.press("ArrowRight");
  const last = await target();
  assert(last !== first);
  await shot("after", 650);
  await p.setViewportSize({ width: 844, height: 390 });
  await shot("mobile", 750);
  await p.tap("[data-next]");
  assert.equal(await target(), first);
  // Hold begin in transit so Escape can still cancel before deployment.
  let unblock;
  const gate = new Promise((resolve) => { unblock = resolve; });
  await p.route("**/api/dusk/begin", async (route) => {
    await gate;
    await route.continue();
  });
  const begin = p.waitForRequest((r) => r.url().endsWith("/begin"));
  await press("[data-scout]");
  assert.equal((await begin).postDataJSON().id, first);
  assert.equal(await p.locator("#deploy, .suspend").count(), 0);
  assert.equal(await p.locator(".match[inert] canvas").count(), 1);
  await p.waitForTimeout(580);
  await shot("ready");
  assert(
    await p.evaluate(
      () => document.querySelector(".departure").getBoundingClientRect().right < innerWidth * 0.56,
    ),
  );

  const closed = p.waitForResponse((r) => r.url().endsWith("/cancel"));
  await p.keyboard.press("Escape");
  unblock();
  assert.ok((await closed).ok());
  assert.equal(await target(), first);
  await press("[data-back]");
  await p.locator("#attack").waitFor();
  await p.emulateMedia({ reducedMotion: "reduce" });
  await press("#attack");
  await press("[data-next]");
  assert.equal(
    await p.evaluate(() => document.querySelector(".match").getAnimations({ subtree: true }).length),
    0,
  );
  await p.keyboard.press("Escape");
  assert.equal(await p.locator(".mist").count(), 0);
  assert.deepEqual(errors, []);
  console.log("Selection, interruption, deployment continuity and reduced motion OK");
} finally {
  await b.close();
}
