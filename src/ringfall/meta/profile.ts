import { parseLayouts, type Layouts } from "./defence-layout";
import { DAILY_STARS, addDailyStars, emptyDaily, parseDaily, type DailyStars } from "./daily-stars";
import { climbRoad, parseRoad, roadAt, type Road } from "./trophy-road";
import { payReward, type Reward } from "./reward";
import { CONTESTED_OUTER_IDS } from "./contested-outer-table";
import { AMMO, AMMO_KINDS, FACTORY, FACTORY_TOP, HEAL_KINDS, HEALS as HEAL_SPECS, HIDEOUT, META, MOD_KINDS, MOMENTUM, MOD_START, VALUABLES, valuableNow, type ModKind, type HealKind, type ModuleId, type Rarity, type ValuableKind, type WeaponKind, type FactoryCost, type AmmoKind } from "../sim/config";
import { parseAttacks, type Attack } from "./attacks";
import { DEPOTS, ENTRIES, HOME_REGION, NODES, nodeIndex, POIS, poiIndex, REGIONS, regionOf, type EntryId, type NodeId, type PoiId, type RegionId } from "../sim/map";
import { encodeSeen, type Kit, type State } from "../sim/state";
import { parseBuilding, parseFactoryRose, plannedFactory, plannedHideout, startBuild, finishBuild, type Building, type FactoryRise } from "./building";
import { emptyHideout, infirmaryHeals, MODULES, nextLevel, pouchSlots, stashCap, stillNeeded, type Hideout } from "./hideout";
import { islandDay, sinceFor } from "./days";
import { emptyStores, parseStores, type Stores } from "./income";
import { parseRoots, settleRoots, type Roots } from "./rooting";
import { applyRaid, blankIsland, contestedOwned, raidChange, departDepots, holdsOf, unlocked, type DayChange, type FrontChange, newIsland, parseIsland, raidDay, shopRarity, type Island } from "./island";
import { rivalOf } from "../sim/holds";
import { addRetaken, parseRetaken, retakenNodes } from "./island-sync";
import { LOCAL_AID, parseParcels, type Parcel } from "./parcels";
import { capturedIds, momentum } from "../sim/front";
import {
  clampTrophies,
  leagueChanged,
  raidTrophyDelta,
  rivalTrophies,
  SEIZE,
  starsForRaid,
  TROPHY,
  trophyDelta,
  winBonusMaterials,
} from "./trophies";
import { emptyOuterGuard, parseOuterGuard, recordOuterLoss, type OuterGuard } from "./outer-guard";
import { parseRaided, recordRaid, type Raided } from "./sortie";
import { isContestedShore } from "./neighbours";

/** The valuables the base holds, a count a kind (`Profile.res`): they take no room in the stash. */
export type Res = Record<ValuableKind, number>;

export const emptyRes = (): Res => Object.fromEntries(Object.keys(VALUABLES).map((k) => [k, 0])) as Res;

/** `res` with `kinds` added (or, with `sign` -1, taken out). */
export const addRes = (res: Res, kinds: readonly ValuableKind[], sign = 1): Res => {
  const out = { ...res };
  for (const k of kinds) out[k] += sign;
  return out;
};

/**
 * One thing the base keeps or trades. The stash holds gear only; a valuable is an item on its way
 * home or on the trader's shelf, and is kept as a count (`Profile.res`), never in the stash.
 * Heals are one entry per unit, so the stash cap counts them. A weapon
 * marked `starter` is one of the starter weapons (`META.starter`), which the stash always holds
 * (`withStarters()`): it cannot be sold, no raid loses it, and it takes no room.
 */
export type Gear =
  | { t: "weapon"; kind: WeaponKind; rarity: Rarity; starter?: true }
  | { t: "armor"; tier: Rarity }
  | { t: "heal"; kind: HealKind };
export type Item = Gear | { t: "valuable"; kind: ValuableKind };

/** What persists between raids. */
export interface Profile {
  v: 65;
  cash: number;
  stash: Gear[];
  /**
   * The rounds the base holds, a count a kind (docs/ringfall/ammo.md): bought at the trader's and
   * brought home from raids. Every raid takes them along on top of the issued rounds, up to a
   * kind's cap (`takeKit()`), and what is left comes home only alive. v60 and older hold none.
   */
  ammo: Record<AmmoKind, number>;
  /**
   * How each of the player's holdings that can be attacked lays out its defence, by node id
   * (docs/ringfall/defence-layout.md): a factory's piece on each of its places, or none. A holding
   * left out stands its defence round the core. v61 and older hold none.
   */
  layout: Layouts;
  /** The valuables held, a count a kind: they take no stash room and the base's levels are built of them. */
  res: Res;
  raids: number;
  extracted: number;
  /** Seconds spent in raids, all told. */
  time: number;
  /** The region the last raid started in. */
  region: RegionId;
  /** The way in the last raid that did not start at a depot took: the base offers it first next time. */
  entry: EntryId;
  /** The ways in the base offers (`ENTRIES` order): the reservoir's first, and those walked to in raids the player got off alive. */
  entries: EntryId[];
  hideout: Hideout;
  /** The next raid's seed: fixed before the raid, so the radio can tell what that raid holds. */
  seed: number;
  /** The depots switched on in any raid: they stay on, and a raid may start from one. */
  depots: PoiId[];
  /** The explored map (`encodeSeen()`), grown by every raid. */
  seen: string;
  /**
   * When the island started (ms; 0 until the first camp sets it): its day is the calendar day
   * counted from it (`islandDay()` in meta/days.ts). No raid moves it. v51 and older count their
   * day back from the first look (`sinceFor()`).
   */
  since: number;
  /** Who holds each POI (meta/island.ts). */
  poiState: Island;
  /**
   * When each node of the player's still taking root was taken (ms), by id (meta/rooting.ts,
   * docs/ringfall/rooting.md): until its tier's hours have passed no front grows from it and no
   * raid starts from its depot. A node left out is rooted. v63 and older keep none: every node rooted.
   */
  roots: Roots;
  /** The mod kinds known (`MODS`), in `MOD_KINDS` order: the bins hold these; more are learned by analysis. */
  known: ModKind[];
  /** The camp's factory's level (`FACTORY`): 0 is the factory the camp starts with. */
  factory: number;
  /**
   * The level building, paid for and standing once its time is up (meta/building.ts,
   * docs/ringfall/build-time.md); null with none. One at a time. v64 and older build none.
   */
  building: Building | null;
  /** When each of the factory's levels stood (`finishBuild()`), for the fights reckoned for the hours away (`factoryAt()`); empty before any. */
  factoryRose: FactoryRise[];
  /** What the last raid took out of the stash, so the shelves pick it again while the stash still holds it (`recallLoadout()`). */
  lastKit: KitPicks | null;
  /** The last entry of this island's log on the server taken in: the next sync reads the ones after it. */
  logSeq: number;
  /**
   * Nodes the raids took back from other players whose report the server has not yet answered:
   * every report names them (`retaken`), and they leave this list only when one is answered 200.
   */
  retaken: NodeId[];
  /**
   * Parcels at this island's depots (ux-design C2): from the server when one answers, else those
   * left in raids while offline / on AI islands. v29 and older saves hold none.
   */
  parcels: Parcel[];
  /** Legacy short-raid seize list; dropped on load (v41 stack). */
  incursionTaken: { code: string; ids: number[] }[];
  /**
   * Trophy ranking T1 (game-design-review §5.5): rises when a rival / AI node is taken in a raid,
   * falls when a node is lost to another player. v31 and older saves start at `TROPHY.start`.
   */
  trophies: number;
  /**
   * 島の知らせの控え（リザルトと同じ文、最新 10 件・newest first）。
   * v39 以前のセーブは無し。ページを読み直しても信号所に残る。
   */
  news: string[];
  /**
   * Items that did not fit the stash after settle / load (倉庫の整理待ち).
   * v41 and older saves hold none; excess on load goes here instead of being dropped.
   */
  pending: Gear[];
  /**
   * Manual hunt target (a valuable kind). Null means auto: chase what the next hand's module needs.
   * Lasts one sortie: `settle()` clears it when the raid ends and the player returns to camp
   * (alive or wipe), so the next camp visit no longer shows 目標にしている / hunt pins for it.
   * Guidance during that sortie is unchanged (`State.goal` is fixed at raid start).
   * v41 and older saves have none (auto).
   */
  goal: ValuableKind | null;
  /**
   * Anti-snowball for outer hubs (作り順③): losses this UTC day and island shield.
   * v44 and older saves start empty; sync / settle fill it when a hub is lost.
   */
  outerGuard: OuterGuard;
  /**
   * Holdings of other islands this profile's sorties took (docs/ringfall/holdings-raid.md): whose,
   * which node and on which day. A holding taken stays the robots' on its owner's island for
   * `SORTIE_META.regrow` days, so it is no target until then. v48 and older saves have none.
   */
  raided: Raided[];
  /**
   * When the AI players' attacks on the holdings were last reckoned (ms, `awayAttacks()`). 0 on a
   * profile not yet looked at: the first look starts the clock. v50 and older start at 0.
   */
  attackedAt: number;
  /** 拠点の収入 waiting at each holding, made by the clock (meta/income.ts). v52 and older start empty. */
  stores: Stores;
  /** Other players' sorties on the holdings (攻められた記録, meta/attacks.ts), newest last. v53 and older start empty. */
  attacks: Attack[];
  /** 今日の星: the stars attacks took today and whether today's box was paid (meta/daily-stars.ts). v62 and older start empty. */
  daily: DailyStars;
  /** トロフィーの道: the highest trophies and the milestones paid (meta/trophy-road.ts). v62 and older start with those under their trophies counted paid. */
  road: Road;
}

/** A loadout by what it holds rather than by stash index: what `Profile.lastKit` keeps. */
export interface KitPicks {
  weapons: { kind: WeaponKind; rarity: Rarity; starter?: true }[];
  /** The armour's tier, 0 for none. */
  armor: Rarity;
  heals: Record<HealKind, number>;
}

/** The way in a new player knows: the reservoir's first. */
export const FIRST_ENTRY: EntryId = HOME_REGION.entries[0];

/** Ways in as a known list: real ones only, once each, in `ENTRIES` order, always with `FIRST_ENTRY`. */
export const knownEntries = (ids: readonly string[]): EntryId[] => ENTRIES.filter((e) => e.id === FIRST_ENTRY || ids.includes(e.id)).map((e) => e.id);

/** Where a raid may start in a region: its known ways in, and the depots on there that the nodes held open a start from (`departDepots()`). */
export const startsIn = (p: Pick<Profile, "entries" | "depots" | "poiState" | "roots">, region: RegionId) => ({
  entries: regionOf(region).entries.filter((e) => p.entries.includes(e)),
  depots: departDepots(p).filter((d) => regionOf(region).pois.includes(d)),
});

/** Whether a raid may start in a region at all: it needs a way in known there or a depot on. */
export const canStartIn = (p: Pick<Profile, "entries" | "depots" | "poiState" | "roots">, region: RegionId) => {
  const s = startsIn(p, region);
  return s.entries.length > 0 || s.depots.length > 0;
};

/** Whether a stash entry is one of the starter weapons. */
export const isStarter = (i: Item | undefined): boolean => i?.t === "weapon" && i.starter === true;

/** The starter weapons as stash entries, in `META.starter` order. */
const starterItems = (): Gear[] => META.starter.weapons.map((w) => ({ t: "weapon", kind: w.kind, rarity: w.rarity, starter: true }));

/**
 * The stash with the starter weapons in it: each one kept where it stands, one missing put at the
 * head, and a second copy of one dropped. Every profile goes through it (`newProfile()`,
 * `parseProfile()`, `settle()`), so the stash never lacks them.
 */
export function withStarters(stash: Gear[]): Gear[] {
  const want = starterItems();
  const out = stash.filter((i) => {
    if (!isStarter(i)) return true;
    const n = want.findIndex((w) => sameItem(w, i));
    if (n < 0) return false;
    want.splice(n, 1);
    return true;
  });
  return [...want, ...out];
}

/** The stash entries that take room (`stashCap()`): all but the starter weapons. */
export const stashUsed = (p: Pick<Profile, "stash">) => p.stash.filter((i) => !isStarter(i)).length;

/** No rounds of any kind. */
export const emptyAmmo = (): Record<AmmoKind, number> => ({ light: 0, heavy: 0, shell: 0 });

/**
 * The rounds a raid takes of each kind: the issued ones (`AMMO.issued`) and, on top, the base's
 * own (`Profile.ammo`) up to the kind's cap; and what of the base's stays behind.
 */
export function ammoFor(p: Pick<Profile, "ammo">): { carry: Record<AmmoKind, number>; left: Record<AmmoKind, number> } {
  const carry = emptyAmmo();
  const left = emptyAmmo();
  for (const k of AMMO_KINDS) {
    const own = Math.max(0, p.ammo?.[k] ?? 0);
    const take = Math.min(own, Math.max(0, AMMO.kinds[k].cap - AMMO.issued[k]));
    carry[k] = AMMO.issued[k] + take;
    left[k] = own - take;
  }
  return { carry, left };
}

export function newProfile(seed = 1): Profile {
  const stash: Gear[] = [...starterItems(), ...META.start.weapons.map((w): Gear => ({ t: "weapon", ...w }))];
  for (const k of HEAL_KINDS) for (let i = 0; i < META.start.heals[k]; i++) stash.push({ t: "heal", kind: k });
  const s = seed & 0xffff;
  // Day-1 multiplayer surface: sea-route shores + AI footholds so 「攻める」 is not empty.
  const poiState = newIsland();
  return {
    v: 65,
    cash: META.start.cash,
    stash,
    ammo: emptyAmmo(),
    layout: {},
    res: emptyRes(),
    raids: 0,
    extracted: 0,
    time: 0,
    region: HOME_REGION.id,
    entry: FIRST_ENTRY,
    entries: [FIRST_ENTRY],
    hideout: emptyHideout(),
    seed: s,
    depots: [],
    seen: "",
    since: 0,
    poiState,
    roots: {},
    known: [...MOD_START],
    factory: 0,
    building: null,
    factoryRose: [],
    lastKit: null,
    logSeq: 0,
    retaken: [],
    parcels: [],
    incursionTaken: [],
    trophies: TROPHY.start,
    news: [],
    pending: [],
    goal: null,
    outerGuard: emptyOuterGuard(),
    raided: [],
    attackedAt: 0,
    stores: emptyStores(),
    attacks: [],
    daily: emptyDaily(),
    road: roadAt(TROPHY.start),
  };
}


/** The seed of the raid after one started from `seed`. */
export const nextSeed = (seed: number) => ((Math.imul(seed + 1, 1103515245) + 12345) >>> 8) & 0xffff;

/** What the trader asks for an item. */
export function price(i: Item): number {
  switch (i.t) {
    case "weapon":
      return Math.round(META.weapon[i.kind] * META.rarityFactor[i.rarity]);
    case "armor":
      return META.armor[i.tier];
    case "heal":
      return META.heal[i.kind];
    case "valuable":
      return VALUABLES[i.kind].value;
  }
}

/** What the trader charges for an item: common valuables cost more than they sell for. */
export const buyPrice = (i: Item) => (i.t === "valuable" ? Math.round(price(i) * META.materials.markup) : price(i));

/** What the trader pays for an item: valuables at full value, gear at a share of its price. */
export const sellPrice = (i: Item) => (i.t === "valuable" ? price(i) : Math.round(price(i) * META.sellShare));

/** Key names, for lists and the HUD. */

/** Everything the trader sells: gear up to the rarity the nodes held open (`shopRarity()`), every valuable. */
export function wares(p: Profile): Item[] {
  const best = shopRarity(p);
  const out: Item[] = [];
  for (const kind of Object.keys(META.weapon) as WeaponKind[])
    for (let r = 0; r <= best; r++) out.push({ t: "weapon", kind, rarity: r as Rarity });
  for (let tier = 1; tier <= best; tier++) out.push({ t: "armor", tier: tier as Rarity });
  for (const kind of HEAL_KINDS) out.push({ t: "heal", kind });
  for (const kind of Object.keys(VALUABLES) as ValuableKind[]) out.push({ t: "valuable", kind });
  return out;
}

export const sameItem = (a: Item, b: Item) => JSON.stringify(a) === JSON.stringify(b);

/** Buys one item: gear into the stash, a valuable onto its count. Null when it cannot be afforded or (gear) the stash is full. */
export function buy(p: Profile, i: Item): Profile | null {
  if (i.t === "valuable") return p.cash < buyPrice(i) ? null : { ...p, cash: p.cash - buyPrice(i), res: addRes(p.res, [i.kind]) };
  if (p.cash < buyPrice(i) || stashUsed(p) >= stashCap(p.hideout)) return null;
  return { ...p, cash: p.cash - buyPrice(i), stash: [...p.stash, { ...i }] };
}

/** Sells the stash entry at `index`. A starter weapon is not for sale: the profile stays as it is. */
export function sell(p: Profile, index: number): Profile {
  const i = p.stash[index];
  if (!i || isStarter(i)) return p;
  return { ...p, cash: p.cash + sellPrice(i), stash: p.stash.filter((_, n) => n !== index) };
}

/** Buys a pack of rounds of `kind` (`AMMO.kinds[kind].pack`) onto the base's count; null when it cannot be afforded. */
export function buyAmmo(p: Profile, kind: AmmoKind): Profile | null {
  const a = AMMO.kinds[kind];
  const cost = a.pack * a.price;
  if (p.cash < cost) return null;
  return { ...p, cash: p.cash - cost, ammo: { ...(p.ammo ?? emptyAmmo()), [kind]: (p.ammo?.[kind] ?? 0) + a.pack } };
}

/** The rounds of `kind` a fill would buy (what the next raid could carry and the base lacks) and what they cost. */
export function ammoShort(p: Pick<Profile, "ammo">, kind: AmmoKind): { n: number; cost: number } {
  const a = AMMO.kinds[kind];
  const n = Math.max(0, a.cap - AMMO.issued[kind] - (p.ammo?.[kind] ?? 0));
  return { n, cost: n * a.price };
}

/**
 * Fills the next raid's rounds of `kind` to the cap, as a tower is refilled: the rounds lacking at
 * their price, as many as the cash pays for. Null when none can be bought.
 */
export function fillAmmo(p: Profile, kind: AmmoKind): Profile | null {
  const a = AMMO.kinds[kind];
  const n = Math.min(ammoShort(p, kind).n, Math.floor(p.cash / a.price));
  if (n <= 0) return null;
  return { ...p, cash: p.cash - n * a.price, ammo: { ...(p.ammo ?? emptyAmmo()), [kind]: (p.ammo?.[kind] ?? 0) + n } };
}

/** Sells one valuable of `kind` at its worth; the profile stays as it is with none held. */
export function sellRes(p: Profile, kind: ValuableKind): Profile {
  return p.res[kind] > 0 ? { ...p, cash: p.cash + sellPrice({ t: "valuable", kind }), res: addRes(p.res, [kind], -1) } : p;
}

/** A raid's loadout, as stash indices. */
export interface Loadout {
  weapons: number[];
  armor: number | null;
  heals: Record<HealKind, number>;
}

export const emptyLoadout = (): Loadout => ({ weapons: [], armor: null, heals: { cell: 0, battery: 0, syringe: 0, medkit: 0 } });

/** How many of a heal the stash holds. */
export const healCount = (p: Profile, k: HealKind) => p.stash.filter((i) => i.t === "heal" && i.kind === k).length;

/** Heals issued to every raid, whatever it carries: `META.starter.heals` and the infirmary's. */
export function issuedHeals(p: Pick<Profile, "hideout"> & Partial<Pick<Profile, "poiState">>): Record<HealKind, number> {
  const sick = infirmaryHeals(p.hideout);
  // The nodes held that issue a heal (`UNLOCKS[].heal`) add theirs.
  const nodes = p.poiState ? unlocked({ poiState: p.poiState }).heals : [];
  return Object.fromEntries(HEAL_KINDS.map((k) => [k, Math.min(HEAL_SPECS[k].max, META.starter.heals[k] + sick[k] + nodes.filter((h) => h === k).length)])) as Record<HealKind, number>;
}

/** How many heals of a kind a loadout can take from the stash: what it holds, up to what the issued ones leave room for. */
export function healRoom(p: Profile, k: HealKind): number {
  return Math.max(0, Math.min(healCount(p, k), HEAL_SPECS[k].max - issuedHeals(p)[k]));
}

/** The stash indices of the starter weapons, in stash order. */
export const starterPicks = (p: Pick<Profile, "stash">): number[] => p.stash.flatMap((i, n) => (isStarter(i) ? [n] : []));

/** A loadout that picks no weapon picks the starter weapons: no raid goes out unarmed. */
export const armed = (p: Pick<Profile, "stash">, l: Loadout): Loadout => (l.weapons.some((n) => p.stash[n]?.t === "weapon") ? l : { ...l, weapons: starterPicks(p).slice(0, 2) });

/** What a loadout takes, by what it holds: `Profile.lastKit` after a raid starts with it. */
export function kitPicks(p: Profile, l: Loadout): KitPicks {
  const k = picks(p, l);
  const a = k.armor === null ? undefined : p.stash[k.armor];
  return {
    weapons: k.weapons.flatMap((n) => {
      const i = p.stash[n];
      return i?.t === "weapon" ? [{ kind: i.kind, rarity: i.rarity, ...(i.starter ? { starter: true as const } : {}) }] : [];
    }),
    armor: a?.t === "armor" ? a.tier : 0,
    heals: Object.fromEntries(HEAL_KINDS.map((h) => [h, Math.max(0, Math.min(l.heals[h], healRoom(p, h)))])) as Record<HealKind, number>,
  };
}

/**
 * The last raid's loadout picked again from the stash as it stands: each weapon and the armour
 * while the stash still holds one like it, and the heals up to what it holds now. A
 * weapon of it no longer in the stash leaves its slot to a starter weapon not picked yet, so the
 * shelves always pick two weapons (with no last raid, the two starters).
 */
export function recallLoadout(p: Profile): Loadout {
  const l = emptyLoadout();
  const last = p.lastKit;
  if (!last) return armed(p, l);
  const used = new Set<number>();
  const find = (match: (i: Item) => boolean) => {
    const n = p.stash.findIndex((i, at) => !used.has(at) && match(i));
    if (n >= 0) used.add(n);
    return n;
  };
  for (const w of last.weapons.slice(0, 2)) {
    const n = find((i) => i.t === "weapon" && i.kind === w.kind && i.rarity === w.rarity && isStarter(i) === !!w.starter);
    if (n >= 0) l.weapons.push(n);
  }
  if (last.armor > 0) {
    const n = find((i) => i.t === "armor" && i.tier === last.armor);
    if (n >= 0) l.armor = n;
  }
  for (const h of HEAL_KINDS) l.heals[h] = Math.max(0, Math.min(last.heals[h] ?? 0, healRoom(p, h)));
  for (const n of starterPicks(p)) if (l.weapons.length < 2 && !l.weapons.includes(n)) l.weapons.push(n);
  return armed(p, l);
}

/**
 * The stash entries a loadout really takes, resolved as `takeKit()` does: up to two weapons
 * and one armour. Picks that are not of their kind are dropped.
 */
function picks(p: Profile, l: Loadout): { weapons: number[]; armor: number | null } {
  const weapons = [...new Set(l.weapons.slice(0, 2))].filter((n) => p.stash[n]?.t === "weapon");
  const armor = l.armor !== null && p.stash[l.armor]?.t === "armor" ? l.armor : null;
  return { weapons, armor };
}

/**
 * Whether a raid may start at `from`: a way in (`from` null) always; a depot only when it is on
 * and a node held opens a start from it (`departDepots()`). The loadout is the same either way.
 */
export const fitsStart = (p: Profile, from: PoiId | null): boolean => from === null || departDepots(p).includes(from);

/**
 * Takes a loadout out of the stash. Picking no weapon picks the starter weapons (`armed()`), which
 * go along but stay in the stash: they are never lost. The heals issued to every raid
 * (`issuedHeals()`) come on top of any picked from the stash. The profile remembers the loadout (`Profile.lastKit`) for the next raid.
 */
export function takeKit(p: Profile, l: Loadout): { profile: Profile; kit: Kit };
/** For a start from a depot (`from`), null when no raid may start there (`fitsStart()`). */
export function takeKit(p: Profile, l: Loadout, from: PoiId | null): { profile: Profile; kit: Kit } | null;
export function takeKit(p: Profile, given: Loadout, from: PoiId | null = null): { profile: Profile; kit: Kit } | null {
  const l = armed(p, given);
  if (!fitsStart(p, from)) return null;
  const take = new Set<number>();
  const weapons: Kit["weapons"] = [];
  const out = new Set<number>();
  for (const n of l.weapons.slice(0, 2)) {
    const i = p.stash[n];
    if (i?.t === "weapon" && !out.has(n)) {
      out.add(n);
      // A starter weapon goes along but its stash entry stays.
      if (i.starter) weapons.push({ kind: i.kind, rarity: i.rarity, starter: true });
      else {
        take.add(n);
        weapons.push({ kind: i.kind, rarity: i.rarity });
      }
    }
  }
  let armor: Rarity = 0;
  const a = l.armor === null ? undefined : p.stash[l.armor];
  if (a?.t === "armor" && l.armor !== null) {
    take.add(l.armor);
    armor = a.tier;
  }
  const issued = issuedHeals(p);
  const heals = { cell: 0, battery: 0, syringe: 0, medkit: 0 } as Record<HealKind, number>;
  for (const k of HEAL_KINDS) {
    // A kind holds at most HEAL_SPECS[k].max, issued ones included.
    let want = Math.min(l.heals[k], HEAL_SPECS[k].max - issued[k]);
    p.stash.forEach((i, n) => {
      if (want > 0 && i.t === "heal" && i.kind === k && !take.has(n)) {
        take.add(n);
        heals[k]++;
        want--;
      }
    });
  }
  const rounds = ammoFor(p);
  const kit: Kit = {
    weapons,
    armor,
    heals: Object.fromEntries(HEAL_KINDS.map((k) => [k, heals[k] + issued[k]])) as Record<HealKind, number>,
    ammo: rounds.carry,
  };
  return { profile: { ...p, stash: p.stash.filter((_, n) => !take.has(n)), ammo: rounds.left, lastKit: kitPicks(p, l) }, kit };
}

/**
 * What comes home through the pouch on a wipe: the most valuable valuables that fit its slots
 * (`at`: their places in `haul`).
 */
export function pouchKeep(haul: ValuableKind[], slots: number = META.pouch): { haul: ValuableKind[]; at: number[] } {
  const at = bestFitValuableSlots(haul, slots);
  return { haul: at.map((n) => haul[n]), at };
}

/** The most valuable valuables that fit in `slots` bag slots (valuables only; wipe uses `pouchKeep`). */
export const bestFitValuables = (haul: ValuableKind[], slots: number = META.pouch): ValuableKind[] => bestFitValuableSlots(haul, slots).map((n) => haul[n]);

/** The places in `haul` of the most valuable valuables that fit in `slots` bag slots. */
function bestFitValuableSlots(haul: ValuableKind[], slots: number): number[] {
  // Knapsack over the few slots: best[c] is the best pick using at most c slots.
  let best: { value: number; pick: number[] }[] = Array.from({ length: slots + 1 }, () => ({ value: 0, pick: [] }));
  haul.forEach((k, n) => {
    const size = VALUABLES[k].size;
    const next = best.map((b) => ({ value: b.value, pick: b.pick }));
    for (let c = size; c <= slots; c++) {
      const v = best[c - size].value + VALUABLES[k].value;
      if (v > next[c].value) next[c] = { value: v, pick: [...best[c - size].pick, n] };
    }
    best = next;
  });
  return best[Math.max(0, slots)]?.pick ?? [];
}

/**
 * What a raid brings home, the ways in it taught, and what the stash had no room for (倉庫の整理待ち).
 */
export interface Settlement {
  profile: Profile;
  home: Item[];
  /** Ways in the raid walked to that the base did not offer before (only when the player got off alive). */
  learned: EntryId[];
  /**
   * Overflow this settle (also on `profile.pending`). Kept as `sold` for older results lines until
   * 倉庫の整理 sells chosen items; `soldFor` is 0 from settle (nothing is sold on the spot).
   */
  sold: Item[];
  soldFor: number;
  /** Same items as `sold` after settle: the haul that waits for 倉庫の整理. */
  pending: Gear[];
  /** Nodes that became the player's overnight (`DayChange.gained`). */
  gained: NodeId[];
  /** The nodes that turned the player's overnight, and those the enemy took, all told and in turn (`DayChange`). */
  front: FrontChange;
  /** Other players' nodes beat by beat (`DayChange.rivals`); left out, none. */
  rivals?: DayChange["rivals"];
  raid: FrontChange;
  after: FrontChange;
  /**
   * 拠点の収入 collected as the raid came home (the caller adds it, meta/income.ts).
   */
  income: number;
  /** Credits for the nodes the raid took after its first, got off alive (`MOMENTUM.spoils`); left out, none. */
  spoils?: number;
  /** The mod parts worn when the raid ended, which may be analysed (`analyse()`): none unless the player got off alive. */
  analysable: ModKind[];
  /**
   * Trophy change this settle (`gained` / `lost` / `defended` / `stars`); left out when none moved.
   * `stars` is set for a 「攻める」raid (0–3), even when the net delta is 0.
   */
  trophies?: { before: number; after: number; gained: number; lost: number; defended?: number; stars?: number; failed?: number };
  /**
   * Rival / contested hubs taken this settle (home raid): owner id at raid start, for 島の知らせ
   * 「{誰}の{拠点}を制圧した · トロフィー +n · 倉庫へ届く」. Left out when none.
   */
  takenRival?: { id: NodeId; owner: string }[];
  /**
   * CoC-style raid loot from 制圧 that actually entered the stash this settle (not left pending).
   * View-only: 「倉庫へ届いた」 must not claim overflow that 「倉庫に入らなかった」 already lists.
   */
  seized?: { poi: PoiId; kinds: ValuableKind[] }[];
  /**
   * 部隊戦 that just closed this settle (作り順⑤), when the period ended.
   * `stars` = clan-war shaped hub stars (TKT-219); trophies do not move.
   */
  /** League band crossed this settle (TKT-219); left out when unchanged. */
  league?: { from: string; to: string };
  /**
   * League win-bonus materials awarded this settle (TKT-219; 「攻める」stars only).
   * Left out when none.
   */
  winBonus?: number;
  /** 今日の星 after an attack: today's stars, the goal, and the box when this attack reached it. Left out with no attack. */
  daily?: { stars: number; goal: number; box?: Reward };
  /** トロフィーの道: the milestones reached for the first time this settle, each paid. Left out when none. */
  road?: { at: number; reward: Reward }[];
}

/** Whether the profile still has items waiting for 倉庫の整理 (blocks departure from the gate). */
export const needsOrganize = (p: Pick<Profile, "pending">) => (p.pending?.length ?? 0) > 0;

/** Free stash slots (starter weapons take none). */
export const stashRoom = (p: Pick<Profile, "stash" | "hideout">) => Math.max(0, stashCap(p.hideout) - stashUsed(p));

/**
 * Sells one pending item during 倉庫の整理. Returns null when the index is out of range.
 * Credits go to the profile; the item leaves pending.
 */
export function sellPending(p: Profile, index: number): { profile: Profile; sold: Item; soldFor: number } | null {
  const i = p.pending[index];
  if (!i) return null;
  const soldFor = sellPrice(i);
  return {
    profile: { ...p, cash: p.cash + soldFor, pending: p.pending.filter((_, n) => n !== index) },
    sold: i,
    soldFor,
  };
}

/**
 * Sells one stash entry during 倉庫の整理 to free a slot. A starter weapon is not for sale.
 */
export function sellForOrganize(p: Profile, index: number): { profile: Profile; sold: Item; soldFor: number } | null {
  const i = p.stash[index];
  if (!i || isStarter(i)) return null;
  const soldFor = sellPrice(i);
  return {
    profile: { ...p, cash: p.cash + soldFor, stash: p.stash.filter((_, n) => n !== index) },
    sold: i,
    soldFor,
  };
}

/**
 * Moves one pending item into the stash when there is room. Null when full or the index is bad.
 */
export function keepPending(p: Profile, index: number): Profile | null {
  const i = p.pending[index];
  if (!i || stashRoom(p) <= 0) return null;
  return {
    ...p,
    stash: [...p.stash, i],
    pending: p.pending.filter((_, n) => n !== index),
  };
}

/** Mod kinds as a known list: real ones only, once each, in `MOD_KINDS` order, always with `MOD_START`. */
export const knownMods = (ids: readonly unknown[]): ModKind[] => MOD_KINDS.filter((k) => MOD_START.includes(k) || ids.includes(k));

/**
 * Analyses one mod part the settled raid brought out (`Settlement.analysable`): its kind joins the
 * known ones, so the bins hold it from the next raid on. Null for a kind the raid did not bring
 * out alive, or one already known.
 */
export function analyse(p: Profile, settled: Pick<Settlement, "analysable">, kind: ModKind): Profile | null {
  if (!settled.analysable.includes(kind) || p.known.includes(kind)) return null;
  return { ...p, known: knownMods([...p.known, kind]) };
}

/** Valuables the factory's levels not yet built still ask for, by kind. */
export function factoryNeeded(p: Pick<Profile, "factory"> & Partial<Pick<Profile, "building">>): Record<ValuableKind, number> {
  const out = Object.fromEntries(Object.keys(VALUABLES).map((k) => [k, 0])) as Record<ValuableKind, number>;
  for (const l of FACTORY.levels.slice(plannedFactory({ factory: p.factory, building: p.building ?? null }) + 1)) for (const [k, n] of l.cost?.items ?? []) out[k] += n;
  return out;
}

/** Valuables the hideout still asks for beyond what the base holds, by kind. */
export function hideoutWanted(p: Profile): Record<ValuableKind, number> {
  const out = stillNeeded(plannedHideout(p));
  for (const k of Object.keys(out) as ValuableKind[]) out[k] -= p.res[k];
  return out;
}

/** Valuables the hideout and the factory still ask for beyond what the base holds, by kind. */
export function wanted(p: Profile): Record<ValuableKind, number> {
  const out = stillNeeded(plannedHideout(p));
  const fac = factoryNeeded(p);
  for (const k of Object.keys(out) as ValuableKind[]) out[k] += fac[k] - p.res[k];
  return out;
}

/** The order in which gear claims stash room: the dearest first, since the better of it is found only on the island. */
export const keepOrder = (items: Gear[]): Gear[] => [...items].sort((a, b) => price(b) - price(a));

/**
 * Brings items home: valuables onto their counts (`Profile.res`, no room needed), gear into the
 * stash in `keepOrder()`; gear that does not fit joins `pending` (倉庫の整理待ち). Nothing is sold
 * here: the player chooses in 倉庫の整理.
 */
function store(p: Profile, items: Item[]): { profile: Profile; pending: Gear[] } {
  const res = addRes(p.res, items.flatMap((i) => (i.t === "valuable" ? [i.kind] : [])));
  const room = stashRoom(p);
  const keep = keepOrder(items.filter((i): i is Gear => i.t !== "valuable"));
  const pending = keep.slice(room);
  return {
    profile: {
      ...p,
      res,
      stash: [...p.stash, ...keep.slice(0, room)],
      pending: [...(p.pending ?? []), ...pending],
    },
    pending,
  };
}

/**
 * The holdings `before` held that `after` no longer does: the 島の守り waiting at them go back onto
 * the base's counts and leave the island. A holding taken costs its
 * owner what it had made, never their things (glossary.md 決定 B). The profile, and what came back.
 */
export function keepParcels(before: Pick<Profile, "poiState" | "parcels">, after: Profile): { profile: Profile; back: Parcel[] } {
  const lost = new Set(NODES.filter((n) => before.poiState[n.id]?.state === "own" && after.poiState[n.id]?.state !== "own").map((n) => n.id as string));
  if (!lost.size) return { profile: after, back: [] };
  const seen = new Set<number>();
  const back = [...(before.parcels ?? []), ...(after.parcels ?? [])].filter((q) => lost.has(q.poi) && !seen.has(q.id) && (seen.add(q.id), true));
  if (!back.length) return { profile: after, back };
  const kept = { ...after, parcels: (after.parcels ?? []).filter((q) => !lost.has(q.poi)) };
  return { profile: store(kept, back.map((q) => ({ t: "valuable" as const, kind: q.kind }))).profile, back };
}

/**
 * Puts what came off the island into the stash.
 * What was sent home from a depot arrives however the raid ended; the depots switched on
 * and the map explored are kept too. The ways in walked to are learned only when the player got
 * off alive: a wipe forgets them. A manual hunt target (`Profile.goal`) is cleared on return so
 * it lasts only that one sortie.
 */
export function settle(p: Profile, s: State, rivalTrop?: (owner: string) => number, now = Date.now()): Settlement {
  // A level whose time is up stands before the raid's things come home (meta/building.ts).
  p = finishBuild(p, now);
  const pl = s.player;
  const home: Item[] = s.sent.map((v): Item => ({ t: "valuable", kind: v }));
  if (s.outcome === "extracted") {
    // The starter weapons never left the stash.
    for (const w of pl.weapons) if (w && !w.starter) home.push({ t: "weapon", kind: w.kind, rarity: w.rarity });
    if (pl.armor > 0) home.push({ t: "armor", tier: pl.armor });
    // Every heal left comes home, the issued ones too.
    for (const k of HEAL_KINDS) for (let i = pl.heals[k]; i > 0; i--) home.push({ t: "heal", kind: k });
    for (const v of pl.haul) home.push({ t: "valuable", kind: v });
  } else {
    const kept = pouchKeep(pl.haul, pouchSlots(p.hideout));
    for (const v of kept.haul) home.push({ t: "valuable", kind: v });
  }
  // CoC-style: 制圧 of another player's node seizes that 中継ボックス's 島の守り into the haul.
  // Only when the raid started with island holds (gate / no-island raids never hit this).
  // A sortie's holding is on the neighbour's island: the player's own 島の守り there is never its stock.
  const seized = seizeRivalLoot(s.sortie ? { ...p, parcels: [] } : p, s);
  if (seized.ids.length) s.takenParcels = [...(s.takenParcels ?? []), ...seized.ids];
  for (const it of seized.items) home.push(it);
  // A sortie to a neighbour's holding (docs/ringfall/holdings-raid.md) leaves the player's own
  // island as it was: no capture, depot, way in or explored ground of it is the player's.
  const sortieRaid = !!s.sortie;
  const awayRaid = sortieRaid;
  // TKT-219: league win-bonus materials for 「攻める」stars (before store so they can fit stash).
  // Robot hubs never get this — only a gate-picked rival attack.
  let tropStarsEarly: 0 | 1 | 2 | 3 | undefined;
  let winBonusCount = 0;
  if (s.attack) {
    const a = s.attack;
    const half = a.defenceMax > 0 && a.defenceDealt >= a.defenceMax * 0.5;
    const captured = (s.stats.captured ?? []).includes(a.id);
    tropStarsEarly = starsForRaid({ halfDefence: half, captured, extracted: s.outcome === "extracted" });
    winBonusCount = winBonusMaterials(p.trophies ?? TROPHY.start, tropStarsEarly);
    for (let k = 0; k < winBonusCount; k++) {
      home.push({ t: "valuable", kind: raidReserveKind(s.seed ^ 0xc2b2ae35, a.id, k) });
    }
  }
  const day = awayRaid ? { ...raidDay(s), captured: [] as NodeId[], battle: undefined } : raidDay(s);
  // Overnight change first, while today's island still holds the stash packing.
  const change = raidChange(p, day);
  const { profile, pending } = store(p, home);
  // 倉庫へ届いた must list only what store kept — overflow stays in pending / 「倉庫に入らなかった」 alone.
  const seizedKept = seized.at;
  // Field raids enable synthetic depots for every "own" field node — never copy those into the home profile.
  const depots = awayRaid
    ? [...p.depots]
    : DEPOTS.map((d) => d.poi).filter((id, i) => p.depots.includes(id) || s.depots[i]);
  // Field raids start on the battlefield entry without unlocking it as a home way in.
  const learned = awayRaid
    ? ([] as EntryId[])
    : s.outcome === "extracted"
      ? knownEntries(s.found ?? []).filter((e) => !p.entries.includes(e))
      : [];
  const entries = knownEntries([...p.entries, ...learned]);
  // Aid parcels left / taken this raid (ux-design C2): keep local until the island server answers.
  // `LOCAL_AID` survives parseProfile when sync never ran (Codex: empty code was dropped).
  const takenIds = new Set(s.takenParcels ?? []);
  let parcels = (p.parcels ?? []).filter((q) => !takenIds.has(q.id));
  const nextParcelId = () => 1 + parcels.reduce((n, q) => Math.max(n, q.id), 0);
  // A sortie's depot is the neighbour's: what was left there is no 島の守り of the player's island.
  for (const left of sortieRaid ? [] : (s.leftParcels ?? [])) {
    parcels = [
      ...parcels.filter((q) => q.poi !== left.poi || q.kind !== left.kind),
      { id: nextParcelId(), poi: left.poi, kind: left.kind, from: { code: LOCAL_AID, name: "" }, at: Date.now() },
    ];
  }
  const settled = { ...profile, entries, raids: p.raids + 1, extracted: p.extracted + (s.outcome === "extracted" ? 1 : 0), time: p.time + s.time, seed: nextSeed(p.seed), depots, seen: awayRaid ? p.seen : encodeSeen(s.seen), parcels, incursionTaken: [], ...(sortieRaid && s.attack && (s.stats.captured ?? []).includes(s.attack.id) ? { raided: recordRaid(p.raided ?? [], s.attack.owner, s.attack.id, islandDay(p)) } : {}) };
  // Apply the same overnight pass once the raid's haul is on today's island.
  const { profile: night } = applyRaid(settled, day);
  // Trophy (TKT-218): 「攻める」star score, then overnight / other contested moves (★★ remote).
  const beforeHolds = holdsOf(p.poiState);
  const afterHolds = holdsOf(night.poiState);
  const selfTrop = p.trophies ?? TROPHY.start;
  let tropGained = 0;
  let tropLost = 0;
  // Lost by an attack that took no star (攻めきれず), apart from holdings taken (取られた).
  let tropFailed = 0;
  let tropStars: number | undefined = tropStarsEarly;
  const skip = new Set<NodeId>();
  const attackTaken: { id: NodeId; owner: string }[] = [];
  if (s.attack && tropStars !== undefined) {
    const a = s.attack;
    const d = raidTrophyDelta(a.N, a.M, tropStars);
    if (d > 0) tropGained += d;
    else tropFailed += -d;
    skip.add(a.id);
    if ((s.stats.captured ?? []).includes(a.id)) attackTaken.push({ id: a.id, owner: a.owner });
  }
  const trop = trophyDelta(selfTrop + tropGained - tropFailed, beforeHolds, afterHolds, rivalTrop ?? ((o) => rivalTrophies(o, selfTrop)), skip);
  tropGained += trop.gained;
  tropLost += trop.lost;
  const tropNext = clampTrophies(selfTrop + tropGained - tropLost - tropFailed);
  if (tropNext !== (p.trophies ?? TROPHY.start)) Object.assign(night, { trophies: tropNext });
  // Defender partial loss: a node that left the player's overnight drops its 中継ボックス stock
  // (same line as 「取られた · 島の守りが{誰}の倉庫へ」).
  let nightParcels = night.parcels ?? parcels;
  let outerGuard = p.outerGuard ?? emptyOuterGuard();
  const lostAt = now;
  for (const n of NODES) {
    const before = p.poiState[n.id]?.state;
    const after = night.poiState[n.id]?.state;
    if (before === "own" && after !== "own") {
      nightParcels = nightParcels.filter((q) => q.poi !== n.id);
      // 作り順③: each outer hub lost this settle raises the island shield / loss count.
      if (isContestedShore(n.id) && rivalOf(after ?? "foe")) outerGuard = recordOuterLoss(outerGuard, lostAt);
    }
  }
  if (nightParcels !== (night.parcels ?? parcels)) Object.assign(night, { parcels: nightParcels });
  // 根づく: a node the raid made the player's starts taking root now; one lost drops its time (meta/rooting.ts).
  Object.assign(night, { roots: settleRoots(p.roots, p.poiState, night.poiState, lostAt, s.rooting) });
  if (outerGuard !== (p.outerGuard ?? emptyOuterGuard())) Object.assign(night, { outerGuard });
  // 拠点の収入 is made by the clock and collected at the camp (meta/income.ts), not paid per raid.
  const income = 0;
  // A raid that took more than one node and got off alive is paid for each after the first (`MOMENTUM.spoils`).
  const spoils = s.outcome === "extracted" ? MOMENTUM.spoils.slice(0, momentum(s)).reduce((a, c) => a + c, 0) : 0;
  const next = { ...night, cash: night.cash + spoils };
  // The nodes this raid took back from other players, by the island it started with (`State.hold`), wait to be reported.
  const started = { poiState: Object.fromEntries(POIS.map((o, i) => [o.id, { state: s.hold?.[i] ?? "foe" }])) as Island };
  // Manual 目標 lasts one sortie: clear on return so camp no longer shows 目標にしている.
  // The rounds left come home with a raid got off alive (more than was taken, if picked up); a wipe loses them.
  const ammo = { ...(next.ammo ?? emptyAmmo()) };
  if (s.outcome === "extracted") for (const k of AMMO_KINDS) ammo[k] += Math.max(0, Math.floor(pl.ammo?.[k] ?? 0));
  let fresh: Profile = { ...next, stash: withStarters(next.stash), ammo, goal: null };
  // 今日の星: an attack's stars count toward today's box (meta/daily-stars.ts).
  let daily: Settlement["daily"];
  if (tropStars !== undefined) {
    const d = addDailyStars(p.daily, tropStars);
    fresh = { ...fresh, daily: d.daily };
    if (d.box) fresh = payReward(fresh, d.box);
    daily = { stars: d.daily.stars, goal: DAILY_STARS.goal, ...(d.box ? { box: d.box } : {}) };
  }
  // トロフィーの道: each milestone the trophies reach for the first time pays once (meta/trophy-road.ts).
  const climb = climbRoad(p.road ?? roadAt(selfTrop), fresh.trophies ?? selfTrop);
  fresh = { ...fresh, road: climb.road };
  for (const m of climb.paid) fresh = payReward(fresh, m.reward);
  // A sortie's hold is the neighbour's island, not this one: nothing of the player's was taken back.
  fresh.retaken = sortieRaid ? [...p.retaken] : addRetaken(p.retaken, retakenNodes(started, fresh, capturedIds(s)));
  const takenRival = [
    ...attackTaken,
    ...trop.taken.flatMap((id) => {
      const owner = rivalOf(beforeHolds[nodeIndex(id)] ?? "foe");
      return owner ? [{ id, owner }] : [];
    }),
  ];
  const tropMoved = tropGained > 0 || tropLost > 0 || tropFailed > 0 || tropStars !== undefined;
  // League from trophy before → after this settle (including overnight).
  const league = tropMoved || tropNext !== selfTrop ? leagueChanged(selfTrop, tropNext) : null;
  return {
    profile: fresh,
    home,
    learned,
    // Until 倉庫の整理: overflow listed under the old results line (soldFor 0 — not sold).
    sold: pending,
    soldFor: 0,
    pending,
    ...change,
    income,
    ...(spoils > 0 && { spoils }),
    analysable: s.outcome === "extracted" ? [...(pl.mods ?? [])] : [],
    ...(tropMoved
      ? {
          trophies: {
            before: p.trophies ?? TROPHY.start,
            after: tropNext,
            gained: tropGained,
            lost: tropLost,
            ...(tropFailed > 0 ? { failed: tropFailed } : {}),
            ...(tropStars !== undefined ? { stars: tropStars } : {}),
          },
        }
      : {}),
    ...(takenRival.length ? { takenRival } : {}),
    ...(seizedKept.length ? { seized: seizedKept } : {}),
    ...(league ? { league } : {}),
    // Show awarded count (requested); stash overflow still listed under 倉庫に入らなかった.
    ...(winBonusCount > 0 ? { winBonus: winBonusCount } : {}),
    ...(daily ? { daily } : {}),
    ...(climb.paid.length ? { road: climb.paid } : {}),
  };
}

/**
 * What a sortie set out from a core during a raid won (sim/jump.ts): the stars move the trophies,
 * 核 · 制圧 pays the attack's reward into the stash and records the holding, and what the sortie's
 * depot sent home arrives. The raid of the island goes on, so nothing the player carries comes home
 * here and no raid is counted: that is `settle()`'s, when the island's raid ends.
 */
export function settleSortie(p: Profile, s: State, rivalTrop?: (owner: string) => number): Settlement {
  const bare: State = { ...s, player: { ...s.player, weapons: [], armor: 0, heals: Object.fromEntries(HEAL_KINDS.map((k) => [k, 0])) as State["player"]["heals"], haul: [], haulAt: [], mods: [], ammo: emptyAmmo() } };
  const r = settle(p, bare, rivalTrop);
  return { ...r, profile: { ...r.profile, raids: p.raids, extracted: p.extracted, time: p.time, seed: p.seed, goal: p.goal ?? null, lastKit: p.lastKit } };
}

/**
 * Raid loot from 核 · 制圧 of rival-held nodes (CoC resource loot, including AI):
 * 島の守り stock at that 中継ボックス → warehouse; empty stock still pays `SEIZE.emptyReserve`
 * commons; every 制圧 also adds `SEIZE.bonus` on top so the core capture feels like materials
 * even when trophies are the ownership change. Empty when no island / no rivals (sim gate).
 */
export function seizeRivalLoot(
  p: Pick<Profile, "parcels" | "seed">,
  s: Pick<State, "hold" | "stats" | "seed">,
): { items: Item[]; ids: number[]; at: { poi: PoiId; kinds: ValuableKind[] }[] } {
  const items: Item[] = [];
  const ids: number[] = [];
  const at: { poi: PoiId; kinds: ValuableKind[] }[] = [];
  const hold = s.hold;
  if (!hold) return { items, ids, at };
  const stock = p.parcels ?? [];
  const taken = new Set<number>();
  const seed = s.seed ?? p.seed;
  for (const id of capturedIds(s)) {
    const i = poiIndex(id);
    const who = i >= 0 ? rivalOf(hold[i] ?? "foe") : null;
    if (i < 0 || who === null) continue;
    const kinds: ValuableKind[] = [];
    for (const q of stock) {
      if (q.poi !== id || taken.has(q.id)) continue;
      taken.add(q.id);
      ids.push(q.id);
      items.push({ t: "valuable", kind: q.kind });
      kinds.push(q.kind);
    }
    // Empty 中継ボックス: several commons so 核 · 制圧 still feeds 倉庫へ届いた (was 1).
    if (!kinds.length) {
      for (let k = 0; k < SEIZE.emptyReserve; k++) {
        const kind = raidReserveKind(seed, id, k);
        items.push({ t: "valuable", kind });
        kinds.push(kind);
      }
    }
    // Always a small bonus on top of parcels (CoC: breaking in yields resources).
    for (let k = 0; k < SEIZE.bonus; k++) {
      const kind = raidReserveKind(seed ^ 0x85ebca6b, id, k + SEIZE.emptyReserve);
      items.push({ t: "valuable", kind });
      kinds.push(kind);
    }
    at.push({ poi: id, kinds });
  }
  return { items, ids, at };
}

/** A common material for rival 制圧 loot, hashed from the raid seed, the POI and a slot. */
function raidReserveKind(seed: number, poi: PoiId, slot = 0): ValuableKind {
  const pool: ValuableKind[] = ["parts", "parts", "circuit"];
  const h = (Math.imul(seed ^ 0x9e3779b9 ^ Math.imul(slot + 1, 0x85ebca6b), poiIndex(poi) + 1) >>> 0) % pool.length;
  return pool[h]!;
}

/** What stands between a module and its next level: items short (kind, have, need) and credits short. */
export function shortfall(p: Profile, m: ModuleId): { items: [ValuableKind, number, number][]; cash: number } | null {
  const l = nextLevel(plannedHideout(p), m);
  if (!l) return null;
  const have = (k: ValuableKind) => p.res[k];
  return {
    items: l.items.filter(([k, n]) => have(k) < n).map(([k, n]) => [k, have(k), n]),
    cash: Math.max(0, l.cash - p.cash),
  };
}

/** Whether a module's next level can be started now: nothing lacking and nothing else building. */
export const canBuild = (p: Profile, m: ModuleId) => {
  const s = shortfall(p, m);
  return !p.building && !!s && !s.items.length && !s.cash;
};

/**
 * What the valuables a module's next level still lacks cost at the trader's (`buyPrice()`): 0 when
 * the base holds them all, null when the module is complete.
 */
export function shortPrice(p: Profile, m: ModuleId): number | null {
  const s = shortfall(p, m);
  return s && s.items.reduce((n, [k, have, need]) => n + (need - have) * buyPrice({ t: "valuable", kind: k }), 0);
}

/**
 * Builds a module's next level, buying at the trader's the valuables the base lacks for it: what
 * is bought goes straight into the level. Null when nothing is
 * lacking (that is `build()`) or the credits do not reach both the trader's price and the level's.
 */
export function buildBuying(p: Profile, m: ModuleId, now = Date.now()): Profile | null {
  const s = shortfall(p, m);
  const l = nextLevel(plannedHideout(p), m);
  const price = shortPrice(p, m);
  if (p.building || !s || !l || !price || p.cash < price + l.cash) return null;
  const bought = s.items.flatMap(([k, have, need]) => Array.from({ length: need - have }, () => k));
  return build({ ...p, cash: p.cash - price, res: addRes(p.res, bought) }, m, now);
}

/**
 * Starts building a module's next level at `now`, taking its valuables and credits from the base:
 * the level stands once its time (`BUILD`) is up (`finishBuild()`). Null when it cannot be built
 * or something else is building.
 */
export function build(p: Profile, m: ModuleId, now = Date.now()): Profile | null {
  const l = nextLevel(p.hideout, m);
  if (!l || !canBuild(p, m)) return null;
  const res = addRes(p.res, l.items.flatMap(([k, n]) => Array.from({ length: n }, () => k)), -1);
  return { ...p, cash: p.cash - l.cash, res, building: startBuild(m, p.hideout[m] + 1, now) };
}

/**
 * The POI ids in the order v1 and v2 saves numbered them: those saves kept a key's POI
 * as its place in this list.
 */
const V2_POIS: PoiId[] = ["supply", "quarry", "relay", "pad"];

/**
 * Accepts a stored profile only if it has the right shape. Older versions migrate forward;
 * v1–v33 fields `quests` / `board` / `taken` / `records` are ignored and dropped (v34).
 * v1–v34 field `events` is ignored and dropped (v35).
 * v1–v36 has nothing map-table-related on Profile to drop (the station was UI-only); emit as current.
 * v1–v37 has nothing vehicle-related on Profile to drop (camp vehicle was UI-only).
 * v1–v38 has nothing fortify-related on Profile to drop (fortify was raid/server only); accept saves and emit current.
 * v1–v39 has no island-news archive on Profile; v40 adds `news` (最新 10 件).
 * v1–v40 has nothing contested-hub-specific on Profile (ownership lives in poiState rival holds);
 * v41 marks 方向 A 取り合う拠点 (TKT-195) for stack consistency.
 * v41 and older have no `pending` / `goal`; v42 adds 倉庫の整理待ち and the hunt target.
 * v42 and older may hold `cycle` / `cycleDay` / `liberations` (島の解放); v43 drops them — the island never resets.
 * v43 and older contest only the four shore hubs; v44 marks outer-edge contested hubs (作り順②) for stack consistency (ownership still in poiState).
 * v44 and older have no `outerGuard`; v45 adds anti-snowball (作り順③: island shield + loss cap).
 * v45 and older have no `team`; v46 adds 4-person teams with AI の仲間 fill (作り順④).
 * v46 and older have no `teamBattle`; v47 adds 部隊戦 on the field (作り順⑤).
 * v47 and older may lack war-power hooks / team `score` on `teamBattle`; v48 fills them (作り順⑥).
 * v49 and older may hold `team` / `teamBattle` (チーム・部隊戦); v50 drops them (glossary.md 決定 C).
 * v50 and older may hold other players' nodes on the player's own island; v51 makes them the enemy's
 * (only other players take holdings, and a holding taken goes back to the robots) and adds `attackedAt`.
 * v51 and older count the island's day by raids (`day`); v52 keeps when it started (`since`) and counts calendar days.
 * v52 and older are paid 拠点の収入 at each settle; v53 makes it by the clock at each holding (`stores`).
 * v53 and older keep no record of the sorties on the holdings; v54 adds `attacks` (攻められた記録).
 * v54 and older may hold `expeditions` / `incoming` (遠征, removed), which v55 drops.
 * v55 and older may have built the 作業台 or the 無線機 (removed): v56 drops them and pays back what their levels took (`REMOVED_MODULES`).
 * v56 and older may hold a 強度 and the best each POI was freed at (`threat` / `freedAt`, removed): v57 drops them.
 * v57 and older may hold routes opened and tools in the stash (removed), and vault keys (removed): v58 drops the routes and pays each tool and key back (`REMOVED_ITEMS`).
 * v58 and older may hold what was sent through each depot (`depotSent`, the depots' allowance, removed): v59 drops it.
 * v59 and older hold valuables of the eight kinds there were: v60 keeps each as the kind it became of the three (`valuableNow()`) and counts them (`res`): the valuables leave the stash and what waited for it, and take no room.
 * Before v33 no "own" | "foe": legacy "freed" | "held" are normalized via parseIsland.
 */
/**
 * The hideout modules that are gone (作業台, 無線機), with what each of their levels had taken in all: its
 * credits and its valuables at their worth. A save that built them is paid that back, once, as it loads.
 */
const REMOVED_MODULES: Record<string, number[]> = { workbench: [0, 1280, 9080], radio: [0, 2010, 9110] };
/** What a tool or a vault's key left in the stash (or waiting for it) of a save from before v58 is paid back at: what the trader paid for it. */
const REMOVED_ITEMS: Record<string, (i: Record<string, unknown>) => number> = { tool: (i) => ({ cutter: 700, charge: 900 })[i.kind as string] ?? 0, key: () => 320 };

export function parseProfile(raw: unknown, seed = 1): Profile | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  if (![1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63, 64, 65].includes(o.v as number) || typeof o.cash !== "number" || !Array.isArray(o.stash)) return null;
  const old = o.v === 1 || o.v === 2;
  const migrate = (i: unknown): unknown => {
    // v60: a valuable of a kind that is gone is the kind it became.
    if (i && typeof i === "object" && (i as Record<string, unknown>).t === "valuable") {
      const kind = valuableNow((i as Record<string, unknown>).kind);
      return kind ? { t: "valuable", kind } : null;
    }
    if (!old || !i || typeof i !== "object" || (i as Record<string, unknown>).t !== "key") return i;
    const n = (i as Record<string, unknown>).poi;
    return Number.isInteger(n) && V2_POIS[n as number] ? { t: "key", poi: V2_POIS[n as number] } : null;
  };
  const ok = (i: unknown): i is Item => {
    if (!i || typeof i !== "object") return false;
    const x = i as Record<string, unknown>;
    if (x.t === "weapon") return typeof x.kind === "string" && x.kind in META.weapon && [0, 1, 2, 3].includes(x.rarity as number);
    if (x.t === "armor") return [1, 2, 3].includes(x.tier as number);
    if (x.t === "heal") return HEAL_KINDS.includes(x.kind as HealKind);
    if (x.t === "valuable") return typeof x.kind === "string" && x.kind in VALUABLES;
    return false;
  };
  const h = (o.hideout ?? {}) as Record<string, unknown>;
  const hideout = emptyHideout();
  for (const m of MODULES) if (Number.isInteger(h[m])) hideout[m] = Math.max(0, Math.min(HIDEOUT[m].levels.length, h[m] as number));
  // v56: the modules that are gone give back what they took.
  const toolsBack = [...o.stash, ...(Array.isArray(o.pending) ? o.pending : [])].reduce((n: number, i: unknown) => n + (i && typeof i === "object" ? (REMOVED_ITEMS[(i as Record<string, unknown>).t as string]?.(i as Record<string, unknown>) ?? 0) : 0), 0);
  const refund = toolsBack + Object.entries(REMOVED_MODULES).reduce((n, [m, paid]) => n + (Number.isInteger(h[m]) ? paid[Math.max(0, Math.min(paid.length - 1, h[m] as number))] : 0), 0);
  const num = (x: unknown) => (typeof x === "number" && x >= 0 ? x : 0);
  const depots = Array.isArray(o.depots) ? [...new Set(o.depots.filter((d): d is PoiId => typeof d === "string" && poiIndex(d as PoiId) >= 0))] : [];
  const entries = typeof o.v === "number" && o.v < 11 ? ENTRIES.map((e) => e.id) : knownEntries(Array.isArray(o.entries) ? o.entries.filter((e): e is string => typeof e === "string") : []);
  const poiState = typeof o.v === "number" && o.v >= 13 ? parseIsland(o.poiState, false) : blankIsland();
  const roots = typeof o.v === "number" && o.v >= 64 ? parseRoots(o.roots) : {};
  const { region, entry } = allowedStart({ entries, depots, poiState, roots }, REGIONS.find((r) => r.id === o.region)?.id ?? HOME_REGION.id, o.entry);
  const raids = num(o.raids);
  const day = (typeof o.v === "number" && o.v >= 13) && Number.isInteger(o.day) && (o.day as number) >= 1 ? (o.day as number) : raids + 1;
  // v52: the island's day is the calendar's (meta/days.ts); an older save's count of raids is kept as days since it started.
  const since = typeof o.v === "number" && o.v >= 52 ? (Number.isFinite(o.since) ? Math.max(0, o.since as number) : 0) : sinceFor(day);
  const v17 = typeof o.v === "number" && o.v >= 17;
  const v19 = typeof o.v === "number" && o.v >= 19;
  const v20 = typeof o.v === "number" && o.v >= 20;
  // A weapon keeps its starter mark only as one of the starter weapons; the others' marks are dropped.
  const asItem = (i: Gear): Gear => (i.t === "weapon" ? { t: "weapon", kind: i.kind, rarity: i.rarity, ...(i.starter === true ? { starter: true as const } : {}) } : i);
  const gear = (i: Item): i is Gear => i.t !== "valuable";
  const stored = o.stash.map(migrate).filter(ok);
  const waiting = typeof o.v === "number" && o.v >= 42 && Array.isArray(o.pending) ? o.pending.map(migrate).filter(ok) : [];
  // v60: the valuables are counts (`res`); those an older save kept in its stash, or waiting for it, are counted in.
  const saved = (o.res ?? {}) as Record<string, unknown>;
  const res = emptyRes();
  for (const k of Object.keys(res) as ValuableKind[]) if (Number.isInteger(saved[k]) && (saved[k] as number) > 0) res[k] = saved[k] as number;
  for (const i of [...stored, ...waiting]) if (i.t === "valuable") res[i.kind]++;
  const items = stored.filter(gear).map(asItem);
  const cap = stashCap(hideout);
  // Cap excess goes to pending (倉庫の整理待ち) instead of being dropped silently.
  let room = cap;
  const kept: Gear[] = [];
  const overflow: Gear[] = [];
  for (const i of items) {
    if (isStarter(i) || room-- > 0) kept.push(i);
    else overflow.push(i);
  }
  const stash = withStarters(kept);
  const savedPending = waiting.filter(gear).map(asItem).filter((i) => !isStarter(i));
  const pending = [...overflow, ...savedPending];
  const goal =
    typeof o.v === "number" && o.v >= 42 ? valuableNow(o.goal) : null;
  const v27 = typeof o.v === "number" && o.v >= 27;
  const v32 = typeof o.v === "number" && o.v >= 32;
  const trophies = v32 && Number.isFinite(o.trophies) ? Math.max(TROPHY.min, Math.min(TROPHY.max, Math.floor(o.trophies as number))) : TROPHY.start;
  // Old quests / board / taken / records / events are dropped without reading (save compat).
  // v37: map table removed (no Profile fields to drop; stack consistency).
  // v38: camp vehicle removed (no Profile fields to drop; stack consistency).
  // v39: fortify (核 · 固める) removed (raid/server only; no Profile fields to drop; stack consistency).
  // v40: 島の知らせの控え（`news`）。v39 以前は無し。
  // v41: 取り合う海岸拠点（方向 A）。専用フィールドは無し（poiState の rival が持ち主）。
  // v42: 倉庫の整理待ち（`pending`）と入手先の目標（`goal`）。
  // v43: 島の解放（cycle / cycleDay / liberations）を外す。島は終わりなく育つ。
  // v44: 外側の取り合う拠点（作り順②）。専用フィールドは無し（poiState の rival が持ち主）。
  // v45: 作り順③の島の盾・喪失上限（`outerGuard`）。
  // v46: 作り順④の 4 人チーム（`team`、空きは AI の仲間）。
  // v47: 作り順⑤の部隊戦（`teamBattle`、荒地の戦場）。
  // v48: 作り順⑥の力・懸賞金・部隊戦チーム得点（`teamBattle.score`）。個人 `warScore` は捨てる。
  // v50: チーム・部隊戦（`team` / `teamBattle`）を捨てる。
  const news =
    typeof o.v === "number" && o.v >= 40 && Array.isArray(o.news)
      ? o.news.filter((s): s is string => typeof s === "string" && s.trim().length > 0).map((s) => s.trim()).slice(0, 10)
      : [];
  const outerGuard =
    typeof o.v === "number" && o.v >= 45 ? parseOuterGuard(o.outerGuard) : emptyOuterGuard();
  // v49: holdings of other islands the sorties took (`raided`).
  const raided = typeof o.v === "number" && o.v >= 49 ? parseRaided(o.raided) : [];
  const seedN = Number.isInteger(o.seed) ? (o.seed as number) & 0xffff : seed & 0xffff;
  // v61: the rounds the base holds (`ammo`); older saves hold none.
  const savedAmmo = (typeof o.v === "number" && o.v >= 61 && o.ammo && typeof o.ammo === "object" ? o.ammo : {}) as Record<string, unknown>;
  const ammo = emptyAmmo();
  for (const k of AMMO_KINDS) if (Number.isInteger(savedAmmo[k]) && (savedAmmo[k] as number) > 0) ammo[k] = savedAmmo[k] as number;
  // v62: how each holding lays out its defence (`layout`); older saves lay out none.
  const layout = typeof o.v === "number" && o.v >= 62 ? parseLayouts(o.layout, CONTESTED_OUTER_IDS) : {};
  // v63: 今日の星 and トロフィーの道; an older save starts today at none and with the milestones under its trophies counted paid.
  const v63 = typeof o.v === "number" && o.v >= 63;
  return {
    v: 65,
    cash: Math.max(0, Math.floor(o.cash)) + refund,
    stash,
    ammo,
    layout,
    res,
    raids,
    extracted: num(o.extracted),
    time: num(o.time),
    region,
    entry,
    entries,
    hideout,
    seed: seedN,
    depots,
    seen: (typeof o.v === "number" && o.v >= 25) && typeof o.seen === "string" && /^[0-9a-f]*$/.test(o.seen) ? o.seen : "",
    since,
    poiState,
    // v64: the nodes still taking root (`roots`); an older save's nodes are all rooted.
    roots,
    factory: v19 && Number.isInteger(o.factory) ? Math.max(0, Math.min(FACTORY_TOP, o.factory as number)) : 0,
    // v65: the level building (`building`); an older save builds none.
    building: typeof o.v === "number" && o.v >= 65 ? parseBuilding(o.building) : null,
    factoryRose: typeof o.v === "number" && o.v >= 65 ? parseFactoryRose(o.factoryRose) : [],
    lastKit: v20 ? parseKitPicks(o.lastKit) : null,
    logSeq: v27 && Number.isInteger(o.logSeq) && (o.logSeq as number) >= 0 ? (o.logSeq as number) : 0,
    retaken: v27 ? parseRetaken(o.retaken) : [],
    parcels: typeof o.v === "number" && o.v >= 30 ? parseParcels(o.parcels) : [],
    incursionTaken: [],
    trophies,
    news,
    pending,
    goal,
    outerGuard,
    raided,
    stores: typeof o.v === "number" && o.v >= 53 ? parseStores(o.stores) : emptyStores(),
    attacks: typeof o.v === "number" && o.v >= 54 ? parseAttacks(o.attacks) : [],
    daily: v63 ? parseDaily(o.daily) : emptyDaily(),
    road: v63 ? parseRoad(o.road, trophies) : roadAt(trophies),
    attackedAt: typeof o.v === "number" && o.v >= 51 && Number.isFinite(o.attackedAt) ? Math.max(0, o.attackedAt as number) : 0,
    // v43: drop cycle / cycleDay / liberations (島の解放) — island never resets.
    known: knownMods(v17 && Array.isArray(o.known) ? o.known : []),
  };
}

/** A saved `lastKit`: well-formed picks only, at most two weapons and a key per POI; anything unreadable, none. */
function parseKitPicks(raw: unknown): KitPicks | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const weapons = (Array.isArray(r.weapons) ? r.weapons : [])
    .filter((w): w is { kind: WeaponKind; rarity: Rarity; starter?: unknown } => !!w && typeof w === "object" && typeof (w as Record<string, unknown>).kind === "string" && ((w as Record<string, unknown>).kind as string) in META.weapon && [0, 1, 2, 3].includes((w as Record<string, unknown>).rarity as number))
    .slice(0, 2)
    .map((w) => ({ kind: w.kind, rarity: w.rarity, ...(w.starter === true ? { starter: true as const } : {}) }));
  const armor = ([0, 1, 2, 3].includes(r.armor as number) ? r.armor : 0) as Rarity;
  const h = (r.heals && typeof r.heals === "object" ? r.heals : {}) as Record<string, unknown>;
  const heals = Object.fromEntries(HEAL_KINDS.map((k) => [k, Number.isInteger(h[k]) ? Math.max(0, Math.min(HEAL_SPECS[k].max, h[k] as number)) : 0])) as Record<HealKind, number>;
  return { weapons, armor, heals };
}

/** What building the factory's next level takes, or null once it is at its top. */
export const nextFactory = (p: Pick<Profile, "factory"> & Partial<Pick<Profile, "building">>): FactoryCost | null => FACTORY.levels[plannedFactory({ factory: p.factory, building: p.building ?? null }) + 1]?.cost ?? null;

/** What stands between the factory and its next level: items short (kind, have, need) and credits short; null at the top. */
export function factoryShortfall(p: Profile): { items: [ValuableKind, number, number][]; cash: number } | null {
  const l = nextFactory(p);
  if (!l) return null;
  const have = (k: ValuableKind) => p.res[k];
  return { items: l.items.filter(([k, n]) => have(k) < n).map(([k, n]) => [k, have(k), n]), cash: Math.max(0, l.cash - p.cash) };
}

/** Whether the factory's next level can be started now: nothing lacking and nothing else building. */
export const canBuildFactory = (p: Profile) => {
  const s = factoryShortfall(p);
  return !p.building && !!s && !s.items.length && !s.cash;
};

/** Starts raising the factory a level at `now`, taking its valuables and credits from the base; null when it cannot. */
export function buildFactory(p: Profile, now = Date.now()): Profile | null {
  const l = nextFactory(p);
  if (!l || !canBuildFactory(p)) return null;
  const res = addRes(p.res, l.items.flatMap(([k, n]) => Array.from({ length: n }, () => k)), -1);
  return { ...p, cash: p.cash - l.cash, res, building: startBuild("factory", p.factory + 1, now) };
}

/**
 * The valuable the raid / map should chase: manual `goal`, else the dearest still needed for the
 * next factory / hideout level, else null.
 */
export function goalKind(p: Profile): ValuableKind | null {
  if (p.goal && p.goal in VALUABLES) return p.goal;
  const want = wanted(p);
  const pick = (items: [ValuableKind, number][] | undefined) => {
    if (!items?.length) return null;
    const short = items.filter(([k]) => want[k] > 0);
    if (!short.length) return null;
    return short.sort((a, b) => VALUABLES[b[0]].value - VALUABLES[a[0]].value)[0]![0];
  };
  const fac = nextFactory(p);
  if (fac) {
    const k = pick(fac.items);
    if (k) return k;
  }
  for (const m of MODULES) {
    const l = nextLevel(plannedHideout(p), m);
    const k = pick(l?.items);
    if (k) return k;
  }
  return null;
}

/** The base's count of `kind` and how many the hideout/factory still want in total (have + shortfall). */
export function goalProgress(p: Profile, kind: ValuableKind): { have: number; need: number } {
  const have = p.res[kind];
  const short = Math.max(0, wanted(p)[kind]);
  return { have, need: have + short };
}

/**
 * The start the base offers first: `region` and `entry` when they may be chosen, else the
 * region's first known way in; a region with neither a known way in nor a depot on gives way
 * to the reservoir, where `FIRST_ENTRY` is always known.
 */
export function allowedStart(p: Pick<Profile, "entries" | "depots" | "poiState" | "roots">, region: RegionId, entry: unknown): { region: RegionId; entry: EntryId } {
  const known = (r: RegionId) => regionOf(r).entries.filter((e) => p.entries.includes(e));
  const reg = canStartIn(p, region) ? region : HOME_REGION.id;
  const ways = known(reg);
  const want = ENTRIES.find((e) => e.id === entry && e.region === reg && ways.includes(e.id));
  // A region open only through a depot keeps a known way in elsewhere as the record of the last walk in.
  const kept = p.entries.find((e) => e === entry);
  return { region: reg, entry: want?.id ?? ways[0] ?? kept ?? FIRST_ENTRY };
}
