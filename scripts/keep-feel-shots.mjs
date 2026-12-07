/**
 * KEEP's feel in Chromium, for comparing two builds frame for frame: a rifle stood in the open
 * south of the gate, seen close, then shot down through the sight (the gun in the hand, its
 * flash and tracers, the sparks, the soldier flinching, reeling and going over). Run against a
 * build (`npm run build`), or another build's assets with SHOTS_ROOT:
 *
 *   node scripts/keep-feel-shots.mjs [out]
 *
 * Writes stills and the frames of a short clip (gif/NNN.png) to out (shots/keep/feel by default).
 * The clip's frames are 1/30 s of play apart. Fails on a page error.
 */
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { extname, join } from "node:path";
import { chromium } from "playwright-core";

const root = process.env.SHOTS_ROOT ?? ".cloudflare/output/v1/workers/default/assets";
const out = process.argv[2] ?? "shots/keep/feel";
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };
const server = createServer(async (req, res) => {
  let path = join(root, decodeURIComponent(new URL(req.url, "http://x").pathname));
  if (path.endsWith("/")) path += "index.html";
  try {
    res.writeHead(200, { "content-type": types[extname(path)] ?? "application/octet-stream" }).end(await readFile(path));
  } catch {
    res.writeHead(404).end();
  }
}).listen(0);
await mkdir(`${out}/gif`, { recursive: true });

const errors = [];
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
const pg = await (await browser.newContext({ viewport: { width: 960, height: 540 } })).newPage();
pg.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
await pg.goto(`http://localhost:${server.address().port}/keep/`, { waitUntil: "load" });
await pg.waitForTimeout(800);

/** A raid with one rifle stood in the open south of the gate, facing the player 9 m off. */
await pg.evaluate(() => {
  window.keep.raid("light", 0, 3);
  const r = window.keep.state();
  const s = r.soldiers.find((x) => x.kind === "rifle");
  for (const o of r.soldiers) if (o !== s) Object.assign(o, { hp: 0, mode: "down", x: 0, z: -200 });
  Object.assign(s, { x: 0, z: 76, y: 0, yaw: Math.PI });
  s.post = { ...s.post, x: 0, z: 76, y: 0 };
  window.keep.stand(0.6, 0, 85, Math.atan2(-0.6, -(76 - 85)), -0.02);
  window.keep.draw();
});
const shot = async (name) => {
  await pg.evaluate(() => window.keep.draw());
  await pg.screenshot({ path: `${out}/${name}.png` });
  console.log("shot", name);
};
await shot("30-rifle-close");

// The clip: aimed in for a moment, then the trigger held until the rifle is down and over.
let n = 0;
const frame = async (inp) => {
  await pg.evaluate((inp) => {
    window.keep.step(inp, 1000 / 30);
    window.keep.draw();
    window.keep.draw();
  }, inp);
  await pg.screenshot({ path: `${out}/gif/${String(n++).padStart(3, "0")}.png` });
};
for (let i = 0; i < 6; i++) await frame({ aim: true });
let down = -1;
for (let i = 0; i < 70; i++) {
  await frame({ aim: true, fire: down < 0 });
  if (i === 4) await pg.screenshot({ path: `${out}/31-firing.png` });
  if (down < 0 && (await pg.evaluate(() => window.keep.state().soldiers.every((s) => s.mode === "down")))) down = i;
  if (down >= 0 && i - down > 22) break;
}
await pg.screenshot({ path: `${out}/32-down.png` });
console.log(`frames ${n}, down at ${down}`);
if (down < 0) errors.push("the rifle was not shot down in 2.3 s");

await browser.close();
server.close();
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
