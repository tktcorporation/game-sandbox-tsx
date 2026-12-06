/**
 * Screenshots for 時間のかかるレベル上げ (docs/ringfall/build-time.md): a camp whose storage is
 * building its second level, the workshop's cards (the one building, the others shut while it
 * runs) and the factory's panel; then a build whose time runs out while the workshop is open,
 * which must stand without the page being reloaded. Run against the build (`npm run build`):
 *
 *   node scripts/ringfall-shots-building.mjs
 *
 * Writes to shots/ringfall/building/. Every screenshot's page is measured (scripts/ringfall-ui-audit.mjs).
 */
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { extname, join } from "node:path";
import { chromium } from "playwright-core";
import { audited, judge } from "./ringfall-ui-audit.mjs";

const KEY = "ringfall.profile.v1";
const MIN = 60_000;
const now = Date.now();
const profile = (building, extra = {}) => ({
  v: 65,
  cash: 9000,
  raids: 14,
  extracted: 11,
  time: 9000,
  region: "reservoir",
  entry: "beach",
  seed: 778,
  since: now - 5 * 86_400_000,
  depots: ["supply", "quarry"],
  seen: "",
  entries: ["beach"],
  known: [],
  pending: [],
  res: { parts: 14, circuit: 6, core: 1 },
  hideout: { infirmary: 1, storage: 1, pouch: 0 },
  factory: 2,
  building,
  poiState: { supply: { state: "own" }, quarry: { state: "own" } },
  stash: [{ t: "weapon", kind: "pike", rarity: 0 }, { t: "weapon", kind: "talon", rarity: 0 }],
  ...extra,
});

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
const out = "shots/ringfall/building";
await mkdir(out, { recursive: true });

const errors = [];
const browser = audited(
  await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH ?? "/opt/pw-browsers/chromium",
    args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  }),
  "building",
);

/** A camp on `save`, in a window `w` by `h` (touch for a phone). */
async function camp(save, w = 1280, h = 720, touch = false) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, ...(touch ? { hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : {}) });
  const pg = await ctx.newPage();
  pg.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  pg.on("console", (m) => m.type() === "error" && !/fonts\.g|ERR_TUNNEL|net::/.test(m.text()) && errors.push(`console: ${m.text()}`));
  await pg.addInitScript(([k, v]) => localStorage.setItem(k, v), [KEY, JSON.stringify(save)]);
  await pg.addInitScript(() => localStorage.setItem("ringfall.mpHowto.v1", "1"));
  await pg.goto(`http://localhost:${port}/ringfall/`, { waitUntil: "load" });
  await pg.waitForTimeout(400);
  await pg.click("#start");
  await pg.waitForFunction(() => getComputedStyle(document.getElementById("fade")).opacity === "0", null, { timeout: 20000 }).catch(() => errors.push("fade never cleared"));
  await pg.evaluate(() => window.ringfallDraw?.());
  return { pg, ctx };
}
const state = (pg) => pg.evaluate(() => JSON.parse(window.render_game_to_text()));
const shot = async (pg, name) => {
  await pg.waitForTimeout(250);
  await pg.screenshot({ path: `${out}/${name}.png` });
  console.log("shot", name);
};

// 1. The storage's second level building, 10 of its 30 minutes run: its card shows the clock and the bar; the others are shut.
const storage = { what: "storage", level: 2, at: now - 10 * MIN, done: now + 20 * MIN };
{
  const { pg, ctx } = await camp(profile(storage));
  const s = await state(pg);
  if (s.camp?.marks?.workshop !== undefined && !/^Lv2 · /.test(s.camp.marks.workshop)) errors.push(`the workshop's mark reads "${s.camp.marks.workshop}", not the level building`);
  await pg.evaluate(() => window.ringfallCamp.walkTo("workshop"));
  await pg.evaluate(() => window.ringfallDraw?.());
  await shot(pg, "01-camp-mark");
  if (!(await pg.evaluate(() => window.ringfallCamp.open("workshop")))) errors.push("could not open the workshop");
  await pg.waitForTimeout(300);
  const card = await pg.evaluate(() => ({
    row: document.querySelector('#hub-side [data-mod=storage] .build-row')?.textContent ?? "",
    busy: [...document.querySelectorAll("#hub-side .build-busy")].length,
    go: [...document.querySelectorAll("#hub-side .ws-go")].map((b) => b.disabled),
  }));
  console.log("workshop:", JSON.stringify(card));
  if (!/分/.test(card.row)) errors.push(`the storage's card shows no time left ("${card.row}")`);
  if (card.busy < 1 || card.go.some((d) => !d)) errors.push("another module could be raised while the storage builds");
  await shot(pg, "02-workshop-building");
  await pg.evaluate(() => window.ringfallCamp.close());
  if (!(await pg.evaluate(() => window.ringfallCamp.open("factory")))) errors.push("could not open the factory");
  await pg.waitForTimeout(300);
  if (!(await pg.evaluate(() => !!document.querySelector("#hub-side .build-busy")))) errors.push("the factory does not show the storage building");
  await shot(pg, "03-factory-busy");
  await ctx.close();
}

// 2. The factory's third level building, and the same on a phone.
{
  const { pg, ctx } = await camp(profile({ what: "factory", level: 3, at: now - 25 * MIN, done: now + 35 * MIN }));
  await pg.evaluate(() => window.ringfallCamp.open("factory"));
  await pg.waitForTimeout(300);
  if (!(await pg.evaluate(() => !!document.querySelector("#hub-side .build-row")))) errors.push("the factory's card shows no build running");
  await shot(pg, "04-factory-building");
  await ctx.close();
}
{
  const { pg, ctx } = await camp(profile(storage), 844, 390, true);
  await pg.evaluate(() => window.ringfallCamp.open("workshop"));
  await shot(pg, "05-phone-workshop");
  await ctx.close();
}

// 3. A build whose time runs out with the workshop open stands by itself: the level up and the card ready again.
{
  const { pg, ctx } = await camp(profile({ what: "pouch", level: 1, at: now - 5 * MIN, done: Date.now() + 4000 }));
  await pg.evaluate(() => window.ringfallCamp.open("workshop"));
  await pg.waitForTimeout(6500);
  const s = await state(pg);
  console.log("after its time:", JSON.stringify({ hideout: s.profile.hideout, building: s.profile.building }));
  if (s.profile.hideout.pouch !== 1 || s.profile.building) errors.push(`a build whose time was up did not stand (${JSON.stringify(s.profile)})`);
  if (await pg.evaluate(() => !!document.querySelector("#hub-side .build-row"))) errors.push("the workshop still shows a build after it stood");
  await shot(pg, "06-stood");
  await ctx.close();
}

await browser.close();
server.close();
const { lines, failed } = judge({ parts: ["building"] });
console.log(lines.join("\n"));
if (failed) errors.push("the ui audit found new findings");
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log("building shots ok");
