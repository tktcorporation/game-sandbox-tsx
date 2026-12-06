import { PLAYER } from "../sim/config";
import { roadCard } from "./goals";
import { attacksHtml, playAttack } from "./attacks";
import { aiSalt, cachedHoldings, neighboursFor, sendLayouts } from "../island-net";
import { isContestedShore, neighbourNameByCode } from "../meta/neighbours";
import { jumpNodes, jumpTargets, sortieTargets, type SortieTarget } from "../meta/sortie";
import { ammoIcon, armorIcon, entryIcon, coinIcon, dmgIcon, magIcon, rateIcon, checkIcon, coreIcon, factoryIcon, flagIcon, hideoutIcon, clockIcon, depotIcon, gunIcon, healIcon, issueIcon, lockIcon, pinIcon, pouchIcon, robotIcon, SIDE, stashIcon, turretIcon, upIcon } from "./icons";
import { AMMO, AMMO_KINDS, FACTORY, FACTORY_TOP, HEAL_KINDS, HEALS as HEAL_SPECS, HIDEOUT, PLATE, RARITY, VALUABLES, WEAPONS, type EnemyKind, type ModuleId, type Rarity, type ValuableKind, type WeaponKind, type AmmoKind } from "../sim/config";
import { type Kit } from "../sim/state";
import { CAMP, DEPOTS, ENTRIES, entryOf, HOME_REGION, NODES, nodeIndex, POIS, UNLOCKS, poiIndex, poiRegion, REGIONS, regionOf, type EntryId, type NodeId, type PoiId, type RegionId, type StationId } from "../sim/map";
import { ammoFor, ammoShort, armed, build, buildBuying, keepParcels, buildFactory, buy, buyAmmo, buyPrice, fillAmmo, canBuild, canBuildFactory, shortPrice, factoryNeeded, nextFactory, canStartIn, emptyLoadout, FIRST_ENTRY, isStarter, issuedHeals, healCount, healRoom, kitPicks, needsOrganize, stashUsed, recallLoadout, sell, sellPrice, sellRes, startsIn, takeKit, wanted, wares, type Item, type Loadout, type Profile, type Settlement } from "../meta/profile";
// buyPrice / canStartIn used by sourceGuide
import { maxLevel, MODULES, nextLevel, pouchSlots, sources, stashCap, stillNeeded, type Hideout, type Source } from "../meta/hideout";
import { saveProfile } from "../meta/storage";
import { departDepots, islandHolds, playerNodes, shopRarity, unlocked } from "../meta/island";
import { rivalOf } from "../sim/holds";
import { SignalPanel } from "./signal";
import { LeaguePanel } from "./league";
import { DefencePanel } from "./defence";
import { logLine, type IslandLogEntry } from "../meta/island-sync";
import { CAMP_NEXT, frontNodes, groundNodes, NEIGHBOURS, ownNodes } from "../sim/front";
import { nodeRow } from "./row";
import { sfx } from "./sfx";
import { rarityText } from "./palette";
import { islandDay } from "../meta/days";
import { collect } from "../meta/income";
import { buildClock, NEWS_KEEP, PLAN_GOAL, PHRASE, ROBOT_NAME, TERM, aiLabel, lineHtml, lostTodayLine, nextAttack, nextFront, nextFrontCapture, nextRooting, pushNews, relayOf, parcelsBackLine, shieldLine, trophyLine } from "./copy";
import { TROPHY, clampTrophies, defenceWin, rivalTrophies, trophiesTable } from "../meta/trophies";
import { markBest } from "../meta/trophy-road";
import { rootClock, rootsLeft } from "../meta/rooting";
import { rootingNext, shieldedBy } from "./map";
import { buildLeft, buildShare, finishBuild, plannedHideout, type Building } from "../meta/building";
import { guardOn, OUTER_GUARD, shieldRemainingMs } from "../meta/outer-guard";

const RARITY_CSS = ["var(--r0)", "var(--r1)", "var(--r2)", "var(--r3)"];

/** The robots' kinds by name, for the factory. */
const ENEMY_NAME: Record<EnemyKind, string> = ROBOT_NAME;

/** The front node nearest `from` (camp wake by default — same pick as the objective with no contract). */
export function frontPickFor(p: Profile, from: { x: number; z: number } = CAMP.wake): { name: string; x: number; z: number } | null {
  const front = frontNodes(islandHolds(p), rootsLeft(p, Date.now()));
  const near = NODES.map((n, i) => ({ n, i }))
    .filter(({ i }) => front[i])
    .sort((a, b) => Math.hypot(a.n.x - from.x, a.n.z - from.z) - Math.hypot(b.n.x - from.x, b.n.z - from.z))[0];
  return near ? { name: near.n.name, x: near.n.x, z: near.n.z } : null;
}

/**
 * First sessions name 核 · 制圧 on the next hand,
 * until the player holds a node.
 */
export function teachFrontCapture(p: Profile): boolean {
  return ownNodes(islandHolds(p)) === 0;
}

/** The holding the camp suggests attacking: the first (nearest trophies) a sortie can set out to from a core the player holds, or null. */
export function sortieTopFor(p: Profile): SortieTarget | null {
  return sortieTargets(neighboursFor(p), aiSalt(), islandDay(p), p.trophies ?? TROPHY.start, p.raided ?? [], cachedHoldings()).find((t) => p.poiState[t.id]?.state === "own") ?? null;
}

/** The holding of whoever took one of the player's in this 島の知らせ line, to attack back (やり返す), or null. */
export function revengeFor(p: Profile, line: string): SortieTarget | null {
  if (!line.includes(TERM.lostHolding)) return null;
  return sortieTargets(neighboursFor(p), aiSalt(), islandDay(p), p.trophies ?? TROPHY.start, p.raided ?? [], cachedHoldings()).find((t) => line.startsWith(`${t.ownerName}に`)) ?? null;
}

/**
 * キャンプでの「次の一手」を決定する。
 * 施設育成が可能ならそれを案内し、なければ出撃（前線制圧・攻める）を促す。
 */
export function nextHandFor(p: Profile): string {
  // 倉庫の整理 waits before any sortie or build tip.
  if (needsOrganize(p)) return PHRASE.nextOrganize;
  // First sessions: 前線の核 · 制圧 before workshop shopping (game-design-review A).
  if (teachFrontCapture(p)) {
    const pick = frontPickFor(p);
    return pick ? nextFrontCapture(pick.name) : PHRASE.nextGate;
  }
  if (canBuildFactory(p)) return PHRASE.nextFactoryRaise;
  // 倉庫を含む隠れ家設備は作業場で上げる（工場は工場）。
  if (MODULES.some((m) => canBuild(p, m))) return PHRASE.nextWorkshopRaise;
  const sortie = sortieTopFor(p);
  if (sortie) return nextAttack(sortie.hubName);
  const pick = frontPickFor(p);
  if (pick) return nextFront(pick.name);
  // The front waits on a node taking root: the one that roots soonest, and its time left.
  const left = rootsLeft(p, Date.now());
  const soon = left.reduce((a, l, i) => (l > 0 && (a < 0 || l < left[a]) ? i : a), -1);
  return soon >= 0 ? nextRooting(NODES[soon].name, rootClock(left[soon])) : PHRASE.nextGate;
}

/** Whether the camp tip is an attack hand (one beat of juice, no new key). */
export const tipIsDefence = (tip: string) => tip.includes(TERM.attack);

export function itemName(i: Item): string {
  switch (i.t) {
    case "weapon":
      return `${WEAPONS[i.kind].name} ${RARITY.names[i.rarity]}`;
    case "armor":
      return `アーマー Lv${i.tier}`;
    case "heal":
      return HEAL_SPECS[i.kind].label;
    case "valuable":
      return VALUABLES[i.kind].label;
  }
}

/**
 * Warehouse used / cap with a fill bar. When full, warn colour and an optional lock-note
 * (売るか、作業場で倉庫を上げる) beside the count.
 */
export function capMeter(used: number, cap: number, note = ""): string {
  const full = cap > 0 && used >= cap;
  const p = cap > 0 ? Math.min(1, used / cap) : 1;
  const lock = note ? `<span class="lock-note cap-note">${lockIcon()}${note}</span>` : "";
  return `<span class="cap-line${full ? " full" : ""}">${stashIcon()}${used} / ${cap}${lock}</span><span class="cap-meter${full ? " full" : ""}" style="--p:${p.toFixed(3)}" aria-hidden="true"><i></i></span>`;
}

/** Full-warehouse lock copy for the count line (empty when not full). */
export function warehouseFullNote(p: Pick<Profile, "stash" | "hideout">): string {
  if (stashUsed(p) < stashCap(p.hideout)) return "";
  return nextLevel(p.hideout, "storage") ? PHRASE.warehouseFullRaise : PHRASE.warehouseFullSell;
}

/** The gauges' full lengths: a shot's damage, shots a minute, the magazine. */
const STAT_FULL = { dmg: 100, rate: 900, mag: 30 };

/**
 * A weapon's numbers at a rarity, from its spec, as three gauges with their marks: damage a shot
 * (pellets together), shots a minute, the magazine. The number stands beside each bar, so two
 * weapons compare by length and read exactly.
 */
export function weaponStats(kind: WeaponKind, rarity: Rarity): string {
  const w = WEAPONS[kind];
  const dmg = Math.round(w.dmg * RARITY.dmg[rarity]);
  const rate = Math.round(60 / w.interval);
  const mag = Math.round(w.mag * RARITY.mag[rarity]);
  const g = (mark: string, v: number, full: number, text: string, label: string) => `<span class="g" title="${label}" style="--v:${Math.min(1, v / full).toFixed(2)}">${mark}<span class="bar"></span><span class="n">${text}</span></span>`;
  return `<span class="wstats">${g(dmgIcon(), dmg * w.pellets, STAT_FULL.dmg, `${dmg}${w.pellets > 1 ? `×${w.pellets}` : ""}`, "威力")}${g(rateIcon(), rate, STAT_FULL.rate, `${rate}`, "毎分")}${g(magIcon(), mag, STAT_FULL.mag, `${mag}`, "弾倉")}</span>`;
}

/** What the hideout's unbuilt levels and the factory's still ask for, by kind. */
interface Needs {
  hideout: Record<ValuableKind, number>;
  factory: Record<ValuableKind, number>;
}

/**
 * An item's line under its name, in names and numbers: a weapon's class and numbers, armour's
 * shield, a heal's mark (blue shield, green health) and amount, and for a valuable the hideout's and
 * the factory's count of it still to use (`need`). 
 */
function itemNote(i: Item, need?: Needs): string {
  switch (i.t) {
    case "weapon":
      return `<span class="wclass">${WEAPONS[i.kind].label}</span>${weaponStats(i.kind, i.rarity)}`;
    case "valuable": {
      const h = need?.hideout[i.kind] ?? 0;
      const f = need?.factory[i.kind] ?? 0;
      return [h ? `${hideoutIcon()}${TERM.hideout} ${h}` : "", f ? `${factoryIcon()}${TERM.factory} ${f}` : ""].filter(Boolean).join("・");
    }
    case "armor":
      return `シールド ${PLAYER.shieldByTier[i.tier]}`;
    case "heal": {
      const h = HEAL_SPECS[i.kind];
      return `${healIcon(h.shield)}${h.amount ? `+${h.amount}` : "MAX"}`;
    }
  }
}

/**
 * The trader's rarities the nodes held do not open yet, one row each over the wares (as a trader's
 * locked level in an extraction shooter): a lock, the rarity's name in its colour, and the nodes
 * that open it (blue held, red the enemy's).
 */
function lockedTiers(p: Profile): string {
  const best = shopRarity(p);
  const mine = playerNodes(p);
  return ([1, 2, 3] as Rarity[])
    .filter((r) => r > best)
    .map((r) => {
      const by = NODES.filter((n) => UNLOCKS[n.id].shop === r).map((n) => `<em${mine.includes(n.id) ? ' class="mine"' : ""}>${esc(n.name)}</em>`);
      return `<div class="item locked" style="--c:${RARITY_CSS[r]}">${lockIcon()}<span style="color:${rarityText(RARITY_CSS[r])}">${RARITY.names[r]}</span><small class="by">${by.join("")}</small></div>`;
    })
    .join("");
}

/** An item's colour: its rarity's, gold for a key or a tool, white for a heal. */
export const itemColor = (i: Item) =>
  rarityText(itemShade(i));

/** An item's rarity colour as it stands (the epic's own purple); `itemColor()` is it for a name in text. */
const itemShade = (i: Item) =>
  i.t === "weapon" ? RARITY_CSS[i.rarity] : i.t === "armor" ? RARITY_CSS[i.tier] : i.t === "valuable" ? RARITY_CSS[VALUABLES[i.kind].rarity] : "var(--white)";

/** Player-facing type headers (棚・屋台・整理). Existing kit / objective words only. */
export const ITEM_SECTION: Record<Item["t"], string> = {
  weapon: "武器",
  armor: "アーマー",
  heal: "回復",
  valuable: "回収品",
};

export type StashRow = { item: Item; index: number[] };

/** Weapons and armour are listed one by one; heals and valuables are counted. */
export function rows(stash: Item[]): StashRow[] {
  const out: StashRow[] = [];
  stash.forEach((item, n) => {
    if (item.t === "heal" || item.t === "valuable") {
      const row = out.find((r) => r.item.t === item.t && (r.item as { kind: string }).kind === item.kind);
      if (row) return void row.index.push(n);
    }
    out.push({ item, index: [n] });
  });
  const order = { weapon: 0, armor: 1, heal: 2, valuable: 3 };
  // The starter weapons head the weapons.
  return out.sort((a, b) => order[a.item.t] - order[b.item.t] || Number(isStarter(b.item)) - Number(isStarter(a.item)));
}

/** Inserts a type header before each new `Item.t` group (order from `rows`). */
export function withSectionHeaders(list: StashRow[], rowHtml: (row: StashRow) => string): string {
  let last: Item["t"] | null = null;
  return list
    .map((row) => {
      const head = row.item.t !== last ? `<h4 class="item-section">${ITEM_SECTION[row.item.t]}</h4>` : "";
      last = row.item.t;
      return head + rowHtml(row);
    })
    .join("");
}

/**
 * Each hideout module's mark. The same mark stands where the module's effect shows elsewhere (the
 * shelves' issued heals, the stash's count, the trader's materials, the shelves' radio report, the
 * pouch's slots), so the card says where an upgrade grows.
 */
const MODULE_ICON: Record<ModuleId, () => string> = { infirmary: () => issueIcon(), storage: () => stashIcon(), pouch: () => pouchIcon() };

/**
 * One number an upgrade's level sets, as its mark (and a short name where several share a mark) and
 * its value drawn by `show`, which picks out what grew since `was` (the level before).
 */
interface Gauge {
  key: string;
  mark: string;
  label?: string;
  n: number;
  show: (n: number, was?: number) => string;
  /** Left out where it is 0 and was 0 (a robot kind or a heal not given yet). */
  hideZero?: boolean;
}

const num = (n: number, was?: number) => `<b class="n${was !== undefined && n !== was ? " gain" : ""}">${n}</b>`;
/** Slots as boxes in the pouch's colour, the ones added since `was` lit. */
const slotBoxes = (n: number, was = n) => `<span class="boxes">${Array.from({ length: n }, (_, i) => `<i class="seg pouch${i >= was ? " gain" : ""}" style="--n:1"></i>`).join("")}</span>`;

/** A gauge's value and what grew since `was`. */
const gaugeHtml = (g: Gauge, was?: Gauge) =>
  g.hideZero && !g.n && !was?.n
    ? ""
    : `<span class="gauge${was && was.n !== g.n ? " up" : ""}">${g.mark}${g.label ? `<small>${esc(g.label)}</small>` : ""}${g.show(g.n, was?.n)}</span>`;

/** The gauges that change from `a` to `b`, each as was → now with the gain lit; null where nothing changes. */
function deltaHtml(a: Gauge[], b: Gauge[]): string {
  return b
    .map((g) => {
      const was = a.find((x) => x.key === g.key);
      if (was && was.n === g.n) return "";
      return `<span class="delta">${g.mark}${g.label ? `<small>${esc(g.label)}</small>` : ""}<span class="was">${was ? was.show(was.n) : num(0)}</span><i class="to"></i><span class="now">${g.show(g.n, was?.n ?? 0)}</span></span>`;
    })
    .join("");
}

/**
 * The ladder of an upgrade's levels: each level's gauges with what that level added lit, the levels
 * built ticked and dimmed, the current one marked, the next one lit.
 */
function ladder(levels: Gauge[][], lv: number): string {
  return `<ol class="ladder">${levels
    .map((g, n) => {
      const cls = n < lv ? "done" : n === lv ? "cur" : n === lv + 1 ? "next" : "later";
      const mark = n <= lv ? checkIcon() : n === lv + 1 ? upIcon() : "";
      return `<li class="${cls}"><b>Lv${n}</b><span>${g.map((x, i) => gaugeHtml(x, n ? levels[n - 1][i] : undefined)).join("")}</span><i>${mark}</i></li>`;
    })
    .join("")}</ol>`;
}

const $ = (id: string) => document.getElementById(id)!;

/** An item as its mark in its colour: a gun, armour or a key. */
/** A starter weapon's mark before its name: a pin, since it stays in the stash. "" for anything else. */
const starterMark = (i: Item | undefined) => (isStarter(i) ? `<i class="starter">${pinIcon()}</i>` : "");

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const yen = (n: number) => n.toLocaleString("ja-JP");

/** The panel each camp station opens: the panel's title and whether the stash's column stands beside its own. */
const PANELS: Record<StationId, { title: string; stash: boolean }> = {
  stash: { title: TERM.stashShelf, stash: true },
  shop: { title: TERM.traderStall, stash: true },
  workshop: { title: TERM.workshop, stash: false },
  factory: { title: TERM.factory, stash: false },
  signal: { title: TERM.signal, stash: false },
};

/**
 * A place the departure's map offers: a way in or a depot switched on. `open`: it may be chosen
 * (a way in known, a depot a node held opens a start from); `on`: it is chosen.
 */
export interface StartPoint {
  kind: "entry" | "depot";
  id: string;
  name: string;
  x: number;
  z: number;
  region: RegionId;
  open: boolean;
  on: boolean;
}

/**
 * A place on the departure's map a raid may not start from, shown in the column beside the map
 * when tapped, without becoming the start: a way in not known, a depot whose node is not held, or
 * a region with neither.
 */
export interface LockedPick {
  kind: StartPoint["kind"] | "region";
  id: string;
}

/** Why a start is shut and how to open it: its name, the reason in a few words (the confirm says it), and a line for each way to open it. */
export interface LockHint {
  name: string;
  why: string;
  /** Each line as HTML: marks, and names escaped. */
  how: string[];
}

/** The forward bases of a region (`UNLOCKS[].depart`): held next to the player's ground, each opens a start from its depot while it still takes root. */
const departNodesIn = (region: RegionId): PoiId[] => regionOf(region).pois.filter((p) => p in UNLOCKS && UNLOCKS[p as keyof typeof UNLOCKS].depart);

/**
 * How a region with no start opens, a line each: walking in a raid over each of its crossings
 * (`Region.reach`) to one of its ways in and getting off alive, or a depot opened by a node held.
 */
/** The way to a way in, as marks: a region, the crossing, the way in dashed (not known yet). */
const ARROW = `<i class="to">›</i>`;
/** Reaching a way in and coming home alive: the dashed ring turns solid. */
const LEARN = `<span class="how">${entryIcon(false)}到着${ARROW}生還${ARROW}${entryIcon()}</span>`;

/** How a region with no start opens, as HTML lines of marks: each crossing walked, then the depots that open a start there. */
function regionHow(region: RegionId): string[] {
  const r = regionOf(region);
  const walks = (r.reach ?? []).map((c) => `<span class="how">${esc(regionOf(c.from).name)}${ARROW}${esc(c.by)}${ARROW}${entryIcon(false)}${esc(entryOf(c.to).name)}</span>`);
  const depots = departNodesIn(region).map((d) => esc(POIS[poiIndex(d)].name));
  return [...walks, ...(walks.length ? [LEARN] : []), ...(depots.length ? [`<span class="how">${coreIcon(SIDE.own)}${depots.join("・")}${ARROW}${depotIcon()}</span>`] : [])];
}
/** A raid the camp hands over to start: the kit taken, where, and from which start. */
export interface Launch {
  kit: Kit;
  region: RegionId;
  seed: number;
  from?: PoiId;
  entry: EntryId;
  /** 「攻める」hub chosen at the gate (TKT-218 star scoring). */
  attack?: { id: NodeId; owner: string; N: number; M: number };
}

/**
 * Where a valuable is found, as a line: the POIs whose bins hold it most often (with the
 * chance per bin and region), then the likeliest other place.
 */
export function whereLine(kind: ValuableKind): string {
  const all = sources(kind);
  const bins = all.filter((s) => s.from === "bin").slice(0, 3);
  const other = all.find((s) => s.from !== "bin");
  // 製錬所 · 港湾地帯 30% — region helps find it on the map.
  const say = (s: Source) => {
    const pct = Math.round(Math.min(1, s.share) * 100);
    const region = s.region ? ` · ${esc(s.region)}` : "";
    return `<span class="src">${esc(s.where)}${region}<b>${pct}%</b></span>`;
  };
  return [...bins, ...(other ? [other] : [])].map(say).join("");
}

/**
 * Full どこで取れる block: bins with region, vault + key hint, the trader's price.
 * Reachable regions (canStartIn) come first; locked ones get a padlock note.
 */
export function sourceGuide(kind: ValuableKind, p: Profile): string {
  const all = sources(kind);
  const open = (s: Source) => {
    if (!s.poi) return true;
    return canStartIn(p, poiRegion(s.poi).id);
  };
  const ranked = [...all].sort((a, b) => Number(open(b)) - Number(open(a)) || b.share - a.share);
  const rows = ranked
    .map((s) => {
      const pct = Math.round(Math.min(1, s.share) * 100);
      const region = s.region ? ` · ${esc(s.region)}` : "";
      const lock = s.poi && !open(s) ? ` ${lockIcon()}` : "";
      const map =
        s.poi && open(s)
          ? `<button type="button" class="src-map" data-act="src-map" data-poi="${s.poi}" data-kind="${kind}">${TERM.seeOnMap}</button>`
          : "";
      return `<div class="src-row${s.poi && !open(s) ? " locked" : ""}"><span>${esc(s.where)}${region}${lock}<b>${pct}%</b></span>${map}</div>`;
    })
    .join("");
  const buy = `<div class="src-row trader">${TERM.traderStall}で買える <b>${buyPrice({ t: "valuable", kind }).toLocaleString("ja-JP")}</b></div>`;
  const isGoal = p.goal === kind;
  const goalBtn = `<button type="button" class="src-goal${isGoal ? " on" : ""}" data-act="set-goal" data-kind="${kind}">${isGoal ? TERM.goalActive : TERM.setGoal}</button>`;
  return `<div class="src-guide" data-kind="${kind}"><small>${TERM.whereFound}</small>${rows}${buy}${goalBtn}</div>`;
}

/**
 * The camp's station panels between raids: the stash and the loadout for the next raid (the
 * shelves), the start chosen on the departure map (a way in of a region, or a depot already on),
 * the trader, and the hideout (the workshop). One panel is open at a time. It changes only the
 * profile; a raid starts from the kit, the region and the way in or depot `launch()` hands over.
 */
export class Hub {
  /** The station whose panel is open, or null with none open. */
  station: StationId | null = null;
  /** The loadout for the next raid: the last one picked again while the stash holds it (`recallLoadout()`), always with a weapon (`armed()`). */
  private load: Loadout = emptyLoadout();
  private region: RegionId;
  /** The way in of `region` chosen on the departure map, when not a depot; null when the region is open only through a depot. */
  private entry: EntryId | null;
  /** A depot start instead of a way in; null for a way in. */
  private from: PoiId | null = null;
  /** The shut start the departure shows beside its map (`peek()`), or null; never the start itself. */
  private peeked: LockedPick | null = null;
  /** The hideout module opened to show what its next level takes. */
  private module: ModuleId | null = null;
  /** A stash row a module still needs, pressed once to sell: the next press sells it. Not `armed()` (loadout weapons). */
  private sellConfirm = "";
  /** Whether the factory's ladder of every level is unfolded. */
  private factoryLadder = false;
  /** The second's tick that moves a build's time left while its panel is open (`watchBuild()`); 0 with none. */
  private buildTick = 0;
  /** The factory's tab: its level (what it makes, the next level) or 守り (where its pieces stand on each holding). */
  private factoryTab: "level" | "defence" = "level";
  /** Valuable whose どこで取れる guide is open in a cost row (null = none). */
  private sourceKind: ValuableKind | null = null;
  /** The workshop's chip pressed for where its valuable is found: the module's card it stands on, and the kind. */
  private sourceAt: { m: ModuleId; kind: ValuableKind } | null = null;
  /**
   * POI to frame on the departure map after 地図で見る (consumed by main / depart).
   * Cleared once the departure opens on it.
   */
  focusPoi: PoiId | null = null;
  /**
   * The holding of another player the signal station pointed at (やり返す, an island's holdings): the
   * departure names the core of the player's island a sortie to it sets out from. Gone once departed or turned back.
   */
  reach: { id: NodeId; owner: string; ownerName: string } | null = null;
  /** The holding the last departure set out for (`reach` as it left): its owner leads that core's choices, however many hold the node. */
  sought: { id: NodeId; owner: string } | null = null;
  /** The signal station's top section, which draws itself (`#hub-exped`). */
  private exped: SignalPanel;
  /** The signal station's league (`#hub-league`). */
  private league: LeaguePanel;
  /** The factory's 守り: how each holding's defence is laid out (`#hub-defence`). */
  private defence: DefencePanel;
  /** The island's news from the server (its log), as lines for the signal station, and whether it has shown them. */
  private news: IslandLogEntry[] = [];
  private newsSeen = true;

  constructor(
    public profile: Profile,
    private closed: () => void,
  ) {
    this.region = profile.region;
    this.entry = this.entryIn(profile.region);
    this.load = recallLoadout(profile);
    this.fixStart();
    this.exped = new SignalPanel(
      () => this.profile,
      (p) => {
        // The island's sync can move the trophies: the league is sent them again and read anew.
        const before = this.profile.trophies;
        this.set(p);
        if (this.station === "signal" && p.trophies !== before) this.league.resend();
      },
      (n) => this.takeNews(n),
    );
    this.league = new LeaguePanel(() => this.profile);
    this.defence = new DefencePanel(
      () => this.profile,
      (p) => {
        this.set(p);
        this.sendLayouts();
      },
    );
    $("hub").addEventListener("keydown", (e) => this.league.key(e));
    $("hub").addEventListener("click", (e) => {
      const tab = (e.target as HTMLElement).closest<HTMLElement>("[data-hub-tab]");
      if (tab?.dataset.hubTab) {
        this.setTab(tab.dataset.hubTab as "stash" | "side");
        return;
      }
      const el = (e.target as HTMLElement).closest<HTMLElement>("[data-act]");
      if (el && !(el as HTMLButtonElement).disabled) {
        const act = el.dataset.act!;
        // 地図で見る carries both the POI and the valuable kind (set goal + open depart).
        if (act === "src-map") {
          this.act(act, el.dataset.poi ?? "", el.dataset.kind ?? "");
          return;
        }
        if (act === "revenge") {
          this.act(act, el.dataset.arg ?? "");
          return;
        }
        const arg = el.dataset.arg ?? el.dataset.kind ?? el.dataset.poi ?? "";
        // A workshop chip carries its card (arg) and its valuable (kind).
        this.act(act, arg, el.dataset.arg !== undefined ? (el.dataset.kind ?? "") : "");
      }
    });
  }

  /** Narrow layout: which column is shown (stash | side). Wide layout ignores this. */
  private hubTab: "stash" | "side" = "side";

  /** The pending send of the layouts: a few presses in a row go as one request. */
  private layoutsTimer: ReturnType<typeof setTimeout> | null = null;

  /** Tells the player's island how its holdings' defence is now laid out, once the presses settle (docs/ringfall/defence-layout.md). */
  private sendLayouts() {
    if (this.layoutsTimer) clearTimeout(this.layoutsTimer);
    this.layoutsTimer = setTimeout(() => {
      this.layoutsTimer = null;
      void sendLayouts(this.profile.layout);
    }, 1500);
  }

  private setTab(tab: "stash" | "side", sound = true) {
    this.hubTab = tab;
    $("hub-cols").dataset.tab = tab;
    $("hub-tab-stash").classList.toggle("on", tab === "stash");
    $("hub-tab-side").classList.toggle("on", tab === "side");
    if (sound) sfx.tab();
  }

  open(station: StationId) {
    this.station = station;
    this.load = this.fit(this.load);
    $("hub").hidden = false;
    $("hub-side").scrollTop = 0;
    $("hub-stash").scrollTop = 0;
    // The narrow layout opens on the station's own column (持っていく物, 買う): the stash is the other tab.
    this.setTab("side", false);
    sfx.tab();
    if (station === "signal") this.newsSeen = true;
    this.render();
    if (station === "signal") {
      this.exped.open();
      this.league.open();
    }
  }

  /** 島の知らせの控えを Profile に足して保存する（リザルトと同じ文・最新 NEWS_KEEP 件）。`set` は呼ばない（上書きで消えないように）。 */
  recordNews(lines: readonly string[]) {
    const news = pushNews(this.profile.news ?? [], lines);
    if (news.join("\0") === (this.profile.news ?? []).join("\0")) return;
    this.profile = { ...this.profile, news };
    saveProfile(this.profile);
  }

  /** The league section drawn from `board` as the server might send it (the shots gate); false when it does not read. */
  showLeague(board: unknown): boolean {
    return this.league.show(board);
  }

  /** Takes the island's news from the server (its log's new entries): the signal station lists them and its mark tells of them until it is opened. */
  takeNews(entries: readonly IslandLogEntry[]) {
    if (!entries.length) return;
    this.news = [...entries, ...this.news].slice(0, NEWS_KEEP);
    this.recordNews(entries.map(logLine));
    this.newsSeen = this.station === "signal";
    // News that comes while the signal station is open is drawn at once, apart from its top section (and the code being typed there).
    const el = this.station === "signal" ? document.getElementById("hub-signal-news") : null;
    if (el) el.innerHTML = this.signalNews();
    const rec = this.station === "signal" ? document.getElementById("hub-attacks") : null;
    if (rec) rec.innerHTML = this.attacksList();
  }

  /**
   * Defence trophies for wiped entries already listed in 島の知らせ (AI raid path).
   * Each wipe awards the attacker's M (`defenceWin`). Sync path awards the same in `applySync`
   * — do not call both for one wipe.
   * Returns the delta for the results' trop-line, or null when nothing moved.
   */
  awardDefence(wipes: readonly { by: { code: string } }[]): { before: number; after: number; defended: number } | null {
    if (!wipes.length) return null;
    const before = this.profile.trophies ?? TROPHY.start;
    const table = trophiesTable(neighboursFor(this.profile));
    let defended = 0;
    for (const w of wipes) {
      const foe = rivalTrophies(w.by.code, before, table);
      defended += defenceWin(foe, before);
    }
    if (!defended) return null;
    const after = clampTrophies(before + defended);
    if (after === before) return null;
    // トロフィーの道: the peak is kept for the next settle to pay (meta/trophy-road.ts).
    this.profile = { ...this.profile, trophies: after, road: markBest(this.profile.road, after) };
    this.recordNews([trophyLine(before, after, 0, 0, defended)]);
    saveProfile(this.profile);
    return { before, after, defended };
  }

  /**
   * The AI players' attacks on the holdings while the player was away (`awayFor()`): the profile as
   * they left it, their lines in 島の知らせ, a trophy line for what was lost and the defences paid.
   * Null when nothing came.
   */
  takeAway(r: { profile: Profile; news: IslandLogEntry[]; lost: number }): { lines: string[]; before: number; after: number; lost: number; defended: number } | null {
    const before = this.profile.trophies ?? TROPHY.start;
    this.update(r.profile);
    saveProfile(this.profile);
    if (!r.news.length) return null;
    this.takeNews(r.news);
    const lines = r.news.map(logLine);
    if (r.lost) this.recordNews([trophyLine(before, this.profile.trophies ?? TROPHY.start, 0, r.lost, 0)]);
    // Held with no star won (守りきった): the attacker pays; a star won without the core costs it instead (`lost`).
    const def = this.awardDefence(r.news.filter((e) => e.t === "wiped" && !e.stars));
    return { lines, before, after: this.profile.trophies ?? TROPHY.start, lost: r.lost, defended: def?.defended ?? 0 };
  }

  /**
   * A level whose time is up stands (meta/building.ts): looked at whenever the camp draws its marks,
   * with no timer of its own. True when one stood.
   */
  standBuilt(now = Date.now()): boolean {
    if (!this.profile.building || buildLeft(this.profile, now) > 0) return false;
    this.update(this.profile);
    sfx.deliver();
    if (this.station === "workshop" || this.station === "factory") this.render();
    return true;
  }

  /** While the workshop or the factory is open on a build, its time left and bar move each second; the panel is drawn again when it stands. */
  private watchBuild() {
    const on = !!this.profile.building && (this.station === "workshop" || this.station === "factory");
    if (!on) {
      if (this.buildTick) clearInterval(this.buildTick);
      this.buildTick = 0;
      return;
    }
    if (this.buildTick) return;
    this.buildTick = window.setInterval(() => {
      if (this.standBuilt()) return;
      const now = Date.now();
      for (const el of document.querySelectorAll<HTMLElement>("#hub [data-build-left]")) el.textContent = buildClock(buildLeft(this.profile, now));
      for (const el of document.querySelectorAll<HTMLElement>("#hub .build-meter")) el.style.setProperty("--p", buildShare(this.profile, now).toFixed(3));
    }, 1000);
  }

  /** Collects 拠点の収入 the holdings made up to `now` into the cash (meta/income.ts): the credits collected. */
  collectIncome(now = Date.now()): number {
    const { credits, stores } = collect(this.profile.stores, this.profile.poiState, now);
    this.update({ ...this.profile, stores, cash: this.profile.cash + credits });
    saveProfile(this.profile);
    return credits;
  }

  /** Takes a profile the server's answer changed (the holds, the log read), keeping the loadout. */
  update(p: Profile) {
    this.set(p);
    // The signal station open shows the profile as it now stands.
    if (this.station === "signal") this.exped.redraw();
  }

  /** `tell`: let the camp know, so it takes the controls back. */
  close(tell = true) {
    if (this.station === null) return;
    this.station = null;
    this.watchBuild();
    this.module = null;
    this.factoryLadder = false;
    this.sourceKind = null;
    this.sourceAt = null;
    this.sellConfirm = "";
    this.exped.cancel();
    this.league.cancel();
    // A field typed in (the signal station's island code) gives up the keys with the panel.
    if (document.activeElement instanceof HTMLElement && $("hub").contains(document.activeElement)) document.activeElement.blur();
    $("hub").hidden = true;
    if (tell) this.closed();
  }

  private set(given: Profile) {
    this.profile = this.parcelsBack(finishBuild(given, Date.now()));
    saveProfile(this.profile);
    this.load = this.fit(this.load);
  }

  /** A holding lost since the profile last stood: its 島の守り come back to the stash, with a line in 島の知らせ (決定 B: the owner's things are never taken). */
  private parcelsBack(p: Profile): Profile {
    const r = keepParcels(this.profile, p);
    return r.back.length ? { ...r.profile, news: pushNews(r.profile.news ?? [], [parcelsBackLine(r.back.length)]) } : r.profile;
  }

  /** Takes a profile settled after a raid: the last loadout picked again from the stash, the start kept where the profile allows it. */
  reload(given: Profile) {
    this.profile = this.parcelsBack(finishBuild(given, Date.now()));
    this.load = recallLoadout(this.profile);
    this.fixStart();
  }

  /** The next raid's weapons, by name, each marked when it is a starter weapon. */
  pickedWeapons(): { name: string; starter: boolean }[] {
    const p = this.profile;
    return this.startLoad().weapons.map((n) => ({ name: itemName(p.stash[n]), starter: isStarter(p.stash[n]) }));
  }

  /** Sets a profile whose stash changed under the loadout, keeping the loadout's picks by what they are. */
  private keepPicks(next: Profile) {
    const picks = kitPicks(this.profile, this.load);
    this.set(next);
    this.load = recallLoadout({ ...next, lastKit: picks });
  }

  /** Drops loadout picks the stash no longer has at those indices; with no weapon left, the starter weapons are picked. */
  private fit(l: Loadout): Loadout {
    const st = this.profile.stash;
    const heals = { ...l.heals };
    const weapons = armed(this.profile, { ...l, weapons: l.weapons.filter((n) => st[n]?.t === "weapon") }).weapons;
    for (const k of HEAL_KINDS) heals[k] = Math.min(heals[k], healRoom(this.profile, k));
    return {
      weapons,
      armor: l.armor !== null && st[l.armor]?.t === "armor" ? l.armor : null,
      heals,
    };
  }

  /** Stash indices after the entries in `gone` are removed. */
  private reindex(gone: number[]) {
    const map = (n: number) => (gone.includes(n) ? -1 : n - gone.filter((g) => g < n).length);
    const keep = (ns: number[]) => ns.map(map).filter((n) => n >= 0);
    const armor = this.load.armor === null ? -1 : map(this.load.armor);
    this.load = { weapons: keep(this.load.weapons), armor: armor < 0 ? null : armor, heals: this.load.heals };
  }

  private act(act: string, arg: string, kind = "") {
    if (act === "open-signal") {
      sfx.click();
      return this.open("signal");
    }
    if (act === "revenge") {
      // やり返す → the departure, on the core of the player's island a sortie to that holding sets out from.
      if (arg && this.revenge(arg)) {
        sfx.click();
        this.close();
      }
      return;
    }
    if (act === "attack-play") {
      sfx.click();
      const root = document.getElementById("hub-attacks");
      if (root) playAttack(root, this.profile, Number(arg));
      return;
    }
    if (act.startsWith("def-")) {
      sfx.click();
      if (this.defence.act(act, arg)) this.paintDefence();
      return;
    }
    if (act.startsWith("exp-")) {
      sfx.click();
      return this.exped.act(act);
    }
    if (act.startsWith("lg-")) {
      sfx.click();
      return this.league.act(act, arg);
    }
    if (act === "src-open" && kind) {
      // A workshop chip: its card and the kind (the factory's rows give the kind alone, below).
      const at = { m: arg as ModuleId, kind: kind as ValuableKind };
      this.sourceAt = this.sourceAt?.m === at.m && this.sourceAt.kind === at.kind ? null : at.kind in VALUABLES ? at : null;
      sfx.click();
      return this.render();
    }
    if (act === "src-open") {
      const k = arg as ValuableKind;
      this.sourceKind = this.sourceKind === k ? null : k in VALUABLES ? k : null;
      sfx.click();
      return this.render();
    }
    if (act === "src-map") {
      // One action: set that valuable as the goal, then open the departure on this POI.
      if (arg && poiIndex(arg as PoiId) >= 0) {
        if (kind in VALUABLES && this.profile.goal !== kind) {
          this.profile = { ...this.profile, goal: kind as ValuableKind };
          saveProfile(this.profile);
        }
        this.focusPoi = arg as PoiId;
        sfx.click();
        this.close();
        return;
      }
    }
    if (act === "set-goal") {
      if (arg in VALUABLES) {
        // Toggle: already the goal → clear; else set. Button label shows 目標にしている while set.
        this.set({ ...this.profile, goal: this.profile.goal === arg ? null : (arg as ValuableKind) });
        sfx.click();
        return this.render();
      }
    }
    const pick = arg.split(",").map(Number);
    if (act !== "sell-res") this.sellConfirm = "";
    if (act === "close") {
      sfx.click();
      return this.close();
    } else if (act === "mod") {
      this.module = this.module === arg ? null : (arg as ModuleId);
      sfx.click();
    } else if (act === "build") {
      const m = arg as ModuleId;
      const next = build(this.profile, m);
      if (next) {
        // Building takes stash entries: the loadout's picks are found again by what they are.
        this.keepPicks(next);
        sfx.deliver();
      }
    } else if (act === "build-buy") {
      const next = buildBuying(this.profile, arg as ModuleId);
      if (next) {
        this.keepPicks(next);
        sfx.deliver();
      }
    } else if (act === "fac-tab") {
      this.factoryTab = arg === "defence" ? "defence" : "level";
      sfx.tab();
    } else if (act === "factory-ladder") {
      this.factoryLadder = !this.factoryLadder;
      sfx.click();
    } else if (act === "factory") {
      const next = buildFactory(this.profile);
      if (next) {
        this.keepPicks(next);
        sfx.deliver();
      }
    } else if (act === "to-stash") {
      this.setTab("stash");
      return;
    } else if (act === "pick") {
      sfx.click();
      const n = pick[0];
      const it = this.profile.stash[n];
      if (it?.t === "weapon") {
        const w = this.load.weapons;
        this.load.weapons = w.includes(n) ? w.filter((x) => x !== n) : w.length < 2 ? [...w, n] : [w[1], n];
      } else if (it?.t === "armor") this.load.armor = this.load.armor === n ? null : n;
      this.load = this.fit(this.load);
    } else if (act === "heal+" || act === "heal-") {
      sfx.click();
      const k = arg as keyof Loadout["heals"];
      this.load.heals[k] = Math.max(0, Math.min(healRoom(this.profile, k), this.load.heals[k] + (act === "heal+" ? 1 : -1)));
    } else if (act === "sell") {
      // Sell the last of a group, so the loadout's picks before it keep their indices.
      const n = pick[pick.length - 1];
      const it = this.profile.stash[n];
      if (isStarter(it)) return this.render();
      this.sellConfirm = "";
      this.reindex([n]);
      this.set(sell(this.profile, n));
      sfx.sell();
    } else if (act === "sell-res") {
      const kind = arg as ValuableKind;
      if (!(kind in VALUABLES) || this.profile.res[kind] <= 0) return this.render();
      // A valuable the hideout or the factory still needs is sold only on a second press.
      if (wanted(this.profile)[kind] >= 0 && this.sellConfirm !== arg) {
        this.sellConfirm = arg;
        sfx.click();
      } else {
        this.sellConfirm = "";
        this.set(sellRes(this.profile, kind));
        sfx.sell();
      }
    } else if (act === "ammo-fill" || act === "ammo-buy") {
      const kind = arg as AmmoKind;
      if (!AMMO_KINDS.includes(kind)) return this.render();
      const next = act === "ammo-fill" ? fillAmmo(this.profile, kind) : buyAmmo(this.profile, kind);
      if (next) {
        this.set(next);
        sfx.buy();
      }
    } else if (act === "buy") {
      const next = buy(this.profile, wares(this.profile)[pick[0]]);
      if (next) {
        this.set(next);
        sfx.buy();
      }
    }
    this.render();
  }

  /** The way in offered first in `region`: the one the profile remembers when it is that region's, else its first known; null when none is known. */
  private entryIn(region: RegionId): EntryId | null {
    const ways = startsIn(this.profile, region).entries;
    return ways.includes(this.profile.entry) ? this.profile.entry : (ways[0] ?? null);
  }

  /**
   * Keeps the chosen start one the profile allows: a depot still on, a region with a known way in
   * or a depot on (else the reservoir, whose first way in is always known), a known way in of it,
   * and a depot when the region has no known way in.
   */
  private fixStart() {
    const p = this.profile;
    if (this.from && !departDepots(p).includes(this.from)) this.from = null;
    if (!canStartIn(p, this.region)) {
      this.region = HOME_REGION.id;
      this.from = null;
    }
    if (!this.entry || !startsIn(p, this.region).entries.includes(this.entry)) this.entry = this.entryIn(this.region);
    if (!this.entry && !this.from) this.from = startsIn(p, this.region).depots[0] ?? null;
  }

  /** The loadout the next raid takes: with no weapon picked, the starter weapons (`armed()`). */
  private startLoad(): Loadout {
    return armed(this.profile, this.load);
  }

  /** Where the raid starts, as a name. */
  rideTo(): string {
    this.fixStart();
    return this.from ? relayOf(POIS[poiIndex(this.from)].name) : entryOf(this.entry ?? this.profile.entry).name;
  }

  /** Why the chosen start cannot be departed from now (整理待ち, or a shut start shown), or "" when it can. */
  rideRefused(): string {
    this.fixStart();
    if (needsOrganize(this.profile)) return TERM.organize;
    return this.peeked ? (this.lockHint(this.peeked)?.why ?? "") : "";
  }

  /** Whether the chosen start is the gate's own way in: walking out of the gate then starts the raid where the player stands. */
  walksOut(): boolean {
    this.fixStart();
    return !this.from && this.region === HOME_REGION.id && (this.entry ?? FIRST_ENTRY) === FIRST_ENTRY;
  }

  /**
   * Every place a raid may start, for the departure's map: each way in (`open` once known, in a
   * region a raid may start in) and each depot switched on (`open` while a node held opens a start
   * from it), with the chosen one `on`.
   */
  startPoints(): StartPoint[] {
    this.fixStart();
    const p = this.profile;
    const may = departDepots(p);
    const ways: StartPoint[] = ENTRIES.map((e) => ({ kind: "entry", id: e.id, name: e.name, x: e.x, z: e.z, region: e.region, open: p.entries.includes(e.id) && canStartIn(p, e.region), on: !this.from && this.region === e.region && this.entry === e.id }));
    // Only the nodes' depots: a node held on the ground opens a start from its own (`startNodes()`); an outpost's never does.
    const depots: StartPoint[] = DEPOTS.filter((d) => p.depots.includes(d.poi) && d.poi in UNLOCKS).map((d) => {
      return { kind: "depot", id: d.poi, name: POIS[poiIndex(d.poi)].name, x: d.x, z: d.z, region: poiRegion(d.poi).id, open: may.includes(d.poi), on: this.from === d.poi };
    });
    return [...ways, ...depots];
  }

  /** The regions no raid may start in yet (no way in known, no depot open there), for the departure map's padlocks. */
  lockedRegions(): RegionId[] {
    return REGIONS.filter((r) => !canStartIn(this.profile, r.id)).map((r) => r.id);
  }

  /**
   * Why a start on the departure's map is shut and how to open it, from the data: a region with no
   * start (its crossings and its depots), a way in not found yet, a depot whose node is not held.
   * Null for one that is open.
   */
  lockHint(at: LockedPick): LockHint | null {
    const p = this.profile;
    if (at.kind === "region") {
      const id = at.id as RegionId;
      return canStartIn(p, id) ? null : { name: regionOf(id).name, why: "道を知らない", how: regionHow(id) };
    }
    if (at.kind === "entry") {
      const e = ENTRIES.find((w) => w.id === at.id);
      if (!e || (p.entries.includes(e.id) && canStartIn(p, e.region))) return null;
      if (!canStartIn(p, e.region)) return { name: e.name, why: "道を知らない", how: [`<span class="how">${entryIcon(false)}${esc(regionOf(e.region).name)}</span>`, ...regionHow(e.region)] };
      return { name: e.name, why: "まだ見つけていない", how: [LEARN] };
    }
    const d = at.id as PoiId;
    if (departDepots(p).includes(d)) return null;
    const node = POIS[poiIndex(d)].name;
    if (p.poiState[d]?.state === "own") {
      const i = nodeIndex(d);
      const holds = islandHolds(p);
      const rooting = rootsLeft(p, Date.now());
      const ground = groundNodes(holds, rooting);
      // Held next to the ground, but still taking root (docs/ringfall/rooting.md): its time left.
      const left = rooting[i];
      if (left > 0 && (CAMP_NEXT.includes(i) || NEIGHBOURS[i].some((k) => ground[k]))) return { name: relayOf(node), why: `根づくまで ${rootClock(left)}`, how: [`<span class="how">${coreIcon(SIDE.own)}${esc(node)}${ARROW}${clockIcon()}${rootClock(left)}</span>`] };
      // Cut off from the camp: the node taking root next to it, else what to take to join it.
      const r = rootingNext(holds, i, rooting);
      const how = r ? `${coreIcon(SIDE.own)}${esc(NODES[r.node].name)}${ARROW}${clockIcon()}${rootClock(r.left)}` : `${coreIcon(SIDE.enemy)}${esc(shieldedBy(holds, i, rooting))}${ARROW}${coreIcon(SIDE.own)}`;
      return { name: relayOf(node), why: "陣地が届いていない", how: [`<span class="how">${how}</span>`] };
    }
    return { name: relayOf(node), why: "未制圧", how: [`<span class="how">${coreIcon(SIDE.enemy)}${esc(node)}${ARROW}${coreIcon(SIDE.own)}</span>`] };
  }

  /** Shows a shut start beside the departure's map without choosing it; false (and nothing shown) for one that is open. */
  peek(at: LockedPick): boolean {
    if (!this.lockHint(at)) return false;
    this.peeked = at;
    return true;
  }

  /** Drops the shut start shown beside the map, so the chosen start shows again. */
  unpeek() {
    this.peeked = null;
  }

  /**
   * What the column beside the departure's map tells of why it will not go: the shut start shown
   * (`peek()`).
   */
  departHint(): (LockHint & { at: LockedPick }) | null {
    this.fixStart();
    if (this.peeked) {
      const h = this.lockHint(this.peeked);
      return h && { ...h, at: this.peeked };
    }
    return null;
  }

  /** Chooses where the next raid starts: a way in known, or a depot that opens a start. False when it may not start there. */
  choose(kind: StartPoint["kind"], id: string): boolean {
    const p = this.profile;
    this.peeked = null;
    if (kind === "depot") {
      if (!departDepots(p).includes(id as PoiId)) return false;
      this.from = id as PoiId;
      this.region = poiRegion(this.from).id;
      // The entry follows the depot's region, so a later start from a way in is one of its own.
      this.entry = this.entryIn(this.region);
      return true;
    }
    const e = ENTRIES.find((w) => w.id === id);
    if (!e || !p.entries.includes(e.id) || !canStartIn(p, e.region)) return false;
    this.region = e.region;
    this.entry = e.id;
    this.from = null;
    return true;
  }

  /**
   * やり返す, and an island's holding on the signal station: `arg` is the holding's owner and id
   * (`owner|id`). A sortie sets out from the same node's core on the player's own island, so the
   * departure opens on that node (`focusPoi`, as 地図で見る does) and names it (`reach`).
   */
  revenge(arg: string): boolean {
    const [owner, id] = arg.split("|") as [string, NodeId];
    const t = owner && id ? this.sortieTargets().find((x) => x.owner === owner && x.id === id) : null;
    if (!t) return false;
    this.reach = { id, owner, ownerName: t.ownerName };
    this.focusPoi = id;
    return true;
  }

  /**
   * The neighbours' holdings the departure's 攻める list offers (docs/ringfall/holdings-raid.md):
   * the islands next door's, within the trophy band, those taken lately left out.
   */
  sortieTargets(): SortieTarget[] {
    const p = this.profile;
    return sortieTargets(neighboursFor(p), aiSalt(), islandDay(p), p.trophies ?? TROPHY.start, p.raided ?? [], cachedHoldings());
  }

  /** The nodes whose core, while the player's, a sortie may set out from: another player holds the same node (`Start.jumps`). */
  jumpNodes(): NodeId[] {
    return jumpNodes(this.sortieTargets());
  }

  /** The other players a sortie from the core of node `id` may go to, a few at most. */
  jumpTargets(id: NodeId): SortieTarget[] {
    return jumpTargets(this.sortieTargets(), id, this.sought?.id === id ? this.sought.owner : undefined);
  }

  /**
   * Takes the loadout out of the stash for a raid from the start chosen on the departure's map.
   * Null when the start may not be departed from (`rideRefused()`).
   */
  launch(): Launch | null {
    this.fixStart();
    this.sought = this.reach ? { id: this.reach.id, owner: this.reach.owner } : null;
    this.reach = null;
    const from = this.from;
    const taken = takeKit(this.profile, this.startLoad(), from);
    if (!taken) return null;
    const { profile, kit } = taken;
    const region = this.region;
    const entry = this.entry ?? this.profile.entry;
    // The start is remembered for the next departure, which opens on it.
    this.set({ ...profile, region, entry });
    this.load = emptyLoadout();
    return { kit, region, seed: this.profile.seed, from: from ?? undefined, entry };
  }

  /** No contract system — always null (callers that still ask get nothing taken). */
  contract(): null {
    return null;
  }

  /** What each station has to act on, as its mark's text ("" for none): modules to build. */
  marks(): Record<StationId, string> {
    this.standBuilt();
    const p = this.profile;
    // 倉庫を含む隠れ家設備は作業場の ▲ に数える.
    const buildable = MODULES.filter((m) => canBuild(p, m)).length;
    // The signal station wants looking at while news of the other islands is unread.
    // 島の守り (parcels) is not counted on the signal mark — toast and リザルト「〜に回った」cover it.
    // 未読はセッション中の新規だけ（Profile.news の控えは印に数えない）。
    const unread = this.news.length;
    const signal = !this.newsSeen && unread ? `知らせ ${unread}` : "";
    // A station building shows the level coming and its time left.
    const b = p.building;
    const on = b ? `Lv${b.level} · ${buildClock(buildLeft(p, Date.now()))}` : "";
    return { stash: "", shop: "", workshop: b && b.what !== "factory" ? on : buildable ? `▲ ${buildable}` : "", factory: b?.what === "factory" ? on : canBuildFactory(p) ? `▲ Lv${p.factory + 1}` : "", signal };
  }

  private item(item: Item, body: { act?: string; arg?: string; on?: boolean; right?: string; count?: number; need?: Needs; warn?: boolean }) {
    const n = body.count && body.count > 1 ? ` <i>× ${body.count}</i>` : "";
    const needed = !!body.need && item.t === "valuable" && body.need.hideout[item.kind] + body.need.factory[item.kind] > 0;
    // A valuable still needed, pressed once to sell, turns red: the second press sells it.
    const text = itemNote(item, body.need);
    const note = text ? `<small class="${body.warn ? "warn" : needed ? "need" : ""}">${text}</small>` : "";
    const inner = `<span style="color:${itemColor(item)}">${starterMark(item)}${esc(itemName(item))}${n}</span>${note}${body.right ?? ""}`;
    // Left rarity edge via --c (same as 整理 / .chip); name colour stays, no rarity words added.
    const edge = ` style="--c:${itemShade(item)}"`;
    return body.act
      ? `<button type="button" class="item${body.on ? " on" : ""}${body.warn ? " armed" : ""}" data-act="${body.act}" data-arg="${body.arg}"${edge}>${inner}</button>`
      : `<div class="item"${edge}>${inner}</div>`;
  }

  /**
   * The factory's gauges at level `lv`: the squad it makes (a blue robot a member, by kind), the
   * seconds between squads (fewer is better), the squads out at once (the map's flag; the nodes held
   * add theirs, `unlocked().squad`), and the turrets at each node held.
   */
  private factoryGauges(lv: number): Gauge[] {
    const kinds = [...new Set(FACTORY.levels.flatMap((l) => l.kinds))];
    const squad = (k: EnemyKind) => (lv2: number) => FACTORY.levels[lv2].kinds.filter((x) => x === k).length;
    const extra = unlocked(this.profile).squad;
    return [
      ...kinds.map((k) => ({
        key: k,
        mark: "",
        label: ENEMY_NAME[k],
        hideZero: true,
        n: squad(k)(lv),
        show: (n: number, was = n) => `<span class="bots">${Array.from({ length: n }, (_, i) => `<i class="${i >= was ? "gain" : ""}">${robotIcon(SIDE.own)}</i>`).join("") || `<b class="n none">0</b>`}</span>`,
      })),
      { key: "every", mark: clockIcon(), label: "間隔", n: FACTORY.levels[lv].every, show: (n: number, was?: number) => `${num(n, was)}<small>秒</small>` },
      { key: "max", mark: flagIcon(), label: "部隊", n: FACTORY.levels[lv].max + extra, show: num },
      { key: "turrets", mark: turretIcon(SIDE.own), label: TERM.turret, n: FACTORY.levels[lv].turrets, show: num, hideZero: true },
    ];
  }

  /** What a level takes from the base: each valuable (have / need, and where it is found) and the credits, set apart from its effect. */
  private cost(items: [ValuableKind, number][], cash: number, button: string): string {
    const p = this.profile;
    const have = (k: ValuableKind) => p.res[k];
    const open = this.sourceKind;
    const rows = items
      .map(([k, n]) => {
        const short = have(k) >= n ? "" : `<small class="srcs">${whereLine(k)}</small><button type="button" class="src-open" data-act="src-open" data-kind="${k}">${TERM.whereFound}</button>`;
        const guide = open === k ? sourceGuide(k, p) : "";
        return `<div class="req${have(k) >= n ? " ok" : ""}"><span style="color:${RARITY_CSS[VALUABLES[k].rarity]}">${esc(VALUABLES[k].label)}</span><b>${Math.min(have(k), n)} / ${n}</b>${short}${guide}</div>`;
      })
      .join("");
    const credits = `<div class="req${p.cash >= cash ? " ok" : ""}"><span>クレジット</span><b>${yen(Math.min(p.cash, cash))} / ${yen(cash)}</b></div>`;
    return `<div class="mod-cost"><small>必要</small>${rows}${credits}${button}</div>`;
  }

  /**
   * The factory's panel, in three parts read top to bottom: what it makes now (the squad, how often,
   * how many squads at once, the turrets, and what the nodes held add), the next level (what grows,
   * lit, then what it takes and the button that builds it), and the ladder of every level, folded
   * away until asked for.
   */
  private factoryPanel(): string {
    const p = this.profile;
    // Two tabs: the factory's level, and 守り (the pieces it makes, laid out on each holding).
    const tab = (id: "level" | "defence", label: string) => `<button type="button" role="tab" data-act="fac-tab" data-arg="${id}" class="${this.factoryTab === id ? "on" : ""}">${label}</button>`;
    const tabs = `<div class="fac-tabs" role="tablist">${tab("level", `${factoryIcon("currentColor")}${TERM.factory} Lv${p.factory}`)}${tab("defence", TERM.defence)}</div>`;
    if (this.factoryTab === "defence") return `${tabs}<div id="hub-defence">${this.defence.html()}</div>`;
    const lv = p.factory;
    const next = nextFactory(p);
    const levels = FACTORY.levels.map((_, n) => this.factoryGauges(n));
    const pips = Array.from({ length: FACTORY_TOP }, (_, n) => `<i class="${n < lv ? "on" : p.building?.what === "factory" && n === lv ? "building" : ""}"></i>`).join("");
    const u = unlocked(p);
    const arms = Math.max(PLATE.robots, u.shop);
    // What it makes now, each with its word.
    const now = `<div class="fac-now">${levels[lv].map((g) => gaugeHtml(g)).join("")}</div>`;
    // What the nodes held add: their squads' flags and the gun's colour (the trader's shelf), under the node's core.
    const nodes = `<div class="from-nodes"><small>拠点から</small>${coreIcon(SIDE.own)}${u.squad ? `<span>${flagIcon()}<b>+${u.squad}</b></span>` : ""}<span style="color:${RARITY_CSS[arms]}">${gunIcon()}<small>${RARITY.names[arms]}</small></span></div>`;
    // The level building stands in for the next: what it brings, and its time running.
    const busy = p.building?.what === "factory" ? p.building : null;
    const gain = busy
      ? `<div class="gain-row">${upIcon()}<b>Lv${busy.level}</b>${deltaHtml(levels[lv], levels[busy.level])}</div>`
      : next
        ? `<div class="gain-row">${upIcon()}<b>Lv${lv + 1}</b>${deltaHtml(levels[lv], levels[lv + 1])}</div>`
        : `<div class="gain-row max"><b>MAX</b></div>`;
    const cost = busy ? this.buildRow(busy) : next ? this.busyChip() + this.cost(next.items, next.cash, `<button type="button" data-act="factory" ${canBuildFactory(p) ? "" : "disabled"}>Lv${lv + 1} · ${TERM.raiseLevel}</button>`) : "";
    const fold = `<button type="button" class="fac-fold${this.factoryLadder ? " open" : ""}" data-act="factory-ladder">${this.factoryLadder ? TERM.closeLevels : TERM.allLevels}</button>`;
    return (
      tabs +
      `<div class="mod open up-card factory-card"><div class="mod-head"><strong>${factoryIcon()}${TERM.factory}</strong><span class="pips">${pips}</span><b>Lv${lv}${next ? "" : " MAX"}</b></div>` +
      `<div class="mod-body"><h4 class="fac-sub">今の${TERM.factory}</h4>${now}${nodes}` +
      `<h4 class="fac-sub">${busy || next ? TERM.nextLevel : TERM.lastLevel}</h4>${gain}${cost}` +
      `${fold}${this.factoryLadder ? ladder(levels, lv) : ""}</div></div>`
    );
  }

  /**
   * The signal station's panel (信号所): the other players. The league, 攻められた記録 and the 島の知らせ kept.
   * The top section (`#hub-exped`) is the island's sync, and shows only when it failed; the trophies and the
   * day's guard stand on the camp's own line.
   */
  private signalPanel(): string {
    return `<div id="hub-exped">${this.exped.html()}</div><div id="hub-league">${this.league.html()}</div><div id="hub-road">${roadCard(this.profile.road, this.profile.trophies ?? 0)}</div><div id="hub-attacks">${this.attacksList()}</div><div id="hub-signal-news">${this.signalNews()}</div>`;
  }

  /** The factory's 守り drawn again, its small map with it. */
  private paintDefence() {
    const el = this.station === "factory" && this.factoryTab === "defence" ? document.getElementById("hub-defence") : null;
    if (!el) return;
    el.innerHTML = this.defence.html();
    this.defence.draw(el);
  }

  /** 攻められた記録 (view/attacks.ts): each with やり返す while its attacker has a holding to attack. */
  private attacksList(): string {
    const targets = this.sortieTargets();
    return attacksHtml(this.profile, (code) => {
      const t = targets.find((x) => x.code === code);
      return t ? `${t.owner}|${t.id}` : null;
    });
  }

  /** One 島の知らせ on the signal station: リザルトと同じ文の控え（最大 NEWS_KEEP）。 */
  private signalNews(): string {
    const items = (this.profile.news ?? []).map((line) => {
      const t = revengeFor(this.profile, line);
      const btn = t
        ? `<button type="button" class="revenge" data-act="revenge" data-arg="${esc(`${t.owner}|${t.id}`)}">${TERM.revenge}</button>`
        : "";
      return `<li>${lineHtml(line)}${btn}</li>`;
    });
    return items.length ? `<h3 class="hub-sub">${TERM.islandNews}</h3><ul class="island-news signal-news">${items.join("")}</ul>` : "";
  }

  /** A level building: the clock, the bar of its time run, and the time left (moved each second by `watchBuild()`). */
  private buildRow(b: Building): string {
    const now = Date.now();
    return `<div class="build-row">${clockIcon()}<span class="build-meter" style="--p:${buildShare({ building: b }, now).toFixed(3)}" aria-hidden="true"><i></i></span><b data-build-left>${buildClock(buildLeft({ building: b }, now))}</b></div>`;
  }

  /** On another card while something builds: what is building and its time left, the reason the way up is shut. */
  private busyChip(): string {
    const b = this.profile.building;
    if (!b) return "";
    const mark = b.what === "factory" ? factoryIcon() : MODULE_ICON[b.what]();
    const name = b.what === "factory" ? TERM.factory : HIDEOUT[b.what].name;
    return `<div class="build-busy">${mark}<span>${esc(name)} Lv${b.level}</span>${clockIcon()}<b data-build-left>${buildClock(buildLeft(this.profile, Date.now()))}</b></div>`;
  }

  /**
   * What a module's level `lv` sets, as gauges: the heals issued to every raid, the trader's
   * the stash's room, the pouch's slots.
   */
  private moduleGauges(m: ModuleId, lv: number): Gauge[] {
    const h: Hideout = { ...this.profile.hideout, [m]: lv };
    switch (m) {
      case "infirmary": {
        const at = issuedHeals({ hideout: h });
        const top = issuedHeals({ hideout: { ...h, infirmary: maxLevel("infirmary") } });
        return HEAL_KINDS.filter((k) => top[k] > 0).map((k) => ({ key: k, mark: healIcon(HEAL_SPECS[k].shield), label: HEAL_SPECS[k].short, n: at[k], show: num, hideZero: true }));
      }
      case "storage":
        return [{ key: "stash", mark: "", n: stashCap(h), show: num }];
      case "pouch":
        return [{ key: "pouch", mark: "", n: pouchSlots(h), show: (n: number, was?: number) => `${slotBoxes(n, was)}${num(n, was)}` }];
    }
  }

  /**
   * A hideout module, whole on its card with nothing to open first: its mark, name and level, the
   * next level's gain (was → now, lit), what that level takes as chips (have / need, the lacking
   * ones lit and pressed for where they are found), and the two ways up: with what the stash holds,
   * or buying what it lacks at the trader's price. The ladder of every level is folded away.
   */
  private moduleCard(m: ModuleId) {
    const p = this.profile;
    const lv = p.hideout[m];
    const busy = p.building?.what === m ? p.building : null;
    // While its level builds, the card shows that level's gain and its time running, and no way up.
    const next = busy ? null : nextLevel(p.hideout, m);
    const pips = Array.from({ length: maxLevel(m) }, (_, n) => `<i class="${n < lv ? "on" : busy && n === lv ? "building" : ""}"></i>`).join("");
    const ready = canBuild(p, m);
    const levels = Array.from({ length: maxLevel(m) + 1 }, (_, n) => this.moduleGauges(m, n));
    const gain = busy ? `<div class="gain-row">${upIcon()}<b>Lv${busy.level}</b>${deltaHtml(levels[lv], levels[busy.level])}</div>` : next ? `<div class="gain-row">${upIcon()}<b>Lv${lv + 1}</b>${deltaHtml(levels[lv], levels[lv + 1])}</div>` : `<div class="gain-row max">${levels[lv].map((g) => gaugeHtml(g)).join("")}<b>MAX</b></div>`;
    // 倉庫 card: current used / cap with the same bar as the shelves.
    const room = m === "storage" ? `<div class="mod-cap">${capMeter(stashUsed(p), stashCap(p.hideout), warehouseFullNote(p))}</div>` : "";
    const have = (k: ValuableKind) => p.res[k];
    const asked = this.sourceAt?.m === m ? this.sourceAt.kind : null;
    const needs = next
      ? `<div class="ws-needs">${next.items
          .map(([k, n]) => {
            const ok = have(k) >= n;
            const body = `<em style="--c:${RARITY_CSS[VALUABLES[k].rarity]}">${esc(VALUABLES[k].label)}</em><b>${Math.min(have(k), n)} / ${n}</b>`;
            return ok ? `<span class="need ok">${body}${checkIcon()}</span>` : `<button type="button" class="need short${asked === k ? " on" : ""}" data-act="src-open" data-arg="${m}" data-kind="${k}">${body}</button>`;
          })
          .join("")}<span class="need cash${p.cash >= next.cash ? " ok" : " short"}">${coinIcon()}<b>${yen(next.cash)}</b>${p.cash >= next.cash ? checkIcon() : ""}</span></div>`
      : "";
    const guide = next && asked && next.items.some(([k]) => k === asked) ? sourceGuide(asked, p) : "";
    const price = shortPrice(p, m);
    const buying = next && price ? `<button type="button" class="ws-buy" data-act="build-buy" data-arg="${m}" ${p.cash >= price + next.cash ? "" : "disabled"}>${TERM.buyAndRaise}<b>${coinIcon()}${yen(price + next.cash)}</b></button>` : "";
    const open = this.module === m;
    const fold = `<button type="button" class="fac-fold${open ? " open" : ""}" data-act="mod" data-arg="${m}">${open ? TERM.closeLevels : TERM.allLevels}</button>`;
    const acts = busy ? this.buildRow(busy) : next ? `${this.busyChip()}<div class="ws-acts"><button type="button" class="ws-go" data-act="build" data-arg="${m}" ${ready ? "" : "disabled"}>Lv${lv + 1} · ${TERM.raiseLevel}</button>${buying}</div>` : "";
    return (
      `<section class="ws-card up-card${ready ? " ready" : ""}${busy ? " building" : next ? "" : " done"}" data-mod="${m}">` +
      `<header><strong>${MODULE_ICON[m]()}${esc(HIDEOUT[m].name)}</strong><span class="pips">${pips}</span><b>Lv${lv}</b></header>` +
      `${gain}${room}${needs}${guide}${acts}${fold}${open ? ladder(levels, lv) : ""}</section>`
    );
  }

  /**
   * Shelves' side column: the next raid's kit.
   * Warehouse capacity is raised at the workshop, not here.
   */
  private kitPanel(): string {
    const p = this.profile;
    const issued = issuedHeals(p);
    // A gear slot as a character screen has it: filled, it shows the thing and a press takes it off;
    // empty, an outline, and a press goes to the stash to fill it (the narrow layout's other tab).
    const slot = (label: string, n: number | null | undefined, extra = "") =>
      n == null
        ? `<button type="button" class="slot gear empty" data-act="to-stash"><small>${label}</small><span class="none">${TERM.emptySlot}</span></button>`
        : `<button type="button" class="slot gear" data-act="pick" data-arg="${n}" style="--c:${itemShade(p.stash[n])}"><small>${label}</small><span style="color:${itemColor(p.stash[n])}">${starterMark(p.stash[n]) + esc(itemName(p.stash[n]))}</span>${extra}</button>`;
    const stat = (n: number | undefined) => {
      const i = n === undefined ? undefined : p.stash[n];
      return i?.t === "weapon" ? `<small class="stat">${weaponStats(i.kind, i.rarity)}</small>` : "";
    };
    const heal = (k: (typeof HEAL_KINDS)[number]) =>
      `<div class="slot count"><small>${HEAL_SPECS[k].label}</small><button type="button" data-act="heal-" data-arg="${k}">−</button><b>${this.load.heals[k] + issued[k]}</b><button type="button" data-act="heal+" data-arg="${k}">+</button><small>${TERM.warehouse} ${this.load.heals[k]}/${healCount(p, k)}${issued[k] ? `<span class="issued">${issueIcon()}${issued[k]}</span>` : ""}</small></div>`;
    const weapons = slot("武器 1", this.load.weapons[0], stat(this.load.weapons[0])) + slot("武器 2", this.load.weapons[1], stat(this.load.weapons[1]));
    // A row stands only for what the stash can fill: no armour and no heal of a kind means no row for it.
    const has = (t: Item["t"]) => p.stash.some((i) => i.t === t);
    const kit =
      weapons +
      (has("armor") ? slot("アーマー", this.load.armor) : "") +
      HEAL_KINDS.filter((k) => healCount(p, k) + issued[k] > 0)
        .map(heal)
        .join("") +
      // The rounds the raid carries of each kind (issued ones and the base's), and a refill to the cap at its price.
      AMMO_KINDS.map((k) => {
        const carry = ammoFor(p).carry[k];
        const short = ammoShort(p, k);
        // What the cash pays of the rounds lacking: the price shown is what the press takes.
        const n = Math.min(short.n, Math.floor(p.cash / AMMO.kinds[k].price));
        const fill = short.n > 0 ? `<button type="button" class="fill" data-act="ammo-fill" data-arg="${k}" ${n <= 0 ? "disabled" : ""}>${TERM.refill} ${yen((n || short.n) * AMMO.kinds[k].price)}</button>` : "";
        return `<div class="slot count ammo"><small>${ammoIcon()}${AMMO.kinds[k].label}</small><b>${carry}</b><small>/ ${AMMO.kinds[k].cap}<span class="issued">${issueIcon()}${AMMO.issued[k]}</span></small>${fill}</div>`;
      }).join("") +
      // The pouch: the slots of valuables a wipe leaves the player.
      `<div class="slot pouch"><small>${pouchIcon()}ポーチ</small><span class="boxes">${Array.from({ length: pouchSlots(p.hideout) }, () => `<i class="seg pouch" style="--n:1"></i>`).join("")}</span><b>${pouchSlots(p.hideout)}</b></div>`;
    // The column's own heading (or the narrow layout's tab) names it.
    return kit;
  }

  /**
   * The next raid's kit as marks, for the departure, the camp's card and the shelves' foot: each
   * weapon's name in its rarity's colour, armour's mark with its level (dim with none), each heal's
   * mark with its count, the keys' mark with theirs.
   */
  kitMarks(): string {
    const p = this.profile;
    const l = this.load;
    const issued = issuedHeals(p);
    const weapons = l.weapons.map((n) => p.stash[n]).map((i) => (i.t === "weapon" ? `<b style="color:${itemColor(i)}">${WEAPONS[i.kind].name}</b>` : ""));
    const worn = l.armor === null ? null : p.stash[l.armor];
    const armor = worn?.t === "armor" ? `<span style="color:${itemColor(worn)}">${armorIcon()}<b>${worn.tier}</b></span>` : `<span class="none">${armorIcon()}</span>`;
    const heals = HEAL_KINDS.filter((k) => l.heals[k] + issued[k] > 0).map((k) => `<span>${healIcon(HEAL_SPECS[k].shield)}<b>${l.heals[k] + issued[k]}</b></span>`);
    const rounds = ammoFor(p).carry;
    const ammo = AMMO_KINDS.map((k) => `<span title="${AMMO.kinds[k].label}">${ammoIcon()}<b>${rounds[k]}</b></span>`);
    return `<span class="kit">${[...weapons, armor, ...heals, ...ammo].join("")}</span>`;
  }

  /**
   * What the departure lists beside its map: the kit taken out of the stash, the objective, and
   * warnings worth a second look. The start is the map's (`startPoints()`).
   */
  departure(): { rows: [string, string][]; warn: string[] } {
    this.fixStart();
    const p = this.profile;
    const front = this.frontPick();
    const teach = teachFrontCapture(p) && front;
    const goal = esc(teach ? `${TERM.front}：${front!.name} · ${TERM.captureCore}` : front ? `${TERM.front}：${front.name}` : "探索");
    // Each row's value is HTML: marks, and names escaped here.
    const rows: [string, string][] = [
      ["装備", this.kitMarks()],
      [PLAN_GOAL, goal],
    ];
    return { rows, warn: [] };
  }

  /**
   * The front node the camp recommends today: the front node nearest the camp, which is where the
   * objective card points a raid with no contract out of the gate (`objectiveSteps()`). Null with
   * no node on the front.
   */
  frontPick(): { name: string } | null {
    return frontPickFor(this.profile);
  }

  /**
   * One line for the camp tip and the results: the next place on the experience line
   * (出撃 → … → 拠点が育つ → 次の出撃). Existing station names only.
   */
  nextHand(): string {
    return nextHandFor(this.profile);
  }

    /** The camp's day: the island shield's timer or today's loss (no count of days: a day is the calendar's), and the island's row. */
  today(): { head: string; row: string } {
    const p = this.profile;
    const now = Date.now();
    const remain = shieldRemainingMs(p.outerGuard, now);
    const guard = guardOn(p.outerGuard, now);
    const head = remain > 0 ? shieldLine(remain) : guard.lost > 0 ? lostTodayLine(guard.lost, OUTER_GUARD.lossCap) : "";
    return { head, row: nodeRow(islandHolds(p)) };
  }

  render() {
    const p = this.profile;
    const st = this.station;
    if (!st) return;
    const panel = PANELS[st];
    $("hub-title").textContent = panel.title;
    $("hub-cash").textContent = yen(p.cash);
    $("hub-res").innerHTML = (Object.keys(VALUABLES) as ValuableKind[]).map((k) => `<span style="--c:${RARITY_CSS[VALUABLES[k].rarity]}">${esc(VALUABLES[k].label)}<b>${p.res[k]}</b></span>`).join("");
    $("hub-record").textContent = `${TERM.sortie} ${p.raids} ・ 生還 ${p.extracted}`;
    // Count + capacity bar above the lists (always visible in narrow tabs too).
    $("hub-cap-strip").hidden = !panel.stash;
    $("hub-stash-count").innerHTML = panel.stash ? capMeter(stashUsed(p), stashCap(p.hideout), warehouseFullNote(p)) : "";
    $("hub").dataset.station = st;
    $("hub-stash-col").hidden = !panel.stash;
    $("hub-cols").classList.toggle("one", !panel.stash);
    const want = wanted(p);
    const need: Needs = { hideout: stillNeeded(plannedHideout(p)), factory: factoryNeeded(p) };
    const shop = st === "shop";
    const kit = st === "stash";
    // A start chosen in an earlier visit may not be allowed by a profile loaded since.
    this.fixStart();
    if (panel.stash) {
      const used = new Set([...this.load.weapons, ...(this.load.armor === null ? [] : [this.load.armor])]);
      // At the trader's the valuables held are listed after the gear, each sold one at a press.
      const held = shop ? (Object.keys(VALUABLES) as ValuableKind[]).filter((k) => p.res[k] > 0).map((k): StashRow => ({ item: { t: "valuable", kind: k }, index: Array.from({ length: p.res[k] }, () => -1) })) : [];
      const list = [...rows(p.stash), ...held];
      $("hub-stash").innerHTML =
        withSectionHeaders(list, ({ item, index }) => {
          if (item.t === "valuable") return this.item(item, { act: "sell-res", arg: item.kind, right: `<b>${yen(sellPrice(item))}</b>`, count: index.length, need, warn: this.sellConfirm === item.kind });
          const on = kit && used.has(index[0]);
          // A starter weapon is not for sale: on the trader's side it is a plain line, with no price.
          const fixed = isStarter(item);
          const right = shop ? (fixed ? "" : `<b>${yen(sellPrice(item))}</b>`) : on ? `<b class="picked">${checkIcon()}${TERM.picked}</b>` : "";
          const act = shop ? (fixed ? undefined : "sell") : kit && (item.t === "weapon" || item.t === "armor") ? "pick" : undefined;
          return this.item(item, { act, arg: index.join(","), on, right, count: index.length, need, warn: shop && this.sellConfirm === index.join(",") });
        }) || `<p class="empty">0 / ${stashCap(p.hideout)}</p>`;
    }
    const sideTitle = shop
      ? TERM.buy
      : st === "workshop"
        ? PHRASE.sideWorkshop
        : st === "factory"
          ? PHRASE.sideFactory
          : st === "signal"
            ? TERM.otherPlayers
            : TERM.loadout;
    $("hub-side-title").textContent = sideTitle;
    // The workshop is one column under its own name, and the factory's tabs head its column: the side's heading would say it twice.
    $("hub-side-title").hidden = st === "workshop" || st === "factory";
    // Narrow tabs: 倉庫 / 右列の見出し。One-column stations hide the tab bar.
    const twoCol = panel.stash;
    $("hub-tabs").hidden = !twoCol;
    // The stash's own column is where things are sold at the trader's, and where the kit is picked from on the shelves.
    const stashTitle = shop ? TERM.sell : TERM.warehouse;
    $("hub-tab-stash").textContent = stashTitle;
    $("hub-stash-title").textContent = stashTitle;
    $("hub-stash-title").hidden = !shop;
    $("hub-tab-side").textContent = sideTitle;
    if (st === "factory") {
      $("hub-side").innerHTML = this.factoryPanel();
      const el = document.getElementById("hub-defence");
      if (el) this.defence.draw(el);
    } else if (st === "signal") {
      // A name being typed in the league is never redrawn (an input method's conversion would end): the rest is, part by part.
      if (this.league.typing()) {
        const part = (id: string, html: string) => {
          const el = document.getElementById(id);
          if (el) el.innerHTML = html;
        };
        part("hub-exped", this.exped.html());
        part("hub-road", roadCard(p.road, p.trophies ?? 0));
        part("hub-attacks", this.attacksList());
        part("hub-signal-news", this.signalNews());
        this.league.paint();
      } else $("hub-side").innerHTML = this.signalPanel();
    }
    else if (st === "workshop") {
      // 倉庫を含む隠れ家設備は作業場の一覧で上げる.
      $("hub-side").innerHTML = MODULES.map((m) => this.moduleCard(m)).join("");
      $("hub-side").querySelector(".mod.open .mod-body")?.parentElement?.scrollIntoView({ block: "nearest" });
    } else if (shop) {
      const full = stashUsed(p) >= stashCap(p.hideout);
      // Full lock-note sits beside the stash count (capMeter). Buys stay shut while full.
      const goods = wares(p).map((item, n) => ({ item, index: [n] }));
      const list =
        withSectionHeaders(goods, ({ item, index }) => {
          const n = index[0]!;
          return `<button type="button" class="item" data-act="buy" data-arg="${n}" style="--c:${itemShade(item)}" ${p.cash < buyPrice(item) || (full && item.t !== "valuable") ? "disabled" : ""}><span style="color:${itemColor(item)}">${esc(itemName(item))}</span><small${item.t === "valuable" && want[item.kind] > 0 ? ' class="need"' : ""}>${item.t === "valuable" ? (want[item.kind] > 0 ? `${upIcon()}${want[item.kind]}` : need.hideout[item.kind] + need.factory[item.kind] > 0 ? checkIcon() : "") : itemNote(item)}</small><b>${yen(buyPrice(item))}</b></button>`;
        });
      // The rarities still shut head the list (as a trader's next level and what it takes), then the wares.
      // Rounds by the pack, onto the base's count (no stash room): what the shelves' refill buys by the round.
      const ammo =
        `<h4 class="item-section">${TERM.ammo}</h4>` +
        AMMO_KINDS.map((k) => {
          const a = AMMO.kinds[k];
          return `<button type="button" class="item" data-act="ammo-buy" data-arg="${k}" style="--c:var(--white)" ${p.cash < a.pack * a.price ? "disabled" : ""}><span>${ammoIcon()}${a.label} ×${a.pack}</span><small>${TERM.warehouse} ${p.ammo?.[k] ?? 0}</small><b>${yen(a.pack * a.price)}</b></button>`;
        }).join("");
      $("hub-side").innerHTML = lockedTiers(p) + list + ammo;
    } else $("hub-side").innerHTML = this.kitPanel();
    // The shelves' footer: what the next raid takes out, in a line. Grid row keeps it below the lists.
    $("hub-foot").hidden = !kit;
    if (kit) {
      $("hub-foot-note").innerHTML = this.kitMarks();
    }
    this.watchBuild();
  }
}
