import * as THREE from "three";
import { blockPageGestures, setupTouch } from "../ringfall/touch";
import { KINDS, type Kind } from "./sim/kinds";
import { LAYOUTS, type Layout } from "./sim/layouts";
import { CORE, ENTRIES, WORLD } from "./sim/map";
import { TICK } from "./sim/player";
import { unlock } from "../ringfall/view/audio";
import { alive, BODY, CAPTURE, eyeY, GUN, guarded, lookScale, newRaid, stepRaid, type Raid, type RaidEvent, type RaidInput } from "./sim/raid";
import { drawPlan, type PlanFrame } from "./view/plan";
import { Soldiers } from "./view/soldiers";
import { Sound } from "./view/sound";
import { World } from "./view/world";
import { finishUpgrade, KIND_ORDER, newProfile, OWN, ownLayout, parseProfile, place, raidPay, settle, slotsUsed, startUpgrade, type Pay, type Profile } from "./meta/profile";
import { SPOTS } from "./sim/spots";
import { defenceRoom, defenceSlots, putOn, takes } from "./view/defence";
import { troopData, TROOP_ORDER } from "./view/troops";
import { findRival, readMe, reportAttack, sendDefence } from "./net";
import { localRival } from "./meta/bots";
import { postDefence, RIVAL, rivalLayout, trophyMove, type Attacked, type Rival } from "./meta/versus";
import { attackList, kindsOf, opponentData, tally } from "./view/versus";
import { GATE, newCamp, stationNear, stepCamp, TABLES, type Station } from "./sim/camp";
import { CampProps } from "./view/camp";
import "./style.css";
import {
  anchor,
  badge,
  bar,
  body,
  button,
  cards,
  chip,
  crosshair,
  damage,
  edge,
  heading,
  hurtArc,
  key,
  label,
  live,
  mark,
  mountUi,
  opponentCard,
  over,
  overlay,
  picture,
  directional,
  nearestThatWay,
  pin,
  placePin,
  editor,
  tray as slotTray,
  plate,
  row,
  screen as screenPart,
  setBar,
  setDown,
  setHurt,
  sheet,
  shown,
  signed,
  split,
  grow,
  stack,
  type Kid,
  stars,
  stat,
  state,
  touchPad,
  troopCard,
  type HitKind,
  type Live,
  type Mark,
  type OpponentCardData,
  type SetName,
  type TroopCardData,
} from "./ui";

/*
 * KEEP (a working title): an attack on an AI's layout, in first person (docs/keep/design.md).
 * The game opens in the camp, the keep's core hall walked with the rifle lowered (sim/camp.ts). Its
 * screens are laid out as Clash of Clans' (docs/keep/design.md, 画面の組み立て): 攻める (the gate) is the
 * battle menu, 対戦 and the record of the attacks on the player's defence, and 対戦 opens the
 * scouting screen, the target's plan with the way in chosen on it; 強化 (the barracks table)
 * raises the kinds' levels with 資材 (src/keep/meta/profile.ts) and opens 配置 (the plan table), the
 * player's soldiers put on the fort's posts. The raid is `stepRaid()` at 1/60 s; its result pays 資材
 * and goes home. All is saved in localStorage. Ringfall's touch controls stand in for the mouse on a phone.
 *
 * Every screen is put together from the parts library (src/keep/ui, docs/keep/ui/README.md): this
 * file hands the parts its values and writes no element or style of its own. The parts are drawn in
 * Apex's measured values (docs/keep/ui/measure.md).
 */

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
/** 対戦 while no opponent is found yet: nobody behind the plan, and nothing to attack. */
const SEEKING: Layout = { id: RIVAL, name: "", stars: 0, soldiers: [] };
/**
 * What the scouting screen attacks: the opponent found on 対戦, another player's defence found by
 * trophies (next or attack). Without a server it is one of the AI players, found here (`localRival()`).
 */
function target(): Layout {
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

// --- The set of values the parts are drawn in ---------------------------------------------------

const uiSet: SetName = "apex";
mountUi();

// --- The screens, put together once from the parts -------------------------------------------------

/** Each station's mark: the gate's sword, the barracks' soldier, the plan table's plan. */
const ICON: Record<Station, Mark> = { attack: "sword", troops: "troop", defence: "plan" };
type Tab = "attack" | "scout" | "troops" | "defence";
const TABS: Tab[] = ["attack", "scout", "troops", "defence"];
const TITLE: Record<Tab, { name: string; icon: Mark }> = {
  attack: { name: "攻める", icon: "sword" },
  scout: { name: "偵察", icon: "sword" },
  troops: { name: "強化", icon: "hammer" },
  defence: { name: "配置", icon: "plan" },
};
const named = <T extends HTMLElement>(e: T, id: string) => ((e.id = id), e);

// The camp, after Clash of Clans' home screen: the trophies top left, 資材 and the shield top right,
// 攻める bottom left as its Battle, 強化 bottom right as its Build (the kind training as a bar over
// it, as the researcher at work beside Clash's Build), the station within reach bottom middle.
const campCups = live<number | null>((t) => (t === null ? null : over([stat(t, { icon: "cup", step: 3 })])));
const campRes = live<number>((r) => stat(r, { icon: "res", step: 3 }));
const campShield = live<number>((m) => (m > 0 ? over([stat(`${m}分`, { icon: "shield", tone: "mine", step: 2 })]) : null));
const busyBar = bar(0, "gain", 1);
const busy = over([mark("clock"), busyBar], 1);
const useLive = live<{ id: Station; name: string } | null>((st) =>
  st ? button(st.name, { kind: "act", icon: ICON[st.id], key: "E", step: 3, id: "use", onPress: () => use() }) : null,
);
const lockHint = named(over([mark("mouse"), label("クリック", 2)]), "lock");
const campParts = [
  anchor("top-left", [campCups.el]),
  anchor("top-right", [over([campRes.el]), campShield.el]),
  anchor("bottom-left", [button("攻める", { kind: "act", icon: "sword", key: "1", step: 3, id: "cb-attack", onPress: () => openStation("attack") })]),
  anchor("bottom-right", [busy, button("強化", { icon: "hammer", key: "2", step: 3, id: "cb-build", onPress: () => openStation("troops") })]),
  anchor("bottom", [useLive.el]),
  anchor("centre", [lockHint]),
];
const BAR: { id: Station; key: string }[] = [
  { id: "attack", key: "Digit1" },
  { id: "troops", key: "Digit2" },
];

// The raid: the crosshair, the soldiers left by kind top left, the core's meter top middle, health
// bottom left, the rounds bottom right, and over the world where a hit came from.
const cross = crosshair();
const foes = live<[Kind, number][]>((fs) => row(fs.map(([k, n]) => chip(k, n, "enemy", n === 0))));
const coreBar = bar(0, "mine", 2);
const alarm = over([label("警報", 2, "warn")]);
const hpBar = bar(1, "mine", 2);
const ammo = live<{ n: string; low: boolean }>((a) => stat(a.n, { step: 3, unit: `/ ${GUN.mag}`, tone: a.low ? "loss" : undefined }));
const ammoBar = bar(1, "mine", 1);
const hurt = hurtArc();
const lowEdge = edge();
const raidParts = [
  lowEdge,
  hurt,
  anchor("centre", [cross]),
  anchor("top-left", [over([foes.el])]),
  anchor("top", [over([mark("core", "核"), coreBar]), alarm]),
  anchor("bottom-left", [over([label("体力", 2), hpBar])]),
  anchor("bottom-right", [over([ammo.el, ammoBar])]),
];
const mapPic = picture("地図");
const mapLayer = anchor("centre", [mapPic.el]);
const mapEl = named(mapPic.canvas, "map");

// The menu's four screens, each laid out for what it is for, after Clash of Clans'
// (docs/keep/design.md, 画面の組み立て): 攻める the battle menu (対戦 and the record of the attacks on
// the player's defence), 偵察 the target's plan with the way in chosen on it (やめる, 次へ and 攻める
// under the card), 強化 the barracks' cards with 配置を編集, 配置 the own plan with the tray beside it.
const bandStats: Live<{ cups: number | null; res: number }>[] = [];
function bandStat() {
  const l = live<{ cups: number | null; res: number }>((v) => row([v.cups === null ? null : stat(v.cups, { icon: "cup" }), stat(v.res, { icon: "res" })], "group"));
  bandStats.push(l);
  return l.el;
}
const versusTile = live<{ on: boolean; trophies: number }>((v) =>
  plate([
    stack(
      [
        row([mark("cup", undefined, 3), heading("対戦", 3)]),
        v.on ? stat(v.trophies, { icon: "cup", step: 4 }) : null,
        v.on
          ? row(
              [
                stack([label("核を取る"), stat(signed(trophyMove(true).attacker), { icon: "cup", tone: "gain" })]),
                stack([label("負ける"), stat(signed(trophyMove(false).attacker), { icon: "cup", tone: "loss" })], "in", "end"),
              ],
              "group",
              "between",
            )
          : null,
        button("相手を探す", { kind: "act", icon: "sword", step: 3, id: "find", onPress: () => showTab("scout") }),
      ],
      "group",
    ),
  ]),
);
const logTile = live<{ list: Attacked[]; shield: number; now: number } | null>((v) =>
  v
    ? plate([
        stack(
          [
            row([row([mark("shield", undefined, 3), heading("攻められた記録", 3)]), v.shield > 0 ? stat(`${v.shield}分`, { icon: "shield", tone: "mine", step: 1 }) : null], "in", "between"),
            attackList(v.list, v.now),
          ],
          "group",
        ),
      ])
    : null,
);
const scoutPic = picture("地図", true);
const opponent = live<OpponentCardData | "wait" | "none">((v) =>
  v === "wait" ? plate([label("相手を探しています", 2)]) : v === "none" ? plate([label("相手が見つかりません", 2)]) : opponentCard(v),
);
const nextB = button("次へ", { icon: "next", id: "next", onPress: () => findOpponent(versus.rival?.id) });
const goB = button("攻める", { kind: "act", icon: "sword", step: 3, id: "go" });
goB.addEventListener("pointerup", (e) => go(e.pointerType));
// Enter or Space on it (a pad's A): a click with no pointer behind it.
goB.addEventListener("click", (e) => void (e.detail === 0 && go("mouse")));
const troopCards = TROOP_ORDER.map((k) =>
  live<TroopCardData>((d) => troopCard({ ...d, press: d.press && { ...d.press, onPress: () => up(k) } })),
);
const defPic = picture("配置図", true);
const room = live<{ used: number; add?: number }>(defenceRoom);
const slots = slotTray({
  tap: (i) => holdKind(KIND_ORDER[i]),
  drag: (i, x, y) => carryKind(KIND_ORDER[i], x, y),
  drop: (i, x, y) => dropKind(KIND_ORDER[i], x, y),
});
const eraseB = live<boolean>((on) => button("消去モード", { icon: "erase", chosen: on, id: "erase", onPress: () => setErase(!erase) }));
const BODIES: Record<Tab, Kid[]> = {
  attack: [cards([versusTile.el, logTile.el])],
  scout: [
    split(
      [scoutPic.el],
      [
        named(opponent.el, "target"),
        grow([]),
        stack([goB, row([button("やめる", { id: "stop", onPress: () => toCamp() }), nextB], "in", "between")]),
      ],
    ),
  ],
  troops: [cards(troopCards.map((l) => l.el))],
  defence: [editor(defPic.el, slots.el, [room.el, eraseB.el])],
};
const FOOT: Partial<Record<Tab, Kid>> = {
  troops: button("配置を編集", { icon: "plan", id: "edit", onPress: () => showTab("defence") }),
};
const screens = Object.fromEntries(
  TABS.map((t) => [t, named(screenPart({ title: TITLE[t].name, icon: TITLE[t].icon, stats: bandStat(), foot: FOOT[t], onClose: () => toCamp() }, BODIES[t]), t)]),
) as Record<Tab, HTMLElement>;
// A pad's way round the battle menu (P-9): the arrows move the focus, Enter presses, Esc goes back.
for (const t of TABS) directional(screens[t]);

// The sheets over the world: paused, the raid's result, and the attacks since the player last looked.
const KEYS: [string, string][] = [
  ["WASD", "移動"],
  ["Shift", "走る"],
  ["Space", "跳ぶ"],
  ["C", "しゃがむ"],
  ["左", "撃つ"],
  ["右", "覗く"],
  ["R", "装填"],
  ["M", "地図"],
];
const keyRows = (ks: [string, string][]) => stack(ks.map(([k, w]) => row([key(k), label(w, 2)])));
const pauseKeys = live<boolean>((t) => (t ? null : row([keyRows(KEYS.slice(0, 4)), keyRows(KEYS.slice(4))], "group")));
const resumeB = button("続ける", { kind: "act", step: 3, id: "resume" });
resumeB.addEventListener("pointerup", (e) => {
  show("raid");
  if (e.pointerType === "mouse") canvas.requestPointerLock();
});
const pauseLayer = anchor("centre", [
  sheet("止めています", [pauseKeys.el, stack([resumeB, button("広間へ戻る", { id: "quit", onPress: () => toCamp(true, true) })])]),
]);
interface ResultView {
  won: boolean;
  stars: number;
  name: string;
  downs: number;
  total: number;
  capture: number;
  pay: number | null;
  core: number;
  cups: number | null;
}
const result = live<ResultView | null>((v) =>
  v
    ? sheet(
        v.won ? "核 · 制圧" : "倒れた",
        [
          stack(
            [
              row([stars(v.stars, 3, 2), heading(v.name, 2)]),
              row([label("倒した", 2), stat(`${v.downs} / ${v.total}`, { step: 3 })], "in", "between"),
              row([mark("core", "核"), bar(v.capture, v.won ? "gain" : "loss", 2)]),
              v.pay === null ? null : row([stat(`+${v.pay}`, { icon: "res", tone: "gain", step: 3 }), v.core ? stat(`+${v.core}`, { icon: "core", step: 2 }) : null], "group"),
              v.cups === null ? null : stat(signed(v.cups), { icon: "cup", tone: v.cups < 0 ? "loss" : "gain", step: 3 }),
            ],
            "group",
          ),
          button("広間へ戻る", { kind: "act", step: 3, id: "back", onPress: () => toCamp(true, true) }),
        ],
        undefined,
        v.won ? "gain" : "loss",
      )
    : null,
);
const resultLayer = named(anchor("centre", [result.el]), "result");
const news = live<{ list: Attacked[]; now: number }>((v) => {
  const t = tally(v.list);
  return sheet("留守の間に", [
    row(
      [
        stat(t.taken, { icon: "core", tone: "loss", step: 3 }),
        stat(t.held, { icon: "shield", tone: "mine", step: 3 }),
        stat(signed(t.delta), { icon: "cup", tone: t.delta < 0 ? "loss" : "gain", step: 3 }),
      ],
      "group",
    ),
    attackList(v.list, v.now),
    button("OK", { kind: "act", step: 3, id: "news-ok", onPress: () => show("camp") }),
  ]);
});
const newsLayer = named(anchor("centre", [news.el]), "news");

const touchEl = touchPad({ use: "使う" });
// P-4: the touch controls over the HUD and the map, under the camp's buttons, the screens and the sheets.
const root = overlay(uiSet, [...raidParts, mapLayer, touchEl, ...campParts, ...TABS.map((t) => screens[t]), pauseLayer, resultLayer, newsLayer]);
document.body.append(root);

/** A thing pinned to a point of the world, under the HUD's own parts. */
const pinned = (kids: Kid[]) => {
  const p = pin(kids);
  root.prepend(p);
  return p;
};

const fit = () => {
  world.resize(window.innerWidth, window.innerHeight);
  if (screen === "menu") drawMenu();
};
window.addEventListener("resize", fit);

/** Which of the overlay's parts each screen shows. */
function show(s: Screen) {
  screen = s;
  // A finger down as the screen changes lets go: nothing walks or fires on into the next one.
  fingers.release();
  for (const t of TABS) shown(screens[t], s === "menu" && tab === t);
  for (const e of raidParts) shown(e, s === "raid" || s === "pause" || s === "result");
  for (const e of campParts) shown(e, s === "camp");
  shown(pauseLayer, s === "pause");
  shown(resultLayer, s === "result");
  shown(newsLayer, s === "news");
  shown(touchEl, touching && (s === "raid" || s === "camp"));
  state(root, "camp", s === "camp");
  state(root, "touch", touching);
  props.show(s === "camp" || s === "news");
  if (s !== "camp") hideTags();
  if (s !== "raid") hideMarks();
  shown(mapLayer, false);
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
/*
 * The defence tab is Clash of Clans' Layout Editor (P-7): a slot dragged onto a post puts it there,
 * a soldier dragged to another post moves (the one there swapping in), 消去モード sends a soldier
 * pressed back to the slots, and a slot pressed without a drag is held for a press on a post.
 */
/** The kind held from the slots, waiting for a press on a post. */
let heldKind: Kind | null = null;
/** 消去モード: a press on a soldier takes it off. */
let erase = false;
/** What is being carried: a kind from the slots (`from` null) or the soldier of post `from`, and where it is over the plan. */
let drag: { kind: Kind; from: number | null; at: { x: number; y: number } | null; keys?: boolean } | null = null;
/** The post a drag would let go on. */
let hover: number | null = null;
/** A level whose time has come stands; the screens' 資材 and cards follow. */
function look() {
  const p = finishUpgrade(profile, now());
  if (p !== profile) keepProfile(p);
  const t = now();
  for (const l of bandStats) l.set({ cups: versus.on ? versus.trophies : null, res: profile.res });
  campRes.set(profile.res);
  syncDefence();
  TROOP_ORDER.forEach((k, i) => troopCards[i].set(troopData(profile, k, t)));
  showRoom();
  slots.set(defenceSlots(profile), heldKind ? KIND_ORDER.indexOf(heldKind) : null);
  eraseB.set(erase);
}
function up(k: Kind) {
  keepProfile(startUpgrade(profile, k, now()));
  look();
}
/** A change to the defence kept, the soldiers behind the menu standing where it put them. */
function commit(p: Profile) {
  if (p === profile) return;
  keepProfile(p);
  layout = ownLayout(profile);
  preview();
  look();
}
/** The barracks' room, with what the kind carried from the slots or held would take (CoC's army capacity). */
function showRoom() {
  const k = drag && drag.from === null ? drag.kind : heldKind;
  room.set({ used: slotsUsed(profile.defence), add: k ? KINDS[k].slots : undefined });
}
function holdKind(k: Kind) {
  erase = false;
  heldKind = heldKind === k ? null : k;
  drawMenu();
  look();
}
function setErase(on: boolean) {
  erase = on;
  heldKind = null;
  drawMenu();
  look();
}
/** The post under a point of the page that takes `kind` (lifted off post `from`), within `reach` CSS pixels. */
function postAt(cx: number, cy: number, kind: Kind | null, from: number | null, reach: number): number | null {
  if (!planFrame || tab !== "defence") return null;
  const r = defPic.canvas.getBoundingClientRect();
  const x = cx - r.left, y = cy - r.top;
  const ok = kind ? takes(profile, kind, from === null ? null : SPOTS[from].id) : null;
  let near: number | null = null, nd = reach;
  SPOTS.forEach((s, i) => {
    if (ok && !ok[i]) return;
    const d = Math.hypot(planFrame!.px(s.x) - x, planFrame!.pz(s.z) - y);
    if (d < nd) [near, nd] = [i, d];
  });
  return near;
}
/** A finger's reach for a press on a post, and the wider pull of a drag let go near one. */
const PRESS = 30, PULL = 48;
function carryKind(k: Kind, x: number, y: number) {
  erase = false;
  heldKind = null;
  // Over the plan the soldier is drawn on it at the plan's scale, as CoC draws a building dragged
  // out of the slots on the village; off it, the slot's mark follows the finger.
  const r = defPic.canvas.getBoundingClientRect();
  const over = x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  if (over) slots.carry(null);
  drag = { kind: k, from: null, at: over ? { x: x - r.left, y: y - r.top } : null };
  hover = postAt(x, y, k, null, PULL);
  drawMenu();
}
function dropKind(k: Kind, x: number, y: number) {
  const to = postAt(x, y, k, null, PULL);
  drag = null;
  hover = null;
  if (to !== null) commit(putOn(profile, k, SPOTS[to].id, null));
  drawMenu();
  look();
}
// --- Other players: the defence kept on the server, an opponent found, the attacks on ours -------

/** What the server told of other players. `on` goes false once it is not there (no server, no
 * database, offline): the screens show no trophies and no record, and 相手を探す finds one of the AI
 * players here, its result kept by nobody. */
const versus = { on: true, rival: null as Rival | null, finding: false, none: false, trophies: null as number | null, attacked: [] as Attacked[], shield: 0 };
let sentDefence = "";
let sending: Promise<unknown> = Promise.resolve();
function versusOff() {
  if (!versus.on) return;
  versus.on = false;
  // An opponent the server found is not attacked without it: one of the AI players stands in.
  versus.rival = null;
  if (screen === "menu" && tab === "scout") {
    layout = target();
    preview();
  }
  drawVersus();
  wantOpponent();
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
  if (versus.finding) return;
  versus.finding = true;
  versus.none = false;
  versus.rival = null;
  drawVersus();
  let r: Rival | "none" | null = null;
  if (versus.on) {
    await syncDefence();
    r = versus.on ? await findRival(skip) : null;
    if (r === null) versusOff();
  }
  versus.finding = false;
  r ??= localRival(skip);
  if (r === "none") versus.none = true;
  else versus.rival = r;
  // Only on the scouting screen: never into a raid started meanwhile.
  if (screen === "menu" && tab === "scout") {
    layout = target();
    preview();
  }
  drawVersus();
}
/** The scouting screen opened: an opponent found unless one is waiting. */
function wantOpponent() {
  if (tab === "scout" && !versus.rival && !versus.finding) findOpponent();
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
  news.set({ list: fresh, now: now() });
  markSeen();
  if (document.pointerLockElement) document.exitPointerLock();
  show("news");
}
/** Minutes of the shield left, 0 with none. */
const shieldLeft = () => (versus.on ? Math.max(0, Math.ceil((versus.shield - now()) / 60_000)) : 0);
/** What the server told, wherever it shows: the trophies, 対戦's tile and the record on the battle menu, the target on the scouting screen. */
function drawVersus() {
  const cups = versus.on ? versus.trophies : null;
  campCups.set(cups);
  for (const l of bandStats) l.set({ cups, res: profile.res });
  // Without a server no trophies move: 対戦 is only its button.
  versusTile.set({ on: versus.on, trophies: versus.trophies ?? 0 });
  logTile.set(versus.on && versus.attacked.length ? { list: versus.attacked, shield: shieldLeft(), now: now() } : null);
  nextB.disabled = versus.finding;
  goB.disabled = target() === SEEKING;
  opponent.set(versus.finding ? "wait" : versus.rival ? opponentData(versus.rival, versus.on) : versus.none ? "none" : "wait");
  if (screen === "menu") drawMenu();
}

// --- The menu: which layout, which way in --------------------------------------------------------

let tab: Tab = "attack";
function showTab(t: Tab) {
  tab = t;
  heldKind = null;
  erase = false;
  drag = null;
  hover = null;
  for (const u of TABS) shown(screens[u], screen === "menu" && t === u);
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

let planFrame: PlanFrame | null = null;
/** The plan of the screen showing, at the size its picture has. */
function planPic() {
  return tab === "defence" ? defPic : tab === "scout" ? scoutPic : null;
}
function drawMenu() {
  const pic = planPic();
  // Only 偵察 and 配置 have a plan.
  if (!pic) return void (planFrame = null);
  if (tab !== "defence") {
    planFrame = drawPlan(pic.canvas, pic.el.clientWidth, pic.el.clientHeight, { soldiers: layout.soldiers, entry, sight: true });
    return;
  }
  showRoom();
  const kind = drag?.kind ?? heldKind;
  const ok = kind ? takes(profile, kind, drag?.from != null ? SPOTS[drag.from].id : null) : null;
  const posts = SPOTS.map((s, i) => ({ x: s.x, z: s.z, empty: !profile.defence[s.id], takes: ok ? ok[i] : undefined }));
  const lifted = drag?.from != null && (drag.at || drag.keys) ? drag.from : undefined;
  planFrame = drawPlan(pic.canvas, pic.el.clientWidth, pic.el.clientHeight, {
    soldiers: layout.soldiers,
    entry,
    sight: true,
    posts,
    hover: hover ?? undefined,
    lifted,
    carry: drag?.at ? { kind: drag.kind, ...drag.at } : undefined,
    erase,
    view: fill(FORT, pic.el.clientWidth, pic.el.clientHeight),
    own: true,
  });
}

/** Shows the chosen layout behind the menu, its soldiers standing at their posts. */
function preview() {
  raid = newRaid(layout, entry, seed);
  soldiers.set(raid);
  world.clear();
  drawMenu();
}

/** The editor shows the fort: its posts, its core and its ways in, a margin round them. */
const FORT = (() => {
  const pts = [...SPOTS, ...ENTRIES, CORE];
  const m = 10;
  return {
    x0: Math.max(WORLD.x0, Math.min(...pts.map((p) => p.x)) - m),
    x1: Math.min(WORLD.x1, Math.max(...pts.map((p) => p.x)) + m),
    z0: Math.max(WORLD.z0, Math.min(...pts.map((p) => p.z)) - m),
    z1: Math.min(WORLD.z1, Math.max(...pts.map((p) => p.z)) + m),
  };
})();

/**
 * The fort's view widened to the picture's shape, so the plan fills the screen edge to edge (CoC's
 * editor shows the village across the whole screen) with the ground round the fort at the sides.
 */
function fill(v: typeof FORT, w: number, h: number): typeof FORT {
  if (!w || !h) return v;
  const vw = v.x1 - v.x0, vh = v.z1 - v.z0, want = w / h;
  if (vw / vh < want) {
    const half = (vh * want) / 2, mid = (v.x0 + v.x1) / 2;
    const x0 = Math.max(WORLD.x0, mid - half), x1 = Math.min(WORLD.x1, mid + half);
    return { ...v, x0, x1 };
  }
  const half = vw / want / 2, mid = (v.z0 + v.z1) / 2;
  return { ...v, z0: Math.max(WORLD.z0, mid - half), z1: Math.min(WORLD.z1, mid + half) };
}

// 偵察: a press on the plan picks the nearest way in (where Clash of Clans' troops are put down).
scoutPic.canvas.addEventListener("pointerdown", (e) => {
  if (!planFrame || planPic() !== scoutPic) return;
  const rect = scoutPic.canvas.getBoundingClientRect();
  const x = e.clientX - rect.left, y = e.clientY - rect.top;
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

// 偵察 from the arrows (P-9): with the plan focused they choose the nearest way in that way, and past
// the last one the focus goes on to the screen's buttons.
const dot = (x: number, y: number) => new DOMRect(x, y, 0, 0);
const WAY: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
scoutPic.canvas.addEventListener("keydown", (e) => {
  const way = WAY[e.code];
  if (!way || !planFrame || planPic() !== scoutPic) return;
  const f = planFrame;
  const at = (i: number) => dot(f.px(ENTRIES[i].x), f.pz(ENTRIES[i].z));
  const others = ENTRIES.map((_, i) => i).filter((i) => i !== entry);
  const k = nearestThatWay(at(entry), others.map((i) => ({ box: at(i) })), way[0], way[1]);
  if (k === null) return;
  entry = others[k];
  preview();
  e.preventDefault();
});

// 配置: a press on a soldier in 消去モード takes it off, on a post with a kind held puts it there,
// and on a soldier picks it up to be dragged to another post (Clash of Clans' editor).
let pressAt: { x: number; y: number } | null = null;
defPic.canvas.addEventListener("pointerdown", (e) => {
  if (!planFrame || planPic() !== defPic) return;
  const i = postAt(e.clientX, e.clientY, null, null, PRESS);
  const on = i === null ? undefined : profile.defence[SPOTS[i].id];
  if (erase) {
    if (i !== null && on) commit(place(profile, SPOTS[i].id, null));
    return;
  }
  if (heldKind) {
    if (i !== null) {
      const p = putOn(profile, heldKind, SPOTS[i].id, null);
      if (p !== profile) heldKind = null;
      commit(p);
      drawMenu();
      look();
    }
    return;
  }
  if (i === null || !on) return;
  drag = { kind: on, from: i, at: null };
  pressAt = { x: e.clientX, y: e.clientY };
  defPic.canvas.setPointerCapture(e.pointerId);
});
defPic.canvas.addEventListener("pointermove", (e) => {
  if (!drag || drag.from === null || !pressAt) return;
  if (!drag.at && Math.hypot(e.clientX - pressAt.x, e.clientY - pressAt.y) < 6) return;
  const r = defPic.canvas.getBoundingClientRect();
  drag.at = { x: e.clientX - r.left, y: e.clientY - r.top };
  hover = postAt(e.clientX, e.clientY, drag.kind, drag.from, PULL);
  if (hover === drag.from) hover = null;
  drawMenu();
});
const letGo = () => {
  if (!drag || drag.from === null) return;
  const d = drag;
  const to = hover;
  drag = null;
  hover = null;
  pressAt = null;
  if (d.at && to !== null) commit(putOn(profile, d.kind, SPOTS[to].id, SPOTS[d.from!].id));
  drawMenu();
};
defPic.canvas.addEventListener("pointerup", letGo);

// 配置 from a pad (P-9), the same presses as a pointer's: with the plan focused the arrows step to the
// nearest post that way of those a press would act on, Enter or Space (A) presses it, and Esc (B) lets
// go of what is held. Nothing held, a soldier pressed is picked up, and the next press puts it down.
/** The posts a press on the plan would act on now. */
function keyPosts(): number[] {
  const kind = drag?.kind ?? heldKind;
  if (kind) {
    const ok = takes(profile, kind, drag?.from != null ? SPOTS[drag.from].id : null);
    return SPOTS.flatMap((_, i) => (ok[i] && i !== drag?.from ? [i] : []));
  }
  return SPOTS.flatMap((s, i) => (profile.defence[s.id] ? [i] : []));
}
/** The chosen post kept if a press still acts on it, else the first that does. */
function keyHover() {
  const list = keyPosts();
  hover = hover !== null && list.includes(hover) ? hover : (list[0] ?? null);
  drawMenu();
}
/** Esc (a pad's B) on 配置 lets go of what is held, wherever the focus is; false with nothing held. */
function letGoHeld(): boolean {
  if (!heldKind && !erase && !drag) return false;
  heldKind = null;
  erase = false;
  drag = null;
  if (document.activeElement === defPic.canvas) keyHover();
  look();
  return true;
}
/** Steps the chosen post to the nearest of `keyPosts()` toward (dx, dy) on the plan; false with none that way. */
function keyStep(dx: number, dy: number): boolean {
  const list = keyPosts();
  if (!planFrame || !list.length) return false;
  if (hover === null || !list.includes(hover)) return (hover = list[0]), true;
  const f = planFrame;
  const at = (i: number) => dot(f.px(SPOTS[i].x), f.pz(SPOTS[i].z));
  const others = list.filter((i) => i !== hover);
  const k = nearestThatWay(at(hover), others.map((i) => ({ box: at(i) })), dx, dy);
  if (k === null) return false;
  hover = others[k];
  return true;
}
function keyPress() {
  const i = hover;
  if (i === null) return keyHover();
  const on = profile.defence[SPOTS[i].id];
  if (erase) {
    if (on) commit(place(profile, SPOTS[i].id, null));
  } else if (heldKind) {
    const p = putOn(profile, heldKind, SPOTS[i].id, null);
    if (p !== profile) heldKind = null;
    commit(p);
  } else if (drag?.keys && drag.from !== null) {
    commit(putOn(profile, drag.kind, SPOTS[i].id, SPOTS[drag.from].id));
    drag = null;
  } else if (on) {
    drag = { kind: on, from: i, at: null, keys: true };
  }
  keyHover();
  look();
}
defPic.canvas.addEventListener("keydown", (e) => {
  if (planPic() !== defPic) return;
  if (WAY[e.code]) {
    // Past the last post that way the arrow goes on to the screen's buttons (directional()).
    if (!keyStep(...WAY[e.code])) return;
    drawMenu();
  } else if (e.code === "Enter" || e.code === "Space") keyPress();
  else if (!(e.code === "Escape" && letGoHeld())) return;
  e.preventDefault();
  e.stopPropagation();
});
defPic.canvas.addEventListener("focus", () => {
  if (defPic.canvas.matches(":focus-visible")) keyHover();
});
defPic.canvas.addEventListener("blur", () => {
  if (drag?.keys) drag = null;
  if (!drag) hover = null;
  drawMenu();
});
defPic.canvas.addEventListener("pointercancel", () => {
  hover = null;
  letGo();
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
  showTab(tab);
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
    for (const p of levelTags.values()) p.el.remove();
    levelTags.clear();
  } else campRow();
  // What the raid left on the HUD (the low-health edge, a hit's arc, numbers and bars over robots) goes.
  clearMarks();
  hitT = hurtT = 0;
  hitKill = false;
  aimToggle = false;
  setDown(adsB, false);
  soldiers.set(camp);
  world.clear();
  sound.reset();
  props.setPlan(ownLayout(profile).soldiers);
  input.yaw = camp.player.yaw;
  input.pitch = camp.player.pitch;
  show("camp");
  look();
  drawVersus();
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
    paid = { raid, pay: raidPay(raid, layout), cups: rival && versus.on ? trophyMove(end.won).attacker : 0 };
    keepProfile(settle(finishUpgrade(profile, now()), paid.pay));
    if (rival) {
      // Another player's defence is attacked once: its result goes to the server (when there is one), and the next go finds another.
      if (versus.on)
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
  result.set({
    won: end.won,
    stars: layout.stars,
    name: layout.name,
    downs: end.downs,
    total,
    capture: raid.capture,
    pay: layout.id === OWN ? null : pay.total,
    core: pay.core,
    cups: rival && versus.on ? paid.cups : null,
  });
  show("result");
  // Its one button takes the focus, so a pad's A (Enter) presses it (P-9).
  document.getElementById("back")?.focus({ preventScroll: true });
}

// --- Keys, mouse and fingers ----------------------------------------------------------------------

const held = new Set<string>();
let jumpTicks = 0;
let reloadPress = false;
let aimToggle = false;
const touchMove = { x: 0, z: 0 };

window.addEventListener("keydown", (e) => {
  if (screen === "menu" && e.code === "Escape") {
    // Back, once nothing is held on 配置 (P-9).
    if (!(tab === "defence" && letGoHeld())) toCamp();
    return;
  }
  if (screen === "news") {
    if (e.code === "Enter" || e.code === "Escape" || e.code === "Space") show("camp");
    return;
  }
  if (screen === "camp") {
    if (e.code === "KeyE") use();
    const b = BAR.find((b) => b.key === e.code);
    if (b) openStation(b.id);
    if (e.code === "Tab") e.preventDefault();
    held.add(e.code);
    return;
  }
  // The battle menu has no keys of its own: directional() moves the focus (P-9).
  if (screen === "menu") return;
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
const adsB = $("t-ads");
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
    setDown(adsB, aimToggle);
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
interface NumView {
  sum: number;
  kind: HitKind;
  tag: string;
}
interface Num extends NumView {
  pin: HTMLElement;
  view: Live<NumView>;
  id: number;
  at: THREE.Vector3;
  age: number;
  crit: boolean;
  front: boolean;
}
let nums: Num[] = [];
const bars = new Map<number, { el: HTMLElement; bar: HTMLElement }>();
const projected = new THREE.Vector3();

function numShow(n: Num) {
  n.kind = n.crit ? "crit" : n.tag ? "flank" : n.front ? "front" : "plain";
  n.view.set({ sum: Math.round(n.sum), kind: n.kind, tag: n.tag });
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
    numShow(n);
    return;
  }
  const view = live<NumView>((v) => damage(v.sum, v.kind, v.tag || undefined));
  const m: Num = { pin: pinned([view.el]), view, id: e.id, at: new THREE.Vector3(e.x, e.y, e.z), age: 0, sum: e.dmg, crit: e.head, tag, front: e.facing === "front", kind: "plain" };
  numShow(m);
  nums.push(m);
}

/** Where a point of the world falls on the screen, in pixels, or null behind the camera. */
function onScreen(v: THREE.Vector3): { x: number; y: number } | null {
  projected.copy(v).project(world.camera);
  if (projected.z > 1) return null;
  return { x: (projected.x * 0.5 + 0.5) * innerWidth, y: (-projected.y * 0.5 + 0.5) * innerHeight };
}

function clearMarks() {
  for (const n of nums) n.pin.remove();
  nums = [];
  for (const b of bars.values()) b.el.remove();
  bars.clear();
  setHurt(hurt, 0, 0);
  state(lowEdge, "low", false);
  state(cross, "hit", false);
  state(cross, "kill", false);
  state(cross, "aim", false);
}
/** The raid's marks off the screen while another screen shows. */
function hideMarks() {
  for (const n of nums) placePin(n.pin, null);
  for (const b of bars.values()) placePin(b.el, null);
}

function drawMarks(dt: number) {
  nums = nums.filter((n) => {
    n.age += dt;
    if (n.age > NUM_LIFE) {
      n.pin.remove();
      return false;
    }
    const sp = onScreen(n.at);
    placePin(n.pin, sp && { x: sp.x + 18, y: sp.y - 20 - n.age * 50 }, Math.min(1, (NUM_LIFE - n.age) * 4));
    return true;
  });
  const at = new THREE.Vector3();
  for (const s of raid.soldiers) {
    const want = alive(s) && s.lastHit < BAR_SHOW;
    let b = bars.get(s.id);
    if (!want) {
      if (b) {
        b.el.remove();
        bars.delete(s.id);
      }
      continue;
    }
    if (!b) {
      const hb = bar(1, "enemy", 1);
      b = { el: pinned([hb]), bar: hb };
      bars.set(s.id, b);
    }
    const sp = onScreen(at.set(s.x, eyeY(s) + 0.6, s.z));
    placePin(b.el, sp);
    if (sp) setBar(b.bar, s.hp / s.maxHp);
  }
}
let hurtT = 0;
let hurtAngle = 0;

/** The HUD as a raid starts: the layout's chips, nothing hit or hurt yet. */
function freshHud() {
  hitT = hurtT = 0;
  hitKill = false;
  clearMarks();
  aimToggle = false;
  setDown(adsB, false);
  shown(alarm, false);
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
        numShow(n);
      }
    } else if (e.type === "hurt") {
      hurtT = 0.7;
      hurtAngle = Math.atan2(e.fx - raid.player.x, -(e.fz - raid.player.z)) - raid.player.yaw;
    } else if (e.type === "alarm") shown(alarm, true);
  }
}

function drawHud(dt: number) {
  const hp = Math.max(0, raid.hp) / BODY.hp;
  setBar(hpBar, hp, hp < 0.35 ? "loss" : "mine");
  state(lowEdge, "low", hp < 0.35);
  const reloading = raid.reloading > 0;
  ammo.set({ n: reloading ? "··" : String(raid.ammo), low: raid.ammo <= 6 && !reloading });
  setBar(ammoBar, reloading ? 1 - raid.reloading / GUN.reload : raid.ammo / GUN.mag);
  foes.set(kindsOf(raid.layout).map(([k]) => [k, raid.soldiers.filter((s) => s.kind === k && alive(s)).length]));
  // The core's meter: lit while on it, red while a soldier still stands by it.
  const p = raid.player;
  const on = Math.hypot(p.x - CORE.x, p.z - CORE.z) < CAPTURE.r && p.y < 2;
  const blocked = on && guarded(raid);
  setBar(coreBar, raid.capture, blocked ? "loss" : on ? "gain" : "mine");
  shown(alarm, raid.alarm);
  // The hit mark, and the red arc toward whoever hit.
  hitT = Math.max(0, hitT - dt);
  state(cross, "hit", hitT > 0);
  state(cross, "kill", hitT > 0 && hitKill);
  if (hitT <= 0) hitKill = false;
  state(cross, "aim", input.aim);
  hurtT = Math.max(0, hurtT - dt);
  setHurt(hurt, hurtAngle, Math.min(1, hurtT * 2));
  drawMarks(dt);
}

// --- The camp's HUD: the station within reach, and each station's name over it -----------------

const tags = new Map<Station, HTMLElement>();
const TAG_AT: { id: Station; name: string; x: number; y: number; z: number }[] = [
  ...TABLES.map((t) => ({ id: t.id, name: t.name, x: (t.x0 + t.x1) / 2, y: 1.7, z: (t.z0 + t.z1) / 2 })),
  { id: GATE.id, name: GATE.name, x: GATE.x, y: 3.7, z: GATE.z },
];
/** Within this far a station's name shows over it. */
const TAG_FAR = 22;

function drawCamp(dt: number) {
  const near = stationNear(camp);
  props.draw(dt, near?.id ?? null);
  useLive.set(near ? { id: near.id, name: near.name } : null);
  shown(lockHint, !touching && document.pointerLockElement !== canvas && !near);
  const at = new THREE.Vector3();
  const p = camp.player;
  for (const t of TAG_AT) {
    let el = tags.get(t.id);
    if (!el) {
      el = pinned([over([mark(ICON[t.id]), label(t.name, 2)])]);
      tags.set(t.id, el);
    }
    const far = Math.hypot(t.x - p.x, t.z - p.z);
    const sp = far < TAG_FAR && near?.id !== t.id ? onScreen(at.set(t.x, t.y, t.z)) : null;
    placePin(el, sp, Math.min(1, (TAG_FAR - far) / 6));
  }
  drawRow();
  drawBar();
}

/** The camp's corners (2_ui.ts): the trophies, 資材, the shield, and the kind training over 強化. */
function drawBar() {
  const t = now();
  campCups.set(versus.on ? versus.trophies : null);
  campShield.set(shieldLeft());
  campRes.set(profile.res);
  const u = profile.up;
  shown(busy, !!u);
  if (u) setBar(busyBar, Math.min(1, (t - u.from) / (u.done - u.from)));
}

function hideTags() {
  for (const el of tags.values()) placePin(el, null);
  for (const p of levelTags.values()) placePin(p.el, null);
}

/** Each kind in the barracks' row, its level over its head while the player is near the row. */
const levelTags = new Map<number, { el: HTMLElement; view: Live<{ kind: Kind; level: number }> }>();
const ROW_NEAR = 10;
function drawRow() {
  const at = new THREE.Vector3();
  const p = camp.player;
  for (const s of camp.soldiers) {
    let t = levelTags.get(s.id);
    if (!t) {
      const view = live<{ kind: Kind; level: number }>((v) => over([stat(`Lv${v.level}`, { icon: v.kind, tone: "mine", step: 2 })]));
      t = { el: pinned([view.el]), view };
      levelTags.set(s.id, t);
    }
    t.view.set({ kind: s.kind, level: s.level });
    const far = Math.hypot(s.x - p.x, s.z - p.z);
    placePin(t.el, far < ROW_NEAR ? onScreen(at.set(s.x, eyeY(s) + 0.7, s.z)) : null);
  }
}

// --- The map (M) ----------------------------------------------------------------------------------

const mapOn = () => !mapLayer.hidden;
function toggleMap() {
  shown(mapLayer, !mapOn());
  if (mapOn()) drawMap();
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
  if (mapOn()) drawMap();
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
      lineup(d?: number, level?: number): void;
      menu(entry?: number): void;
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
      /** Where post `i` stands on the page (client pixels), on the defence tab. */
      post(i: number): { x: number; y: number; kind: Kind | null } | null;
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
  /**
   * Every kind in a row on the open sand south of the fort, `d` metres ahead of the player at the
   * south entry and facing them, for the shots that compare how the kinds look (docs/keep/design.md).
   */
  lineup(d = 12, level = 1) {
    const row: Layout = {
      id: "lineup", name: "並び", stars: 0,
      soldiers: KIND_ORDER.map((kind, i) => ({ kind, x: (i - (KIND_ORDER.length - 1) / 2) * 3.2, y: 0, z: ENTRIES[0].z - d, yaw: Math.PI, level })),
    };
    LAYOUTS.push(row);
    try {
      window.keep.raid("lineup", 0, 1);
    } finally {
      LAYOUTS.pop();
    }
    // The drone hovers low over its spot, so it stands in the row's picture.
    for (const s of raid.soldiers) if (s.kind === "drone") (s.x -= 9), (s.y = 2.2);
  },
  menu(e) {
    manual = true;
    if (e !== undefined) entry = e;
    toMenu();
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
    shown(mapLayer, on);
    if (on) drawMap();
  },
  result: finish,
  state: () => (screen === "camp" ? camp : raid),
  touch(on) {
    touching = on;
    show(screen);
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
  post(i) {
    if (!planFrame || tab !== "defence") return null;
    const r = defPic.canvas.getBoundingClientRect();
    return { x: r.left + planFrame.px(SPOTS[i].x), y: r.top + planFrame.pz(SPOTS[i].z), kind: profile.defence[SPOTS[i].id] ?? null };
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
