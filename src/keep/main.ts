import "./style.css";
import * as THREE from "three";
import { UI } from "../ringfall/view/palette";
import { blockPageGestures, setupTouch } from "../ringfall/touch";
import { KINDS, type Kind } from "./sim/kinds";
import { LAYOUTS, type Layout } from "./sim/layouts";
import { CORE, ENTRIES } from "./sim/map";
import { TICK } from "./sim/player";
import { unlock } from "../ringfall/view/audio";
import { alive, BODY, CAPTURE, eyeY, GUN, guarded, lookScale, newRaid, stepRaid, type Raid, type RaidEvent, type RaidInput } from "./sim/raid";
import { drawPlan, kindIcon, type PlanFrame } from "./view/plan";
import { Soldiers } from "./view/soldiers";
import { Sound } from "./view/sound";
import { World } from "./view/world";
import { finishUpgrade, newProfile, OWN, ownLayout, parseProfile, place, raidPay, settle, startUpgrade, type Pay, type Profile } from "./meta/profile";
import { SPOTS } from "./sim/spots";
import { renderDefence } from "./view/defence";
import { renderTroops, resIcon } from "./view/troops";
import { findRival, readMe, reportAttack, sendDefence } from "./net";
import { postDefence, RIVAL, rivalLayout, trophyMove, type Attacked, type Rival } from "./meta/versus";
import { attackedHtml, cupIcon, layoutHtml, newsHtml, rivalHtml, shieldIcon, signed } from "./view/versus";
import { GATE, newCamp, stationNear, stepCamp, TABLES, type Station } from "./sim/camp";
import { CampProps } from "./view/camp";

/*
 * KEEP (a working title): an attack on an AI's layout, in first person (docs/keep/design.md).
 * The game opens in the camp, the keep's core hall walked with the rifle lowered (sim/camp.ts). Its
 * screens are laid out as Clash of Clans' (docs/keep/design.md, 画面の組み立て): 攻める (the gate) is the
 * battle menu, 対戦 and 練習 and the record of the attacks on the player's defence, and either opens
 * the scouting screen, the target's plan with the way in chosen on it; 強化 (the barracks table)
 * raises the kinds' levels with 資材 (src/keep/meta/profile.ts) and opens 配置 (the plan table), the
 * player's soldiers put on the fort's posts. The raid is `stepRaid()` at 1/60 s; its result pays 資材
 * and goes home. All is saved in localStorage. Ringfall's touch controls stand in for the mouse on a phone.
 */

for (const [k, v] of Object.entries(UI)) document.documentElement.style.setProperty(`--${k}`, v);

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const world = new World($("stage"));
const soldiers = new Soldiers(world.scene);
const props = new CampProps(world.scene);
const sound = new Sound();
addEventListener("pointerdown", unlock);
addEventListener("keydown", unlock);

/** `news` is the sheet of the attacks since the player last looked, over the camp standing still. */
type Screen = "camp" | "news" | "menu" | "raid" | "pause" | "result";
let screen: Screen = "camp";
let layout: Layout = LAYOUTS[0];
/**
 * The battle menu's two, as Clash of Clans': 対戦, another player's defence found by trophies (next
 * or attack), and 練習, the AI's layouts. Without a server there is only 練習.
 */
type Mode = "versus" | "practice";
let mode: Mode = "versus";
/** The AI's layout chosen on 練習. */
let practice: Layout = LAYOUTS[0];
/** 対戦 while no opponent is found yet: nobody behind the plan, and nothing to attack. */
const SEEKING: Layout = { id: RIVAL, name: "", stars: 0, soldiers: [] };
/** What the scouting screen attacks: the opponent found on 対戦, else the AI's layout on 練習. */
function target(): Layout {
  if (mode === "practice" || !versus.on) return practice;
  return versus.rival ? rivalLayout(versus.rival) : SEEKING;
}
let entry = 0;
let seed = 1;
let raid: Raid = newRaid(layout, entry, seed);
/** The camp as it stands: the player keeps their place in the hall while a station's panel is open. */
let camp: Raid = newCamp(newProfile().levels);
const input: RaidInput = { mx: 0, mz: 0, yaw: 0, pitch: 0, jump: false, sprint: false, crouch: false, fire: false, aim: false, reload: false };
const canvas = world.renderer.domElement;
/** Whether the controls are touch: a coarse pointer from the start, then whichever pointer was last pressed in the camp. */
let touching = matchMedia("(pointer: coarse)").matches;

const fit = () => {
  world.resize(window.innerWidth, window.innerHeight);
  if (screen === "menu") drawMenu();
};
window.addEventListener("resize", fit);

function show(s: Screen) {
  screen = s;
  // A finger down as the screen changes lets go: nothing walks or fires on into the next one.
  fingers.release();
  $("menu").hidden = s !== "menu";
  $("hud").classList.toggle("camp", s === "camp");
  $("touch").classList.toggle("camp", s === "camp");
  $("pause").hidden = s !== "pause";
  $("result").hidden = s !== "result";
  $("news").hidden = s !== "news";
  $("camp-bar").hidden = s !== "camp";
  $("hud").hidden = s === "menu" || s === "news";
  $("touch").hidden = !(touching && (s === "raid" || s === "camp"));
  props.show(s === "camp" || s === "news");
  if (s !== "camp") {
    hideTags();
    $("use").hidden = $("lock").hidden = true;
  }
  mapEl.hidden = true;
  if (s !== "raid" && s !== "camp") {
    held.clear();
    input.fire = input.aim = false;
    if (document.pointerLockElement) document.exitPointerLock();
  }
}

// --- The profile: 資材 and the kinds' levels, kept in localStorage ---------------------------------

const SAVE = "keep.profile";
/** Shifts the clock, for scripts that look at a level some minutes on (window.keep.skip). */
let skew = 0;
const now = () => Date.now() + skew;
let profile: Profile = (() => {
  try {
    return parseProfile(JSON.parse(localStorage.getItem(SAVE) ?? "null"));
  } catch {
    return newProfile();
  }
})();
function keepProfile(p: Profile) {
  profile = p;
  try {
    localStorage.setItem(SAVE, JSON.stringify(p));
  } catch {
    // A private window without storage plays on without saving.
  }
}
/** A level whose time has come stands; the menu's 資材 and cards follow. */
function look() {
  const p = finishUpgrade(profile, now());
  if (p !== profile) keepProfile(p);
  $("res").innerHTML = `${resIcon()}<b>${profile.res}</b>`;
  syncDefence();
  if (tab === "troops") renderTroops($("troops"), profile, now(), (k) => {
    keepProfile(startUpgrade(profile, k, now()));
    look();
  });
  if (tab === "defence") renderDefence($("defence"), profile, pick, (k: Kind | null) => {
    const p = place(profile, SPOTS[pick].id, k);
    if (p === profile) return;
    keepProfile(p);
    layout = ownLayout(profile);
    preview();
    look();
  });
}

// --- Other players: the defence kept on the server, an opponent found, the attacks on ours -------

/** What the server told of other players. `on` goes false once it is not there (no server, no
 * database, offline), and the screens show none of it: the AI's layouts play as ever. */
const versus = { on: true, rival: null as Rival | null, finding: false, none: false, trophies: null as number | null, attacked: [] as Attacked[], shield: 0 };
let sentDefence = "";
let sending: Promise<unknown> = Promise.resolve();
function versusOff() {
  versus.on = false;
  versus.rival = null;
  versus.finding = false;
  if (screen === "menu" && tab === "scout" && layout.id.startsWith(RIVAL)) {
    layout = target();
    preview();
  }
  drawVersus();
}
/** The defence sent whenever it changed (a post, a level), so others attack what was last placed. */
function syncDefence(): Promise<unknown> {
  if (!versus.on) return sending;
  const posted = postDefence(profile.defence, profile.levels);
  const sig = JSON.stringify(posted);
  if (sig === sentDefence) return sending;
  sentDefence = sig;
  // In order, one after another: an older placement never lands after a newer one.
  sending = sending.then(() => sendDefence(posted)).then((t) => {
    if (t === null) return versusOff();
    versus.trophies = t;
    drawVersus();
  });
  return sending;
}
/** An opponent other than `skip`, the defence sent first so that the server knows the player; the
 * one found shown behind 対戦. */
async function findOpponent(skip?: string) {
  if (!versus.on || versus.finding) return;
  versus.finding = true;
  versus.none = false;
  versus.rival = null;
  drawVersus();
  await syncDefence();
  const r = versus.on ? await findRival(skip) : null;
  versus.finding = false;
  if (r === null) return versusOff();
  if (r === "none") versus.none = true;
  else versus.rival = r;
  // Only on 対戦's scouting screen: never into a raid started meanwhile.
  if (screen === "menu" && tab === "scout" && mode === "versus") {
    layout = target();
    preview();
  }
  drawVersus();
}
/** 対戦's scouting screen opened: an opponent found unless one is waiting. */
function wantOpponent() {
  if (tab === "scout" && mode === "versus" && !versus.rival && !versus.finding) findOpponent();
}
/**
 * The attacks on the player's defence read afresh: as the battle menu opens, where they are read
 * there and then, and as the camp opens, where those since the player last looked come up as a sheet.
 */
async function readAttacked() {
  await syncDefence();
  const m = versus.on ? await readMe() : null;
  if (!m) return;
  versus.trophies = m.trophies;
  versus.attacked = m.attacked;
  versus.shield = m.shield;
  drawVersus();
  look();
  if (screen === "menu" && tab === "attack") markSeen();
  else showNews();
}

// --- Coming home: the attacks since the player last looked (Clash of Clans' defence log) ----------

const SEEN = "keep.seen";
/** The newest attack the player has seen (ms since the epoch), kept so that a reload shows none twice. */
let seen = (() => {
  try {
    return Number(localStorage.getItem(SEEN)) || 0;
  } catch {
    return 0;
  }
})();
function markSeen() {
  const top = versus.attacked.reduce((t, a) => Math.max(t, a.at), seen);
  if (top === seen) return;
  seen = top;
  try {
    localStorage.setItem(SEEN, String(seen));
  } catch {
    // A private window shows them again next time.
  }
}
/** The sheet, while the player stands in the camp and some attack is new to them. */
function showNews() {
  const fresh = versus.attacked.filter((a) => a.at > seen);
  if (screen !== "camp" || !fresh.length) return;
  $("news-body").innerHTML = newsHtml(fresh, now());
  markSeen();
  if (document.pointerLockElement) document.exitPointerLock();
  show("news");
}
$("news-ok").addEventListener("click", () => show("camp"));
const NEXT = `<svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" d="M4 4l6 6-6 6M10 4l6 6-6 6"/></svg><b>次へ</b>`;
$("next").innerHTML = NEXT;
/** Sets `el`'s markup only when it changed, so that a press is not lost to a redraw under it. */
function put(el: HTMLElement, html: string) {
  if (el.dataset.html !== html) el.innerHTML = el.dataset.html = html;
}
/** What the server told, wherever it shows: the trophies, 対戦's tile and the record on the battle menu, the target on the scouting screen. */
function drawVersus() {
  const cups = $("cups");
  cups.hidden = !versus.on || versus.trophies === null;
  put(cups, `${cupIcon(18)}<b>${versus.trophies ?? 0}</b>`);
  const tile = $("versus-tile");
  tile.hidden = !versus.on;
  const won = trophyMove(true).attacker, lost = trophyMove(false).attacker;
  put(
    tile,
    `<div class="tile-head">${cupIcon(18)}<b>対戦</b></div>` +
      `<span class="mine">${cupIcon(30)}<b>${versus.trophies ?? 0}</b></span>` +
      `<span class="stakes"><span class="stake win"><i class="core-mark"></i>${cupIcon(13)}<b>${signed(won)}</b></span><span class="stake lose">${shieldIcon(13)}${cupIcon(13)}<b>${signed(lost)}</b></span></span>` +
      `<button type="button" id="find">相手を探す</button>`,
  );
  const log = $("log");
  const html = versus.on ? attackedHtml(versus.attacked, versus.shield, now()) : "";
  log.hidden = !html;
  put(log, html);
  const v = mode === "versus" && versus.on;
  $("next").hidden = !v;
  ($("next") as HTMLButtonElement).disabled = !v || versus.finding;
  ($("go") as HTMLButtonElement).disabled = target() === SEEKING;
  put(
    $("target"),
    v ? rivalHtml(versus.finding ? { state: "wait" } : versus.rival ? { state: "ready", rival: versus.rival } : versus.none ? { state: "none" } : { state: "wait" }) : layoutHtml(practice),
  );
  if (screen === "menu") drawMenu();
}
// The battle menu's 対戦: the scouting screen on an opponent found by trophies.
$("versus-tile").addEventListener("click", (e) => {
  if ((e.target as HTMLElement).closest("#find")) scout("versus");
});
$("next").addEventListener("click", () => findOpponent(versus.rival?.id));
$("stop").addEventListener("click", () => toCamp());

/** The post chosen on the defence tab: at first the first one empty. */
let pick = Math.max(0, SPOTS.findIndex((s) => !profile.defence[s.id]));

// --- The menu: which layout, which way in --------------------------------------------------------

// Each screen is laid out for what it is for, after Clash of Clans' (docs/keep/design.md, 画面の組み立て):
// 攻める the battle menu (対戦, 練習 and the record of the attacks on the player's defence), 偵察 the
// target's plan with the way in chosen on it, やめる bottom left and 次へ and 攻める bottom right, 強化
// the barracks' cards with 配置を編集 bottom right, 配置 the own plan with a tray of soldiers under it.
type Tab = "attack" | "scout" | "troops" | "defence";
const TABS: Tab[] = ["attack", "scout", "troops", "defence"];
let tab: Tab = "attack";
function showTab(t: Tab) {
  tab = t;
  for (const u of TABS) $(u).hidden = t !== u;
  $("edit").hidden = t !== "troops";
  const menu = $("menu");
  menu.dataset.station = t;
  const title = TITLE[t];
  $("menu-title").innerHTML = `${title.icon}<b>${title.name}</b>`;
  // 配置 shows the player's own soldiers behind it; the others what 攻める would attack.
  const want = t === "defence" ? ownLayout(profile) : target();
  if (want.id !== layout.id || t === "defence") {
    layout = want;
    preview();
  }
  look();
  wantOpponent();
  if (t === "attack") readAttacked();
  drawVersus();
  // Each screen lays the plan out at its own size: draw it again at this one's.
  drawMenu();
}
/** From the battle menu to the scouting screen, on 対戦's opponent or 練習's layout. */
function scout(m: Mode) {
  mode = m;
  showTab("scout");
}
$("edit").addEventListener("click", () => showTab("defence"));

/** A layout's soldiers counted by kind, the toughest first. */
const count = (l: Layout) => {
  const n = new Map<Kind, number>();
  for (const p of l.soldiers) n.set(p.kind, (n.get(p.kind) ?? 0) + 1);
  return [...n].sort((a, b) => KINDS[b[0]].hp - KINDS[a[0]].hp);
};

/** 練習's list: a card a layout of the AI's, which opens its scouting screen. */
function buildMenu() {
  $("practice").querySelector(".tile-head")!.innerHTML = `<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><circle cx="10" cy="10" r="7" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="10" cy="10" r="2.5" fill="currentColor"/></svg><b>練習</b>`;
  const host = $("ai");
  host.innerHTML = "";
  for (const l of LAYOUTS) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "card";
    b.setAttribute("role", "listitem");
    b.dataset.id = l.id;
    b.innerHTML = layoutHtml(l, false);
    b.addEventListener("click", () => {
      practice = l;
      scout("practice");
    });
    host.appendChild(b);
  }
}

let planFrame: PlanFrame | null = null;
function drawMenu() {
  const box = $("menu").querySelector<HTMLElement>(".plan")!;
  // Only 偵察 and 配置 have a plan.
  if (tab !== "scout" && tab !== "defence") return void (planFrame = null);
  const posts = tab === "defence" ? SPOTS.map((s) => ({ x: s.x, z: s.z, empty: !profile.defence[s.id] })) : undefined;
  planFrame = drawPlan($("plan"), box.clientWidth, box.clientHeight, { soldiers: layout.soldiers, entry, sight: true, posts, pick });
}

/** Shows the chosen layout behind the menu, its soldiers standing at their posts. */
function preview() {
  raid = newRaid(layout, entry, seed);
  soldiers.set(raid);
  world.clear();
  drawMenu();
}

// A click on the plan picks the nearest way in (where Clash of Clans' troops are put down), or on 配置 the nearest post.
$("plan").addEventListener("pointerdown", (e) => {
  if (!planFrame) return;
  const rect = $("plan").getBoundingClientRect();
  const x = e.clientX - rect.left, y = e.clientY - rect.top;
  if (tab === "defence") {
    let near = -1, nd = 30;
    SPOTS.forEach((s, i) => {
      const d = Math.hypot(planFrame!.px(s.x) - x, planFrame!.pz(s.z) - y);
      if (d < nd) [near, nd] = [i, d];
    });
    if (near >= 0) {
      pick = near;
      drawMenu();
      look();
    }
    return;
  }
  let best = -1, bd = 40;
  ENTRIES.forEach((en, i) => {
    const d = Math.hypot(planFrame!.px(en.x) - x, planFrame!.pz(en.z) - y);
    if (d < bd) [best, bd] = [i, d];
  });
  if (best >= 0) {
    entry = best;
    preview();
  }
});

// --- Starting, pausing, the result -----------------------------------------------------------------

function start() {
  seed = (seed * 7919 + 17) % 100000;
  raid = newRaid(layout, entry, seed);
  soldiers.set(raid);
  world.clear();
  sound.reset();
  input.yaw = raid.player.yaw;
  input.pitch = 0;
  endT = hitstop = 0;
  freshHud();
  show("raid");
}

function go(pointer: string) {
  if (layout === SEEKING) return;
  touching = pointer === "touch" || pointer === "pen";
  start();
  if (!touching) canvas.requestPointerLock();
}

$("go").addEventListener("pointerup", (e) => go(e.pointerType));
$("back").addEventListener("click", () => toCamp(true, true));
$("quit").addEventListener("click", () => toCamp(true, true));
$("home").addEventListener("click", () => toCamp());
$("use").addEventListener("click", () => use());
$("resume").addEventListener("pointerup", (e) => {
  show("raid");
  if (e.pointerType === "mouse") canvas.requestPointerLock();
});
// In the camp the controls follow the pointer pressed: a phone's first touch brings the stick and 使う.
addEventListener(
  "pointerdown",
  (e) => {
    const t = e.pointerType === "touch" || e.pointerType === "pen";
    if (screen === "camp" && t !== touching) {
      touching = t;
      show("camp");
    }
  },
  true,
);
canvas.addEventListener("click", () => {
  if ((screen === "raid" || screen === "camp") && !touching && document.pointerLockElement !== canvas) canvas.requestPointerLock();
});
document.addEventListener("pointerlockchange", () => {
  if (screen === "raid" && !touching && document.pointerLockElement !== canvas && !manual) show("pause");
});

function toMenu() {
  show("menu");
  preview();
  look();
  wantOpponent();
}

/** A level that stood since the row was set (while a panel was open, or while walking the camp): the row stands
 * again at it, the player where they were. Whether it did. */
function campRow(): boolean {
  if (!camp.soldiers.some((s) => s.level !== (profile.levels[s.kind] ?? 1))) return false;
  const was = camp.player;
  camp = newCamp(profile.levels);
  camp.player = was;
  return true;
}

/**
 * Into the camp: as it was left, or afresh (the barracks' row at the levels as they stand now),
 * standing at the gate when back from a raid.
 */
function toCamp(fresh = false, back = false) {
  if (fresh) {
    camp = newCamp(profile.levels, back);
    for (const el of levelTags.values()) el.remove();
    levelTags.clear();
  } else campRow();
  // What the raid left on the HUD (the low-health edge, a hit's arc, numbers and bars over robots) goes.
  clearMarks();
  hitT = hurtT = 0;
  hitKill = false;
  $("hitmark").style.opacity = $("hurt").style.opacity = "0";
  $("hud").classList.remove("dying", "aim");
  soldiers.set(camp);
  world.clear();
  sound.reset();
  props.setPlan(ownLayout(profile).soldiers);
  input.yaw = camp.player.yaw;
  input.pitch = camp.player.pitch;
  aimToggle = false;
  show("camp");
  look();
  readAttacked();
}

/** A station's screen, over the fort turning: the gate the battle menu, the barracks table 強化, the plan table 配置. */
function openStation(id: Station) {
  if (document.pointerLockElement) document.exitPointerLock();
  show("menu");
  showTab(id);
  preview();
}

/** The use key in the camp: the station within reach, if any. */
function use() {
  const st = screen === "camp" ? stationNear(camp) : null;
  if (st) openStation(st.id);
}

let endT = 0;
/** The raid already paid for, so a second look at its result does not pay twice. */
let paid: { raid: Raid; pay: Pay; cups: number } | null = null;
function finish() {
  const end = raid.end ?? { won: false, time: raid.time, downs: 0 };
  const total = raid.soldiers.length;
  const rival = layout.id.startsWith(RIVAL);
  if (paid?.raid !== raid) {
    paid = { raid, pay: raidPay(raid, layout), cups: rival ? trophyMove(end.won).attacker : 0 };
    keepProfile(settle(finishUpgrade(profile, now()), paid.pay));
    if (rival) {
      // Another player's defence is attacked once: its result goes to the server, and the next go finds another.
      reportAttack(layout.id.slice(RIVAL.length), end.won, end.downs, total).then((t) => {
        if (t === null) return;
        versus.trophies = t;
        drawVersus();
      });
      versus.rival = null;
    }
  }
  const pay = paid.pay;
  // As Clash of Clans' battle end: the outcome, what was taken, what it paid, and home.
  $("result-head").textContent = end.won ? "核 · 制圧" : "倒れた";
  $("result").classList.toggle("won", end.won);
  $("result-facts").innerHTML =
    `<span class="fact"><span class="stars">${"★".repeat(layout.stars)}</span><b>${layout.name}</b></span>` +
    `<span class="fact"><span>倒した</span><b>${end.downs} / ${total}</b></span>` +
    `<span class="core-left"><i class="core-mark"></i><span class="bar"><i style="width:${Math.round(raid.capture * 100)}%"></i></span></span>` +
    (layout.id === OWN ? "" : `<span class="fact pay">${resIcon(18)}<b>+${pay.total}</b>${pay.core ? `<span class="core-pay"><i class="core-mark"></i>+${pay.core}</span>` : ""}</span>`) +
    (rival ? `<span class="fact pay cups${paid.cups < 0 ? " down" : ""}">${cupIcon(18)}<b>${signed(paid.cups)}</b></span>` : "");
  show("result");
}

// --- Keys, mouse and fingers ----------------------------------------------------------------------

const held = new Set<string>();
let jumpTicks = 0;
let reloadPress = false;
let aimToggle = false;
const touchMove = { x: 0, z: 0 };

window.addEventListener("keydown", (e) => {
  if (screen === "menu" && e.code === "Escape") {
    toCamp();
    return;
  }
  if (screen === "news") {
    if (e.code === "Enter" || e.code === "Escape" || e.code === "Space") show("camp");
    return;
  }
  if (screen === "camp") {
    if (e.code === "KeyE") use();
    const bar = BAR.find((b) => b.key === e.code);
    if (bar) openStation(bar.id);
    if (e.code === "Tab") e.preventDefault();
    held.add(e.code);
    return;
  }
  if (screen === "menu") {
    // The menu's keys are the scouting screen's, and a focused control keeps its own Enter.
    if (tab !== "scout") return;
    const focused = e.target instanceof HTMLElement && !!e.target.closest("button, input, select, textarea, a");
    if (e.code === "Enter") {
      if (!focused) go("mouse");
    }
    else if (e.code === "ArrowLeft" || e.code === "ArrowRight") {
      entry = (entry + (e.code === "ArrowRight" ? 1 : ENTRIES.length - 1)) % ENTRIES.length;
      preview();
    } else if (e.code === "KeyN" && target() !== practice && versus.rival) findOpponent(versus.rival.id);
    return;
  }
  if (screen === "result" && e.code === "Enter") return void toCamp(true, true);
  if (screen !== "raid") return;
  if (e.code === "KeyM") toggleMap();
  if (e.code === "KeyR") reloadPress = true;
  if (e.code === "Tab") e.preventDefault();
  held.add(e.code);
});
window.addEventListener("keyup", (e) => held.delete(e.code));
window.addEventListener("blur", () => {
  held.clear();
  input.fire = input.aim = false;
});
canvas.addEventListener("mousedown", (e) => {
  if (document.pointerLockElement !== canvas || screen !== "raid") return;
  if (e.button === 0) input.fire = true;
  if (e.button === 2) input.aim = true;
});
window.addEventListener("mouseup", (e) => {
  if (e.button === 0) input.fire = false;
  if (e.button === 2) input.aim = false;
});
window.addEventListener("contextmenu", (e) => e.preventDefault());
document.addEventListener("mousemove", (e) => {
  if (document.pointerLockElement !== canvas) return;
  const k = 0.0022 * lookSlow();
  input.yaw += e.movementX * k;
  input.pitch = Math.max(-1.5, Math.min(1.5, input.pitch - e.movementY * k));
});

/** How far the view turns for a move of the mouse or finger: less through the sight, and less with a soldier under the crosshair (aim assist's slowdown, sim/raid.ts). */
function lookSlow() {
  if (screen !== "raid") return 1;
  return lookScale(raid) / (1 + (world.aimZoom - 1) * raid.player.ads);
}

blockPageGestures();
/** Ringfall's touch controls (src/ringfall/touch.ts) feed the same input as the keys. */
const LOOK = 0.0055;
const fingers = setupTouch({
  move: touchMove,
  look(dx, dy) {
    const k = LOOK * lookSlow();
    input.yaw += dx * k;
    input.pitch = Math.max(-1.5, Math.min(1.5, input.pitch - dy * k));
  },
  press(code) {
    if (code === "KeyE") use();
    else if (code === "Space") jumpTicks = 6;
    else if (code === "KeyR") reloadPress = true;
    else if (code === "Escape") show("pause");
  },
  hold(code, on) {
    if (on) held.add(code);
    else held.delete(code);
  },
  fire(on) {
    input.fire = on;
  },
  toggleAds() {
    aimToggle = !aimToggle;
    $("t-ads").classList.toggle("down", aimToggle);
  },
  map: toggleMap,
  peek() {},
});

function readKeys() {
  input.mz = Math.max(-1, Math.min(1, (held.has("KeyW") ? 1 : 0) - (held.has("KeyS") ? 1 : 0) + touchMove.z));
  input.mx = Math.max(-1, Math.min(1, (held.has("KeyD") ? 1 : 0) - (held.has("KeyA") ? 1 : 0) + touchMove.x));
  input.jump = held.has("Space") || jumpTicks > 0;
  // the touch stick pushed to its edge ahead runs, as the design says
  input.sprint = held.has("ShiftLeft") || held.has("ShiftRight") || (touchMove.z > 0.7 && Math.hypot(touchMove.x, touchMove.z) > 0.9);
  input.crouch = held.has("KeyC") || held.has("ControlLeft");
  if (touching) input.aim = aimToggle;
  input.touch = touching;
  input.reload = reloadPress;
}

// --- The HUD ------------------------------------------------------------------------------------

const foeChips = new Map<Kind, HTMLElement>();
function buildFoes() {
  const host = $("foes");
  host.innerHTML = "";
  foeChips.clear();
  for (const [k] of count(layout)) {
    const el = document.createElement("span");
    el.className = "chip";
    el.innerHTML = `${kindIcon(k)}<b></b>`;
    host.appendChild(el);
    foeChips.set(k, el);
  }
}

let hitT = 0;
let hitKill = false;

/**
 * Damage numbers and bars, after Ringfall's HUD: each hit's damage rises from where it struck, the
 * hits on one soldier within `MERGE` s adding up into one number; a weak point's is yellow and
 * larger, one into a back or an unaware soldier amber with its tag (背後, 奇襲), one into a front a
 * little faded (going round pays), and a stagger that broke a wind-up adds 崩し. A soldier hit in
 * the last `BAR_SHOW` s shows its health over its head.
 */
const MERGE = 0.35;
const NUM_LIFE = 0.9;
const BAR_SHOW = 3;
interface Num {
  el: HTMLElement;
  id: number;
  at: THREE.Vector3;
  age: number;
  sum: number;
  crit: boolean;
  tag: string;
  front: boolean;
}
let nums: Num[] = [];
const bars = new Map<number, HTMLElement>();
const projected = new THREE.Vector3();

function numText(n: Num) {
  n.el.className = `dmg${n.crit ? " crit" : ""}${n.tag ? " flank" : ""}${n.front && !n.tag && !n.crit ? " front" : ""}`;
  n.el.innerHTML = `${Math.round(n.sum)}${n.tag ? `<small>${n.tag}</small>` : ""}`;
}

function addNum(e: Extract<RaidEvent, { type: "hit" }>) {
  const tag = e.ambush ? "奇襲" : e.facing === "back" ? "背後" : "";
  const n = nums.find((m) => m.id === e.id && m.age < MERGE);
  if (n) {
    n.sum += e.dmg;
    n.crit ||= e.head;
    if (tag && !n.tag) n.tag = tag;
    n.front &&= e.facing === "front";
    n.at.set(e.x, e.y, e.z);
    n.age = 0;
    numText(n);
    return;
  }
  const el = document.createElement("div");
  $("marks").appendChild(el);
  const m: Num = { el, id: e.id, at: new THREE.Vector3(e.x, e.y, e.z), age: 0, sum: e.dmg, crit: e.head, tag, front: e.facing === "front" };
  numText(m);
  nums.push(m);
}

/** Where a point of the world falls on the screen, in pixels, or null behind the camera. */
function onScreen(v: THREE.Vector3): { x: number; y: number } | null {
  projected.copy(v).project(world.camera);
  if (projected.z > 1) return null;
  return { x: (projected.x * 0.5 + 0.5) * innerWidth, y: (-projected.y * 0.5 + 0.5) * innerHeight };
}

function clearMarks() {
  for (const n of nums) n.el.remove();
  nums = [];
  for (const b of bars.values()) b.remove();
  bars.clear();
}

function drawMarks(dt: number) {
  nums = nums.filter((n) => {
    n.age += dt;
    if (n.age > NUM_LIFE) {
      n.el.remove();
      return false;
    }
    const sp = onScreen(n.at);
    n.el.hidden = !sp;
    if (sp) {
      n.el.style.left = `${sp.x + 18}px`;
      n.el.style.top = `${sp.y - 20 - n.age * 50}px`;
      n.el.style.opacity = String(Math.min(1, (NUM_LIFE - n.age) * 4));
    }
    return true;
  });
  const at = new THREE.Vector3();
  for (const s of raid.soldiers) {
    const show = alive(s) && s.lastHit < BAR_SHOW;
    let el = bars.get(s.id);
    if (!show) {
      if (el) {
        el.remove();
        bars.delete(s.id);
      }
      continue;
    }
    if (!el) {
      el = document.createElement("div");
      el.className = "ebar";
      el.innerHTML = "<i></i>";
      $("marks").appendChild(el);
      bars.set(s.id, el);
    }
    const sp = onScreen(at.set(s.x, eyeY(s) + 0.6, s.z));
    el.hidden = !sp;
    if (!sp) continue;
    el.style.left = `${sp.x}px`;
    el.style.top = `${sp.y}px`;
    el.querySelector<HTMLElement>("i")!.style.width = `${(s.hp / s.maxHp) * 100}%`;
  }
}
let hurtT = 0;
let hurtAngle = 0;

/** The HUD as a raid starts: the layout's chips, nothing hit or hurt yet. */
function freshHud() {
  buildFoes();
  hitT = hurtT = 0;
  hitKill = false;
  clearMarks();
  aimToggle = false;
  $("t-ads").classList.remove("down");
}

function events(evs: RaidEvent[]) {
  soldiers.events(raid);
  sound.events(raid);
  hitstop = Math.max(hitstop, world.events(raid));
  for (const e of evs) {
    if (e.type === "hit") {
      hitT = 0.18;
      hitKill = e.kill || hitKill;
      addNum(e);
    } else if (e.type === "stagger") {
      const n = nums.find((m) => m.id === e.id && m.age < MERGE);
      if (n && !n.tag) {
        n.tag = "崩し";
        numText(n);
      }
    } else if (e.type === "hurt") {
      hurtT = 0.7;
      hurtAngle = Math.atan2(e.fx - raid.player.x, -(e.fz - raid.player.z)) - raid.player.yaw;
    } else if (e.type === "alarm") $("alarm").hidden = false;
  }
}

function drawHud(dt: number) {
  const hp = Math.max(0, raid.hp) / BODY.hp;
  $("vitals").querySelector<HTMLElement>(".bar i")!.style.width = `${hp * 100}%`;
  $("vitals").classList.toggle("low", hp < 0.35);
  const am = $("ammo");
  am.querySelector("b")!.textContent = raid.reloading > 0 ? "··" : String(raid.ammo);
  am.querySelector<HTMLElement>(".bar i")!.style.width = `${(raid.reloading > 0 ? 1 - raid.reloading / GUN.reload : raid.ammo / GUN.mag) * 100}%`;
  am.classList.toggle("reloading", raid.reloading > 0);
  am.classList.toggle("low", raid.ammo <= 6 && raid.reloading <= 0);
  for (const [k, el] of foeChips) {
    const left = raid.soldiers.filter((s) => s.kind === k && alive(s)).length;
    el.querySelector("b")!.textContent = String(left);
    el.classList.toggle("gone", left === 0);
  }
  // The core's meter: lit while on it, red while a soldier still stands by it.
  const p = raid.player;
  const on = Math.hypot(p.x - CORE.x, p.z - CORE.z) < CAPTURE.r && p.y < 2;
  const core = $("core");
  core.classList.toggle("on", on);
  core.classList.toggle("blocked", on && guarded(raid));
  core.querySelector<HTMLElement>(".bar i")!.style.width = `${raid.capture * 100}%`;
  $("alarm").hidden = !raid.alarm;
  // The hit mark, and the red arc toward whoever hit.
  hitT = Math.max(0, hitT - dt);
  const hm = $("hitmark");
  hm.style.opacity = hitT > 0 ? "1" : "0";
  hm.classList.toggle("kill", hitKill);
  if (hitT <= 0) hitKill = false;
  hurtT = Math.max(0, hurtT - dt);
  const h = $("hurt");
  h.style.opacity = String(Math.min(1, hurtT * 2));
  h.style.setProperty("--a", `${hurtAngle}rad`);
  drawMarks(dt);
  $("hud").classList.toggle("dying", hp < 0.35);
  $("hud").classList.toggle("aim", input.aim);
}

// --- The camp's HUD: the station within reach, and each station's name over it -----------------

const tags = new Map<Station, HTMLElement>();
const TAG_AT: { id: Station; name: string; x: number; y: number; z: number }[] = [
  ...TABLES.map((t) => ({ id: t.id, name: t.name, x: (t.x0 + t.x1) / 2, y: 1.7, z: (t.z0 + t.z1) / 2 })),
  { id: GATE.id, name: GATE.name, x: GATE.x, y: 3.7, z: GATE.z },
];
/** Within this far a station's name shows over it. */
const TAG_FAR = 22;
const ICON: Record<Station, string> = {
  defence: `<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="3" y="4" width="14" height="12" rx="1.5"/><circle cx="8" cy="9" r="1.6"/><circle cx="13" cy="12" r="1.6"/></svg>`,
  troops: `<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="6" r="3"/><path d="M4 17 C4 11 16 11 16 17 Z"/></svg>`,
  attack: `<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 3 H13 V17 H4 Z M13 10 H18 M15 7 L18 10 L15 13"/></svg>`,
};

function drawCamp(dt: number) {
  const near = stationNear(camp);
  props.draw(dt, near?.id ?? null);
  const u = $("use");
  u.hidden = !near;
  if (near && u.dataset.id !== near.id) {
    u.dataset.id = near.id;
    u.innerHTML = `<kbd>E</kbd>${ICON[near.id]}<b>${near.name}</b>`;
  }
  $("lock").hidden = touching || document.pointerLockElement === canvas || !!near;
  const at = new THREE.Vector3();
  const p = camp.player;
  for (const t of TAG_AT) {
    let el = tags.get(t.id);
    if (!el) {
      el = document.createElement("div");
      el.className = "stag";
      el.innerHTML = `${ICON[t.id]}<b>${t.name}</b>`;
      $("marks").appendChild(el);
      tags.set(t.id, el);
    }
    const far = Math.hypot(t.x - p.x, t.z - p.z);
    const sp = far < TAG_FAR && near?.id !== t.id ? onScreen(at.set(t.x, t.y, t.z)) : null;
    el.hidden = !sp;
    if (!sp) continue;
    el.style.left = `${sp.x}px`;
    el.style.top = `${sp.y}px`;
    el.style.opacity = String(Math.min(1, (TAG_FAR - far) / 6));
  }
  drawRow();
  drawBar();
}

// --- The camp's bar, after Clash of Clans' home screen: 攻める bottom left as its Battle, 強化 bottom
// right as its Build (配置 opened from it, as its Edit Layout), the trophies top left and 資材 with the
// shield top right. The stations in the hall open the same screens.

const SWORD = `<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M15.5 2.5 H17.5 V4.5 L8 14 L6 12 Z M4.5 11 L9 15.5 M3 17 L6 14"/></svg>`;
const HAMMER = `<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 6.5 L8.5 2.5 L11 5 L9.5 6.5 L17 14 L15 16 L7.5 8.5 L6 10 Z"/></svg>`;
const BAR: { id: Station; el: string; name: string; key: string; icon: string }[] = [
  { id: "attack", el: "cb-attack", name: "攻める", key: "Digit1", icon: SWORD },
  { id: "troops", el: "cb-build", name: "強化", key: "Digit2", icon: HAMMER },
];
const TITLE: Record<Tab, { name: string; icon: string }> = {
  attack: { name: "攻める", icon: SWORD },
  scout: { name: "偵察", icon: SWORD },
  troops: { name: "強化", icon: HAMMER },
  defence: { name: "配置", icon: ICON.defence },
};
$("edit").innerHTML = `${ICON.defence}<b>配置を編集</b>`;
for (const b of BAR) {
  const el = $(b.el);
  el.innerHTML = `${b.icon}<b>${b.name}</b><kbd>${b.key.slice(-1)}</kbd>`;
  el.addEventListener("click", () => openStation(b.id));
}
// The kind training shows on 強化 as a bar filling, as the researcher at work shows beside Clash's Build.
$("cb-build").insertAdjacentHTML("beforeend", `<span class="cb-busy" hidden><i></i></span>`);

function drawBar() {
  const t = now();
  const cups = $("cb-cups");
  cups.hidden = !versus.on || versus.trophies === null;
  const ch = `${cupIcon(18)}<b>${versus.trophies ?? 0}</b>`;
  if (cups.dataset.html !== ch) cups.innerHTML = cups.dataset.html = ch;
  const sh = $("cb-shield");
  const left = versus.on ? Math.ceil((versus.shield - t) / 60_000) : 0;
  sh.hidden = left <= 0;
  const shh = `${shieldIcon(15)}<b>${left}分</b>`;
  if (!sh.hidden && sh.dataset.html !== shh) sh.innerHTML = sh.dataset.html = shh;
  const rh = `${resIcon()}<b>${profile.res}</b>`;
  const res = $("cb-res");
  if (res.dataset.html !== rh) res.innerHTML = res.dataset.html = rh;
  const busy = $("cb-build").querySelector<HTMLElement>(".cb-busy")!;
  const up = profile.up;
  busy.hidden = !up;
  if (up) busy.querySelector<HTMLElement>("i")!.style.width = `${Math.min(100, ((t - up.from) / (up.done - up.from)) * 100)}%`;
}

function hideTags() {
  for (const el of tags.values()) el.hidden = true;
  for (const el of levelTags.values()) el.hidden = true;
}

/** Each kind in the barracks' row, its level over its head while the player is near the row. */
const levelTags = new Map<number, HTMLElement>();
const ROW_NEAR = 10;
function drawRow() {
  const at = new THREE.Vector3();
  const p = camp.player;
  for (const s of camp.soldiers) {
    let el = levelTags.get(s.id);
    if (!el) {
      el = document.createElement("div");
      el.className = "stag lv";
      $("marks").appendChild(el);
      levelTags.set(s.id, el);
    }
    const text = `${kindIcon(s.kind, UI.ownLight)}<b>Lv${s.level}</b>`;
    if (el.dataset.text !== text) el.innerHTML = el.dataset.text = text;
    const far = Math.hypot(s.x - p.x, s.z - p.z);
    const sp = far < ROW_NEAR ? onScreen(at.set(s.x, eyeY(s) + 0.7, s.z)) : null;
    el.hidden = !sp;
    if (!sp) continue;
    el.style.left = `${sp.x}px`;
    el.style.top = `${sp.y}px`;
  }
}

// --- The map (M) ----------------------------------------------------------------------------------

const mapEl = $<HTMLCanvasElement>("map");
function toggleMap() {
  mapEl.hidden = !mapEl.hidden;
  if (!mapEl.hidden) drawMap();
}
/** The fort with the layout as it was placed, those down greyed, and where the player stands. */
function drawMap() {
  const p = raid.player;
  drawPlan(mapEl, window.innerWidth * 0.92, window.innerHeight * 0.92, {
    soldiers: raid.layout.soldiers.map((s, i) => ({ ...s, down: !alive(raid.soldiers[i]) })),
    entry: raid.entry,
    sight: false,
    player: { x: p.x, z: p.z, yaw: p.yaw },
  });
}

// --- The loop -----------------------------------------------------------------------------------

let acc = 0;
/** Seconds the game holds still after a kill, so it lands. */
let hitstop = 0;
let last = performance.now();
let manual = false;
let menuT = 0;

/** One tick of the camp: walking only, no fight; a landing still dips the view. */
function campTick() {
  stepCamp(camp, input);
  input.yaw = camp.player.yaw;
  input.pitch = camp.player.pitch;
  sound.events(camp);
  world.events(camp);
  if (reloadPress) reloadPress = input.reload = false;
  if (jumpTicks > 0) jumpTicks--;
}

function tick() {
  stepRaid(raid, input);
  // The aim's pull turns the body: the next tick's look starts from where it left it.
  input.yaw = raid.player.yaw;
  input.pitch = raid.player.pitch;
  events(raid.events);
  // A press holds until a tick has taken it: frames come faster than ticks on a quick screen.
  if (reloadPress) reloadPress = input.reload = false;
  if (jumpTicks > 0) jumpTicks--;
}

function draw(dt: number) {
  if (screen === "menu") {
    if (Math.floor(menuT) !== Math.floor(menuT + dt)) look();
    // The fort from the air, turning slowly, the layout's soldiers at their posts.
    menuT += dt;
    const a = menuT * 0.05;
    const cx = Math.sin(a) * 130, cz = -30 + Math.cos(a) * 130;
    world.look(cx, 95, cz, Math.atan2(-cx, -(-30 - cz)), -0.55);
  } else if (screen === "camp" || screen === "news") {
    // An upgrade finishing while the player walks the camp stands its soldier at the new level there and then.
    const p = finishUpgrade(profile, now());
    if (p !== profile) keepProfile(p);
    if (campRow()) soldiers.set(camp);
    world.follow(camp, dt, true);
    sound.frame(camp, world.camera, dt);
    if (screen === "camp") drawCamp(dt);
  } else {
    world.follow(raid, dt);
    sound.frame(raid, world.camera, dt);
    drawHud(dt);
  }
  soldiers.draw(dt);
  world.draw(dt);
  if (!mapEl.hidden) drawMap();
}

function frame(now: number) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (manual || document.hidden) return;
  if (screen === "raid") {
    readKeys();
    if (hitstop > 0) hitstop -= dt;
    else acc += dt;
    while (acc >= TICK) {
      tick();
      acc -= TICK;
    }
    if (raid.end && (endT += dt) > 1.2) finish();
  } else if (screen === "camp") {
    readKeys();
    acc += dt;
    while (acc >= TICK) {
      campTick();
      acc -= TICK;
    }
  } else acc = 0;
  draw(dt);
}

buildMenu();
showTab("attack");
preview();
toCamp(true);
fit();
requestAnimationFrame(frame);

// --- For scripts: start a raid, step it without the clock, stand somewhere, draw ------------------

declare global {
  interface Window {
    keep: {
      raid(layoutId: string, entry: number, seed?: number): void;
      menu(layoutId?: string, entry?: number): void;
      stand(x: number, y: number, z: number, yaw: number, pitch: number): void;
      step(input: Partial<RaidInput>, ms: number): Raid;
      draw(): void;
      map(on: boolean): void;
      result(): void;
      state(): Raid;
      touch(on: boolean): void;
      profile(p?: unknown): Profile;
      skip(ms: number): void;
      tab(t: "attack" | "scout" | "defence" | "troops"): void;
      pick(i: number): void;
      camp(back?: boolean): void;
      use(): void;
      near(): Station | null;
      versus(): { on: boolean; rival: Rival | null; trophies: number | null; attacked: Attacked[] };
      find(skip?: string): Promise<void>;
    };
  }
}
window.keep = {
  raid(id, e, s = 1) {
    manual = true;
    layout = id === OWN ? ownLayout(profile) : id.startsWith(RIVAL) && versus.rival ? rivalLayout(versus.rival) : LAYOUTS.find((l) => l.id === id) ?? LAYOUTS[0];
    entry = e;
    seed = s;
    raid = newRaid(layout, entry, seed);
    soldiers.set(raid);
    world.clear();
    sound.reset();
    input.yaw = raid.player.yaw;
    input.pitch = 0;
    freshHud();
    show("raid");
  },
  menu(id, e) {
    manual = true;
    if (id) {
      mode = "practice";
      layout = practice = LAYOUTS.find((l) => l.id === id) ?? practice;
    }
    if (e !== undefined) entry = e;
    toMenu();
    if (id) showTab("scout");
  },
  stand(x, y, z, yaw, pitch) {
    const p = (screen === "camp" ? camp : raid).player;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = p.vz = p.vy = 0;
    p.yaw = input.yaw = yaw;
    p.pitch = input.pitch = pitch;
  },
  step(inp, ms) {
    manual = true;
    Object.assign(input, { mx: 0, mz: 0, jump: false, sprint: false, crouch: false, fire: false, aim: false, reload: false }, inp);
    for (let t = 0; t < ms; t += TICK * 1000) (screen === "camp" ? campTick : tick)();
    if (screen === "camp") return camp;
    hitT = Math.max(0, hitT - ms / 1000);
    hurtT = Math.max(0, hurtT - ms / 1000);
    return raid;
  },
  draw() {
    world.shadowsNow();
    draw(TICK);
  },
  map(on) {
    mapEl.hidden = !on;
    if (on) drawMap();
  },
  result: finish,
  state: () => (screen === "camp" ? camp : raid),
  touch(on) {
    touching = on;
    $("touch").hidden = !(on && (screen === "raid" || screen === "camp"));
  },
  profile(p) {
    if (p !== undefined) keepProfile(parseProfile(p));
    look();
    return profile;
  },
  skip(ms) {
    skew += ms;
    look();
  },
  tab(t) {
    if (screen !== "menu") show("menu");
    showTab(t);
  },
  pick(i) {
    pick = i;
    drawMenu();
    look();
  },
  camp(back = false) {
    manual = true;
    toCamp(true, back);
  },
  use,
  near: () => stationNear(camp)?.id ?? null,
  versus: () => ({ on: versus.on, rival: versus.rival, trophies: versus.trophies, attacked: versus.attacked }),
  find: (skip) => findOpponent(skip),
};
