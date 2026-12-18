import { measureUI } from "./measure.mjs";
// BASE must serve a local build. All requests for other bases are stubbed.
import { chromium } from "playwright-core";
import { mkdir, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { presets } from "../raid.js";
const dir = process.env.SHOTS || "/tmp/area";
await mkdir(dir, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
const page = await browser.newPage({
  deviceScaleFactor: Number(process.env.DPR || 1),
  reducedMotion: "reduce",
});
const errors = [];
page.on("pageerror", (e) => {
  console.error(e.message);
  errors.push(e.message);
});
page.setDefaultTimeout(20000);
const table = [];
async function shot(state, key = state) {
  await page.clock.fastForward(120);
  await page.clock.fastForward(120);
  const measure = await measureUI(page, key);
  assert(measure.boxes.length);
  const id = state + "-" + measure.w + "x" + measure.h;
  console.log(id, measure.percent, measure.overflow);
  table.push({ state, ...measure });
  if (process.env.CAPTURE === "0") return;
  const snap = (suffix) => page.screenshot({ path: dir + "/" + id + suffix + ".jpg", quality: 83 });
  await snap("");
  await page.evaluate(({ boxes, w, h, percent }) => {
    const layer = document.createElement("canvas");
    layer.id = "audit";
    layer.width = w;
    layer.height = h;
    layer.style.cssText = "position:fixed;inset:0;z-index:999999;pointer-events:none";
    const ctx = layer.getContext("2d");
    ctx.fillStyle = "#ff207944";
    ctx.strokeStyle = "#ffcc44";
    for (const r of boxes) {
      ctx.fillRect(...r);
      ctx.strokeRect(...r);
    }
    ctx.fillStyle = "#081421";
    ctx.fillRect(w / 2 - 60, h / 2 - 18, 120, 36);
    ctx.fillStyle = "#fff";
    ctx.font = "bold 24px monospace";
    ctx.fillText(percent + "%", w / 2 - 51, h / 2 + 9);
    document.body.append(layer);
  }, measure);
  await snap("-mask");
  await page.evaluate(() => document.querySelector("#audit").remove());
}
const press = (sel) => page.locator(sel).first().press("Enter");
const esc = () => page.keyboard.press("Escape");
try {
  await page.clock.install({ time: new Date("2026-04-02T00:00:00Z") });
  await page.clock.pauseAt(new Date("2026-04-02T00:05:00Z"));
  await page.addInitScript((specs) => {
    localStorage.setItem("keep.dusk.1", JSON.stringify({ records: [], specs, settings: { quality: 0 } }));
    const original = window.fetch;
    window.fetch = (url, opts) =>
      typeof url === "string" && url.startsWith("/api/dusk/")
        ? url.endsWith("opponents") ? Promise.reject(new Error("offline")) : Promise.resolve(
            Response.json(
              url.endsWith("account")
                ? {
                    credits: 300,
                    training: {},
                    trophies: 0,
                    attack: 1000,
                    defense: 1000,
                    battles: 0,
                    defenses: 0,
                  }
                : [],
            ),
          )
        : original(url, opts);
  }, presets[0]);
  for (const [width, height] of [
    [1366, 768],
    [390, 844],
    [844, 390],
    [1920, 1080],
    [1024, 768],
    [2048, 864],
  ]) {
    if (process.env.WIDTHS && !process.env.WIDTHS.split(",").includes(String(width))) continue;
    await page.setViewportSize({ width, height });
    await page.goto(process.env.BASE || "http://localhost:3813/");
    await page.waitForSelector("#attack", { state: "attached" });
    await shot("home");
    await press("#units");
    await shot("units");
    await esc();
    await press("#grow");
    await shot("train");
    await esc();
    await press("#defense");
    await shot("edit");
    await esc();
    await press("#attack");
    await shot("scout");
    await press("[data-next]");
    await shot("alternate", "scout");
    await press("[data-scout]");
    await page.clock.fastForward(100);
    await esc();
    await press("#exit");
    await shot("loss");
    await press(".kr-next");
    await esc();
    assert(await page.locator(".kr-retry").isVisible());
  }
  assert.deepEqual(errors, []);
} finally {
  await writeFile(dir + "/areas.json", JSON.stringify(table));
  await browser.close();
}
