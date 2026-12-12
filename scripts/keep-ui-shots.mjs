/**
 * The parts library's sample page in Chromium (docs/keep/ui/README.md): /keep/parts/ in each set
 * and both side by side, the page whole, and each device frame on its own. Run against the build
 * (`npm run build`), or a dev server with `--url http://localhost:5173`:
 *
 *   node scripts/keep-ui-shots.mjs [--url <origin>]
 *
 * Writes to shots/keep/ui/. Fails on a page error, and names the fonts that did not load (their
 * fallbacks are drawn instead: the shot then is not the set's look).
 */
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { extname, join } from "node:path";
import { chromium } from "playwright-core";

const arg = (k) => {
  const i = process.argv.indexOf(k);
  return i < 0 ? undefined : process.argv[i + 1];
};
let origin = arg("--url");
let server;
if (!origin) {
  const root = process.env.SHOTS_ROOT ?? ".cloudflare/output/v1/workers/default/assets";
  const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };
  server = createServer(async (req, res) => {
    let path = join(root, decodeURIComponent(new URL(req.url, "http://x").pathname));
    if (path.endsWith("/")) path += "index.html";
    try {
      const body = await readFile(path);
      res.writeHead(200, { "content-type": types[extname(path)] ?? "application/octet-stream" }).end(body);
    } catch {
      res.writeHead(404).end();
    }
  }).listen(0);
  origin = `http://localhost:${server.address().port}`;
}
const out = "shots/keep/ui";
await mkdir(out, { recursive: true });
// Through the session's proxy where there is one, so the sets' web fonts load (T-1).
const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: "localhost,127.0.0.1" } : undefined;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, proxy });
const errors = [];
const missing = new Set();

async function open(set, width) {
  const pg = await (await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: 1 })).newPage();
  pg.on("pageerror", (e) => errors.push(`${set}: ${e.message}`));
  pg.on("console", (m) => m.type() === "error" && !/fonts\.g|net::/.test(m.text()) && errors.push(`${set}: ${m.text()}`));
  await pg.goto(`${origin}/keep/parts/?set=${set}`, { waitUntil: "networkidle" });
  await pg.evaluate(() => document.fonts.ready);
  // A family is split by characters: it is there if any of its faces loaded. Only "both" draws every family.
  const fams = await pg.evaluate(() => [...document.fonts].map((f) => [f.family, f.status === "loaded"]));
  if (set === "both") for (const [f] of fams) if (!fams.some(([g, ok]) => g === f && ok)) missing.add(f);
  await pg.waitForTimeout(400);
  return pg;
}

for (const [set, width] of [["coc", 1440], ["apex", 1440], ["both", 1920]]) {
  const pg = await open(set, width);
  await pg.screenshot({ path: `${out}/${set}.png`, fullPage: true });
  const frames = await pg.$$(".k-device");
  for (const [i, f] of frames.entries()) await f.screenshot({ path: `${out}/${set}-${i + 1}.png` });
  await pg.context().close();
}

await browser.close();
server?.close();
if (missing.size) console.log(`fonts not loaded: ${[...missing].join(", ")}`);
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log(`shots in ${out}/`);
