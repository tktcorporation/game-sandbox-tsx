import { CHARGE, KINDS, levelDmg, levelHp, type Kind } from "../sim/kinds";
import { LAYOUTS, type Layout, type Placed } from "../sim/layouts";
import { alive, type Raid } from "../sim/raid";
import { SPOTS, spotById } from "../sim/spots";

/*
 * The player's side between raids (docs/keep/design.md, 育てる): the 資材 won from raids and each
 * kind's level, raised one at a time over real time. Pure: the time is always an argument, and
 * nothing runs on a timer: whoever reads the profile finishes a level whose time has come
 * (`finishUpgrade()`), as Ringfall's building does (docs/ringfall/build-time.md).
 */

export const KIND_ORDER: Kind[] = ["rifle", "heavy", "charger", "drone", "sniper", "turret"];

/**
 * Raising a kind, after Clash of Clans' laboratory: one kind at a time, the level paid when it
 * starts and standing once its minutes have passed. A level costs `cost[N]` 資材 for each slot the
 * kind takes in the barracks (a heavy costs twice a rifle) and takes `minutes[N]`; levels go to
 * `max`. The minutes follow Ringfall's workshop (5 min, 30 min, 2 h, 6 h).
 */
export const UPGRADE = {
  max: 5,
  cost: [0, 0, 250, 700, 1800, 4500],
  minutes: [0, 0, 5, 30, 120, 360],
};

/**
 * What a raid pays, after Clash of Clans' loot by destruction: every soldier downed pays `perSlot`
 * for each slot it takes and each level it has, won or lost; taking the core adds `core[stars]`.
 */
export const PAY = { perSlot: 30, core: [0, 200, 450, 800] };

export interface Upgrade {
  kind: Kind;
  /** The level it rises to, and when (ms since the epoch) it started and stands. */
  to: number;
  from: number;
  done: number;
}

/**
 * The player's own defence, after Clash of Clans' army camps: soldiers on the fort's posts (`SPOTS`)
 * up to `slots` of the barracks' room, each kind taking its `KINDS[].slots`, standing at the level
 * the barracks has raised it to. A new profile starts with the AI's light layout, its posts filled.
 */
export const BARRACKS = { slots: 16 };

export interface Profile {
  v: 2;
  res: number;
  levels: Record<Kind, number>;
  up: Upgrade | null;
  /** Which kind stands on each post, by the post's id; a post not named stands empty. */
  defence: Record<string, Kind>;
}

/** The light layout's posts, as a new profile's defence. */
function firstDefence(): Record<string, Kind> {
  const d: Record<string, Kind> = {};
  for (const p of LAYOUTS[0].soldiers) {
    const s = SPOTS.find((q) => Math.hypot(q.x - p.x, q.z - p.z) < 1.5 && Math.abs(q.y - p.y) < 1);
    if (s) d[s.id] = p.kind;
  }
  return d;
}

export function newProfile(): Profile {
  const levels = {} as Record<Kind, number>;
  for (const k of KIND_ORDER) levels[k] = 1;
  return { v: 2, res: 0, levels, up: null, defence: firstDefence() };
}

/** The barracks' room a defence takes. */
export const slotsUsed = (d: Record<string, Kind>) => Object.values(d).reduce((n, k) => n + KINDS[k].slots, 0);

/** Why `kind` cannot stand on post `id` now (its room, a kind the post refuses, or a post unknown), or null when it can. */
export function cannotPlace(p: Profile, id: string, kind: Kind | null): "room" | "post" | "seen" | null {
  const spot = spotById(id);
  if (!spot) return "post";
  if (!kind) return null;
  if (spot.not.includes(kind)) return "seen";
  const now = p.defence[id];
  const used = slotsUsed(p.defence) - (now ? KINDS[now].slots : 0);
  return used + KINDS[kind].slots > BARRACKS.slots ? "room" : null;
}

/** The profile with `kind` on post `id` (null empties it); the same profile when it cannot be. */
export function place(p: Profile, id: string, kind: Kind | null): Profile {
  if (cannotPlace(p, id, kind) || p.defence[id] === (kind ?? undefined)) return p;
  const defence = { ...p.defence };
  if (kind) defence[id] = kind;
  else delete defence[id];
  return { ...p, defence };
}

export const OWN = "own";

/** The player's own defence as a layout to attack, each soldier at its kind's level. */
export function ownLayout(p: Profile): Layout {
  const soldiers: Placed[] = [];
  for (const s of SPOTS) {
    const kind = p.defence[s.id];
    if (kind) soldiers.push({ kind, x: s.x, y: s.y, z: s.z, yaw: s.yaw, level: p.levels[kind] });
  }
  return { id: OWN, name: "自分の守り", stars: 0, soldiers };
}

/** A stored profile read back, anything missing or broken taken from a new one. */
export function parseProfile(raw: unknown): Profile {
  const p = newProfile();
  if (!raw || typeof raw !== "object") return p;
  const o = raw as Partial<Profile>;
  if (typeof o.res === "number" && Number.isFinite(o.res)) p.res = Math.max(0, Math.floor(o.res));
  for (const k of KIND_ORDER) {
    const l = o.levels?.[k];
    if (typeof l === "number" && Number.isInteger(l)) p.levels[k] = Math.min(UPGRADE.max, Math.max(1, l));
  }
  if (o.defence && typeof o.defence === "object") {
    // Version 1 had no defence: it keeps the new profile's. Posts no longer known and room past the
    // barracks' are dropped, in the posts' order.
    p.defence = {};
    for (const s of SPOTS) {
      const k = (o.defence as Record<string, unknown>)[s.id];
      if (typeof k === "string" && KIND_ORDER.includes(k as Kind) && !cannotPlace(p, s.id, k as Kind)) p.defence[s.id] = k as Kind;
    }
  }
  const u = o.up;
  if (u && KIND_ORDER.includes(u.kind) && u.to === p.levels[u.kind] + 1 && u.to <= UPGRADE.max && Number.isFinite(u.from) && Number.isFinite(u.done)) {
    p.up = { kind: u.kind, to: u.to, from: u.from, done: u.done };
  }
  return p;
}

export const upgradeCost = (kind: Kind, to: number) => UPGRADE.cost[to] * KINDS[kind].slots;
export const upgradeMs = (to: number) => UPGRADE.minutes[to] * 60_000;

/** The profile with a level whose time has come standing; the same profile when none has. */
export function finishUpgrade(p: Profile, now: number): Profile {
  if (!p.up || now < p.up.done) return p;
  return { ...p, levels: { ...p.levels, [p.up.kind]: p.up.to }, up: null };
}

/** Why `kind` cannot be raised now, or null when it can. */
export function cannotUpgrade(p: Profile, kind: Kind): "max" | "busy" | "short" | null {
  const to = p.levels[kind] + 1;
  if (to > UPGRADE.max) return "max";
  if (p.up) return "busy";
  if (p.res < upgradeCost(kind, to)) return "short";
  return null;
}

/** The profile with `kind`'s next level paid for and started; the same profile when it cannot be. */
export function startUpgrade(p: Profile, kind: Kind, now: number): Profile {
  if (cannotUpgrade(p, kind)) return p;
  const to = p.levels[kind] + 1;
  return { ...p, res: p.res - upgradeCost(kind, to), up: { kind, to, from: now, done: now + upgradeMs(to) } };
}

/** A kind's numbers at a level, for the barracks' cards: health and the damage of one hit or shot. */
export function kindAt(kind: Kind, level: number) {
  const spec = KINDS[kind];
  const hit = spec.weapon?.dmg ?? (kind === "charger" ? CHARGE.dmg : 0);
  return { hp: Math.round(spec.hp * levelHp(level)), dmg: hit ? Math.round(hit * levelDmg(level) * 10) / 10 : 0 };
}

export interface Pay {
  downed: number;
  core: number;
  total: number;
}

/** What a finished raid on `layout` pays; a test of the player's own defence pays nothing. */
export function raidPay(r: Raid, layout: Layout): Pay {
  if (layout.id === OWN) return { downed: 0, core: 0, total: 0 };
  let downed = 0;
  for (const s of r.soldiers) if (!alive(s)) downed += PAY.perSlot * s.spec.slots * s.level;
  const core = r.end?.won ? PAY.core[layout.stars] ?? 0 : 0;
  return { downed, core, total: downed + core };
}

export const settle = (p: Profile, pay: Pay): Profile => ({ ...p, res: p.res + pay.total });
