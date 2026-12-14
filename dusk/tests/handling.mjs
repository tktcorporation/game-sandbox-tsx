// Use Chromium's actual input events with a controlled animation clock. This
// makes taps just before a fixed-step deadline reproducible on slow renderers.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { gear } from "../combat.js";

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
page.setDefaultTimeout(15000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const advance = (ms) => page.clock.runFor(ms);
const read = () =>
  page.evaluate(() => {
    const { shots, hits, ammo, kills, delay, ads, reload, charge, slot } = game.p;
    return { shots, hits, ammo, kills, delay, ads, reload, charge, slot };
  });
const tap = async (button = "left") => {
  await page.mouse.down({ button });
  await page.mouse.up({ button });
};
const check = (ok, message) => {
  if (!ok) errors.push(message);
};
try {
  await page.clock.install({ time: new Date("2025-04-02T00:00:00Z") });
  await page.goto(new URL("?range", process.env.BASE || "http://127.0.0.1:3000/").href);
  await page.locator("#play").click();
  await page.waitForFunction(() => window.game?.p?.ammo > 0 && document.pointerLockElement);
  await page.clock.pauseAt(new Date("2025-04-02T00:00:30Z"));
  const { mouse, keyboard } = page;
  await mouse.down({ button: "right" });
  await advance(208);
  check((await read()).ads > 0.94, "ADS failed to settle");

  await tap();
  await advance(80);
  const first = await read();
  check(first.shots === 1 && first.hits === 1 && first.delay > 0, "first aimed tap or cadence");
  await tap();
  await advance(160);
  const burst = await read();
  check(burst.shots === 2 && burst.hits === 2, "dropped tap near end of cadence");
  await tap("middle");
  await advance(160);
  const middle = await read();
  check(middle.shots === burst.shots, "middle button fired");

  await keyboard.press("r");
  await advance(704);
  check((await read()).reload > 0, "reload not started");
  await advance(704);
  const late = await read();
  check(late.reload > 0 && late.reload < 0.07, "reload deadline sample outside expected window");
  await tap();
  await advance(256);
  const ready = await read();
  check(
    ready.reload === 0 && ready.ammo === gear[1].capacity - 1 && ready.shots === late.shots + 1,
    "dropped or repeated tap just before reload completed",
  );

  await mouse.down();
  await advance(576);
  await mouse.up();
  const held = await read();
  await advance(208);
  const released = await read();
  check(released.shots === held.shots, "extra shot after releasing held trigger");
  check(released.kills === 1, "centered range target survived sustained ADS");
  await mouse.up({ button: "right" });
  await advance(240);
  check((await read()).ads < 0.06, "ADS release");

  await keyboard.press("r");
  await advance(272);
  await keyboard.press("2");
  await advance(320);
  const switched = await read();
  check(switched.slot === 2 && switched.reload === 0, "switch did not cancel reload");
  await mouse.down();
  await advance(208);
  check((await read()).charge > 0, "secondary failed to charge");
  await mouse.up();
  await advance(160);
  const cancelled = await read();
  check(cancelled.charge === 0 && cancelled.ammo === switched.ammo, "partial charge fired");
  // An intentional release over the threshold spends one round. Esc should
  // cancel an equivalent charge silently, even when the mouse is released.
  await mouse.down();
  await advance(384);
  const partial = await read();
  check(partial.charge > 0.5 && partial.charge < 1, "partial charge not reached");
  await mouse.up();
  await advance(448);
  const flux = await read();
  check(flux.shots === partial.shots + 1 && flux.ammo === partial.ammo - 1, "partial release");
  await mouse.down();
  await advance(384);
  check((await read()).charge > 0.5, "second charge not reached");
  await keyboard.press("Escape");
  await mouse.up();
  await page.locator("#resume").press("Enter");
  await advance(192);
  assert.ok(
    await page.evaluate(() => document.pointerLockElement && !document.querySelector("#resume")?.offsetWidth),
    "lost pointer lock on immediate resume",
  );
  const resumed = await read();
  check(resumed.charge === 0 && resumed.shots === flux.shots, "phantom shot on resume");
  await keyboard.press("1");
  await advance(256);
  const back = await read();
  check(back.ammo === released.ammo && back.slot === 1, "cancelled reload granted free ammo");
  await keyboard.press("r");
  await advance(336);
  check((await read()).reload > 0.8, "manual reload not active");
  await tap();
  await advance(144);
  const interrupted = await read();
  check(interrupted.reload === 0 && interrupted.ammo === back.ammo - 1, "manual reload interruption");
  // Auto recharge from empty has no remaining energy to spend on a cancel.
  await mouse.down();
  await advance(Math.round(gear[1].interval * interrupted.ammo * 1000) + 128);
  await mouse.up();
  await advance(48);
  const empty = await read();
  check(empty.ammo === 0 && empty.reload > 0.3, "empty magazine did not reload");
  await tap();
  await advance(144);
  const blocked = await read();
  check(blocked.shots === empty.shots && blocked.reload > 0, "dry tap bypassed reload");
  await advance(1600);
  const full = await read();
  check(full.ammo === gear[1].capacity && full.shots === empty.shots, "dry tap queued too long");
  console.log("Handling", {
    burstHits: burst.hits,
    reloadRemaining: late.reload.toFixed(3),
    kills: released.kills,
    fluxSpent: partial.ammo - resumed.ammo,
    refill: full.ammo,
  });
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
