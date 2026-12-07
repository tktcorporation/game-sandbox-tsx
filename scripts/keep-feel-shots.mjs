/**
 * KEEP's feel in Chromium, for comparing two builds frame for frame: a rifle stood in the open
 * south of the gate, seen close, then shot down through the sight, the aim kept on it (the gun in the hand, its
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
// The aim kept on the rifle's chest, as a player tracks one stepping to its cover.
const frame = async (inp) => {
  await pg.evaluate((inp) => {
    const r = window.keep.state(), p = r.player;
    const s = r.soldiers.find((x) => x.kind === "rifle");
    if (s.mode !== "down") {
      const d = Math.hypot(s.x - p.x, s.z - p.z);
      window.keep.stand(p.x, p.y, p.z, Math.atan2(s.x - p.x, -(s.z - p.z)), Math.atan2(s.y + 1.1 - s.duck * 0.8 - (p.y + 1.6), d));
    }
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

// A rifle with low cover 2 m in front of it, the player 18 m off: squatting behind it through its
// pause, then stepped out to the side to fire again.
await pg.evaluate(() => {
  window.keep.raid("light", 0, 3);
  const r = window.keep.state();
  const s = r.soldiers.find((x) => x.kind === "rifle");
  for (const o of r.soldiers) if (o !== s) Object.assign(o, { hp: 0, mode: "down", x: 0, z: -200 });
  Object.assign(s, { x: 25, z: 48, y: 0, yaw: Math.PI });
  s.post = { ...s.post, x: 25, z: 48, y: 0, yaw: Math.PI };
});
const hold = async (sec, until) => {
  for (let t = 0; t < sec; t += 0.1) {
    const done = await pg.evaluate((until) => {
      const r = window.keep.state();
      window.keep.stand(25, 0, 66, 0, -0.03);
      r.hp = 100;
      window.keep.step({}, 100);
      const s = r.soldiers.find((x) => x.kind === "rifle");
      return until === "duck" ? s.duck > 0.95 && !s.sees : s.duck < 0.05 && s.sees && s.tele > 0;
    }, until);
    if (done) return true;
  }
  return false;
};
if (!(await hold(6, "duck"))) errors.push("the rifle did not squat behind its cover");
await shot("33-cover");
if (!(await hold(6, "peek"))) errors.push("the rifle did not step out of its cover to fire");
await shot("34-peek");

await browser.close();
server.close();
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
