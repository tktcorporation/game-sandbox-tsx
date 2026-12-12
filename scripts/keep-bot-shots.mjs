/**
 * KEEP's AI players in Chromium (docs/keep/design.md, 人が少ないうちの相手; src/keep/meta/bots.ts):
 * a player alone, back after a day away, is met by the bots' attacks on the 留守の間に sheet, each
 * marked AI, and 相手を探す finds a bot, its card marked AI. On a phone too. /api/keep/ is answered
 * by the Worker's own handler on an in-memory SQLite with the bots as written. Run against the
 * build (`npm run build`):
 *
 *   node scripts/keep-bot-shots.mjs
 *
 * Writes to shots/keep/ (60-…). Fails on a page error or a screen that does not read as above.
 */
import { createServer } from "node:http";
import { readFile, mkdir, readdir } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import { tsImport } from "tsx/esm/api";
import { extname, join } from "node:path";
import { chromium } from "playwright-core";

const root = process.env.SHOTS_ROOT ?? ".cloudflare/output/v1/workers/default/assets";
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };
const { handleApi } = await tsImport("../worker/api.ts", import.meta.url);
const { SqliteD1 } = await tsImport("./sqlite-d1.ts", import.meta.url);
const { publicId } = await tsImport("../worker/keep.ts", import.meta.url);
const migrations = new URL("../migrations/", import.meta.url);
const MIGRATIONS = await Promise.all((await readdir(migrations)).filter((f) => f.endsWith(".sql")).sort().map(async (name) => ({ name, sql: await readFile(new URL(name, migrations), "utf8") })));
const sqlite = new DatabaseSync(":memory:");
const apiEnv = { DB: new SqliteD1(sqlite), MIGRATIONS };
const api = async (who, method, path, body) => {
  const res = await handleApi(new Request(`http://x/api/keep/${path}`, { method, headers: { authorization: `Bearer ${who}`, "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }), apiEnv);
  return res.json();
};

const server = createServer(async (req, res) => {
  if (req.url.startsWith("/api/")) {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = chunks.length ? Buffer.concat(chunks) : undefined;
    const r = await handleApi(new Request(`http://x${req.url}`, { method: req.method, headers: req.headers, body }), apiEnv);
    return res.writeHead(r?.status ?? 404, { "content-type": "application/json" }).end(r ? Buffer.from(await r.arrayBuffer()) : "");
  }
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

/** A player alone with a defence placed, last looked a day ago: the bots have had a day at it. */
async function awayADay(secret, name) {
  await api(secret, "PUT", "defence", { name, soldiers: [{ spot: "0:0:20", kind: "rifle", level: 1 }, { spot: "10:0:-36", kind: "rifle", level: 1 }, { spot: "-8:0:-16", kind: "turret", level: 1 }] });
  await api(secret, "GET", "me");
  sqlite.prepare("UPDATE keep_away SET at = at - ? WHERE player = ?").run(24 * 3_600_000, await publicId(secret));
}

for (const phone of [false, true]) {
  const secret = phone ? "3e9c1f0a-7b42-4d8e-9a16-5c2f0b8d4e71" : "9a4d2c7e-1f58-4b3a-8e09-6d1c3b7f5a24";
  const name = phone ? "ツバサ" : "ソラ";
  await awayADay(secret, name);
  const ctx = await browser.newContext(phone ? { viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 720 } });
  await ctx.addInitScript(([id, name]) => localStorage.setItem("keep.me", JSON.stringify({ id, name })), [secret, name]);
  const pg = await ctx.newPage();
  const tag = phone ? "phone " : "";
  pg.on("pageerror", (e) => errors.push(`${tag}pageerror: ${e.message}`));
  pg.on("console", (m) => m.type() === "error" && !/fonts\.g|net::/.test(m.text()) && errors.push(`${tag}console: ${m.text()}`));
  await pg.goto(`http://localhost:${port}/keep/`, { waitUntil: "load" });
  // Back after a day: the bots' attacks on the sheet, each marked AI.
  await pg.waitForFunction(() => !document.getElementById("news").hidden, null, { timeout: 15000 }).catch(() => errors.push(`${tag}news: no 留守の間に sheet after a day alone`));
  await pg.waitForTimeout(300);
  await pg.evaluate(() => window.keep.draw());
  const news = await pg.evaluate(() => ({ rows: document.querySelectorAll("#news li").length, ai: document.querySelectorAll("#news li .chip.ai").length }));
  if (!news.rows || news.ai !== news.rows) errors.push(`${tag}news: the sheet read ${JSON.stringify(news)}`);
  await pg.screenshot({ path: `${out}/${phone ? "61-phone" : "60"}-bot-news.png`, timeout: 90000 });
  console.log("shot", `${phone ? "61-phone" : "60"}-bot-news`);
  await pg.click("#news-ok");
  // 対戦's 相手を探す, alone: a bot, its card marked AI.
  await pg.evaluate(() => (window.keep.menu(), window.keep.tab("attack")));
  await pg.waitForFunction(() => !document.getElementById("versus-tile").hidden).catch(() => errors.push(`${tag}rival: the battle menu shows no 対戦`));
  await pg.click("#find");
  await pg.waitForFunction(() => window.keep.versus().rival).catch(() => errors.push(`${tag}rival: 相手を探す found no one`));
  await pg.evaluate(() => window.keep.draw());
  const card = await pg.evaluate(() => ({ bot: window.keep.versus().rival?.bot, mark: !!document.querySelector("#target .rival-card .chip.ai") }));
  if (!card.bot || !card.mark) errors.push(`${tag}rival: the one found read ${JSON.stringify(card)}`);
  await pg.waitForTimeout(150);
  await pg.screenshot({ path: `${out}/${phone ? "63-phone" : "62"}-bot-rival.png`, timeout: 90000 });
  console.log("shot", `${phone ? "63-phone" : "62"}-bot-rival`);
  await ctx.close();
}

await browser.close();
server.close();
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
