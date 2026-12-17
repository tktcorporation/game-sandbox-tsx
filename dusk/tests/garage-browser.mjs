// Start the built application with BASE set to /dusk/. Only the two accounts,
// the inbox and the failed response are fixtures. The final archive practice uses a historical non-default spawn.
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { presets } from "../raid.js";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
const dir = process.env.SHOTS || "/tmp/garage-qa";
await mkdir(dir, { recursive: true });
const p = await browser.newPage({ viewport: { width: 1366, height: 768 }, reducedMotion: "reduce" });
const errors = [];
p.on("pageerror", (e) => {
  console.error(e);
  errors.push(e.message);
});
p.setDefaultTimeout(100000);
const step = () => p.clock.fastForward(200);
const press = (sel) => p.locator(sel).press("Enter");
async function shot(name) {
  await step();
  await p.screenshot({ path: dir + "/" + name + ".jpg", quality: 89 });
  console.log(name);
}
try {
  await p.clock.install({ time: new Date("2026-04-02T00:00:00Z") });
  await p.clock.pauseAt(new Date("2026-04-02T00:10:00Z"));
  await p.addInitScript(
    (specs) => {
      localStorage.setItem(
        "keep.dusk.1",
        JSON.stringify({ records: [], version: 7, synced: 7, specs, settings: { quality: 0 } }),
      );
      window.charges = 0;
      const report = {
        id: "west",
        verified: true,
        entry: 1,
        version: 7,
        specs,
        win: true,
        core: 1,
        units: [{ type: "Sentinel", dead: false, dealt: 0, spotted: false }],
        time: 25,
        kills: 0,
        accuracy: 0,
        reward: 0,
        a: true,
        b: false,
        events: [
          [8, "A 制圧"],
          [20, "コア到達"],
          [25, "CORE 制圧"],
        ],
        path: Array.from({ length: 51 }, (_, i) => [
          -22 + 22 * Math.max(0, Math.min(1, (i - 18) / 12)),
          35 - 65 * Math.min(i / 40, 1),
        ]),
      };
      const wallet = { credits: 510, training: {}, attack: 1000, defense: 1000 };
      const original = window.fetch;
      window.fetch = async (url, opts) => {
        if (typeof url !== "string" || !url.startsWith("/api/dusk/")) return original(url, opts);
        if (url.endsWith("train")) {
          ++window.charges;
          wallet.training.dash = 1;
          wallet.credits = 360;
          throw Error("response lost");
        }
        return Response.json(url.endsWith("account") ? wallet : url.endsWith("inbox") ? [report] : []);
      };
    },
    [{ ...presets[0][0], x: 22, z: 12 }],
  );
  await p.goto(process.env.BASE || "http://localhost:3000/");
  await p.locator("#arrival").waitFor({ state: "attached" });
  await shot("arrival");
  await press("#service");
  for (let n = 0; n < 10; n++) await p.keyboard.press("ArrowRight");
  assert.equal(await p.locator("[data-k][aria-pressed=true]").getAttribute("data-k"), "Sentinel");
  await p.keyboard.press("Escape");
  assert.equal(await p.evaluate(() => document.activeElement.id), "service");
  await press("#grow");
  await press("[data-wallet]");
  await press("[data-train=dash]");
  await p.locator(".kw-status").filter({ hasText: "360" }).waitFor({ state: "attached" });
  assert.equal(await p.evaluate(() => charges), 1);
  assert.equal(
    await p.evaluate(() => JSON.parse(localStorage.getItem("keep.dusk.1")).training?.dash),
    undefined,
  );
  await shot("training");
  await press("[data-action=home]");
  await press("#arrival");
  await press(".kr-context [data-second='8']");
  await press(".kr-unused");
  await shot("inbox");
  await press(".kr-edit");
  assert.equal(await p.locator("[data-entry]").count(), 0);
  await step();
  assert.equal(await p.locator("[data-unit='0']").getAttribute("aria-pressed"), "true");
  const box = await p.locator(".tac-map canvas").boundingBox();
  const scale = Math.min(box.width, box.height) / 90;
  await p.mouse.click(
    box.x + box.width / 2 - 22 * scale,
    box.y + box.height / 2 + (12 * scale * 126) / Math.hypot(126, 51),
  );
  assert.match(await p.locator(".tac-compare").innerText(), /なし → [0-9.]+秒/);
  assert.ok(await p.locator(".tac-map [stroke-dasharray]").getAttribute("d"));
  for (const [width, height] of [
    [1366, 768],
    [390, 844],
    [844, 390],
    [1920, 1080],
  ]) {
    await p.setViewportSize({ width, height });
    await shot("edit-" + width);
  }
  await p.keyboard.press("Control+z");
  await press("[data-cmd=back]");
  assert.equal(await p.locator(".kr-seek").inputValue(), "8");
  assert.equal(await p.locator(".kr-unit[aria-pressed=true]").getAttribute("data-unit"), "0");
  await press(".kr-practice");
  await step();
  assert.equal(await p.evaluate(() => game.entry), 1, "archived west spawn retained");
  await p.keyboard.press("Escape");
  await press("#exit");
  await press(".kr-scout");
  await step();
  assert.equal(await p.locator(".kr-seek").inputValue(), "8");
  assert.deepEqual(errors, []);
  console.log("Interruption, receipt recovery, entry, overlay and archive restoration passed");
} finally {
  await browser.close();
}
