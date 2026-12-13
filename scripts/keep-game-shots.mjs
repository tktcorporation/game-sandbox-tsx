/**
 * KEEP's screens on the running game, drawn by the parts library (docs/keep/ui/README.md): the camp and a station within reach, the battle menu, the scouting screen on an
 * opponent found, the barracks, the defence, a fight (hit marks, damage numbers, a soldier's bar, the
 * hit's direction), the core being taken, the map, the result, and a phone's camp, raid and scouting
 * screen with its touch controls. Run against the build (`npm run build`):
 *
 *   node scripts/keep-game-shots.mjs
 *
 * Writes to shots/keep/game/. Fails on a page error, or a screen that does not show what it should.
 */
import { createServer } from "node:http";
import { readFile, mkdir, readdir } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import { tsImport } from "tsx/esm/api";
import { extname, join, resolve } from "node:path";
import { chromium } from "playwright-core";

const root = process.env.SHOTS_ROOT ?? ".cloudflare/output/v1/workers/default/assets";
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
// The Worker's API on an in-memory SQLite, as scripts/keep-shots.mjs serves it.
const { handleApi } = await tsImport("../worker/api.ts", import.meta.url);
const { SqliteD1 } = await tsImport("./sqlite-d1.ts", import.meta.url);
const migrations = new URL("../migrations/", import.meta.url);
const MIGRATIONS = await Promise.all((await readdir(migrations)).filter((f) => f.endsWith(".sql")).sort().map(async (name) => ({ name, sql: await readFile(new URL(name, migrations), "utf8") })));
const apiEnv = { DB: new SqliteD1(new DatabaseSync(":memory:")), MIGRATIONS, KEEP_BOTS: [] };
const api = async (who, method, path, body) => {
  const res = await handleApi(new Request(`http://x/api/keep/${path}`, { method, headers: { authorization: `Bearer ${who}`, "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }), apiEnv);
  return res.json();
};
const out = "shots/keep/game";
await mkdir(out, { recursive: true });

const server = createServer(async (req, res) => {
  if (req.url.startsWith("/api/")) {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = chunks.length ? Buffer.concat(chunks) : undefined;
    const r = await handleApi(new Request(`http://x${req.url}`, { method: req.method, headers: req.headers, body }), apiEnv);
    return res.writeHead(r?.status ?? 404, { "content-type": "application/json" }).end(r ? Buffer.from(await r.arrayBuffer()) : "");
  }
  const url = new URL(req.url, "http://x").pathname;
  let path = join(root, decodeURIComponent(url));
  if (path.endsWith("/")) path += "index.html";
  try {
    const body = await readFile(path);
    res.writeHead(200, { "content-type": types[extname(path)] ?? "application/octet-stream" }).end(body);
  } catch {
    res.writeHead(404).end();
  }
}).listen(0);
const origin = `http://localhost:${server.address().port}`;

// Another player's defence, found from 対戦, and an attack on the player's own, read as the camp opens.
const MINATO = "5a1e0c9d-2b7f-4c3a-9e11-0d6f8a7b4c21";
await api(MINATO, "PUT", "defence", {
  name: "ミナト",
  soldiers: [
    { spot: "2:0:24", kind: "rifle", level: 3 },
    { spot: "64:0:-30", kind: "heavy", level: 2 },
    { spot: "8:0:-16", kind: "sniper", level: 2 },
    { spot: "0:0:-61", kind: "heavy", level: 2 },
    { spot: "-20:6.8:27", kind: "drone", level: 1 },
    { spot: "0:0:-41", kind: "charger", level: 2 },
  ],
});

// Through the session's proxy where there is one, so the sets' web fonts load (T-1).
const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: "localhost,127.0.0.1" } : undefined;
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  proxy,
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
const errors = [];
const names = [];

/** One run through the screens, on a desktop window or a phone held sideways. */
async function run(phone) {
  const set = phone ? "phone" : "pc";
  const me = phone ? "0f9a3c1e-7b2d-4e5f-8a6c-1d2e3f4a5b6c" : "3c2b1a0f-9e8d-4c7b-a6f5-e4d3c2b1a0f9";
  const ctx = await browser.newContext(
    phone
      ? { viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }
      : { viewport: { width: 1280, height: 720 } },
  );
  // A player of their own.
  await ctx.addInitScript(
    ([me]) => {
      localStorage.setItem("keep.id", me);
      localStorage.setItem("keep.name", "あなた");
    },
    [me],
  );
  const pg = await ctx.newPage();
  pg.on("pageerror", (e) => errors.push(`${set}: pageerror: ${e.message}`));
  pg.on("console", (m) => m.type() === "error" && !/fonts\.g|net::/.test(m.text()) && errors.push(`${set}: console: ${m.text()}`));
  const shot = async (name) => {
    await pg.evaluate(() => window.keep.draw());
    await pg.waitForTimeout(200);
    const file = `${phone ? "phone-" : ""}${name}`;
    await pg.screenshot({ path: `${out}/${file}.png` });
    names.push(file);
  };
  const stand = (x, y, z, look, pitch = 0) =>
    pg.evaluate(
      ([x, y, z, yaw, pitch]) => window.keep.stand(x, y, z, yaw, pitch),
      [x, y, z, typeof look === "number" ? look : Math.atan2(look[0] - x, -(look[1] - z)), pitch],
    );
  const step = (inp, ms) => pg.evaluate(([inp, ms]) => {
    const r = window.keep.step(inp, ms);
    return { hp: r.hp, capture: r.capture, end: r.end, tele: r.soldiers.some((s) => s.tele > 0) };
  }, [inp, ms]);
  const visible = (sel) => pg.evaluate((sel) => {
    const e = document.querySelector(sel);
    return !!e && !!(e.offsetWidth || e.offsetHeight || e.getClientRects().length) && !e.closest("[hidden]");
  }, sel);

  // Every button of the ring stands inside the picture it opened on (P-7, P-8).
  const ringInside = async (what) => {
    const out = await pg.evaluate(() => {
      const pic = document.querySelector("[id^=post-]")?.closest(".k-picture")?.getBoundingClientRect();
      if (!pic) return ["no picture round the ring"];
      return [...document.querySelectorAll("[id^=post-]")]
        .map((b) => [b.id, b.getBoundingClientRect()])
        .filter(([, r]) => r.left < pic.left - 1 || r.right > pic.right + 1 || r.top < pic.top - 1 || r.bottom > pic.bottom + 1)
        .map(([id]) => id);
    });
    if (out.length) errors.push(`${set}: ${what}: the ring runs out of the picture (${out.join(", ")})`);
  };

  // The defence: a post pressed opens the ring of kinds on it (P-7), and a kind pressed puts it there.
  const defenceRing = async () => {
    await pg.evaluate(() => window.keep.pick(5));
    await shot("defence-ring");
    if (!(await visible("#post-0"))) errors.push(`${set}: defence: no ring on the post`);
    await ringInside("defence");
    // The menu's once-a-second refresh (look(), which keep.profile() runs too) keeps the ring's
    // buttons, so a press across it is not lost.
    await pg.evaluate(() => {
      window.__ringItem = document.getElementById("post-1");
      window.keep.profile();
    });
    if (!(await pg.evaluate(() => document.getElementById("post-1") === window.__ringItem)))
      errors.push(`${set}: defence: the ring's buttons were rebuilt by the menu's refresh`);
    const placed = () => pg.evaluate(() => JSON.stringify(window.keep.profile().defence));
    const before = await placed();
    const was = await pg.getAttribute("#post-1", "aria-pressed");
    await pg.click("#post-1");
    if (await visible("#post-0")) errors.push(`${set}: defence: the ring stayed after a kind was put`);
    if (was !== "true" && (await placed()) === before) errors.push(`${set}: defence: the kind was not put`);
    await shot("defence-put");
  };

  await pg.goto(`${origin}/keep/`, { waitUntil: "networkidle" });
  await pg.evaluate(() => document.fonts.ready);

  if (phone) {
    await pg.evaluate(() => (window.keep.touch(true), window.keep.camp()));
    await stand(7.2, 0, -46.6, [10.5, -44], 0.05);
    await shot("camp");
    if (!(await visible("#t-use"))) errors.push(`${set}: no 使う in the camp`);
    await pg.evaluate(() => (window.keep.raid("light", 0, 3), window.keep.touch(true)));
    await stand(2, 0, 44, Math.PI * 2);
    await step({}, 2500);
    await step({ fire: true }, 600);
    await shot("raid");
    if (!(await visible("#t-fire"))) errors.push(`${set}: no 撃つ in the raid`);
    await pg.evaluate(() => (window.keep.menu(0), window.keep.tab("scout")));
    await pg.waitForFunction(() => window.keep.versus().rival);
    await shot("scout");
    await pg.evaluate(() => window.keep.tab("defence"));
    await shot("defence");
    await defenceRing();
    // Held upright, the picture takes the screen's width and the side goes under it (P-8).
    await pg.setViewportSize({ width: 390, height: 844 });
    await pg.evaluate(() => window.keep.pick(5));
    await shot("portrait-defence-ring");
    await ringInside("portrait defence");
    await ctx.close();
    return;
  }

  // The camp, at the gate, and the attacks since the player last looked.
  await pg.evaluate(() => window.keep.camp());
  await shot("camp");
  await stand(7.2, 0, -46.6, [10.5, -44], 0.05);
  await shot("camp-gate");
  if (!(await visible("#use"))) errors.push(`${set}: camp: no prompt at the gate`);
  await stand(7.4, 0, -70, [12.6, -70], -0.12);
  await shot("camp-barracks");

  // The menu's four screens.
  await pg.evaluate(() => (window.keep.menu(), window.keep.tab("attack")));
  await shot("attack");
  if (!(await visible("#find"))) errors.push(`${set}: attack: no 相手を探す`);
  await pg.click("#find");
  await pg.waitForFunction(() => window.keep.versus().rival);
  await shot("scout");
  if (!(await visible("#go"))) errors.push(`${set}: scout: no 攻める`);
  await pg.evaluate(() => window.keep.profile({ ...window.keep.profile(), res: 900 }));
  await pg.evaluate(() => window.keep.tab("troops"));
  await shot("troops");
  await pg.evaluate(() => window.keep.tab("defence"));
  await shot("defence");
  await defenceRing();

  // A fight: a rifle winds up, the player is hit, and shoots back.
  await pg.evaluate(() => window.keep.raid("light", 0, 3));
  await stand(2, 0, 44, Math.PI * 2);
  let w = await step({}, 400);
  for (let i = 0; i < 40 && !w.tele; i++) w = await step({}, 100);
  await step({}, 1200);
  await step({ fire: true, aim: true }, 500);
  await shot("raid");
  // The core with every soldier down, being taken.
  await pg.evaluate(() => {
    window.keep.raid("light", 0, 7);
    for (const s of window.keep.state().soldiers) {
      s.hp = 0;
      s.mode = "down";
    }
  });
  await stand(2.2, 0, -70, Math.PI);
  await step({}, 4000);
  await shot("raid-core");
  await pg.evaluate(() => window.keep.map(true));
  await shot("map");
  await pg.evaluate(() => window.keep.map(false));
  const f = await step({}, 8000);
  if (!f.end?.won) errors.push(`${set}: core: not taken`);
  await pg.evaluate(() => window.keep.result());
  await shot("result");
  if (!(await visible("#back"))) errors.push(`${set}: result: no 広間へ戻る`);
  await ctx.close();
}

await run(false);
await run(true);

await browser.close();
server.close();
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log(`shots in ${resolve(out)}/: ${names.length} screens`);
