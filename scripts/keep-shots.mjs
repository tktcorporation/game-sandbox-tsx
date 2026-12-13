/**
 * KEEP in Chromium (docs/keep/design.md): the camp (the core hall walked, each station within
 * reach and opening its tab), the menu (layout and way in), the fort's places with
 * a layout's soldiers standing in them, a fight (a burst winding up, the sniper's laser, being
 * hit), the core held and taken, the result and what it paid, the barracks (a level started, its
 * bar, the level standing once its time has passed), the defence (a soldier put on a post, the
 * player's own defence attacked as a test), another player's defence found, attacked and its
 * result read by its owner (/api/keep/ answered by the Worker's own handler on an in-memory
 * SQLite), the map (M), and a phone's menu and touch controls as real touches. Run
 * against the build (`npm run build`):
 *
 *   node scripts/keep-shots.mjs
 *
 * Writes to shots/keep/. Fails on a page error.
 */
import { createServer } from "node:http";
import { readFile, mkdir, readdir } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import { tsImport } from "tsx/esm/api";
import { extname, join } from "node:path";
import { chromium } from "playwright-core";

const root = process.env.SHOTS_ROOT ?? ".cloudflare/output/v1/workers/default/assets";
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };
// The Worker's API, on an in-memory SQLite with migrations/ applied as the Worker applies them.
const { handleApi } = await tsImport("../worker/api.ts", import.meta.url);
const { SqliteD1 } = await tsImport("./sqlite-d1.ts", import.meta.url);
const { publicId } = await tsImport("../worker/keep.ts", import.meta.url);
const migrations = new URL("../migrations/", import.meta.url);
const MIGRATIONS = await Promise.all((await readdir(migrations)).filter((f) => f.endsWith(".sql")).sort().map(async (name) => ({ name, sql: await readFile(new URL(name, migrations), "utf8") })));
// No AI players: these shots are of people (scripts/keep-bot-shots.mjs shoots the bots).
const apiEnv = { DB: new SqliteD1(new DatabaseSync(":memory:")), MIGRATIONS, KEEP_BOTS: [] };
/** A request to the API as a player, from the script itself. */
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
// The page is built only from the parts (src/keep/ui), so what shows is read as the parts show it:
// a screen is its section by id (attack, scout, troops, defence), open while it is visible, and the
// hall is up while its 攻める button is.
const helpers = () => {
  const vis = (e) => !!e && e.checkVisibility();
  window.kt = {
    vis: (sel) => vis(document.querySelector(sel)),
    tab: () => ["attack", "scout", "troops", "defence"].find((t) => vis(document.getElementById(t))) ?? null,
    camp: () => vis(document.getElementById("cb-attack")),
    /** A shield's minutes shown as a stat under `sel`. */
    shield: (sel = "body") => [...document.querySelectorAll(`${sel} .k-stat`)].some((e) => vis(e) && /^\d+分$/.test(e.textContent.trim())),
  };
};
const desk = await browser.newContext({ viewport: { width: 1280, height: 720 } });
await desk.addInitScript(helpers);
const pg = await desk.newPage();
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

const step = (inp, ms) => pg.evaluate(([inp, ms]) => {
  const r = window.keep.step(inp, ms);
  return { hp: r.hp, ammo: r.ammo, capture: r.capture, end: r.end, alarm: r.alarm, fights: r.soldiers.filter((s) => s.mode === "fight").length, tele: r.soldiers.filter((s) => s.tele > 0).map((s) => s.kind) };
}, [inp, ms]);
const draw = () => pg.evaluate(() => window.keep.draw());
/** A troop card's button on 強化, by the kind's name. */
const troopButton = (page, name) => page.locator("#troops article").filter({ has: page.locator("h2", { hasText: new RegExp(`^${name}$`) }) }).locator("button");
/** A kind's slot in 配置's bar along the bottom, by the kind's name. */
const kindButton = (page, name) => page.locator("#defence .k-tray-item", { hasText: name });
/** The screen's ×: back to the hall. */
const home = async (page = pg) => page.click(`#${await page.evaluate(() => window.kt.tab())} .k-close`);

// Two other players' defences kept before the page opens, to be found from its attack tab.
const MINATO = "5a1e0c9d-2b7f-4c3a-9e11-0d6f8a7b4c21";
// MINATO as other players are shown them (the secret above is MINATO's own browser's).
const MINATO_ID = await publicId(MINATO);
const HARU = "7c3b9e2a-41d6-4f8e-a2b5-6e9d1c0f3a87";
await api(MINATO, "PUT", "defence", { name: "ミナト", soldiers: [
  { spot: "2:0:24", kind: "rifle", level: 3 }, { spot: "64:0:-30", kind: "heavy", level: 2 }, { spot: "8:0:-16", kind: "sniper", level: 2 },
  { spot: "0:0:-61", kind: "heavy", level: 2 }, { spot: "-20:6.8:27", kind: "drone", level: 1 }, { spot: "0:0:-41", kind: "charger", level: 2 },
] });
await api(HARU, "PUT", "defence", { name: "ハル", soldiers: [{ spot: "0:0:20", kind: "rifle", level: 1 }, { spot: "10:0:-36", kind: "rifle", level: 1 }, { spot: "-8:0:-16", kind: "turret", level: 1 }] });
await pg.goto(`http://localhost:${port}/keep/`, { waitUntil: "load" });

// The camp: the page opens in the core hall; each station within reach shows its prompt, and the
// use key opens the menu on its tab.
if (await pg.evaluate(() => window.kt.tab())) errors.push("camp: the page opened on the menu");
await pg.evaluate(() => (window.keep.camp(), window.keep.draw()));
await shot("40-camp");
const stations = [
  ["defence", "41-camp-plan", -7.4, -70, [-10, -70], -0.55],
  ["troops", "42-camp-barracks", 7.4, -70, [12.6, -70], -0.12],
  ["attack", "43-camp-gate", 7.2, -46.6, [10.5, -44], 0.05],
];
for (const [id, name, x, z, look, pitch] of stations) {
  await stand(x, 0, z, look, pitch);
  const near = await pg.evaluate(() => window.keep.near());
  if (near !== id) errors.push(`camp: at ${name} the station within reach is ${near}`);
  if (await pg.evaluate(() => !window.kt.vis("#use"))) errors.push(`camp: at ${name} no prompt shows`);
  await shot(name);
}
await pg.keyboard.press("KeyE");
await pg.evaluate(() => window.keep.draw());
const opened = await pg.evaluate(() => window.kt.tab());
if (opened !== "attack") errors.push(`camp: E at the gate opened ${opened}`);
await shot("44-camp-gate-opened");
await home();
if (await pg.evaluate(() => !window.kt.camp() || window.kt.tab())) errors.push("camp: × did not go back to the hall");
// The hall's bar, as Clash of Clans' home: 攻める bottom left (its Battle), 強化 bottom right (its
// Build), each opening its screen from anywhere in the hall, by a click or its key.
for (const [btn, key, tab] of [["#cb-attack", "Digit1", "attack"], ["#cb-build", "Digit2", "troops"]]) {
  for (const how of ["click", "key"]) {
    if (how === "click") await pg.click(btn);
    else await pg.keyboard.press(key);
    const t = await pg.evaluate(() => window.kt.tab());
    if (t !== tab) errors.push(`camp: ${how} on ${btn} opened ${t}`);
    await home();
  }
}
if (await pg.evaluate(() => !window.kt.vis("#cb-attack") || !window.kt.vis("#cb-build"))) errors.push("camp: the hall shows no 攻める or 強化");
// 強化's 配置を編集 (Clash's Edit Layout) opens 配置, and × goes back to the hall.
await pg.click("#cb-build");
await pg.click("#edit");
if (await pg.evaluate(() => window.kt.tab() !== "defence")) errors.push("camp: 配置を編集 did not open 配置");
await home();
await pg.waitForTimeout(800);
// The scouting screen on an opponent found, at the south way in and the west.
await pg.evaluate(() => (window.keep.menu(0), window.keep.tab("scout")));
await pg.waitForFunction(() => window.keep.versus().rival);
await draw();
await shot("01-menu");
await pg.evaluate(() => (window.keep.menu(1), window.keep.draw()));
await shot("01b-menu-west");

// The places, with the middle layout's soldiers standing at their posts.
await pg.evaluate(() => (window.keep.raid("middle", 0), window.keep.draw()));
if (await pg.evaluate(() => window.kt.vis("#use") || window.kt.vis("#lock"))) errors.push("raid: the camp's prompt still shows");
await shot("02-south-entry");
await stand(0, 0, 34, 0);
await shot("03-gate-inner-wall");
await stand(-46.5, 0, 8, [-20, -40]);
await shot("04-west-court");
await stand(4, 0, -14, [0, -32]);
await shot("05-keep-front");
await stand(0, 0, -34.6, 0);
await shot("06-lobby-turret");
await stand(9.5, 0, -49, [0, -70]);
await shot("07-hall-core");
await stand(0, 5, -59, 0, -0.55);
await shot("08-atrium");
await stand(0, 150, 105, 0, -0.85);
await shot("10-air");

// A fight: walk in from the south and stand in the open until a rifle winds up.
await pg.evaluate(() => window.keep.raid("light", 0, 3));
await stand(2, 0, 44, Math.PI * 2);
let f = await step({}, 400);
for (let i = 0; i < 40 && !f.tele.length; i++) f = await step({}, 100);
await draw();
await shot("20-fight-windup");
if (!f.fights) errors.push("fight: nothing fought a player standing in the open at the gate");
await step({}, 1500);
f = await step({}, 0);
await draw();
await shot("21-hurt");
console.log(`fight: ${f.fights} fighting, hp ${f.hp.toFixed(0)}`);
if (f.hp >= 100) errors.push("fight: the player stood 2 s in a rifle's sight unhurt");
// Shooting back: the ammo falls and the hit mark shows.
const before = f.ammo;
f = await step({ fire: true, aim: true }, 600);
await draw();
await shot("22-shoot-back");
if (f.ammo >= before) errors.push("fire: holding fire spent no rounds");

// The sniper's laser: through the gate, in the watchtower sniper's sight.
await pg.evaluate(() => window.keep.raid("middle", 0, 5));
await stand(0, 0, 36, [-20, 27], 0.1);
f = await step({}, 300);
for (let i = 0; i < 60 && !f.tele.includes("sniper"); i++) f = await step({}, 100);
await draw();
await shot("23-sniper-laser");
if (!f.tele.includes("sniper")) errors.push("sniper: no wind-up seen inside the gate");

// The core: no meter while a soldier stands by it (the hall's heavy brought over to it), taken once
// it is down.
await pg.evaluate(() => {
  window.keep.raid("light", 0, 7);
  const h = window.keep.state().soldiers.find((s) => s.kind === "heavy");
  h.x = h.post.x = 0;
  h.z = h.post.z = -66;
});
await stand(2.2, 0, -70, Math.PI, -0.05);
f = await step({}, 800);
await draw();
await shot("24-core-blocked");
if (f.capture > 0) errors.push("core: taken with a heavy standing by it");
await pg.evaluate(() => {
  for (const s of window.keep.state().soldiers) {
    s.hp = 0;
    s.mode = "down";
  }
});
await stand(2.2, 0, -70, Math.PI);
f = await step({}, 4000);
await draw();
await shot("25-core-taking");
if (f.capture <= 0.3) errors.push(`core: ${f.capture.toFixed(2)} taken after 4 s on it`);
f = await step({}, 7000);
if (!f.end?.won) errors.push("core: 11 s on it did not win");
await pg.evaluate(() => (window.keep.result(), window.keep.draw()));
await shot("26-result");

// The barracks: the 資材 the raid above paid, a level started and its bar, then the level standing
// once its time has passed by the clock (window.keep.skip moves the clock on).
const paid = await pg.evaluate(() => window.keep.profile().res);
console.log(`paid ${paid}`);
if (paid <= 0) errors.push("result: the raid paid no 資材");
await pg.evaluate(() => (window.keep.menu(), window.keep.tab("troops"), window.keep.draw()));
await shot("27-troops");
await troopButton(pg, "歩兵").click();
await pg.evaluate(() => (window.keep.skip(100_000), window.keep.draw()));
await shot("28-troops-training");
const training = await pg.evaluate(() => window.keep.profile());
if (training.up?.kind !== "rifle" || training.res >= paid) errors.push(`troops: Lv2 of the rifle did not start (${JSON.stringify(training.up)}, ${training.res})`);
if (!(await troopButton(pg, "重装").isDisabled())) errors.push("troops: another kind could be raised while one trains");
await pg.evaluate(() => (window.keep.skip(5 * 60_000), window.keep.draw()));
await shot("29-troops-risen");
const risen = await pg.evaluate(() => window.keep.profile());
if (risen.levels.rifle !== 2 || risen.up) errors.push(`troops: the rifle is Lv${risen.levels.rifle} 5 minutes on`);
// Enter presses only the button focused (P-9): on the barracks it starts no raid.
await troopButton(pg, "重装").focus();
await pg.keyboard.press("Enter");
if (await pg.evaluate(() => !window.kt.tab())) errors.push("troops: Enter on a barracks button started a raid");

// The defence: the light layout's posts filled at first, a heavy put on the first empty post, then
// the player's own defence as an attacker meets it, its rifles at the barracks' Lv2, paying nothing.
// (No attack on it from 配置, as Clash's Edit Layout has none: `keep.raid("own")` is the check's alone.)
await pg.evaluate(() => (window.keep.tab("defence"), window.keep.draw()));
await shot("30-defence");
const unplaced = await pg.evaluate(() => window.keep.profile());
// As Clash of Clans' layout editor: the slot dragged out of the bar onto an empty post.
{
  const slot = await kindButton(pg, "重装").boundingBox();
  const to = await pg.evaluate(() => [...Array(29).keys()].map((i) => window.keep.post(i)).find((p) => p && !p.kind));
  await pg.mouse.move(slot.x + slot.width / 2, slot.y + slot.height / 2);
  await pg.mouse.down();
  for (let k = 1; k <= 6; k++) await pg.mouse.move(slot.x + slot.width / 2 + ((to.x - slot.x - slot.width / 2) * k) / 6, slot.y + slot.height / 2 + ((to.y - slot.y - slot.height / 2) * k) / 6);
  await pg.mouse.up();
}
await pg.evaluate(() => window.keep.draw());
await shot("31-defence-placed");
const placed = await pg.evaluate(() => window.keep.profile());
const count = (d) => Object.keys(d).length;
if (count(placed.defence) !== count(unplaced.defence) + 1 || !Object.values(placed.defence).includes("heavy")) errors.push("defence: the heavy was not placed");
const own = await pg.evaluate(() => {
  window.keep.raid("own", 0);
  const r = window.keep.state();
  window.keep.step({}, 500);
  window.keep.result();
  return { n: r.soldiers.length, rifle: r.soldiers.find((s) => s.spec.name === "歩兵")?.level, res: window.keep.profile().res };
});
if (own.n !== count(placed.defence) || own.rifle !== 2) errors.push(`defence: the own raid stood ${own.n} soldiers, rifles at Lv${own.rifle}`);
if (own.res !== placed.res) errors.push(`defence: the own raid paid ${own.res - placed.res}`);
if (await pg.$("#defence .test")) errors.push("defence: 配置 still offers an attack on it");
await pg.evaluate(() => (window.keep.menu(), window.keep.tab("attack")));

await pg.evaluate(() => (window.keep.raid("middle", 1), window.keep.map(true), window.keep.draw()));
await shot("11-map");

// Walking: from the south way in, a few seconds forward moves the player.
const moved = await pg.evaluate(() => {
  window.keep.map(false);
  window.keep.raid("light", 0);
  const a = { ...window.keep.state().player };
  const b = window.keep.step({ mz: 1, sprint: true }, 3000).player;
  return Math.hypot(b.x - a.x, b.z - a.z);
});
if (moved < 15) errors.push(`walking 3 s moved ${moved.toFixed(1)} m`);
console.log(`walked ${moved.toFixed(1)} m in 3 s`);

// Back to the hall from a raid gone badly: none of the raid's HUD comes along.
const leftOver = await pg.evaluate(() => {
  window.keep.raid("middle", 0);
  window.keep.state().hp = 10;
  window.keep.stand(0, 0, 34, 0, 0);
  window.keep.step({ fire: true }, 1500);
  window.keep.draw();
  window.keep.camp(true);
  window.keep.draw();
  const raid = [...document.querySelectorAll(".k-edge, .k-hurt, .k-cross")].filter((e) => e.checkVisibility({ visibilityProperty: true, opacityProperty: true }));
  return { raid: raid.map((e) => e.className.baseVal ?? e.className), camp: window.kt.camp() };
});
if (leftOver.raid.length || !leftOver.camp) errors.push(`camp: the raid's HUD came back to the hall ${JSON.stringify(leftOver)}`);

// An upgrade that finishes while the player walks the hall stands its soldier at the new level there,
// with no panel opened and shut: a heavy's Lv2 started, due a moment later, then the hall drawn after it.
{
  await pg.evaluate(() => {
    window.keep.profile({ ...window.keep.profile(), res: 99999 });
    window.keep.menu();
    window.keep.tab("troops");
  });
  await troopButton(pg, "重装").click();
  const lv2 = () => [...document.querySelectorAll(".k-pin:not([hidden]) .k-stat")].filter((b) => b.textContent.trim() === "Lv2").length;
  const before = await pg.evaluate((n) => {
    const p = window.keep.profile();
    window.keep.profile({ ...p, up: { ...p.up, done: p.up.from + 1500 } });
    window.keep.camp(true);
    // by the barracks' row, where the levels show over the soldiers' heads
    window.keep.stand(7.4, 0, -70, Math.atan2(12.6 - 7.4, 0) , -0.12);
    window.keep.draw();
    return eval(n)();
  }, `(${lv2})`);
  await pg.waitForTimeout(2000);
  const after = await pg.evaluate((n) => (window.keep.draw(), eval(n)()), `(${lv2})`);
  if (after <= before) errors.push(`camp: an upgrade finished in the hall left its soldier's level as it was (Lv2 tags ${before} → ${after})`);
}

// Another player's defence, as Clash of Clans' multiplayer: 攻める's battle menu, 対戦's 相手を探す
// opens the scouting screen on one found by trophies, 次へ finds the other, やめる goes home, and
// the battle menu has no 練習. The one found attacked and its core taken, the
// result's trophies, then the owner's 攻める in a second window under their id, the attack in its
// record and a shield up.
{
  await pg.evaluate(() => (window.keep.camp(), window.keep.draw()));
  await pg.keyboard.press("Digit1");
  await pg.waitForFunction(() => window.kt.vis("#find")).catch(() => errors.push("rival: the battle menu shows no 対戦"));
  await pg.evaluate(() => window.keep.draw());
  await shot("49-battle");
  await pg.click("#find");
  await pg.waitForFunction(() => window.keep.versus().rival);
  const split = await pg.evaluate(() => ({ tab: window.kt.tab(), next: window.kt.vis("#next"), go: document.getElementById("go").disabled, card: window.kt.vis("#target article") }));
  if (split.tab !== "scout" || !split.next || split.go || !split.card) errors.push(`rival: 相手を探す showed ${JSON.stringify(split)}`);
  await pg.evaluate(() => window.keep.draw());
  await shot("50-rival");
  const first = await pg.evaluate(() => window.keep.versus().rival.id);
  await pg.click("#next");
  await pg.waitForFunction((f) => window.keep.versus().rival && window.keep.versus().rival.id !== f, first);
  const second = await pg.evaluate(() => window.keep.versus().rival.id);
  if (second === first) errors.push("rival: 次へ found the same player");
  if (await pg.evaluate(() => window.keep.versus().trophies) !== 0) errors.push("rival: a new player's trophies are not 0");
  // Attack MINATO: found again if the second was HARU (次へ focused and pressed with Enter, a pad's A).
  if (second !== MINATO_ID) {
    await pg.focus("#next");
    await pg.keyboard.press("Enter");
    await pg.waitForFunction((m) => window.keep.versus().rival?.id === m, MINATO_ID);
  }
  // The way in is picked on the plan by the arrows, with the plan focused (P-9).
  const was = await pg.evaluate(() => window.keep.state().entry);
  await pg.focus("#scout canvas");
  let moved = false;
  for (const k of ["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp"]) {
    await pg.keyboard.press(k);
    if ((moved = await pg.evaluate((w) => window.keep.state().entry !== w, was))) break;
    await pg.focus("#scout canvas");
  }
  if (!moved) errors.push("rival: the arrows on the focused plan chose no other way in");
  await pg.evaluate(() => window.keep.draw());
  await shot("51-rival-chosen");
  // やめる: home; the battle menu again, 対戦 and the record alone.
  await pg.click("#stop");
  if (await pg.evaluate(() => window.kt.tab())) errors.push("rival: やめる did not go back to the hall");
  await pg.keyboard.press("Digit1");
  // 対戦 and the record alone: no 練習 (the record shows once the player has been attacked).
  const tiles = await pg.evaluate(() => ({ find: window.kt.vis("#find"), practice: document.getElementById("attack").textContent.includes("練習") }));
  if (!tiles.find || tiles.practice) errors.push(`rival: the battle menu holds ${JSON.stringify(tiles)}`);
  await pg.click("#find");
  if (await pg.evaluate((m) => window.keep.versus().rival?.id !== m, MINATO_ID)) errors.push("rival: back on 対戦 the opponent found was lost");
  const won = await pg.evaluate((m) => {
    window.keep.raid("rival:" + m, 0);
    const r = window.keep.state();
    const n = r.soldiers.length;
    for (const s of r.soldiers) {
      s.hp = 0;
      s.mode = "down";
    }
    window.keep.stand(2.2, 0, -70, Math.PI, 0);
    window.keep.step({}, 12000);
    window.keep.result();
    window.keep.draw();
    return { n, end: r.end };
  }, MINATO_ID);
  if (won.n !== 6 || !won.end?.won) errors.push(`rival: the attack stood ${won.n} soldiers and ended ${JSON.stringify(won.end)}`);
  await pg.waitForFunction(() => window.keep.versus().trophies === 30).catch(() => errors.push("rival: the attacker's trophies did not reach 30"));
  if (await pg.evaluate(() => [...document.querySelectorAll("#result button")].filter((b) => b.checkVisibility()).length !== 1)) errors.push("rival: the result offers more than 広間へ戻る");
  await shot("52-rival-result");

  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await ctx.addInitScript(helpers);
  await ctx.addInitScript((id) => localStorage.setItem("keep.me", JSON.stringify({ id, name: "ミナト" })), MINATO);
  const owner = await ctx.newPage();
  owner.on("pageerror", (e) => errors.push(`owner pageerror: ${e.message}`));
  owner.on("console", (m) => m.type() === "error" && !/fonts\.g|net::/.test(m.text()) && errors.push(`owner console: ${m.text()}`));
  await owner.goto(`http://localhost:${port}/keep/`, { waitUntil: "load" });
  // Back in their hall, the owner is met by what happened while they were away (as Clash of Clans'
  // defence log on return): a sheet over the camp, the cores taken and held and the trophies.
  await owner.waitForFunction(() => window.kt.vis("#news-ok")).catch(() => errors.push("rival: no 留守の間に sheet met the owner"));
  await owner.waitForTimeout(300);
  await owner.evaluate(() => window.keep.draw());
  await owner.screenshot({ path: `${out}/54-news.png` });
  console.log("shot 54-news");
  // The sheet's first figure is the cores taken (then held, then the trophies).
  const news = await owner.evaluate(() => ({ rows: document.querySelectorAll("#news li").length, taken: document.querySelector("#news .k-stat b")?.textContent }));
  if (news.rows !== 1 || news.taken !== "1") errors.push(`rival: the owner's sheet read ${JSON.stringify(news)}`);
  await owner.click("#news-ok");
  await owner.waitForTimeout(300);
  await owner.evaluate(() => window.keep.draw());
  if (await owner.evaluate(() => !window.kt.camp() || !window.kt.shield())) errors.push("rival: the owner's hall shows no 攻める or no shield");
  await owner.screenshot({ path: `${out}/55-camp-shield.png` });
  console.log("shot 55-camp-shield");
  // The bar's 守り, by its key, opens the defence tab with the log.
  await owner.keyboard.press("Digit1");
  await owner.waitForTimeout(300);
  await owner.evaluate(() => window.keep.draw());
  if (await owner.evaluate(() => window.kt.tab() !== "attack")) errors.push("rival: 1 in the hall did not open 攻める");
  await owner.screenshot({ path: `${out}/53-attacked.png` });
  console.log("shot 53-attacked");
  const seen = await owner.evaluate(() => ({ ...window.keep.versus(), shield: window.kt.shield("#attack") }));
  if (seen.trophies !== 0 || !seen.attacked[0]?.won || !seen.shield) errors.push(`rival: the owner read ${JSON.stringify(seen)}`);
  await ctx.close();
}

// A phone in landscape: the menu fits, a tap on 攻める shows Ringfall's touch controls, the left
// thumb walks, the right one turns and the fire button shoots, as real touches.
{
  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await ctx.addInitScript(helpers);
  const ph = await ctx.newPage();
  // A phone's screen drawn in software at twice the pixels can take longer than the default 30 s to shoot.
  ph.setDefaultTimeout(90_000);
  ph.on("pageerror", (e) => errors.push(`phone pageerror: ${e.message}`));
  await ph.goto(`http://localhost:${port}/keep/`, { waitUntil: "load" });
  await ph.waitForTimeout(800);
  // The camp on a phone: walking with the stick, a 使う button in place of the fire button.
  // (no window.keep.camp() here: it stops the clock, which the raid's touches below need running)
  // A phone opens with the touch controls already up: nothing but the stick reaches a station.
  if (await ph.evaluate(() => !window.kt.vis(".k-touch"))) errors.push("phone: the camp opened with no touch controls");
  await ph.evaluate(() => (window.keep.stand(-7.4, 0, -70, -Math.PI / 2, -0.5), window.keep.draw()));
  await ph.screenshot({ path: `${out}/14-phone-camp.png` });
  console.log("shot 14-phone-camp");
  if (await ph.evaluate(() => !window.kt.vis("#t-use"))) errors.push("phone: the camp shows no 使う button");
  await ph.tap("#t-use");
  if (await ph.evaluate(() => window.kt.tab() !== "defence")) errors.push("phone: 使う at the plan table did not open the defence tab");
  // The camp's own buttons stand over the touch controls: a tap on 攻める opens the battle menu, not the look.
  await home(ph);
  await ph.locator("#cb-attack").tap({ timeout: 5000 }).catch(() => errors.push("phone: 攻める in the camp lies under the touch controls"));
  if (await ph.evaluate(() => window.kt.tab() !== "attack")) errors.push("phone: a tap on 攻める in the camp did not open the battle menu");
  await ph.waitForFunction(() => window.kt.vis("#find")).catch(() => errors.push("phone: the battle menu shows no 対戦"));
  await ph.evaluate(() => window.keep.draw());
  await ph.screenshot({ path: `${out}/12-phone-menu.png` });
  console.log("shot 12-phone-menu");
  await ph.evaluate(() => (window.keep.profile({ v: 1, res: 1600, levels: { rifle: 3, heavy: 2, charger: 1, drone: 1, sniper: 1, turret: 1 }, up: { kind: "rifle", to: 4, from: Date.now() - 30 * 60_000, done: Date.now() + 90 * 60_000 } }), window.keep.tab("troops"), window.keep.draw()));
  await ph.screenshot({ path: `${out}/12b-phone-troops.png` });
  console.log("shot 12b-phone-troops");
  await ph.evaluate(() => (window.keep.tab("defence"), window.keep.draw()));
  await ph.screenshot({ path: `${out}/12c-phone-defence.png` });
  console.log("shot 12c-phone-defence");
  await ph.evaluate(() => window.keep.tab("attack"));
  await ph.tap("#find");
  await ph.waitForFunction(() => window.keep.versus().rival);
  await ph.evaluate(() => window.keep.draw());
  await ph.screenshot({ path: `${out}/12d-phone-scout.png` });
  console.log("shot 12d-phone-scout");
  await ph.tap("#go");
  await ph.waitForTimeout(300);
  if (await ph.evaluate(() => !window.kt.vis(".k-touch"))) errors.push("phone: 攻める showed no touch controls");
  const a = await ph.evaluate(() => ({ ...window.keep.state().player, ammo: window.keep.state().ammo }));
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
  await touch("touchEnd", []);
  // The fire button: held, it shoots.
  const fire = await ph.evaluate(() => {
    const r = document.getElementById("t-fire").getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  });
  await touch("touchStart", [{ ...fire, id: 3 }]);
  await ph.waitForTimeout(700);
  await ph.screenshot({ path: `${out}/13-phone-raid.png` });
  console.log("shot 13-phone-raid");
  await touch("touchEnd", []);
  const b = await ph.evaluate(() => ({ ...window.keep.state().player, ammo: window.keep.state().ammo, reloading: window.keep.state().reloading }));
  const walked = Math.hypot(b.x - a.x, b.z - a.z);
  console.log(`phone: walked ${walked.toFixed(1)} m, turned ${(b.yaw - a.yaw).toFixed(2)} rad, ammo ${a.ammo} -> ${b.ammo}`);
  if (walked < 5) errors.push(`phone: the stick moved the player ${walked.toFixed(1)} m`);
  if (Math.abs(b.yaw - a.yaw) < 0.1) errors.push("phone: the right half did not turn the view");
  if (b.ammo >= a.ammo && b.reloading <= 0) errors.push("phone: the fire button shot nothing");
  // A thumb held on the stick and the fire button as the page loses focus (a call, the app
  // switcher): both let go, and nothing walks or fires on while the fingers stay down.
  const pos = () => ph.evaluate(() => ({ ...window.keep.state().player, ammo: window.keep.state().ammo }));
  await touch("touchStart", [{ x: 150, y: 260, id: 4 }, { ...fire, id: 5 }]);
  for (let i = 1; i <= 10; i++) {
    await touch("touchMove", [{ x: 150, y: 260 - i * 6, id: 4 }, { ...fire, id: 5 }]);
    await ph.waitForTimeout(20);
  }
  await ph.evaluate(() => dispatchEvent(new Event("blur")));
  const c = await pos();
  await ph.waitForTimeout(700);
  const d = await pos();
  await touch("touchEnd", []);
  const drift = Math.hypot(d.x - c.x, d.z - c.z);
  console.log(`phone: after the page lost focus with the fingers down, walked ${drift.toFixed(2)} m, ammo ${c.ammo} -> ${d.ammo}`);
  if (drift > 0.3) errors.push(`phone: the stick stayed held after the page lost focus (walked ${drift.toFixed(2)} m)`);
  if (d.ammo < c.ammo) errors.push("phone: the fire button stayed held after the page lost focus");
  // A long press on the controls selects no text and opens no callout.
  const guards = await ph.evaluate(() => {
    const s = getComputedStyle(document.getElementById("t-fire"));
    return { select: s.userSelect || s.webkitUserSelect, callout: getComputedStyle(document.body).webkitTouchCallout };
  });
  if (guards.select !== "none") errors.push(`phone: the touch buttons' text can be selected (user-select ${guards.select})`);
  if (guards.callout && guards.callout !== "none") errors.push(`phone: a long press opens the callout (${guards.callout})`);
  // A sheet longer than the window (留守の間に with many attacks) keeps its last action on the screen:
  // the pause sheet is lengthened here with copies of its 広間へ戻る, then its 続ける must still be tapped.
  await ph.tap("#t-pause");
  await ph.waitForFunction(() => window.kt.vis("#resume")).catch(() => errors.push("phone: 止める showed no sheet"));
  const reach = await ph.evaluate(() => {
    const body = document.querySelector(".k-sheet:has(#resume) > .k-stack");
    for (let i = 0; i < 30; i++) {
      const line = document.getElementById("quit").cloneNode(true);
      line.removeAttribute("id");
      body.prepend(line);
    }
    const r = document.getElementById("resume").getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return { bottom: Math.round(r.bottom), height: innerHeight, hit: !!hit?.closest("#resume"), sheet: Math.round(body.parentElement.getBoundingClientRect().height) };
  });
  console.log(`phone: a long sheet's last action at ${reach.bottom} of ${reach.height} px, tappable ${reach.hit}`);
  if (reach.bottom > reach.height || !reach.hit) errors.push(`phone: a long sheet pushed its last action off the screen (${JSON.stringify(reach)})`);
  await ctx.close();
}

// A drag of the mouse over the menu's text selects none of it (a selection, or the drag of it,
// takes the mouse from the game and can swallow the button's release).
{
  await pg.evaluate(() => (window.keep.menu(), window.keep.tab("attack")));
  await pg.waitForTimeout(150);
  const r = await pg.evaluate(() => {
    const h = [...document.querySelectorAll("#attack h2")].find((e) => e.textContent === "対戦");
    const k = h.closest(".k-plate").getBoundingClientRect();
    return { x0: k.left + 2, x1: k.right - 2, y: h.getBoundingClientRect().top + h.getBoundingClientRect().height / 2 };
  });
  await pg.mouse.move(r.x0, r.y);
  await pg.mouse.down();
  await pg.mouse.move(r.x1, r.y, { steps: 8 });
  await pg.mouse.up();
  await pg.mouse.dblclick(r.x0 + 40, r.y);
  const picked = await pg.evaluate(() => getSelection().toString());
  if (picked) errors.push(`menu: a drag over its text selected "${picked}"`);
}

// With no server (the API refused), 対戦 still finds an opponent: one of the AI players, found by the
// browser, marked AI, with no trophies at stake; its result moves none.
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await ctx.addInitScript(helpers);
  const off = await ctx.newPage();
  off.on("pageerror", (e) => errors.push(`offline pageerror: ${e.message}`));
  await off.route("**/api/**", (r) => r.abort());
  await off.goto(`http://localhost:${port}/keep/`, { waitUntil: "load" });
  await off.waitForFunction(() => !window.keep.versus().on);
  await off.keyboard.press("Digit1");
  // 対戦 alone, with no trophies at stake and no record.
  const menu = await off.evaluate(() => { const t = document.getElementById("attack").textContent; return { find: window.kt.vis("#find"), stakes: t.includes("核を取る"), log: t.includes("攻められた記録") }; });
  if (!menu.find || menu.stakes || menu.log) errors.push(`offline: the battle menu showed ${JSON.stringify(menu)}`);
  await off.click("#find");
  await off.waitForFunction(() => window.keep.versus().rival);
  const card = await off.evaluate(() => ({ ai: window.kt.vis("#target .k-badge"), stakes: document.getElementById("target").textContent.includes("核を取る"), go: document.getElementById("go").disabled }));
  if (!card.ai || card.stakes || card.go) errors.push(`offline: the opponent's card ${JSON.stringify(card)}`);
  await off.evaluate(() => window.keep.draw());
  await off.screenshot({ path: `${out}/57-offline-rival.png` });
  console.log("shot", "57-offline-rival");
  const first = await off.evaluate(() => window.keep.versus().rival.id);
  await off.click("#next");
  await off.waitForFunction((f) => window.keep.versus().rival && window.keep.versus().rival.id !== f, first);
  const cups = await off.evaluate(() => {
    const was = window.keep.versus().trophies;
    window.keep.raid("rival:" + window.keep.versus().rival.id, 0);
    window.keep.result();
    return window.keep.versus().trophies !== was;
  });
  if (cups) errors.push("offline: the result moved trophies");
  await ctx.close();
}

await browser.close();
server.close();
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
