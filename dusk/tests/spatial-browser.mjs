import { westCrossing } from "./street-point.mjs";
// Record interactions against an unchanged built bundle. All API responses here
// are deterministic UI fixtures, not a network or server settlement test.
import { chromium } from "playwright-core";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { resolve } from "node:path";
import assert from "node:assert/strict";
import { presets } from "../raid.js";
import { paths } from "./map.mjs";

// Run from dusk/ using Chromium, Playwright Core and FFmpeg with libass.
// LAYOUT=C (fd4ffd73), A (fixed map), or B (default interactive map).
// DIST=/path/to/dist SHOTS=/tmp/capture node tests/spatial-browser.mjs ai players results defense units
// After manually setting each review.json for this specific capture:
// REVIEW=1 SHOTS=/tmp/capture node tests/spatial-browser.mjs ai players results defense units
const encode = promisify(execFile);
const dist = resolve(process.env.DIST || "dist");
const shots = resolve(process.env.SHOTS || "/tmp/before");
const layout = process.env.LAYOUT || "B";
assert(["A", "B", "C"].includes(layout));
const old = layout === "C";
const routes = process.argv.slice(2);
const pathsToRecord = ["ai", "players", "results", "defense", "units"];
for (const name of routes) assert(pathsToRecord.includes(name), "Unknown route " + name);
// Optional offline review. In each run's folder, supply review.json as
// [[firstSourceFrame,category], ...] after inspecting the actual screencast.
// CDP can skip paints. Frame numbers refer to the saved JPEGs, never rAF or GPU presents.
async function review(name) {
  const folder = shots + "/" + name;
  const { events, timeline } = JSON.parse(await readFile(folder + "/log.json", "utf8"));
  const cuts = JSON.parse(await readFile(folder + "/review.json", "utf8"));
  // Keep timestamps in the sidecar and annotated clip in lockstep, even across long stalls.
  const clock = (ms) => new Date(ms).toISOString().slice(11, 23).replace(".", ",");
  const totals = {};
  const samples = ["ms,source_frame,category"],
    subs = [],
    list = [];
  const presses = events.filter(
    (e) => e.kind === "click" || e.kind === "change" || e.kind === "keydown" || e.kind === "pointerdown",
  );
  let frame = 0;
  for (let t = timeline[0]; t <= timeline.at(-1); t += 100) {
    while (timeline[frame + 1] <= t) frame++;
    const category = cuts.findLast(([n]) => n <= frame)?.[1] || "load";
    totals[category] = (totals[category] || 0) + 1;
    samples.push([t, frame, category].join(","));
    list.push("file '" + frame + ".jpg'\noption framerate 10\n");
    const input = presses.findLast((e) => e.ms <= t);
    const label = input
      ? input.ms +
        "ms " +
        ((input.key === "Enter" ? input.control?.trim() : input.key) ||
          input.control ||
          "(" + input.x + "," + input.y + ")")
      : "";
    const u = t - timeline[0];
    subs.push(
      [
        subs.length + 1,
        clock(u) + " --> " + clock(u + 100),
        t + " ms    F" + frame + "    " + category + "      " + label.replace(/\s+/g, " "),
        "",
        "",
      ].join("\n"),
    );
  }
  await writeFile(folder + "/samples.csv", samples.join("\n") + "\n");
  await writeFile(folder + "/keys.srt", subs.join(""));
  await writeFile(folder + "/sampled.txt", list.join(""));
  await encode(
    "ffmpeg",
    [
      "-y",
      "-loglevel",
      "error",
      "-f",
      "concat",
      "-safe",
      "0",
      "-i",
      "sampled.txt",
      "-vf",
      "fps=10,pad=ceil(iw/2)*2:ceil(ih/2)*2+36:0:0,subtitles=keys.srt:force_style='FontName=Noto Sans CJK JP,FontSize=9,MarginV=4',format=yuv420p",
      "-c:v",
      "libx264",
      "-threads",
      "2",
      "-preset",
      "veryfast",
      "-crf",
      "26",
      "../" + name + "-time.mp4",
    ],
    { cwd: folder },
  );
  console.log(name, Object.fromEntries(Object.entries(totals).map(([key, n]) => [key, n / 10])));
}
if (process.env.REVIEW === "1") {
  for (const name of routes.length ? routes : pathsToRecord) await review(name);
  process.exit(0);
}
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
const sentry = [{ ...presets[0][0], x: 22, z: 12 }];
const report = {
  verified: true,
  id: "west-1",
  entry: 1,
  version: 7,
  time: 24,
  win: true,
  received: 1775000000000,
  units: [{ type: "Sentinel", dealt: 0, dead: false, spotted: false }],
  specs: sentry,
  path: Array.from({ length: 49 }, (_, i) => [[-22, 35], ...paths[1]][Math.min(14, Math.floor(i / 2.5))]),
  events: [
    [8, "A 制圧"],
    [19, "コア到達"],
    [24, "CORE 制圧"],
  ],
  kills: 0,
  accuracy: 0,
  reward: 210,
  core: 1,
  a: true,
  b: false,
};
async function run(name) {
  const folder = shots + "/" + name;
  await mkdir(folder, { recursive: true });
  const page = await browser.newPage({ viewport: { width: 1024, height: 640 } });
  page.setDefaultTimeout(80000);
  const frames = [],
    errors = [],
    log = [];
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.log("pageerror", e.message);
  });
  page.on("dialog", (d) => d.accept());
  const endpoints = {
    inbox: name === "defense" ? [report] : [],
    opponents:
      name === "players"
        ? presets.map((specs, i) => ({
            id: String(i + 1).repeat(64),
            specs,
            version: 7,
            rating: 1030 + i * 80,
          }))
        : [],
    account: {
      credits: 300,
      training: {},
      attack: 1000,
      defense: 1000,
      trophies: 0,
      battles: 12,
      defenses: 2,
    },
    active: null,
    deploy: { deployed: Date.now() },
  };
  await page.route("**/*", async (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname;
    await route.fulfill({ path: dist + (path === "/" ? "/index.html" : path) });
  });
  await page.addInitScript(
    ({ specs, endpoints }) => {
      localStorage.setItem(
        "keep.dusk.1",
        JSON.stringify({ records: [], specs, version: 7, settings: { quality: 0 } }),
      );
      window.inputs = [];
      const native = window.fetch;
      window.fetch = async (url, init) => {
        if (typeof url !== "string" || !url.startsWith("/api/dusk/")) return native(url, init);
        const action = url.split("/").pop();
        const body = JSON.parse(init.body || "{}");
        const json =
          action === "begin"
            ? { raid: body.raid, training: {}, started: Date.now(), rules: 3 }
            : action === "publish"
              ? { id: "a".repeat(64), version: body.version }
              : endpoints[action];
        window.inputs.push({
          ms: Date.now(),
          action,
          ...(action === "begin" ? { target: body.id, version: body.version, entry: body.entry } : {}),
        });
        if (action === "opponents" && !json.length) throw Error("offline district fixture");
        return json === undefined ? new Response("", { status: 404 }) : Response.json(json);
      };
      for (const kind of ["keydown", "keyup", "pointerdown", "pointerup", "click", "change"])
        addEventListener(
          kind,
          (e) => {
            const node = e.target.closest("button,select") || e.target;
            const evt = {
              ms: Date.now(),
              kind,
              target: document.querySelector(".match")?.dataset.target,
              key: e.key,
              control:
                node.id ||
                (node.tagName === "SELECT"
                  ? node.selectedOptions[0]?.textContent
                  : node.textContent.trim().slice(0, 24)),
              x: e.clientX,
              y: e.clientY,
            };
            window.inputs.push(evt);
            requestAnimationFrame(() => {
              evt.raf = Date.now() - evt.ms;
            });
          },
          true,
        );
    },
    { specs: sentry, endpoints },
  );
  const cdp = await page.context().newCDPSession(page);
  cdp.on("Page.screencastFrame", (ev) => {
    cdp.send("Page.screencastFrameAck", { sessionId: ev.sessionId }).catch(() => {});
    const ms = Math.round(ev.metadata.timestamp * 1000);
    if (ms - (frames.at(-1)?.ms || 0) >= 80) frames.push({ ms, data: Buffer.from(ev.data, "base64") });
  });
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 76, maxWidth: 1024, maxHeight: 640 });
  const start = Date.now();
  const wait = (n = 360) => page.waitForTimeout(n);
  const click = async (sel, ms = 360) => {
    const b = page.locator(sel).first();
    log.push({ ms: Date.now(), intent: sel });
    console.log(name, sel);
    await b.press("Enter");
    await wait(ms);
  };
  const move = async () => {
    const z = await page.evaluate(() => game.p.z);
    await page.keyboard.down("w");
    await page.waitForFunction((z) => game.p.z < z - 0.3, z);
    await page.keyboard.up("w");
    assert.equal(await page.evaluate(() => game.p.shots || 0), 0);
    await wait();
  };
  const place = async () => {
    if (!(await page.locator('.tac-unit [data-cmd=rotate],.tac [data-unit="0"][aria-pressed=true]').count()))
      await page
        .locator(".tac-map span")
        .filter({ hasText: /Sentinel|01 歩哨/ })
        .first()
        .click({ force: true });
    await wait();
    if (!old) await westCrossing(page);
    else {
      const box = await page.locator(".tac-map canvas").boundingBox();
      const scale = Math.min(box.width, box.height) / 90;
      await page.mouse.click(
        box.x + box.width / 2 - 22 * scale,
        box.y + box.height / 2 + (12 * scale * 126) / Math.hypot(126, 51),
      );
    }
    await wait();
  };
  try {
    await page.goto("http://127.0.0.1/" + (layout === "A" ? "?layout=A" : ""));
    await page.waitForSelector("#attack", { timeout: 90000, state: "attached" });
    await page.waitForFunction(() => window.inputs.some((e) => e.action === "opponents"));
    await wait(850);
    const enter = old ? "[data-cmd=play]" : "[data-scout]";
    if (name === "units") {
      await click("#units");
      for (const k of ["Bastion", "Wisp", "Hound", "Anchor", "Sentinel"])
        await click("[data-k=" + k + "]", 180);
      await click("#level");
      await click("#home");
      await click("#grow");
      await click("[data-train=dash]");
      await click("[data-action=units]");
    } else if (name === "ai") {
      await click("#attack");
      await click(enter, 0);
      await move();
      assert.equal(await page.evaluate(() => game.entry), 0);
    } else if (name === "players") {
      await click(old ? "#versus" : "#attack");
      await page.waitForSelector("[data-raid-player]", { state: "attached" });
      assert.equal(await page.locator("[data-raid-player]").count(), old ? 3 : 1);
      const cycle = [];
      for (const i of [1, 2, 1, 0]) {
        await click(old ? '[data-select="' + i + '"]' : "[data-next]");
        if (!old) {
          const ids = await page
            .locator(".match,[data-name],[data-scout]")
            .evaluateAll((nodes) => nodes.map((n) => n.dataset.target));
          assert.equal(ids.length, 3);
          assert.equal(new Set(ids).size, 1);
          assert(ids[0]);
          cycle.push(ids[0]);
        }
      }
      if (!old) {
        assert.equal(new Set(cycle.slice(0,3)).size,3);
        assert.equal(cycle[0],cycle[3]);
      }
      const selected = await page.locator(".match").getAttribute("data-target");
      if (old) await click("[data-scout]");
      if (old) await click("[data-cmd=look]", 900);
      assert(await page.evaluate(() => !window.game));
      if (old) await click("#peek button");
      await click(enter);
      if (!old) {
        const opened = await page.evaluate(() => window.inputs.filter((input) => input.action === "begin"));
        assert.equal(opened.length, 1);
        assert.equal(opened[0].target, selected);
        assert.equal(opened[0].entry, 0);
        assert.equal(await page.locator("#deploy").count(), 0);
        assert.equal(await page.evaluate(() => window.inputs.filter((e) => e.action === "deploy").length), 1);
      } else await click("#deploy", 0);
      await move();
      assert.equal(await page.evaluate(() => game.entry), 0);
    } else if (name === "results") {
      await click("#attack");
      const first = old ? null : await page.locator(".match").getAttribute("data-target");
      await click(enter);
      // Stage terminal conditions only. The game itself settles both runs.
      await page.evaluate(() => {
        game.p.cause = "Sentinel";
        game.p.hp = 0;
      });
      await page.waitForSelector(".kr-next");
      await click(".kr-review");
      await wait(700);
      await click(".kr-review");
      await click(".kr-next");
      if (!old) {
        const next = await page.locator(".match").getAttribute("data-target");
        assert(first && next && first !== next);
        assert.equal(await page.locator("[data-entry], #versus").count(), 0);
      }
      await click(enter);
      await page.evaluate(() => {
        game.p.x = 0;
        game.p.z = -27;
        for (const e of game.enemies) e.hp = 0;
        game.front = 5; game.a = game.b = true;
        game.progress[0] = game.progress[1] = 1;
        game.progress[2] = 0.9999;
      });
      await click(".kr-workshop");
      await click("[data-train=dash]");
      await click("[data-action=go]");
      assert.equal(
        await page.evaluate(() => JSON.parse(localStorage.getItem("keep.dusk.1")).training.dash),
        1,
      );
    } else if (name === "defense") {
      await click("#history");
      await click('.kr-context [data-second="19"]');
      assert.equal(await page.locator(".kr-seek").inputValue(), "19");
      if (await page.locator(".kr-unused").isVisible()) await click(".kr-unused");
      await click(".kr-edit");
      await place();
      await click("[data-cmd=undo]");
      await place();
      await click("[data-cmd=play]");
      await move();
      await page.keyboard.press("Escape");
      await click("#exit");
      await click(".kr-scout");
      await click("[data-cmd=save]");
      if (await page.locator("[data-cmd=confirm]").isVisible()) await click("[data-cmd=confirm]");
      assert.equal(
        await page.evaluate(() => JSON.parse(localStorage.getItem("keep.dusk.1")).specs[0].x),
        -22,
      );
    }
    await wait(750);
    assert.deepEqual(errors, []);
  } finally {
    await cdp.send("Page.stopScreencast");
    const inputs = await page.evaluate(() => window.inputs);
    await page.close();
    const events = [...log, ...inputs]
      .sort((a, b) => a.ms - b.ms)
      .map((e) => ({ ...e, ms: e.ms - start, frame: frames.findIndex((f) => f.ms >= e.ms) }));
    const timeline = frames.map((f) => f.ms - start);
    await writeFile(
      folder + "/log.json",
      JSON.stringify({ layout, name, errors, events, timeline }, null, 2),
    );
    await Promise.all(frames.map(({ data }, i) => writeFile(folder + "/" + i + ".jpg", data)));
    const playlist = frames
      .map(
        ({ ms }, i) =>
          "file '" + i + ".jpg'\nduration " + ((frames[i + 1]?.ms || ms + 400) - ms) / 1000 + "\n",
      )
      .join("");
    await writeFile(folder + "/frames.txt", playlist);
    await encode("ffmpeg", [
      "-y",
      "-loglevel",
      "error",
      "-f",
      "concat",
      "-i",
      folder + "/frames.txt",
      "-vf",
      "fps=10,pad=ceil(iw/2)*2:ceil(ih/2)*2,format=yuv420p",
      "-c:v",
      "libx264",
      "-threads",
      "2",
      "-preset",
      "veryfast",
      "-crf",
      "24",
      shots + "/" + name + ".mp4",
    ]);
    console.log(name, frames.length, "frames", timeline.at(-1), "ms");
  }
}
try {
  for (const name of routes.length ? routes : pathsToRecord)
    try {
      await run(name);
    } catch (e) {
      console.error(name, e.message);
      process.exitCode = 1;
    }
} finally {
  await browser.close();
}
