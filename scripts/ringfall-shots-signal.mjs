/**
 * The signal station's screenshots for the shots gate (scripts/ringfall-shots.mjs runs them;
 * `node scripts/ringfall-shots-signal.mjs` runs them alone against the build). The other players
 * are the signal station's (信号所): its mark tells of the island's news until it is opened, and
 * its panel holds the league, the sorties on the player's holdings (攻められた記録) and the news; the
 * trophies and the day's guard are the camp's own line's, not the panel's. How each holding's defence is
 * laid out (守り) is the factory's second tab, by the pieces the factory makes.
 * No island server answers under a browser driver, so the profile is the save's.
 */
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

/** Where the game keeps its profile (src/ringfall/meta/storage.ts). */
const KEY = "ringfall.profile.v1";
const HELD = ["supply", "quarry", "relay", "station", "waterworks", "lodge"];
const SAVE = {
  v: 55, cash: 5000, raids: 12, extracted: 9, time: 9000, region: "reservoir", entry: "beach", seed: 77, day: 13, factory: 2,
  stash: [], entries: ["beach", "checkpoint", "jetty"], depots: HELD, seen: "f".repeat(4000),
  poiState: Object.fromEntries(HELD.map((id) => [id, { state: "own" }])),
  logSeq: 0, retaken: [],
};

const NEAR = [
  { code: "Z3P9TR", name: "となり", held: 7, total: 21, day: 15, slot: 0, last: { at: Date.now() - 3 * 3600_000, captured: 2, home: true } },
  { code: "K7M2QX", name: "みなと", held: 4, total: 21, day: 9, slot: 2 },
  { code: "H4N8WD", name: "砂丘の人", held: 11, total: 21, day: 22, slot: 3, last: { at: Date.now() - 26 * 3600_000, captured: 0, home: false } },
];

/** A page at the camp on `save`, the first camp's cards about the other players already read; `now` fixes the page's clock. */
async function camp(browser, port, save, errors, tag, now) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const pg = await ctx.newPage();
  if (now) await pg.clock.setFixedTime(now);
  pg.on("pageerror", (e) => errors.push(`${tag} pageerror: ${e.message}`));
  pg.on("console", (m) => m.type() === "error" && !/fonts\.g|ERR_TUNNEL|net::/.test(m.text()) && errors.push(`${tag} console: ${m.text()}`));
  await pg.addInitScript(([k, v]) => localStorage.getItem(k) || localStorage.setItem(k, v), [KEY, JSON.stringify(save)]);
  // The neighbours the server offered at the last sync, as the browser keeps them (island-net.ts): drawn out at sea on the camp's maps.
  await pg.addInitScript((v) => localStorage.setItem("ringfall.neighbours.v1", v), JSON.stringify({ neighbours: NEAR }));
  await pg.addInitScript(() => localStorage.setItem("ringfall.mpHowto.v1", "1"));
  await pg.goto(`http://localhost:${port}/ringfall/`, { waitUntil: "load" });
  await pg.waitForTimeout(300);
  await pg.click("#start");
  await pg.waitForFunction(() => getComputedStyle(document.getElementById("fade")).opacity === "0", null, { timeout: 8000 }).catch(() => errors.push(`${tag}: the fade never cleared`));
  await pg.evaluate(() => window.advanceTime(300));
  return { ctx, pg };
}

export async function signalShots({ browser, port, out, errors }) {
  const { ctx, pg } = await camp(browser, port, SAVE, errors, "signal");
  const open = async (station) => {
    if (!(await pg.evaluate((s) => window.ringfallCamp.open(s), station))) errors.push(`signal: ${station} did not open`);
    await pg.evaluate(() => window.advanceTime(400));
  };
  const close = async () => {
    await pg.keyboard.press("Escape");
    await pg.evaluate(() => window.advanceTime(200));
  };
  // The island's news: a holding taken and one that held.
  await pg.evaluate(() =>
    window.ringfallNews([
      { seq: 2, at: 0, t: "taken", node: "lodge", by: { code: "Z3P9TR", name: "となり" }, stars: 3 },
      { seq: 1, at: 0, t: "wiped", node: "quarry", by: { code: "K7M2QX", name: "みなと" } },
    ]),
  );
  // Its mark tells of the news until it is opened.
  const mark = await pg.evaluate(() => JSON.parse(window.render_game_to_text()).camp?.marks?.signal ?? "");
  if (!/知らせ 2/.test(mark)) errors.push(`signal: the signal station's mark reads "${mark}"`);
  // The station itself in the yard: its mast and green lamp, its name and mark over it.
  if (!(await pg.evaluate(() => window.ringfallCamp.walkTo("signal")))) errors.push("signal: could not stand at the signal station");
  await pg.evaluate(() => window.advanceTime(300));
  await pg.screenshot({ path: `${out}/156-camp-signal.png` });
  await open("signal");
  const items = await pg.evaluate(() => document.querySelectorAll(".island-news.signal-news li").length);
  if (items !== 2) errors.push(`signal: the news shows ${items} items, not 2`);
  // News that comes while the station is open shows at once.
  await pg.evaluate(() => window.ringfallNews([{ seq: 3, at: 0, t: "wiped", node: "relay", by: { code: "H4N8WD", name: "砂丘の人" } }]));
  const more = await pg.evaluate(() => document.querySelectorAll(".island-news.signal-news li").length);
  if (more !== 3) errors.push(`signal: news that came with the station open shows ${more} items, not 3`);
  // No other players' islands are listed, and no code is typed: those to attack are found from the departure and the cores.
  if (await pg.evaluate(() => !!document.querySelector("#hub-exped .exp-near, #exp-code"))) errors.push("signal: the station still lists other players' islands or a code to type");
  // The station is the other players' alone: the trophies stand on the camp's line, 守り in the factory.
  const left = await pg.evaluate(() => [...document.querySelectorAll("#hub-side .exp-trophy, #hub-side .exp-shield, #hub-defence")].map((e) => e.className || e.id));
  if (left.length) errors.push(`signal: the station still holds ${left.join(", ")}`);
  await pg.screenshot({ path: `${out}/150-signal-news.png` });
  // The league (docs/ringfall/leagues.md): the player 55th of 60 in 銀, their trophies already pointing to 金, 3rd in 銅 the period before.
  const end = Date.now() + (2 * 24 + 5) * 3600_000;
  const names = ["ツバキ", "みなと", "砂丘の人", "となり", "鉄の道", "北の灯", "Raven", "しずく"];
  const row = (rank) => ({ rank, name: names[rank % names.length] + rank, trophies: 1600 - rank * 3 });
  const board = {
    period: { n: 2970, start: end - 7 * 24 * 3600_000, end },
    league: 2,
    counts: [3, 41, 60, 18, 4, 1, 0],
    top: Array.from({ length: 50 }, (_, k) => row(k + 1)),
    around: [52, 53, 54, 55, 56, 57, 58].map((r) => ({ ...row(r), ...(r === 55 ? { me: true, name: "プレイヤー-0f8f" } : {}) })),
    mine: { league: 2, rank: 55, trophies: 1435, size: 60 },
    last: { league: 1, rank: 3, size: 38 },
  };
  if (!(await pg.evaluate((b) => window.ringfallLeague(b), board))) errors.push("signal: the league's board did not read");
  const rows = await pg.evaluate(() => document.querySelectorAll("#hub-league .lg-row").length);
  if (rows !== 57) errors.push(`signal: the league lists ${rows} rows, not the top 50 and the 7 round the player`);
  // A name half typed survives a board that comes in meanwhile (view/league.ts paint()): the field is the same element,
  // so an input method's conversion in progress goes on through the redraw, and the hub's own redraw leaves it too.
  await pg.evaluate(() => document.querySelector('#hub-league [data-act="lg-name"]')?.click());
  await pg.keyboard.type("あた");
  await pg.evaluate(() => {
    const el = document.getElementById("lg-name-in");
    el.dataset.mark = "first";
    window.__composing = [];
    el.addEventListener("compositionstart", () => window.__composing.push("start"));
    el.addEventListener("compositionend", (e) => window.__composing.push(`end:${e.data}`));
  });
  const cdp = await pg.context().newCDPSession(pg);
  await cdp.send("Input.imeSetComposition", { text: "らし", selectionStart: 2, selectionEnd: 2 });
  await pg.evaluate((b) => window.ringfallLeague(b), board);
  await pg.evaluate(() => window.ringfallHubRender?.());
  const mid = await pg.evaluate(() => {
    const el = document.getElementById("lg-name-in");
    return el ? { same: el.dataset.mark === "first", focused: document.activeElement === el, rows: document.querySelectorAll("#hub-league .lg-row").length } : null;
  });
  await cdp.send("Input.insertText", { text: "らし" });
  const kept = await pg.evaluate(() => {
    const el = document.getElementById("lg-name-in");
    return el ? { value: el.value, same: el.dataset.mark === "first", focused: document.activeElement === el, events: window.__composing } : null;
  });
  console.log(`signal: name through a conversion ${JSON.stringify({ mid, kept })}`);
  if (!mid || !mid.same || !mid.focused || mid.rows !== 57) errors.push(`signal: the board coming in mid-conversion replaced the name's field (${JSON.stringify(mid)})`);
  if (!kept || !kept.same || !kept.value.endsWith("あたらし") || kept.events.join() !== "start,end:らし") errors.push(`signal: the conversion did not finish in the same field (${JSON.stringify(kept)})`);
  // The Enter that confirms a conversion is not the Enter that keeps the name (view/league.ts key()): it ends the
  // conversion and the typing goes on; the next plain Enter keeps the name, once.
  await pg.evaluate(() => {
    window.__saves = 0;
    window.__enters = [];
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      if (k === "ringfall.player.v1") window.__saves++;
      return set.call(this, k, v);
    };
    document.getElementById("lg-name-in").addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.keyCode === 229) window.__enters.push({ composing: e.isComposing, code: e.keyCode });
    });
  });
  await cdp.send("Input.imeSetComposition", { text: "めい", selectionStart: 2, selectionEnd: 2 });
  await cdp.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
  await cdp.send("Input.insertText", { text: "めい" });
  await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
  // The two ways a browser marks a conversion's Enter, as events of their own (a real IME's Enter is not to be had here).
  await pg.evaluate(() => {
    const el = document.getElementById("lg-name-in");
    if (!el) return;
    el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", isComposing: true, bubbles: true, cancelable: true }));
    const webkit = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    Object.defineProperty(webkit, "keyCode", { get: () => 229 });
    el.dispatchEvent(webkit);
  });
  const during = await pg.evaluate(() => {
    const el = document.getElementById("lg-name-in");
    return { field: !!el, value: el?.value, saves: window.__saves, enters: window.__enters };
  });
  await pg.keyboard.press("Enter");
  await pg.keyboard.press("Enter");
  const after = await pg.evaluate(() => ({ field: !!document.getElementById("lg-name-in"), shown: document.querySelector("#hub-league .lg-name b")?.textContent, saves: window.__saves }));
  console.log(`signal: the name's Enter ${JSON.stringify({ during, after })}`);
  if (!during.field || during.saves !== 0 || !during.value?.endsWith("あたらしめい")) errors.push(`signal: an Enter confirming a conversion kept the name (${JSON.stringify(during)})`);
  if (after.field || after.shown !== "あたらしめい" || after.saves !== 1) errors.push(`signal: a plain Enter did not keep the name once (${JSON.stringify(after)})`);
  await pg.evaluate(() => document.getElementById("lg-name-in")?.blur());
  await pg.evaluate(() => document.getElementById("hub-league")?.scrollIntoView());
  await pg.screenshot({ path: `${out}/151-signal-league.png` });
  await close();
  // The factory's panel holds no section of the signal station's; it opens on its level, 守り a tab beside it.
  await open("factory");
  if (await pg.evaluate(() => !!document.querySelector("#hub-exped"))) errors.push("signal: the factory's panel holds the signal station's section");
  const tabs = await pg.evaluate(() => [...document.querySelectorAll("#hub-side .fac-tabs button")].map((b) => `${b.dataset.arg}${b.classList.contains("on") ? "*" : ""}`));
  if (tabs.join() !== "level*,defence") errors.push(`signal: the factory's tabs read ${JSON.stringify(tabs)}`);
  await pg.screenshot({ path: `${out}/155-factory-only.png` });
  await close();
  await ctx.close();
  await attackShots({ browser, port, out, errors });
  await awayShots({ browser, port, out, errors });
  await defenceShots({ browser, port, out, errors });
}

/** An hour on whose last 47 hours the AI player next door attacks the station first (salt 0 under a browser driver, slots 0, 2 and 3 the server's). */
const AWAY_AT = Date.UTC(2026, 11, 9, 10, 30);

/**
 * The AI players' attacks while away, played by the bot against the layout (meta/away-fight.ts): a
 * save last looked at 47 hours before the page's clock, the station's core fortified. The first camp
 * plays the attacks; each is in 攻められた記録 with its stars and its track, which 見る plays.
 */
export async function awayShots({ browser, port, out, errors }) {
  const save = {
    ...SAVE,
    v: 62,
    factory: 6,
    attackedAt: AWAY_AT - 47 * 3600_000,
    since: AWAY_AT - 20 * 86_400_000,
    layout: { station: ["turret", "turret", "heavy", "grunt", "grunt", "charger"] },
  };
  const { ctx, pg } = await camp(browser, port, save, errors, "away", AWAY_AT);
  // The attacks are fought off the page's thread (island-net.ts `awayAhead()`), the camp waiting under a sheet of them
  // coming in (view/away-watch.ts): its rows fill as they are fought, the holding's small map with the track so far.
  const watched = await pg
    .waitForFunction(() => {
      // One under way, or (on a slow machine, where the camp's fade outlasts the fights) one already fought.
      if (document.getElementById("away-watch").hidden) return false;
      const live = document.querySelector("#away-watch-list li.live");
      return live ? Number(getComputedStyle(live).getPropertyValue("--p")) > 0.3 : !!document.querySelector("#away-watch-list li.done");
    }, null, { timeout: 60000, polling: 50 })
    .then(() => true, () => false);
  if (!watched) errors.push("away: no sheet showed the attacks coming in");
  else await pg.screenshot({ path: `${out}/152-away-watch.png` });
  // Once all are fought the sheet stays with what came of each until OK is pressed; a row pressed plays its track.
  const over = await pg
    .waitForFunction(() => !document.getElementById("away-watch").hidden && !document.getElementById("away-watch-ok").hidden, null, { timeout: 60000, polling: 50 })
    .then(() => true, () => false);
  if (!over) errors.push("away: the sheet did not stay with OK once the attacks were fought");
  else {
    await pg.click("#away-watch-list li:first-child");
    await pg.waitForTimeout(150);
    await pg.screenshot({ path: `${out}/153-away-watch-done.png` });
    const firstShown = await pg.evaluate(() => !!document.querySelector("#away-watch-list li:first-child.sel"));
    if (!firstShown) errors.push("away: a row pressed did not show its attack");
    await pg.click("#away-watch-ok");
    if (await pg.evaluate(() => !document.getElementById("away-watch").hidden)) errors.push("away: OK did not close the sheet");
  }
  // The first camp's sheet tells of the attacks; it is closed before the station is opened.
  const sheet = await pg.waitForFunction(() => !document.getElementById("results").hidden, null, { timeout: 60000 }).then(() => true, () => false);
  if (!sheet) errors.push("away: the first camp showed no sheet of the attacks");
  else {
    await pg.screenshot({ path: `${out}/159-away-sheet.png` });
    await pg.click("#restart");
    await pg.evaluate(() => window.advanceTime(300));
  }
  const kept = await pg.evaluate((k) => (JSON.parse(localStorage.getItem(k) ?? "{}").attacks ?? []).map((a) => ({ node: a.node, stars: a.stars, taken: a.taken, track: a.replay?.path?.length ?? 0 })), KEY);
  console.log(`away: ${JSON.stringify(kept)}`);
  if (!kept.length || kept[0].node !== "station" || kept.some((a) => a.track < 4)) errors.push(`away: the attacks kept ${JSON.stringify(kept)}`);
  if (!(await pg.evaluate(() => window.ringfallCamp.open("signal")))) errors.push("away: the signal station did not open");
  await pg.evaluate(() => window.advanceTime(400));
  const rows = await pg.evaluate(() => [...document.querySelectorAll("#hub-attacks .attack-records li")].map((li) => ({ text: li.textContent, watch: !!li.querySelector(".watch") })));
  if (rows.length !== kept.length || !rows.every((r) => r.watch)) errors.push(`away: the records read ${JSON.stringify(rows)}`);
  if (!rows.length) {
    await ctx.close();
    return;
  }
  await pg.click("#hub-attacks li:last-child .watch");
  await pg.waitForTimeout(300);
  await pg.evaluate(() => document.querySelector("#hub-attacks li:last-child canvas.attack-map")?.scrollIntoView({ block: "center" }));
  await pg.waitForTimeout(200);
  await pg.screenshot({ path: `${out}/160-away-attack.png` });
  await ctx.close();
}

/**
 * 守り, the factory's tab (view/defence.ts, docs/ringfall/defence-layout.md): a save holding three of
 * the holdings that can be attacked, the waterworks laid out with a turret and a heavy; the holding is
 * picked by its chip, a place by its number, a piece put on it, and the layout is kept in the save.
 */
export async function defenceShots({ browser, port, out, errors }) {
  const save = { ...SAVE, v: 62, factory: 6, layout: { waterworks: ["turret", "heavy", null, null, null, null] } };
  const { ctx, pg } = await camp(browser, port, save, errors, "defence");
  if (!(await pg.evaluate(() => window.ringfallCamp.open("factory")))) errors.push("defence: the factory did not open");
  await pg.click('#hub-side .fac-tabs button[data-arg="defence"]');
  await pg.evaluate(() => window.advanceTime(400));
  const chips = await pg.evaluate(() => ({
    held: [...document.querySelectorAll("#hub-defence button.def-node")].map((b) => b.dataset.arg),
    shut: document.querySelectorAll("#hub-defence .def-node.shut").length,
  }));
  if (chips.held.join() !== "station,waterworks,lodge" || chips.shut !== 7) errors.push(`defence: the holdings' chips read ${JSON.stringify(chips)}`);
  await pg.click('#hub-defence button.def-node[data-arg="waterworks"]');
  const spots = await pg.evaluate(() => [...document.querySelectorAll("#hub-defence .def-spot")].map((b) => b.classList.contains("full")));
  if (spots.join() !== "true,true,false,false,false,false") errors.push(`defence: the waterworks' places read ${JSON.stringify(spots)}`);
  // The high place (3), then a drone on it: the next empty place is picked.
  await pg.click('#hub-defence .def-spot[data-arg="2"]');
  await pg.click('#hub-defence .def-piece[data-arg="drone"]');
  const after = await pg.evaluate((k) => ({
    saved: JSON.parse(localStorage.getItem(k) ?? "{}").layout?.waterworks,
    on: document.querySelector("#hub-defence .def-spot.on")?.dataset.arg,
    map: (() => {
      const c = document.querySelector("#hub-defence canvas.def-map");
      return c ? c.clientWidth : 0;
    })(),
  }), KEY);
  if (after.saved?.join() !== "turret,heavy,drone,,," || after.on !== "3" || after.map < 100) errors.push(`defence: after a drone on the high place ${JSON.stringify(after)}`);
  await pg.evaluate(() => document.getElementById("hub-defence")?.scrollIntoView());
  await pg.waitForTimeout(200);
  await pg.screenshot({ path: `${out}/158-factory-defence.png` });
  await ctx.close();
}

/**
 * 攻められた記録 on the signal station (view/attacks.ts): a save holding two sorties on the quarry,
 * one with its track; 見る plays it on the holding's small map (drawn whole under a browser driver).
 */
export async function attackShots({ browser, port, out, errors }) {
  const core = { x: -327, z: 132 };
  const path = [];
  // In from the south-west, round the core's west side, onto it, and back out.
  for (let i = 0; i <= 40; i++) {
    const f = i / 40;
    const a = f < 0.6 ? f / 0.6 : 1 - (f - 0.6) / 0.4;
    path.push(Math.round(core.x - 110 * (1 - a) + 14 * Math.sin(f * 9)), Math.round(core.z + 90 * (1 - a) - 10 * Math.cos(f * 7)));
  }
  const replay = {
    node: "quarry",
    every: 3,
    path,
    marks: [
      { t: 40, k: "fall", x: core.x - 40, z: core.z + 30 },
      { t: 55, k: "fall", x: core.x - 18, z: core.z + 12 },
      { t: 70, k: "core", x: core.x, z: core.z },
      { t: 95, k: "taken", x: core.x, z: core.z },
      { t: 120, k: "end", x: path.at(-2), z: path.at(-1) },
    ],
  };
  const now = Date.now();
  const save = {
    ...SAVE,
    poiState: Object.fromEntries(HELD.map((id) => [id, { state: id === "quarry" ? "foe" : "own" }])),
    attacks: [
      { seq: 4, at: now - 26 * 3600_000, by: { code: "K7M2QX", name: "みなと" }, node: "relay", taken: false, stars: 1, won: 6 },
      { seq: 9, at: now - 2 * 3600_000, by: { code: "Z3P9TR", name: "となり" }, node: "quarry", taken: true, stars: 3, won: 28, credits: 140, replay },
    ],
  };
  const { ctx, pg } = await camp(browser, port, save, errors, "attacks");
  if (!(await pg.evaluate(() => window.ringfallCamp.open("signal")))) errors.push("attacks: the signal station did not open");
  await pg.evaluate(() => window.advanceTime(400));
  const rows = await pg.evaluate(() => [...document.querySelectorAll("#hub-attacks .attack-records li")].map((li) => ({ text: li.textContent, watch: !!li.querySelector(".watch") })));
  if (rows.length !== 2 || !/となり/.test(rows[0]?.text ?? "") || !rows[0].watch || rows[1].watch || !/−28/.test(rows[0].text) || !/−140/.test(rows[0].text)) errors.push(`attacks: the signal station's records read ${JSON.stringify(rows)}`);
  if (!rows.length) errors.push(`attacks: panel ${await pg.evaluate(() => (document.getElementById("hub-attacks")?.outerHTML ?? "none").slice(0, 200))}; saved ${await pg.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? "{}").attacks?.length, KEY)}`);
  if (!rows.some((r) => r.watch)) {
    await ctx.close();
    return;
  }
  await pg.click("#hub-attacks .watch");
  await pg.waitForTimeout(300);
  const shown = await pg.evaluate(() => {
    const c = document.querySelector("#hub-attacks canvas.attack-map");
    c?.scrollIntoView({ block: "center" });
    return !!c && !c.hidden && c.clientWidth > 100;
  });
  if (!shown) errors.push("attacks: 見る did not show the record's map");
  await pg.waitForTimeout(200);
  await pg.screenshot({ path: `${out}/157-attack-record.png` });
  await ctx.close();
}

// Alone: serve the build and run the signal station's shots.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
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
  const out = "shots/ringfall";
  await mkdir(out, { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? "/opt/pw-browsers/chromium", args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const errors = [];
  await signalShots({ browser, port: server.address().port, out, errors });
  await browser.close();
  server.close();
  if (errors.length) {
    console.error(errors.join("\n"));
    process.exit(1);
  }
  console.log("signal shots ok");
}
