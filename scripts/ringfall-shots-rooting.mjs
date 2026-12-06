/**
 * Screenshots for 根づく (docs/ringfall/rooting.md): a camp whose island holds the supply depot and
 * the quarry, rooted, the control centre (a forward base), the relay and the assembly building
 * still taking root. Shows the departure's map with the rings filling, the control centre's depot
 * open before it roots, the relay's shut till it roots, the assembly building's shut as cut off
 * from the camp till the control centre roots, and the raid's world map.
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
  depots: ["supply", "quarry", "control", "relay", "assembly"],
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
    relay: { state: "own" },
    assembly: { state: "own" },
  },
  // The control centre and the relay (an hour to root) taken 20 and 35 minutes ago, the assembly building (three hours) an hour ago.
  roots: { control: now - 20 * MIN, relay: now - 35 * MIN, assembly: now - 60 * MIN },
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

// 1. The departure: the rings filling round the control centre and the assembly building.
if (!(await pg.evaluate(() => window.ringfallCamp.openDepart()))) errors.push("could not open the departure");
await pg.waitForFunction(() => !document.getElementById("depart").hidden && document.querySelectorAll("#depart-points button.pick").length > 0, null, { timeout: 4000 }).catch(() => errors.push("departure never came up"));
await pg.waitForTimeout(300);
const rooting = await pg.evaluate(() => [...document.querySelectorAll("canvas")].map((c) => c.dataset.rooting).filter(Boolean));
console.log("rooting on the map:", rooting);
if (!rooting.some((r) => r.includes("control") && r.includes("assembly"))) errors.push(`the departure's map draws no rooting ring for control and assembly (${JSON.stringify(rooting)})`);
await shot("01-depart");

const depot = async (id, name, want) => {
  const at = pg.locator(`#depart-points button.pick[data-kind=depot][data-id=${id}]`);
  if (!(await at.count())) return errors.push(`no depot start at ${id}`);
  await at.click();
  await pg.waitForTimeout(250);
  const go = await pg.evaluate(() => document.getElementById("depart-go")?.textContent ?? "");
  console.log(`${id}:`, go);
  if (!want.test(go)) errors.push(`${id}'s depot's confirm reads "${go}", not ${want}`);
  await shot(name);
};
// 2. The control centre's depot, a forward base next to the ground: open while it takes root.
await depot("control", "02-depot-forward", /^(?!.*根づくまで)(?!.*届いていない)/);
// 3. The relay's, no forward base: shut till it roots.
await depot("relay", "03-depot-rooting", /根づくまで/);
// 4. The assembly building's, past the control centre: cut off from the camp till the control centre roots.
await depot("assembly", "04-depot-cut-off", /届いていない/);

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
await shot("05-raid-map");

await browser.close();
server.close();
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log("rooting shots ok");
