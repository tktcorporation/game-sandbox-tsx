/**
 * Screenshots for 根づく (docs/ringfall/rooting.md): a camp whose island holds the supply depot and
 * the quarry, rooted, and the control centre and the lodge still taking root. Shows the departure's map with the rings filling, a shut depot's reason, and the raid's world map.
 * Run against the build (`npm run build`):
 *
 *   node scripts/ringfall-shots-rooting.mjs
 *
 * Writes to shots/ringfall/rooting/.
 */
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { extname, join } from "node:path";
import { chromium } from "playwright-core";

const KEY = "ringfall.profile.v1";
const MIN = 60_000;
const now = Date.now();
const BASE = {
  v: 64,
  cash: 6000,
  raids: 9,
  extracted: 7,
  time: 7000,
  region: "reservoir",
  entry: "beach",
  seed: 777,
  since: now - 3 * 86_400_000,
  depots: ["supply", "quarry", "control", "lodge"],
  seen: "",
  entries: ["beach"],
  known: [],
  pending: [],
  hideout: { infirmary: 1, storage: 1, pouch: 0 },
  factory: 1,
  poiState: {
    supply: { state: "own" },
    quarry: { state: "own" },
    control: { state: "own" },
    lodge: { state: "own" },
  },
  // The control centre (an hour to root) taken 20 minutes ago, the lodge (three hours) an hour ago.
  roots: { control: now - 20 * MIN, lodge: now - 60 * MIN },
  stash: [{ t: "weapon", kind: "pike", rarity: 0 }, { t: "weapon", kind: "talon", rarity: 0 }],
};

const root = process.env.SHOTS_ROOT ?? ".cloudflare/output/v1/workers/default/assets";
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };
const server = createServer(async (req, res) => {
  let path = join(root, decodeURIComponent(new URL(req.url, "http://x").pathname));
  if (path.endsWith("/")) path += "index.html";
  let body;
  try {
    body = await readFile(path);
  } catch {
    return res.writeHead(404).end();
  }
  res.writeHead(200, { "content-type": types[extname(path)] ?? "application/octet-stream" }).end(body);
}).listen(0);
const port = server.address().port;
const out = "shots/ringfall/rooting";
await mkdir(out, { recursive: true });

const errors = [];
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH ?? "/opt/pw-browsers/chromium",
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
const pg = await ctx.newPage();
pg.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
pg.on("console", (m) => m.type() === "error" && !/fonts\.g|ERR_TUNNEL|net::/.test(m.text()) && errors.push(`console: ${m.text()}`));
await pg.addInitScript(([k, v]) => localStorage.setItem(k, v), [KEY, JSON.stringify(BASE)]);
await pg.addInitScript(() => localStorage.setItem("ringfall.mpHowto.v1", "1"));
await pg.goto(`http://localhost:${port}/ringfall/`, { waitUntil: "load" });
await pg.waitForTimeout(400);
await pg.click("#start");
await pg.waitForFunction(() => getComputedStyle(document.getElementById("fade")).opacity === "0", null, { timeout: 8000 }).catch(() => errors.push("fade never cleared"));
await pg.evaluate(() => window.ringfallDraw?.());
await pg.waitForTimeout(200);

const shot = async (name) => {
  await pg.screenshot({ path: `${out}/${name}.png` });
  console.log("shot", name);
};

// 1. The departure: the rings filling round the control centre and the lodge.
if (!(await pg.evaluate(() => window.ringfallCamp.openDepart()))) errors.push("could not open the departure");
await pg.waitForFunction(() => !document.getElementById("depart").hidden && document.querySelectorAll("#depart-points button.pick").length > 0, null, { timeout: 4000 }).catch(() => errors.push("departure never came up"));
await pg.waitForTimeout(300);
const rooting = await pg.evaluate(() => [...document.querySelectorAll("canvas")].map((c) => c.dataset.rooting).filter(Boolean));
console.log("rooting on the map:", rooting);
if (!rooting.some((r) => r.includes("control") && r.includes("lodge"))) errors.push(`the departure's map draws no rooting ring for control and lodge (${JSON.stringify(rooting)})`);
await shot("01-depart");

// 2. The control centre's depot, shut while it takes root: its reason.
const depot = pg.locator("#depart-points button.pick[data-kind=depot][data-id=control]");
if (!(await depot.count())) errors.push("no depot start at the control centre");
else await depot.click();
await pg.waitForTimeout(250);
const why = await pg.evaluate(() => document.getElementById("depart-go")?.textContent ?? "");
console.log("shut depot:", why);
if (!/根づくまで/.test(why)) errors.push(`the control centre's depot's confirm reads "${why}", not 根づくまで`);
await shot("02-depot-rooting");

// 3. Out at the beach, the world map (M, then N for the whole island).
const beach = pg.locator("#depart-points button.pick[data-kind=entry][data-id=beach]");
if (await beach.count()) await beach.click();
await pg.click("#depart-go");
await pg.waitForFunction(() => JSON.parse(window.render_game_to_text()).screen === "game", null, { timeout: 10000 }).catch(() => errors.push("raid never started"));
await pg.waitForFunction(() => getComputedStyle(document.getElementById("fade")).opacity === "0", null, { timeout: 8000 }).catch(() => undefined);
await pg.evaluate(() => window.advanceTime(6000));
await pg.keyboard.press("KeyM");
await pg.evaluate(() => window.advanceTime(200));
await pg.keyboard.press("KeyN");
await pg.evaluate(() => window.advanceTime(200));
await pg.evaluate(() => window.ringfallDraw());
await pg.waitForTimeout(300);
await shot("03-raid-map");

await browser.close();
server.close();
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log("rooting shots ok");
