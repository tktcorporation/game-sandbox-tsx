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

  // The defence is Clash of Clans' layout editor (P-7): a slot dragged from the bar onto a post puts
  // it there, a soldier dragged to another post moves, 消去モード takes one off.
  const posts = () => pg.evaluate(() => [...Array(29).keys()].map((i) => window.keep.post(i)));
  const placed = () => pg.evaluate(() => window.keep.profile().defence);
  const count = (d) => Object.keys(d).length;
  /** A press, a move in steps and a let-go, as a mouse or a finger does it. */
  const dragTo = async (from, to, before) => {
    await pg.mouse.move(from.x, from.y);
    await pg.mouse.down();
    for (let k = 1; k <= 6; k++) await pg.mouse.move(from.x + ((to.x - from.x) * k) / 6, from.y + ((to.y - from.y) * k) / 6);
    if (before) await before();
    await pg.mouse.up();
  };
  const centre = async (sel) => {
    const b = await pg.locator(sel).boundingBox();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  };
  const defenceEdit = async () => {
    if (!(await visible("#slot-0"))) return void errors.push(`${set}: defence: no slots along the bottom`);
    // The slots stand inside the screen.
    // Inside the bar's own box too: a slot the bar cuts off cannot be reached on a phone without a pan.
    const out = await pg.evaluate(() => [...document.querySelectorAll("[id^=slot-]")].filter((b) => {
      const r = b.getBoundingClientRect();
      const p = b.closest(".k-editor-slots").getBoundingClientRect();
      return r.right > Math.min(innerWidth, p.right) + 1 || r.bottom > innerHeight + 1 || r.left < Math.max(0, p.left) - 1;
    }).map((b) => b.id));
    if (out.length) errors.push(`${set}: defence: slots off the screen (${out.join(", ")})`);
    // 突撃 (slot 2) dragged onto the first empty post: the posts light up while it is carried.
    let ps = await posts();
    const empty = ps.findIndex((p) => p && !p.kind);
    const n0 = count(await placed());
    await dragTo(await centre("#slot-2"), ps[empty], () => shot("defence-drag"));
    let d = await placed();
    if (count(d) !== n0 + 1 || !Object.values(d).includes("charger")) errors.push(`${set}: defence: a slot dragged onto an empty post was not put there`);
    await shot("defence-put");
    // A soldier dragged to an empty post moves there.
    ps = await posts();
    const from = ps.findIndex((p) => p && p.kind === "charger");
    const to = ps.findIndex((p, i) => p && !p.kind && i !== from && Math.hypot(p.x - ps[from].x, p.y - ps[from].y) > 40);
    await dragTo(ps[from], ps[to]);
    ps = await posts();
    if (ps[from].kind || ps[to].kind !== "charger") errors.push(`${set}: defence: a soldier dragged to another post did not move`);
    // 消去モード: a press on the soldier takes it off.
    await pg.click("#erase");
    await shot("defence-erase");
    await pg.mouse.click(ps[to].x, ps[to].y);
    ps = await posts();
    if (ps[to].kind) errors.push(`${set}: defence: 消去モード did not take the soldier off`);
    await pg.click("#erase");
    // A slot pressed without a drag is held, and a press on a post puts it there.
    await pg.click("#slot-0");
    if ((await pg.getAttribute("#slot-0", "aria-pressed")) !== "true") errors.push(`${set}: defence: a slot pressed was not held`);
    await pg.mouse.click(ps[to].x, ps[to].y);
    ps = await posts();
    if (ps[to].kind !== "rifle") errors.push(`${set}: defence: a held slot was not put on the post pressed`);
    // Enter on a focused slot holds it, as a press does (a keyboard has no pointer).
    if (!(await pg.$eval("#slot-1", (b) => b.disabled))) {
      await pg.focus("#slot-1");
      await pg.keyboard.press("Enter");
      if ((await pg.getAttribute("#slot-1", "aria-pressed")) !== "true") errors.push(`${set}: defence: Enter on a slot did not hold it`);
      // Esc there lets go of the kind held and stays on 配置; a second Enter holds it again.
      await pg.keyboard.press("Escape");
      if (!(await visible("#defence")) || (await pg.getAttribute("#slot-1", "aria-pressed")) === "true") errors.push(`${set}: defence: Esc on a held slot did not just let go of it`);
      await pg.keyboard.press("Enter");
      // Up from the slots is the plan (P-9): there the arrows choose a post the kind can stand on, Enter puts it there.
      for (let i = 0; i < 4 && !(await pg.evaluate(() => document.activeElement?.matches("#defence canvas"))); i++) await pg.keyboard.press("ArrowUp");
      if (!(await pg.evaluate(() => document.activeElement?.matches("#defence canvas")))) errors.push(`${set}: defence: ↑ from the slots did not reach the plan`);
      const n1 = count(await placed());
      await pg.keyboard.press("ArrowRight");
      await shot("defence-keys");
      await pg.keyboard.press("Enter");
      if (count(await placed()) !== n1 + 1) errors.push(`${set}: defence: Enter on the plan did not put the held slot on a post`);
      // Nothing held, Enter picks a soldier up, the arrows carry it and Enter puts it down.
      const before = JSON.stringify(await placed());
      await pg.keyboard.press("Enter");
      await pg.keyboard.press("ArrowLeft");
      await pg.keyboard.press("Enter");
      const after = await placed();
      if (JSON.stringify(after) === before || count(after) !== n1 + 1) errors.push(`${set}: defence: a soldier was not moved from the keys`);
      // Esc lets go of a soldier picked up, and stays on the plan.
      await pg.keyboard.press("Enter");
      await pg.keyboard.press("Escape");
      if (!(await visible("#defence")) || JSON.stringify(await placed()) !== JSON.stringify(after)) errors.push(`${set}: defence: Esc did not just let go of the soldier picked up`);
    }
  };

  // A pad's way round a menu screen (P-9): from nothing focused, the arrows alone reach every control on it.
  // Each control reached is focused again and pressed each way; inside a plan the arrow is pressed on
  // until the focus leaves it (its own choices first, then the screen's buttons).
  const reach = async (tab) => {
    const total = await pg.evaluate((t) => {
      document.activeElement?.blur();
      const shown = (e) => e.checkVisibility({ visibilityProperty: true, opacityProperty: true });
      const all = [...document.getElementById(t).querySelectorAll('button:not(:disabled), [tabindex="0"]')].filter(shown);
      all.forEach((e, i) => (e.dataset.reach = String(i)));
      return all.length;
    }, tab);
    const at = () => pg.evaluate(() => document.activeElement?.dataset.reach ?? null);
    await pg.keyboard.press("ArrowDown");
    const first = await at();
    const seen = new Set(first === null ? [] : [first]);
    for (const todo = [...seen]; todo.length; ) {
      const i = todo.pop();
      for (const k of ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]) {
        await pg.evaluate((n) => document.querySelector(`[data-reach="${n}"]`).focus({ preventScroll: true }), i);
        let now = i;
        for (let n = 0; n < 30 && now === i; n++) {
          await pg.keyboard.press(k);
          now = await at();
        }
        if (now !== null && !seen.has(now)) seen.add(now), todo.push(now);
      }
    }
    const missed = await pg.evaluate((got) => {
      const out = [...document.querySelectorAll("[data-reach]")].filter((e) => !got.includes(e.dataset.reach)).map((e) => e.id || e.getAttribute("aria-label") || e.textContent.trim().slice(0, 12));
      document.querySelectorAll("[data-reach]").forEach((e) => delete e.dataset.reach);
      document.activeElement?.blur();
      return out;
    }, [...seen]);
    if (!total) errors.push(`${set}: ${tab}: nothing to focus`);
    if (missed.length) errors.push(`${set}: ${tab}: the arrows do not reach ${missed.join(", ")}`);
  };

  // Every kind in a row (歩兵・重装・突撃・見張り・狙撃・砲台, left to right), near and far, to compare how they read.
  const lineup = async () => {
    for (const d of [10, 30]) {
      await pg.evaluate((d) => window.keep.lineup(d), d);
      await stand(0, 0, 94, 0, -0.02);
      await step({}, 300);
      await shot(`lineup-${d}`);
    }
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
    await defenceEdit();
    await lineup();
    await pg.evaluate(() => (window.keep.menu(0), window.keep.tab("defence")));
    // A small phone held sideways: the slots shrink to a press, and where they still run past the bar
    // a finger swiping along it moves it (a real touch swipe; the bar is not a drag of a soldier).
    await pg.setViewportSize({ width: 568, height: 320 });
    await pg.evaluate(() => window.keep.draw());
    await shot("small-defence");
    const bar = () => pg.evaluate(() => {
      const p = document.querySelector("#defence .k-editor-slots");
      const last = [...p.querySelectorAll("[id^=slot-]")].pop().getBoundingClientRect();
      return { over: p.scrollWidth > p.clientWidth + 1, left: p.scrollLeft, touch: getComputedStyle(p.querySelector("[id^=slot-]")).touchAction, lastIn: last.right <= p.getBoundingClientRect().right + 1 };
    });
    const b0 = await bar();
    if (b0.over) {
      if (b0.touch !== "pan-x") errors.push(`${set}: small: the bar runs past the screen but its slots do not pan (${b0.touch})`);
      const n = count(await placed());
      const cdp = await ctx.newCDPSession(pg);
      /** A finger pressed at `from`, moved in steps to `to` and lifted: real touches, not a mouse. */
      const swipe = async (from, to) => {
        const at = (k) => [{ x: Math.round(from.x + ((to.x - from.x) * k) / 10), y: Math.round(from.y + ((to.y - from.y) * k) / 10) }];
        await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(0) });
        for (let k = 1; k <= 10; k++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at(k) }), await pg.waitForTimeout(16);
        await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        await pg.waitForTimeout(300);
      };
      const at = await centre("#slot-1");
      await swipe(at, { x: at.x - 200, y: at.y });
      const b1 = await bar();
      if (!(b1.left > b0.left) || !b1.lastIn) errors.push(`${set}: small: a swipe along the bar did not bring its last slot in (${JSON.stringify([b0, b1])})`);
      if (count(await placed()) !== n || (await pg.evaluate(() => !document.querySelector(".k-tray-ghost").hidden))) errors.push(`${set}: small: a swipe along the bar was taken for a drag`);
      // A finger pulling the last slot up onto an empty post still lifts it and puts it there.
      const ps = await posts();
      const empty = ps.find((p) => p && !p.kind && p.x > 0 && p.y > 0 && p.y < 200);
      const last = await pg.evaluate(() => [...document.querySelectorAll("#defence [id^=slot-]")].filter((b) => !b.disabled).pop()?.id);
      if (empty && last) {
        await swipe(await centre(`#${last}`), empty);
        if (count(await placed()) !== n + 1) errors.push(`${set}: small: a finger pulling a slot up did not put it on the post`);
      }
    } else if (!b0.lastIn) errors.push(`${set}: small: the last slot is cut off`);
    // Held upright, the plan takes the screen's width and the slots stand under it (P-7, P-8).
    await pg.setViewportSize({ width: 390, height: 844 });
    await pg.evaluate(() => window.keep.draw());
    await shot("portrait-defence");
    const upright = await pg.evaluate(() => [...document.querySelectorAll("#defence [id^=slot-]")].map((b) => { const r = b.getBoundingClientRect(); return r.width > 20 && r.left >= 0 && r.bottom <= innerHeight; }));
    if (!upright.length || !upright[0]) errors.push(`${set}: upright: the slots along the bottom are not shown (${JSON.stringify(upright)})`);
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
  await reach("attack");
  if (!(await visible("#find"))) errors.push(`${set}: attack: no 相手を探す`);
  await pg.click("#find");
  await pg.waitForFunction(() => window.keep.versus().rival);
  await shot("scout");
  await reach("scout");
  if (!(await visible("#go"))) errors.push(`${set}: scout: no 攻める`);
  await pg.evaluate(() => window.keep.profile({ ...window.keep.profile(), res: 900 }));
  await pg.evaluate(() => window.keep.tab("troops"));
  await shot("troops");
  await reach("troops");
  await pg.evaluate(() => window.keep.tab("defence"));
  await shot("defence");
  await reach("defence");
  await defenceEdit();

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
  await lineup();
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
