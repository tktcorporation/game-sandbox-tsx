/**
 * The valuables as three counts (部品・回路・コア), in the build played in Chromium, at a desktop
 * and a phone on its side: the counts beside the credits on every station's panel, the stash's
 * list holding gear only, the trader's stall selling the counts one at a press (one a level
 * still wants only on a second press) and selling a valuable into a full stash, and an old save's
 * valuables counted as the kinds they became.
 *
 *   npm run build && CHROMIUM_PATH=... node scripts/ringfall-shots-resources.mjs
 *
 * Screenshots go to shots/ringfall/res-*.png (m-res-* for the phone); ends with "resource shots ok".
 */
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const KEY = "ringfall.profile.v1";
const many = (item, n) => Array.from({ length: n }, () => ({ ...item }));
/**
 * A save from before the three kinds: its stash full to the cap with heals and a gun, and on top
 * of them valuables of the old kinds (3 parts-to-be, 4 circuits-to-be, 2 cores-to-be).
 */
const BASE = {
  v: 59, cash: 5000, raids: 14, extracted: 11, time: 9000, region: "reservoir", seed: 777, since: 0, depots: ["supply"], seen: "",
  hideout: { infirmary: 1, storage: 0, pouch: 0 },
  factory: 0,
  poiState: { supply: { state: "own" } },
  stash: [
    { t: "weapon", kind: "pike", rarity: 1 },
    ...many({ t: "heal", kind: "cell" }, 39),
    { t: "valuable", kind: "fuse" }, { t: "valuable", kind: "wire" }, { t: "valuable", kind: "parts" },
    { t: "valuable", kind: "board" }, { t: "valuable", kind: "drive" }, { t: "valuable", kind: "drive" }, { t: "valuable", kind: "gyro" },
    { t: "valuable", kind: "core" }, { t: "valuable", kind: "reactor" },
  ],
};

export async function resourceShots({ browser, port, out, errors }) {
  const read = async (pg) => JSON.parse(await pg.evaluate(() => window.render_game_to_text()));
  const counts = (pg) => pg.evaluate(() => [...document.querySelectorAll("#hub-res span")].map((s) => s.textContent).join(" "));
  const open = async (ctx, phone) => {
    const pg = await ctx.newPage();
    pg.on("pageerror", (e) => errors.push(`resources pageerror: ${e.message}`));
    pg.on("console", (m) => m.type() === "error" && !/fonts\.g|ERR_TUNNEL|net::/.test(m.text()) && errors.push(`resources console: ${m.text()}`));
    await pg.addInitScript(([k, v]) => localStorage.getItem(k) ?? localStorage.setItem(k, v), [KEY, JSON.stringify(BASE)]);
    await pg.addInitScript(() => localStorage.setItem("ringfall.mpHowto.v1", "1"));
    await pg.goto(`http://localhost:${port}/ringfall/`, { waitUntil: "load" });
    await pg.waitForTimeout(300);
    if (phone) await pg.evaluate(() => Object.defineProperty(screen, "orientation", { value: undefined, configurable: true }));
    await (phone ? pg.tap("#start") : pg.click("#start"));
    await pg.waitForFunction(() => getComputedStyle(document.getElementById("fade")).opacity === "0", null, { timeout: 8000 }).catch(() => errors.push("resources: the fade never cleared"));
    await pg.waitForTimeout(100);
    return pg;
  };
  const station = async (pg, id, cdp) => {
    if (!(await pg.evaluate((i) => window.ringfallCamp.walkTo(i), id))) errors.push(`resources: could not stand at ${id}`);
    await pg.evaluate(() => window.advanceTime(100));
    if (cdp) {
      const bb = await pg.locator("#t-use").boundingBox();
      if (bb) {
        await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: bb.x + bb.width / 2, y: bb.y + bb.height / 2, id: 51 }] });
        await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      } else errors.push(`resources: no use button at ${id}`);
    } else await pg.keyboard.press("KeyE");
    await pg.evaluate(() => window.advanceTime(50));
    await pg.waitForTimeout(150);
    if ((await read(pg)).camp?.panel !== id) errors.push(`resources: the use key at ${id} opened no panel`);
  };

  for (const phone of [false, true]) {
    const ctx = phone ? await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }) : await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const pg = await open(ctx, phone);
    const cdp = phone ? await ctx.newCDPSession(pg) : undefined;
    const shot = (name) => pg.screenshot({ path: `${out}/${phone ? "m-" : ""}res-${name}.png` });
    const where = phone ? "phone" : "1280x720";
    const tap = (sel) => (phone ? pg.tap(sel) : pg.click(sel));
    const close = () => tap("#hub-close");

    // The shelves: the old save's valuables are counts beside the credits, and the stash lists gear only.
    await station(pg, "stash", cdp);
    const first = await counts(pg);
    if (first !== "部品3 回路4 コア2") errors.push(`resources ${where}: an old save's valuables count as "${first}", not 部品3 回路4 コア2`);
    const listed = await pg.evaluate(() => [...document.querySelectorAll("#hub-stash .item-section")].map((h) => h.textContent).join(","));
    if (/回収品/.test(listed)) errors.push(`resources ${where}: the shelves' stash lists valuables (${listed})`);
    const cap = await pg.evaluate(() => document.getElementById("hub-stash-count").textContent);
    if (!/40\s*\/\s*40/.test(cap)) errors.push(`resources ${where}: the stash's count reads "${cap}", not 40 / 40: the valuables take room`);
    const head = await pg.evaluate(() => {
      const r = document.getElementById("hub-res").getBoundingClientRect();
      const c = document.getElementById("hub-close").getBoundingClientRect();
      const t = document.getElementById("hub-title").getBoundingClientRect();
      return { in: r.left >= 0 && r.right <= innerWidth, clear: r.right <= c.left + 1 && r.left >= t.right - 1, w: Math.round(r.width) };
    });
    if (!head.in || !head.clear || !head.w) errors.push(`resources ${where}: the counts do not fit the panel's head (${JSON.stringify(head)})`);
    await shot("1-shelves");
    await close();

    // The trader's stall: the counts are listed after the gear and sold one at a press.
    await station(pg, "shop", cdp);
    if (phone) await pg.tap("#hub-tab-stash").catch(() => {});
    // Each row under 売る carries its price.
    const rows = await pg.evaluate(() => [...document.querySelectorAll('#hub-stash [data-act="sell-res"]')].map((b) => `${b.dataset.arg}:${b.querySelector(":scope > b")?.textContent ?? ""}`));
    if (rows.length !== 3 || !rows.every((r) => /:\d[\d,]*$/.test(r))) errors.push(`resources ${where}: the stall lists ${JSON.stringify(rows)} to sell`);
    await pg.locator('#hub-stash [data-act="sell-res"][data-arg="core"]').scrollIntoViewIfNeeded();
    await shot("2-stall");
    const cash0 = (await read(pg)).profile.cash;
    // A core is wanted by the levels still to build: the first press asks again, the second sells.
    await tap('#hub-stash [data-act="sell-res"][data-arg="core"]');
    if ((await counts(pg)) !== first || (await read(pg)).profile.cash !== cash0) errors.push(`resources ${where}: a wanted core was sold on the first press`);
    if (!(await pg.locator('#hub-stash [data-act="sell-res"][data-arg="core"] small.warn').count())) errors.push(`resources ${where}: the first press on a wanted core shows no warning`);
    await shot("3-stall-confirm");
    await tap('#hub-stash [data-act="sell-res"][data-arg="core"]');
    const cash1 = (await read(pg)).profile.cash;
    if ((await counts(pg)) !== "部品3 回路4 コア1" || cash1 !== cash0 + 1200) errors.push(`resources ${where}: selling a core left "${await counts(pg)}" and paid ${cash1 - cash0}`);
    // A valuable is bought into a full stash; gear is not.
    if (phone) await pg.tap("#hub-tab-side").catch(() => {});
    const goods = await pg.evaluate(() => [...document.querySelectorAll('#hub-side [data-act="buy"]')].map((b) => ({ n: b.dataset.arg, off: b.disabled, text: b.textContent.replace(/\s+/g, " ").trim() })));
    const part = goods.find((g) => /^部品/.test(g.text));
    const gun = goods.find((g) => /PIKE|TALON|HORNET|MAUL|LANCE/.test(g.text));
    if (!part || part.off) errors.push(`resources ${where}: with the stash full the stall does not sell parts (${JSON.stringify(part)})`);
    if (!gun?.off) errors.push(`resources ${where}: with the stash full the stall still sells a gun (${JSON.stringify(gun)})`);
    if (part && !part.off) {
      await pg.locator(`#hub-side [data-act="buy"][data-arg="${part.n}"]`).scrollIntoViewIfNeeded();
      await tap(`#hub-side [data-act="buy"][data-arg="${part.n}"]`);
      const cash2 = (await read(pg)).profile.cash;
      if ((await counts(pg)) !== "部品4 回路4 コア1" || cash2 !== cash1 - 150) errors.push(`resources ${where}: buying a part left "${await counts(pg)}" for ${cash1 - cash2}`);
    }
    await shot("4-stall-bought");
    await close();

    // The workshop: a level's chips read the counts.
    await station(pg, "workshop", cdp);
    if ((await counts(pg)) !== "部品4 回路4 コア1") errors.push(`resources ${where}: the workshop's head reads "${await counts(pg)}"`);
    await shot("5-workshop");
    await close();
    await ctx.close();
  }
}

// Alone: serve the build and run the shots.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = process.env.SHOTS_ROOT ?? ".cloudflare/output/v0/workers/default/assets";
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
  const out = "shots/ringfall";
  await mkdir(out, { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? "/opt/pw-browsers/chromium", args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const errors = [];
  await resourceShots({ browser, port: server.address().port, out, errors });
  await browser.close();
  server.close();
  if (errors.length) {
    console.error(errors.join("\n"));
    process.exit(1);
  }
  console.log("resource shots ok");
}
