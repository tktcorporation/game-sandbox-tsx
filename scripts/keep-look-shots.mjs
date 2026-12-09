/**
 * KEEP's fort as it looks, from the same eyes each time, to compare a change to the map or its
 * drawing before and after (docs/keep/look.md). Stands the eye at each place with the 固め layout's
 * soldiers standing (people as the yardstick), the HUD hidden. Run against a build:
 *
 *   node scripts/keep-look-shots.mjs [out]      (default shots/keep-look; SHOTS_ROOT for another build)
 */
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { extname, join } from "node:path";
import { chromium } from "playwright-core";

const root = process.env.SHOTS_ROOT ?? ".cloudflare/output/v1/workers/default/assets";
const out = process.argv[2] ?? "shots/keep-look";
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };
const server = createServer(async (req, res) => {
  if (req.url.startsWith("/api/")) return res.writeHead(202, { "content-type": "application/json" }).end('{"error":"no-database"}');
  let path = join(root, decodeURIComponent(new URL(req.url, "http://x").pathname));
  if (path.endsWith("/")) path += "index.html";
  try {
    const body = await readFile(path);
    res.writeHead(200, { "content-type": types[extname(path)] ?? "application/octet-stream" }).end(body);
  } catch {
    res.writeHead(404).end();
  }
}).listen(0);
await mkdir(out, { recursive: true });

/** name, eye (x, y, z), looking at (x, z), pitch. y is the eye's floor; the eye stands 1.6 m over it. */
const VIEWS = [
  ["01-south", 0, 0, 92, [0, 40], 0.02],
  ["02-gate", -8, 0, 52, [4, 30], 0.04],
  ["03-front-court", 30, 0, 34, [-20, 18], -0.02],
  ["04-west-court", -42, 0, -6, [-66, -40], 0.02],
  ["05-keep-yard", 18, 0, 6, [0, -32], 0.06],
  ["06-hall", 8, 0, -50, [0, -70], -0.05],
  ["07-east", 112, 0, -12, [76, -34], 0.04],
  ["08-sw-table", -50, 9, 70, [0, 20], -0.12],
  ["09-air", 0, 120, 150, [0, -10], -0.72],
  ["10-west", -112, 0, 10, [-60, -20], 0.05],
  ["11-wash", -4, 0, 44, [1, 100], 0.0],
];

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
const pg = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
const errors = [];
pg.on("pageerror", (e) => errors.push(e.message));
await pg.goto(`http://localhost:${server.address().port}/keep/`, { waitUntil: "load" });
await pg.evaluate(() => window.keep.raid("middle", 0, 1));
await pg.addStyleTag({ content: "#hud, #touch, #map { display: none !important; }" });
for (const [name, x, y, z, [tx, tz], pitch] of VIEWS) {
  const yaw = Math.atan2(tx - x, -(tz - z));
  await pg.evaluate(([x, y, z, yaw, pitch]) => {
    window.keep.stand(x, y, z, yaw, pitch);
    window.keep.draw();
    window.keep.draw();
  }, [x, y, z, yaw, pitch]);
  await pg.waitForTimeout(100);
  await pg.screenshot({ path: `${out}/${name}.png` });
  console.log("shot", name);
}
await browser.close();
server.close();
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
