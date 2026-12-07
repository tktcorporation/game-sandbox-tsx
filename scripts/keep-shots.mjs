/**
 * KEEP's greybox in Chromium (docs/keep/design.md): the start screen, a walk from the south gate
 * to the core, the core hall from inside and above, the fort from the air, the map (M) and a
 * phone's touch controls. Run
 * against the build (`npm run build`):
 *
 *   node scripts/keep-shots.mjs
 *
 * Writes to shots/keep/. Fails on a page error.
 */
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { extname, join } from "node:path";
import { chromium } from "playwright-core";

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
const out = "shots/keep";
await mkdir(out, { recursive: true });

const errors = [];
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
const pg = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
pg.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
pg.on("console", (m) => m.type() === "error" && !/fonts\.g|net::/.test(m.text()) && errors.push(`console: ${m.text()}`));
const shot = async (name) => {
  await pg.waitForTimeout(150);
  await pg.screenshot({ path: `${out}/${name}.png` });
  console.log("shot", name);
};
/** Stands the eye at (x, z) on a floor y, looking toward (tx, tz) or along yaw. */
const stand = async (x, y, z, look, pitch = 0) => {
  const yaw = typeof look === "number" ? look : Math.atan2(look[0] - x, -(look[1] - z));
  await pg.evaluate(([x, y, z, yaw, pitch]) => {
    window.keep.stand(x, y, z, yaw, pitch);
    window.keep.draw();
  }, [x, y, z, yaw, pitch]);
};

await pg.goto(`http://localhost:${port}/keep/`, { waitUntil: "load" });
await pg.waitForTimeout(800);
await shot("01-start");
await pg.evaluate(() => (document.getElementById("start").hidden = true));

await pg.evaluate(() => (window.keep.entry(0), window.keep.draw()));
await shot("02-south-entry");
await stand(0, 0, 34, 0);
await shot("03-gate-inner-wall");
await stand(-46.5, 0, 8, [-20, -40]);
await shot("04-west-court");
await stand(4, 0, -14, [0, -32]);
await shot("05-keep-front");
await stand(0, 0, -34.6, 0);
await shot("06-lobby-baffle");
await stand(9.5, 0, -49, [0, -70]);
await shot("07-hall-core");
await stand(0, 5, -59, 0, -0.55);
await shot("08-atrium");
await stand(-31, 5, -52, [-30, -66], -0.1);
await shot("09-walkway");
await stand(0, 150, 105, 0, -0.85);
await shot("10-air");
// The high ground: the tables of rock outside, the rampart, the west terrace, the barracks' roof.
await stand(-46, 9, 62, [0, 10], -0.12);
await shot("12-sw-table");
await stand(-36, 5, 38.4, [-10, 14], -0.15);
await shot("13-rampart");
await stand(-60, 3.6, -55, [-30, -74], -0.1);
await shot("14-west-terrace");
await stand(101, 10, -66, [70, -30], -0.1);
await shot("15-ne-table");
await stand(50, 4.8, -10, [78, -34], -0.1);
await shot("16-barracks-roof");
await pg.evaluate(() => (window.keep.entry(1), window.keep.map(true), window.keep.draw()));
await shot("11-map");

// Walking: from the south way in, a few seconds forward moves the player.
const moved = await pg.evaluate(() => {
  window.keep.map(false);
  window.keep.entry(0);
  const a = { ...window.keep.player() };
  const b = window.keep.walk({ mz: 1, sprint: true }, 3000);
  return Math.hypot(b.x - a.x, b.z - a.z);
});
if (moved < 15) errors.push(`walking 3 s moved ${moved.toFixed(1)} m`);
console.log(`walked ${moved.toFixed(1)} m in 3 s`);

// A phone in landscape: the start screen names the tap, a tap shows Ringfall's touch controls,
// and the left thumb walks and the right one turns, as real touches.
{
  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const ph = await ctx.newPage();
  ph.on("pageerror", (e) => errors.push(`phone pageerror: ${e.message}`));
  await ph.goto(`http://localhost:${port}/keep/`, { waitUntil: "load" });
  await ph.waitForTimeout(800);
  await ph.screenshot({ path: `${out}/12-phone-start.png` });
  console.log("shot 12-phone-start");
  await ph.tap("#start");
  const a = await ph.evaluate(() => ({ ...window.keep.player() }));
  const cdp = await ctx.newCDPSession(ph);
  const touch = (type, touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
  await touch("touchStart", [{ x: 150, y: 260, id: 1 }]);
  for (let i = 1; i <= 10; i++) {
    await touch("touchMove", [{ x: 150, y: 260 - i * 6, id: 1 }]);
    await ph.waitForTimeout(30);
  }
  await ph.waitForTimeout(1200);
  await touch("touchStart", [{ x: 150, y: 200, id: 1 }, { x: 600, y: 200, id: 2 }]);
  for (let i = 1; i <= 10; i++) {
    await touch("touchMove", [{ x: 150, y: 200, id: 1 }, { x: 600 + i * 8, y: 200, id: 2 }]);
    await ph.waitForTimeout(30);
  }
  await ph.screenshot({ path: `${out}/13-phone-walk.png` });
  console.log("shot 13-phone-walk");
  await touch("touchEnd", []);
  const b = await ph.evaluate(() => window.keep.player());
  const walked = Math.hypot(b.x - a.x, b.z - a.z);
  console.log(`phone: walked ${walked.toFixed(1)} m, turned ${(b.yaw - a.yaw).toFixed(2)} rad`);
  if (walked < 5) errors.push(`phone: the stick moved the player ${walked.toFixed(1)} m`);
  if (Math.abs(b.yaw - a.yaw) < 0.1) errors.push("phone: the right half did not turn the view");
  await ctx.close();
}

await browser.close();
server.close();
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
