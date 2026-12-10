/**
 * The AI test player's driver for RINGFALL: plays the game in a real Chromium through
 * Playwright, driving it the way a player does (real key holds, mouse, clicks) and reading
 * the game's own automation hooks (`window.render_game_to_text`, `window.advanceTime`,
 * `window.ringfall*`, see src/ringfall/main.ts) for exact state after every step.
 *
 *   node scripts/ringfall-ai-play.mjs --scenario <steps.json> [--url <base>] [--serve <dir>] [--live] [--out <dir>]
 *
 * A scenario is JSON: { "steps": [ ... ] }. Step kinds:
 *   { "do": "goto", "path": "/ringfall/" }        open a page of the game
 *   { "do": "wait", "ms": 1000 }                  real-time wait (the game runs on)
 *   { "do": "clickText", "text": "野営地へ" }      click the element carrying that text (menus)
 *   { "do": "click", "selector": "#id" }          click a CSS selector
 *   { "do": "hold", "keys": ["KeyW"], "ms": 3000, "mode": "sim" }
 *        Holds the keys down. "sim" (default) steps game time with advanceTime while they
 *        are down, so 3000 ms of holding is exactly 3000 ms of game movement whatever the
 *        machine's frame rate; "real" waits in real time instead. The step's record says
 *        how far the player actually moved.
 *   { "do": "tap", "key": "KeyQ" }                one key press (down and up)
 *   { "do": "press", "key": "Enter" }             Playwright keyboard.press (menus, dialogs)
 *   { "do": "look", "dx": 200, "dy": 0 }          a turn of the view, as mouse movement
 *        (synthetic: a locked pointer's real movement gives a driver no movementX, so the
 *        event is dispatched to the game's own listener with the same values)
 *   { "do": "face", "x": 0, "z": 415 }            turn to face a point (uses "look")
 *        Note on modes: the first advanceTime (any "sim" step) puts the game in manual
 *        time, where real-time waits no longer move it. Use one mode per scenario.
 *   { "do": "aim", "kinds": ["grunt","charger"], "maxDist": 60 }
 *        Aim at the nearest enemy of those kinds, in yaw AND pitch: the yaw turn goes
 *        through the game's mousemove listener like "face", and the pitch is set with
 *        the game's own ringfallMove.look hook (there is no pitch getter, so a relative
 *        mouse turn cannot be computed). "face" alone leaves the pitch level, which
 *        misses any target standing higher or lower than the player.
 *   { "do": "fire", "ms": 500, "mode": "sim" }    holds the fire button down (synthetic,
 *        like "look": a locked pointer swallows a driver's real press)
 *   { "do": "advance", "ms": 1000 }               advanceTime with no input held
 *   { "do": "camp", "action": "walkTo", "id": "shop" }
 *        The camp hooks: walkTo(id), toGate, openDepart, use, open(id), close, wake, spots.
 *        These stand the player somewhere (setup, not play); the record says SETUP.
 *   { "do": "depart" }                            openDepart, confirm with Enter, wait for the raid
 *   { "do": "place", "x": 0, "z": 0, "yaw": 0 }   ringfallPlace (SETUP: a teleport)
 *   { "do": "quiet" }                             ringfallMove.quiet: no robots (SETUP)
 *   { "do": "shot", "name": "field" }             a screenshot into the out dir
 *   { "do": "eval", "js": "...", "label": "..." } any page JS; its value is recorded
 *   { "do": "note", "text": "..." }               a line in the report only
 *
 * Every step records the state after it (screen, player position / hp / ammo, the HUD's
 * objective, game time), so a report can be written from the JSON alone. The report is
 * <out>/report.json; a one-line summary of each step goes to stdout. Any page error or
 * failed step makes the exit code 1.
 *
 * Chromium: playwright-core finds its own browser when one is installed; otherwise the
 * newest full Chromium under ~/.cache/ms-playwright is used (CHROMIUM_PATH overrides).
 */
import { createServer } from "node:http";
import { connect as netConnect, createServer as netServer } from "node:net";
import { lookup as dnsLookup } from "node:dns/promises";
import { readFile, mkdir, readdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { extname, join } from "node:path";
import { homedir } from "node:os";
import { chromium } from "playwright-core";

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const scenarioPath = opt("scenario", null);
if (!scenarioPath) {
  console.error("usage: ringfall-ai-play.mjs --scenario <steps.json> [--url <base>] [--serve <dir>] [--out <dir>]");
  process.exit(2);
}
const out = opt("out", "shots/ai-play");
const serveDir = opt("serve", null);
let base = opt("url", null);
// --live: play the deployed game instead of a local build. This VM's Chromium
// cannot use the egress proxy directly (its CONNECT tunnel fails for every
// host, even allowlisted ones, while curl and a raw TCP CONNECT succeed), so
// the driver starts a tiny localhost relay that forwards CONNECT bytes to the
// egress proxy from $https_proxy, and points Chromium at the relay. The proxy
// MITMs TLS with a CA Chromium does not trust, hence ignoreHTTPSErrors —
// acceptable here: the target is the user's own game, and the relay only ever
// carries this run's traffic.
const live = args.includes("--live");
if (live && !base) base = "https://game-sandbox-tsx.onon.workers.dev";
// Smaller viewport, fewer pixels for the software renderer: after the first
// advanceTime the game keeps rendering every animation frame in real time
// (advanceTime draws, so the frame loop's `quiet` stays false), and under
// swiftshader a 1280x800 canvas kept the GPU process above one full core for
// the whole run (2026-12-06 morning: 11 min for 72 steps). 640x400 quarters
// the raster work. Gameplay is viewport-independent (same hooks, same ticks).
const vp = (opt("viewport", "1280x800") ?? "1280x800").split("x").map(Number);
const viewport = { width: vp[0] || 1280, height: vp[1] || 800 };

const scenario = JSON.parse(await readFile(scenarioPath, "utf8"));
await mkdir(out, { recursive: true });

let server = null;
if (serveDir) {
  const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json" };
  server = createServer(async (req, res) => {
    let path = join(serveDir, decodeURIComponent(new URL(req.url, "http://x").pathname));
    if (path.endsWith("/")) path += "index.html";
    try {
      const body = await readFile(path);
      res.writeHead(200, { "content-type": types[extname(path)] ?? "application/octet-stream" }).end(body);
    } catch {
      res.writeHead(404).end();
    }
  }).listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
}
if (!base) {
  console.error("either --url or --serve is needed");
  process.exit(2);
}

let relay = null;
if (live) {
  const proxyUrl = new URL(process.env.https_proxy || process.env.HTTPS_PROXY || "");
  const proxyAddr = await dnsLookup(proxyUrl.hostname);
  relay = netServer((client) => {
    client.once("data", (chunk) => {
      const upstream = netConnect(Number(proxyUrl.port || 3128), proxyAddr.address, () => {
        upstream.write(chunk);
        client.pipe(upstream);
        upstream.pipe(client);
      });
      upstream.on("error", () => client.destroy());
    });
    client.on("error", () => {});
  }).listen(0, "127.0.0.1");
  await new Promise((r) => relay.once("listening", r));
}

async function findExecutable() {
  if (process.env.CHROMIUM_PATH) return process.env.CHROMIUM_PATH;
  const root = join(homedir(), ".cache", "ms-playwright");
  try {
    const dirs = (await readdir(root)).filter((d) => d.startsWith("chromium-")).sort().reverse();
    for (const d of dirs) {
      for (const sub of ["chrome-linux64/chrome", "chrome-linux/chrome"]) {
        const p = join(root, d, sub);
        if (existsSync(p)) return p;
      }
    }
  } catch {
    // No cache: fall through to playwright-core's own resolution.
  }
  return undefined;
}

const browser = await chromium.launch({
  executablePath: await findExecutable(),
  args: ["--use-gl=swiftshader", "--no-sandbox"],
  ...(relay ? { proxy: { server: `http://127.0.0.1:${relay.address().port}` } } : {}),
});
const page = live
  ? await (await browser.newContext({ viewport, ignoreHTTPSErrors: true })).newPage()
  : await browser.newPage({ viewport });
const errors = [];
page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
page.on("console", (m) => {
  // A failed resource load (a font, from a machine with no route out) is the network's, not the game's.
  if (m.type() === "error" && !m.text().startsWith("Failed to load resource")) errors.push(`console: ${m.text()}`);
});

const state = () =>
  page.evaluate(() => {
    try {
      return JSON.parse(window.render_game_to_text());
    } catch (e) {
      return { error: String(e) };
    }
  });
const brief = (s) => {
  if (!s || s.error) return `state: ${s?.error ?? "none"}`;
  const p = s.player ?? {};
  const pos = p.x !== undefined ? ` (${p.x}, ${p.z})` : "";
  const obj = s.objective ? ` obj=${JSON.stringify(s.objective).slice(0, 120)}` : "";
  return `${s.screen}${pos} hp=${p.hp ?? "-"} t=${s.time ?? "-"}${obj}`;
};
const dist = (a, b) => {
  if (a?.player?.x === undefined || b?.player?.x === undefined) return null;
  return +Math.hypot(b.player.x - a.player.x, b.player.z - a.player.z).toFixed(1);
};

const records = [];
let failed = false;
for (const [i, step] of scenario.steps.entries()) {
  const before = records.length ? records[records.length - 1].state : null;
  const rec = { i, do: step.do, label: step.label ?? step.text ?? null };
  try {
    switch (step.do) {
      case "goto":
        await page.goto(base + (step.path ?? "/ringfall/"), { waitUntil: "load", timeout: 60000 });
        await page.waitForTimeout(step.waitMs ?? 5000);
        break;
      case "wait":
        await page.waitForTimeout(step.ms ?? 1000);
        break;
      case "clickText":
        await page.getByText(step.text, { exact: step.exact ?? false }).first().click();
        await page.waitForTimeout(step.waitMs ?? 500);
        break;
      case "click":
        await page.click(step.selector);
        await page.waitForTimeout(step.waitMs ?? 500);
        break;
      case "hold": {
        for (const k of step.keys) await page.keyboard.down(k);
        if ((step.mode ?? "sim") === "sim") await page.evaluate((ms) => window.advanceTime(ms), step.ms);
        else await page.waitForTimeout(step.ms);
        for (const k of step.keys) await page.keyboard.up(k);
        break;
      }
      case "tap":
        await page.keyboard.down(step.key);
        await page.evaluate(() => window.advanceTime(100));
        await page.keyboard.up(step.key);
        break;
      case "press":
        await page.keyboard.press(step.key);
        await page.waitForTimeout(step.waitMs ?? 300);
        break;
      case "look": {
        // A locked pointer's real mouse movement cannot be reproduced by a driver (the
        // browser gives it no movementX), so the turn goes through the game's own mousemove
        // listener as a synthetic event with movementX/movementY set: the same numbers a
        // player's mouse would have delivered, by the same path from there on.
        rec.synthetic = true;
        await page.evaluate(
          ([dx, dy]) => {
            const e = new MouseEvent("mousemove", { bubbles: true });
            Object.defineProperty(e, "movementX", { value: dx });
            Object.defineProperty(e, "movementY", { value: dy });
            window.dispatchEvent(e);
          },
          [step.dx ?? 0, step.dy ?? 0],
        );
        await page.evaluate(() => window.advanceTime(50));
        break;
      }
      case "face": {
        // Turns the player toward (x, z) with the look path above: the forward vector is
        // (sin yaw, -cos yaw) (yaw 0 faces -z), so the yaw a point lies at is atan2(dx, -dz).
        // (Was atan2(-dx, -dz): that mirrored the aim across the north-south axis, so the
        // player faced the mirror image of the target and every shot off to the side missed.)
        // One unit of movementX is 0.0022 of yaw at sensitivity 1. The record keeps the
        // yaw before and after.
        rec.synthetic = true;
        const s0 = await state();
        const yaw0 = await page.evaluate(() => window.ringfallYaw());
        const want = Math.atan2(step.x - s0.player.x, -(step.z - s0.player.z));
        let d = want - yaw0;
        while (d > Math.PI) d -= 2 * Math.PI;
        while (d < -Math.PI) d += 2 * Math.PI;
        await page.evaluate((dx) => {
          const e = new MouseEvent("mousemove", { bubbles: true });
          Object.defineProperty(e, "movementX", { value: dx });
          Object.defineProperty(e, "movementY", { value: 0 });
          window.dispatchEvent(e);
        }, Math.round(d / 0.0022));
        await page.evaluate(() => window.advanceTime(50));
        rec.result = { yawBefore: +yaw0.toFixed(2), yawAfter: +(await page.evaluate(() => window.ringfallYaw())).toFixed(2) };
        break;
      }
      case "aim": {
        // Aim at the nearest enemy of the given kinds, in yaw AND pitch. Ground kinds
        // by default: drones fly, and a yaw-only "face" leaves the pitch level, so
        // every shot at a target standing higher or lower than the player sails past
        // it (that is what the evening run of 2026-12-05 measured: 13 aimed shots at a
        // grunt 8 m above the player, 0 hits). The yaw turn goes through the game's
        // mousemove listener like "face"; the pitch is set with the game's own
        // ringfallMove.look hook (no pitch getter exists, so a relative mouse turn
        // cannot be computed). Eye 1.6 m above the feet; body centres from ENEMIES.
        rec.synthetic = true;
        const s0 = await state();
        const p = s0.player;
        const kinds = step.kinds ?? ["grunt", "charger", "heavy", "titan"];
        const maxDist = step.maxDist ?? 60;
        const bodyY = { grunt: 1.2, charger: 0.75, heavy: 1.8, titan: 3.2, drone: 0 };
        let best = null, bd = 1e9;
        for (const e of s0.enemies ?? []) {
          if (!kinds.includes(e.kind)) continue;
          const d = Math.hypot(e.x - p.x, e.z - p.z);
          if (d < bd && d <= maxDist) { bd = d; best = e; }
        }
        if (!best) {
          rec.result = { noTarget: true };
          break;
        }
        const yaw0 = await page.evaluate(() => window.ringfallYaw());
        const want = Math.atan2(best.x - p.x, -(best.z - p.z));
        let d = want - yaw0;
        while (d > Math.PI) d -= 2 * Math.PI;
        while (d < -Math.PI) d += 2 * Math.PI;
        await page.evaluate((dx) => {
          const e = new MouseEvent("mousemove", { bubbles: true });
          Object.defineProperty(e, "movementX", { value: dx });
          Object.defineProperty(e, "movementY", { value: 0 });
          window.dispatchEvent(e);
        }, Math.round(d / 0.0022));
        const pitch = Math.atan2(best.y + (bodyY[best.kind] ?? 1) - (p.y + 1.6), bd);
        await page.evaluate((pt) => window.ringfallMove.look(pt), pitch);
        await page.evaluate(() => window.advanceTime(50));
        rec.result = {
          aimedAt: { kind: best.kind, x: +best.x.toFixed(1), y: +best.y.toFixed(1), z: +best.z.toFixed(1), hp: best.hp, mode: best.mode },
          dist: +bd.toFixed(1),
          yawBefore: +yaw0.toFixed(2),
          yawAfter: +(await page.evaluate(() => window.ringfallYaw())).toFixed(2),
          pitch: +pitch.toFixed(3),
        };
        break;
      }
      case "fire": {
        // Synthetic like "look": under a locked pointer a driver's real mouse press never
        // reaches the page, so the press goes to the game's own mousedown listener directly.
        rec.synthetic = true;
        const mouse = (type) =>
          page.evaluate((t) => window.dispatchEvent(new MouseEvent(t, { bubbles: true, button: 0 })), type);
        await mouse("mousedown");
        if ((step.mode ?? "sim") === "sim") await page.evaluate((ms) => window.advanceTime(ms), step.ms ?? 500);
        else await page.waitForTimeout(step.ms ?? 500);
        await mouse("mouseup");
        break;
      }
      case "advance":
        await page.evaluate((ms) => window.advanceTime(ms), step.ms ?? 1000);
        break;
      case "camp": {
        rec.setup = true;
        rec.result = await page.evaluate(
          ([action, id]) => {
            const c = window.ringfallCamp;
            if (!c) return "no ringfallCamp";
            if (action === "walkTo") return c.walkTo(id);
            if (action === "open") return c.open(id);
            if (action === "spots") return c.spots().map((s) => s.id);
            if (action === "wake") return c.wake();
            if (action === "toGate") return void c.toGate() ?? true;
            if (action === "openDepart") return c.openDepart();
            if (action === "use") return c.use();
            if (action === "close") return void c.close() ?? true;
            return `unknown camp action ${action}`;
          },
          [step.action, step.id ?? null],
        );
        await page.waitForTimeout(step.waitMs ?? 300);
        break;
      }
      case "depart": {
        rec.setup = true;
        // A fresh profile first meets the multiplayer guide (a modal over the camp that
        // freezes it and refuses openDepart), and the departure itself is a dialog: Enter
        // advances both, so work through whatever is up until the raid is running.
        for (let k = 0; k < 30; k++) {
          const s = await state();
          if (s.screen === "game") break;
          const howto = await page.evaluate(() => !document.getElementById("mp-howto")?.hidden);
          if (!howto && !s.camp?.depart) await page.evaluate(() => window.ringfallCamp.openDepart());
          await page.keyboard.press("Enter");
          await page.waitForTimeout(600);
        }
        // A headless browser loses and regains the pointer on its own, and the game pauses
        // when the pointer goes: the raid can start paused, which swallows the fire button
        // (movement still steps under advanceTime, so this is easy to miss). Resume now,
        // while time is still real: once advanceTime has run, the game is in manual time
        // and setPaused no longer answers.
        rec.paused = await page.evaluate(() => {
          const p = document.getElementById("pause");
          if (p && !p.hidden) document.getElementById("resume")?.click();
          return p ? !p.hidden : null;
        });
        await page.waitForTimeout(400);
        break;
      }
      case "place":
        rec.setup = true;
        await page.evaluate(([x, z, yaw]) => window.ringfallPlace(x, z, yaw), [step.x, step.z, step.yaw ?? 0]);
        break;
      case "quiet":
        rec.setup = true;
        await page.evaluate(() => window.ringfallMove.quiet());
        break;
      case "shot": {
        const name = `${step.name ?? `step${i}`}.png`;
        await page.evaluate(() => window.ringfallDraw?.());
        await page.screenshot({ path: join(out, name) });
        rec.shot = name;
        break;
      }
      case "eval":
        rec.result = await page.evaluate(step.js);
        break;
      case "note":
        break;
      default:
        throw new Error(`unknown step kind: ${step.do}`);
    }
  } catch (e) {
    rec.error = String(e).slice(0, 400);
    failed = true;
  }
  rec.state = await state().catch(() => null);
  rec.moved = dist(before, rec.state);
  records.push(rec);
  console.log(`[${i}] ${step.do}${rec.setup ? " (setup)" : ""} -> ${brief(rec.state)}${rec.moved ? ` moved=${rec.moved}m` : ""}${rec.error ? ` ERROR ${rec.error}` : ""}`);
  // A failed probe read must not kill the rest of the scenario: eval only reads state,
  // and the state shape legitimately differs per screen (e.g. objective is null on the
  // results screen). Anything else failing still aborts: a broken action leaves the
  // steps after it meaningless.
  if (rec.error && step.do !== "eval") break;
}

await writeFile(join(out, "report.json"), JSON.stringify({ base, scenario: scenarioPath, at: new Date().toISOString(), steps: records, errors }, null, 1));
await browser.close();
server?.close();
relay?.close();
if (errors.length) console.log(`page errors: ${errors.length} (see report.json)`);
process.exit(failed || errors.length ? 1 : 0);
