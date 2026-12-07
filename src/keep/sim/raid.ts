import { CORE, ENTRIES } from "./map";
import { clear, collide, groundAt, rayHit } from "./geom";
import { CHARGE, DRONE, KINDS, levelDmg, levelHp, type Kind, type KindSpec } from "./kinds";
import type { Layout } from "./layouts";
import { eyeOf, MOVE, newPlayer, stepPlayer, TICK, type Input, type Player } from "./player";

/*
 * One attack on a layout (docs/keep/design.md, 攻め): the player walks in from an entry, the
 * soldiers notice, fight and call each other, and the attack is won by standing on the core
 * long enough, lost when the player falls. Pure: `stepRaid()` once per 1/60 s.
 */

export const GUN = { dmg: 15, interval: 0.1, mag: 30, reload: 1.8, range: 160, spread: 0.004, moveSpread: 0.014, aimSpread: 0.35, head: 2 };
export const BODY = { hp: 100, regenAfter: 5, regen: 12 };
/** Taking the core: stand within `r` of it for `time` seconds; the meter falls back when off it. */
export const CAPTURE = { r: 3.5, time: 10, decay: 0.15, guard: 5 };
/** How far a sound carries: a shot, a sprint's steps. A soldier that notices calls those near it. */
export const NOISE = { shot: 40, sprint: 8, call: 18 };
/** Hit from behind or unaware: more damage (Ringfall's FLANK). */
export const FLANK = { front: 0.8, side: 1, back: 1.6, unaware: 1.5 };
/** Seconds without sight before a fighting soldier goes to look, and how long it looks. */
export const AWARE = { lose: 5, search: 9, close: 4 };

export interface RaidInput extends Input {
  fire: boolean;
  aim: boolean;
  reload: boolean;
}

export type Mode = "idle" | "fight" | "search" | "return" | "down";

export interface Soldier {
  id: number;
  kind: Kind;
  level: number;
  spec: KindSpec;
  x: number;
  y: number;
  z: number;
  post: { x: number; y: number; z: number; yaw: number };
  yaw: number;
  hp: number;
  maxHp: number;
  mode: Mode;
  /** 0..1, how sure it is the player is there; 1 starts a fight. */
  aware: number;
  /** Where it thinks the player is. */
  known: { x: number; y: number; z: number } | null;
  /** Whether it sees the player this tick. */
  sees: boolean;
  /** Time since it last saw the player, and time spent searching. */
  unseen: number;
  searching: number;
  /** Weapon: wind-up left (>0 winding up), shots left in the burst, time to the next shot, pause. */
  tele: number;
  burst: number;
  gapT: number;
  cd: number;
  /** Where the burst aims (the sniper's laser points here). */
  aimAt: { x: number; y: number; z: number } | null;
  /** The drone's angle round its loop. */
  orbit: number;
  /** The charger's strike: wind-up left. */
  strike: number;
}

export interface Bolt {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  dmg: number;
  life: number;
  from: number;
}

export type RaidEvent =
  | { type: "shot"; x: number; y: number; z: number; tx: number; ty: number; tz: number }
  | { type: "hit"; id: number; head: boolean; kill: boolean; dmg: number; back: boolean }
  | { type: "hurt"; dmg: number; fx: number; fz: number }
  | { type: "spark"; x: number; y: number; z: number }
  | { type: "fire"; id: number }
  | { type: "notice"; id: number }
  | { type: "alarm" }
  | { type: "reload" };

export interface Raid {
  layout: Layout;
  entry: number;
  time: number;
  player: Player;
  hp: number;
  /** Seconds since the player was last hurt. */
  calm: number;
  ammo: number;
  reloading: number;
  shotT: number;
  soldiers: Soldier[];
  bolts: Bolt[];
  /** 0..1 of the core taken. */
  capture: number;
  alarm: boolean;
  end: null | { won: boolean; time: number; downs: number };
  events: RaidEvent[];
  rng: () => number;
  prevJump: boolean;
}

export function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function newRaid(layout: Layout, entry: number, seed = 1): Raid {
  const e = ENTRIES[entry];
  const soldiers = layout.soldiers.map((p, id): Soldier => {
    const spec = KINDS[p.kind];
    const hp = Math.round(spec.hp * levelHp(p.level));
    const y = p.kind === "drone" ? p.y + DRONE.height : p.y;
    const x = p.kind === "drone" ? p.x + DRONE.radius : p.x;
    return {
      id, kind: p.kind, level: p.level, spec, x, y, z: p.z, post: { x: p.x, y: p.y, z: p.z, yaw: p.yaw }, yaw: p.yaw,
      hp, maxHp: hp, mode: "idle", aware: 0, known: null, sees: false, unseen: 0, searching: 0,
      tele: 0, burst: 0, gapT: 0, cd: 0, aimAt: null, orbit: (id * 1.7) % (Math.PI * 2), strike: 0,
    };
  });
  return {
    layout, entry, time: 0, player: newPlayer(e.x, e.z, e.yaw), hp: BODY.hp, calm: 99, ammo: GUN.mag, reloading: 0, shotT: 0,
    soldiers, bolts: [], capture: 0, alarm: false, end: null, events: [], rng: rng(seed), prevJump: false,
  };
}

const gauss = (r: () => number) => Math.sqrt(-2 * Math.log(Math.max(1e-9, r()))) * Math.cos(2 * Math.PI * r());
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const yawTo = (dx: number, dz: number) => Math.atan2(dx, -dz);
export const alive = (s: Soldier) => s.mode !== "down";
/** What sight and shots pass: the core's pillar, and railings (Ringfall's fences): they stop bodies only. */
const seeThrough = (b: { kind: string }) => b.kind === "core" || b.kind === "rail";
/** The soldier's eye. */
export const eyeY = (s: Soldier) => (s.kind === "drone" ? s.y : s.kind === "turret" ? s.y + 1.1 : s.y + s.spec.head);
/** The player's chest. */
const chest = (r: Raid) => r.player.y + (r.player.crouched ? 0.75 : 1.2);
const playerHeight = (p: Player) => (p.crouched ? MOVE.heightCrouch : MOVE.height);

export function stepRaid(r: Raid, input: RaidInput) {
  r.events = [];
  if (r.end) return;
  r.time += TICK;
  const p = r.player;
  stepPlayer(p, input, r.prevJump);
  r.prevJump = input.jump;
  if (input.sprint && Math.hypot(p.vx, p.vz) > MOVE.walk + 0.5 && p.ground) hear(r, p.x, p.y, p.z, NOISE.sprint);
  stepGun(r, input);
  for (const s of r.soldiers) if (alive(s)) stepSoldier(r, s);
  stepBolts(r);
  stepCapture(r);

  r.calm += TICK;
  if (r.calm > BODY.regenAfter) r.hp = Math.min(BODY.hp, r.hp + BODY.regen * TICK);
  if (r.hp <= 0) r.end = { won: false, time: r.time, downs: downs(r) };
}

export const downs = (r: Raid) => r.soldiers.filter((s) => !alive(s)).length;

// --- The player's rifle --------------------------------------------------------------------------

/** The way the player looks, as a unit vector. */
export function lookDir(p: Player) {
  const c = Math.cos(p.pitch);
  return { x: Math.sin(p.yaw) * c, y: Math.sin(p.pitch), z: -Math.cos(p.yaw) * c };
}

function stepGun(r: Raid, input: RaidInput) {
  r.shotT = Math.max(0, r.shotT - TICK);
  if (r.reloading > 0) {
    r.reloading -= TICK;
    if (r.reloading <= 0) r.ammo = GUN.mag;
    return;
  }
  if ((input.reload && r.ammo < GUN.mag) || r.ammo <= 0) {
    r.reloading = GUN.reload;
    r.events.push({ type: "reload" });
    return;
  }
  if (!input.fire || r.shotT > 0) return;
  r.shotT = GUN.interval;
  r.ammo--;
  const p = r.player;
  const moving = Math.hypot(p.vx, p.vz) > 1.5 || !p.ground;
  const spread = (moving ? GUN.moveSpread : GUN.spread) * (input.aim ? GUN.aimSpread : 1) * (p.crouched && !moving ? 0.7 : 1);
  const d = lookDir(p);
  // Turn the look by the spread: two small angles across it.
  const ax = gauss(r.rng) * spread, ay = gauss(r.rng) * spread;
  const yaw = p.yaw + ax / Math.max(0.2, Math.cos(p.pitch)), pitch = p.pitch + ay;
  const c = Math.cos(pitch);
  d.x = Math.sin(yaw) * c;
  d.y = Math.sin(pitch);
  d.z = -Math.cos(yaw) * c;
  const ex = p.x, ey = eyeOf(p), ez = p.z;
  const far = GUN.range * rayHit(ex, ey, ez, ex + d.x * GUN.range, ey + d.y * GUN.range, ez + d.z * GUN.range, seeThrough);
  let best = far, who: Soldier | null = null, head = false;
  for (const s of r.soldiers) {
    if (!alive(s)) continue;
    const h = hitSoldier(s, ex, ey, ez, d.x, d.y, d.z, best);
    if (h && h.t < best) {
      best = h.t;
      who = s;
      head = h.head;
    }
  }
  const tx = ex + d.x * best, ty = ey + d.y * best, tz = ez + d.z * best;
  r.events.push({ type: "shot", x: ex, y: ey, z: ez, tx, ty, tz });
  if (who) strike(r, who, head);
  else if (best < GUN.range) r.events.push({ type: "spark", x: tx, y: ty, z: tz });
  // The shot is heard after it lands, so the first one still finds its mark unaware.
  hear(r, p.x, p.y, p.z, NOISE.shot);
}

/** The player's bullet lands on a soldier. */
function strike(r: Raid, who: Soldier, head: boolean) {
  const p = r.player;
  // Damage by where it struck and how the soldier faced.
  const f = Math.cos(wrap(yawTo(p.x - who.x, p.z - who.z) - who.yaw));
  const side = f > 0.5 ? FLANK.front : f < -0.3 ? FLANK.back : FLANK.side;
  const unaware = who.mode === "idle" && who.aware < 1 ? FLANK.unaware : 1;
  const dmg = GUN.dmg * side * unaware * (head ? GUN.head : 1);
  who.hp -= dmg;
  const kill = who.hp <= 0;
  r.events.push({ type: "hit", id: who.id, head, kill, dmg, back: f < -0.3 || unaware > 1 });
  if (kill) {
    who.mode = "down";
    who.hp = 0;
    who.tele = who.burst = 0;
    who.aimAt = null;
    return;
  }
  // A hit soldier knows where the shot came from and calls those near it.
  provoke(r, who);
}

/** Where a ray (unit direction) meets a soldier, within `max`: body cylinder or head sphere. */
export function hitSoldier(s: Soldier, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number): { t: number; head: boolean } | null {
  let best: { t: number; head: boolean } | null = null;
  if (s.spec.headR > 0) {
    const cx = s.x, cy = s.y + s.spec.head, cz = s.z;
    const t = sphere(ox - cx, oy - cy, oz - cz, dx, dy, dz, s.spec.headR);
    if (t !== null && t < max) best = { t, head: true };
  }
  // The body: the drone and the turret are their whole height; others stop below the head.
  const top = s.spec.headR > 0 ? s.y + s.spec.head - s.spec.headR : s.y + s.spec.h;
  const bot = s.kind === "drone" ? s.y - s.spec.h / 2 : s.y;
  const topY = s.kind === "drone" ? s.y + s.spec.h / 2 : top;
  const t = cylinder(ox - s.x, oy, oz - s.z, dx, dy, dz, s.spec.r, bot, topY);
  if (t !== null && t < (best?.t ?? max)) best = { t, head: false };
  return best;
}

function sphere(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, r: number): number | null {
  const b = ox * dx + oy * dy + oz * dz;
  const c = ox * ox + oy * oy + oz * oz - r * r;
  const disc = b * b - c;
  if (disc < 0) return null;
  const t = -b - Math.sqrt(disc);
  return t >= 0 ? t : null;
}

/** A ray into an upright cylinder between `y0` and `y1`, its side and its caps both. */
function cylinder(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, r: number, y0: number, y1: number): number | null {
  // where the ray is within the radius
  let t0 = -Infinity, t1 = Infinity;
  const a = dx * dx + dz * dz;
  const c = ox * ox + oz * oz - r * r;
  if (a < 1e-9) {
    if (c > 0) return null;
  } else {
    const b = ox * dx + oz * dz;
    const disc = b * b - a * c;
    if (disc < 0) return null;
    const q = Math.sqrt(disc);
    t0 = (-b - q) / a;
    t1 = (-b + q) / a;
  }
  // and where it is between the caps
  if (Math.abs(dy) < 1e-9) {
    if (oy < y0 || oy > y1) return null;
  } else {
    const ta = (y0 - oy) / dy, tb = (y1 - oy) / dy;
    t0 = Math.max(t0, Math.min(ta, tb));
    t1 = Math.min(t1, Math.max(ta, tb));
  }
  if (t0 > t1 || t1 < 0) return null;
  return Math.max(t0, 0);
}

// --- What the soldiers notice ----------------------------------------------------------------------

/** A sound at (x, y, z) heard by soldiers within `range` that are not already fighting. */
function hear(r: Raid, x: number, y: number, z: number, range: number) {
  for (const s of r.soldiers) {
    if (!alive(s) || s.mode === "fight") continue;
    if (Math.hypot(s.x - x, s.z - z) > range) continue;
    s.known = { x, y, z };
    if (s.mode !== "search") s.searching = 0;
    s.mode = "search";
    s.aware = Math.max(s.aware, 0.5);
  }
}

/** A soldier hit or that has seen the player: fights at once and calls those near it. */
function provoke(r: Raid, s: Soldier) {
  const p = r.player;
  if (s.mode !== "fight") r.events.push({ type: "notice", id: s.id });
  s.aware = 1;
  s.mode = "fight";
  s.unseen = 0;
  s.known = { x: p.x, y: p.y, z: p.z };
  call(r, s, NOISE.call);
}

/** Tells soldiers within `range` of `s` where the player is. */
function call(r: Raid, s: Soldier, range: number) {
  const p = r.player;
  for (const o of r.soldiers) {
    if (o === s || !alive(o) || o.mode === "fight") continue;
    if (Math.hypot(o.x - s.x, o.z - s.z) > range) continue;
    o.known = { x: p.x, y: p.y, z: p.z };
    if (o.mode !== "search") o.searching = 0;
    o.mode = "search";
    o.aware = Math.max(o.aware, 0.6);
  }
}

/** Whether `s` sees the player now: in range, in its cone (or very close), nothing in the way. */
function sees(r: Raid, s: Soldier): boolean {
  const p = r.player;
  const dx = p.x - s.x, dz = p.z - s.z;
  const d = Math.hypot(dx, dz);
  const fighting = s.mode === "fight" || s.mode === "search";
  const range = s.spec.sight * (fighting ? 1.25 : 1);
  if (d > range) return false;
  const off = Math.abs(wrap(yawTo(dx, dz) - s.yaw));
  const cone = s.spec.cone + (fighting ? 0.5 : 0);
  if (d > AWARE.close && off > cone) return false;
  const ex = s.x, ey = eyeY(s), ez = s.z;
  return clear(ex, ey, ez, p.x, eyeOf(p), p.z, seeThrough) || clear(ex, ey, ez, p.x, chest(r), p.z, seeThrough);
}

// --- Each soldier's turn ------------------------------------------------------------------------

function stepSoldier(r: Raid, s: Soldier) {
  const p = r.player;
  const spec = s.spec;
  s.sees = sees(r, s);
  const dx = p.x - s.x, dz = p.z - s.z;
  const dist = Math.hypot(dx, dz);

  // Noticing: the meter fills while it sees, faster near and once it is looking.
  if (s.sees) {
    const k = Math.min(1, dist / spec.sight);
    let fill = TICK / (spec.fillNear + (spec.fillFar - spec.fillNear) * k);
    if (p.crouched && s.mode === "idle") fill *= 0.6;
    if (s.mode === "search" || s.mode === "return") fill *= 4;
    s.aware = Math.min(1, s.aware + fill);
    if (s.aware >= 1) {
      if (s.mode !== "fight") provoke(r, s);
      s.known = { x: p.x, y: p.y, z: p.z };
      s.unseen = 0;
    }
  } else if (s.mode === "idle") {
    s.aware = Math.max(0, s.aware - TICK * 0.25);
  }

  // A drone that sees the player marks them for every soldier in its reach.
  if (s.kind === "drone" && s.mode === "fight" && s.sees) call(r, s, DRONE.tell);

  // Fight, search, return.
  if (s.mode === "fight") {
    if (!s.sees) {
      s.unseen += TICK;
      if (s.unseen > AWARE.lose) {
        s.mode = "search";
        s.searching = 0;
      }
    }
  } else if (s.mode === "search") {
    s.searching += TICK;
    if (s.searching > AWARE.search) {
      s.mode = "return";
      s.aware = 0.4;
    }
  }

  // Where to face.
  let want = s.post.yaw + 0.35 * Math.sin(r.time * 0.4 + s.id * 1.3);
  if (s.mode === "fight" && s.sees) want = yawTo(dx, dz);
  else if ((s.mode === "fight" || s.mode === "search") && s.known) want = yawTo(s.known.x - s.x, s.known.z - s.z);
  if (spec.arc < Math.PI) {
    const off = wrap(want - s.post.yaw);
    want = s.post.yaw + Math.max(-spec.arc, Math.min(spec.arc, off));
  }
  const turn = wrap(want - s.yaw);
  const step = spec.turn * TICK;
  s.yaw = wrap(s.yaw + Math.max(-step, Math.min(step, turn)));
  const facing = Math.abs(wrap(yawTo(dx, dz) - s.yaw));

  if (s.kind === "drone") return flyDrone(r, s);
  if (s.kind === "charger") return charge(r, s, dist);

  // Walk: a rifle steps about its post in a fight, goes to look within its leash, and goes back.
  if (spec.speed > 0) {
    let goal: { x: number; z: number } | null = null;
    if (s.mode === "fight") {
      const side = Math.sin(r.time * 0.9 + s.id * 2.1) * 1.6;
      goal = { x: s.post.x + Math.cos(s.yaw) * side, z: s.post.z + Math.sin(s.yaw) * side };
    } else if (s.mode === "search" && s.known) goal = leashed(s, s.known);
    else if (s.mode === "return") goal = s.post;
    if (goal) walk(s, goal, s.mode === "fight" ? 0.5 : 1);
    if (s.mode === "return" && Math.hypot(s.x - s.post.x, s.z - s.post.z) < 0.6) {
      s.mode = "idle";
      s.aware = Math.min(s.aware, 0.3);
    }
  } else if (s.mode === "return") {
    s.mode = "idle";
  }

  // Shoot: wind up while it sees the player in range and faces them, then the burst.
  const w = spec.weapon!;
  s.cd = Math.max(0, s.cd - TICK);
  const inReach = s.mode === "fight" && s.sees && dist <= w.range && dist >= w.minRange && facing < 0.3;
  if (s.burst > 0) {
    s.gapT -= TICK;
    if (s.gapT <= 0) {
      fireBolt(r, s, w.dmg * levelDmg(s.level), w.speed, w.stray);
      s.burst--;
      s.gapT = w.gap;
      if (s.burst === 0) {
        s.cd = w.cooldown;
        s.aimAt = null;
      }
    }
  } else if (s.tele > 0) {
    if (!inReach) {
      s.tele = 0;
      s.aimAt = null;
    } else {
      s.tele -= TICK;
      s.aimAt = { x: p.x, y: chest(r), z: p.z };
      if (s.tele <= 0) {
        s.burst = w.shots;
        s.gapT = 0;
      }
    }
  } else if (inReach && s.cd <= 0) {
    s.tele = w.telegraph;
    s.aimAt = { x: p.x, y: chest(r), z: p.z };
    r.events.push({ type: "fire", id: s.id });
  }
}

/** The goal pulled back within the soldier's leash from its post. */
function leashed(s: Soldier, g: { x: number; z: number }) {
  const dx = g.x - s.post.x, dz = g.z - s.post.z;
  const d = Math.hypot(dx, dz);
  const k = d > s.spec.leash ? s.spec.leash / d : 1;
  return { x: s.post.x + dx * k, z: s.post.z + dz * k };
}

/** A step toward a goal on foot: straight, sliding along what is in the way, kept on a floor. */
function walk(s: Soldier, g: { x: number; z: number }, pace: number) {
  const dx = g.x - s.x, dz = g.z - s.z;
  const d = Math.hypot(dx, dz);
  if (d < 0.1) return;
  const v = Math.min(d, s.spec.speed * pace * TICK);
  const bx = s.x, bz = s.z;
  s.x += (dx / d) * v;
  s.z += (dz / d) * v;
  collide(s, s.spec.r, s.spec.h);
  const floor = groundAt(s.x, s.z, s.y, s.spec.r);
  // Never step off an edge: a soldier holds its floor.
  if (s.y - floor > 0.5) {
    s.x = bx;
    s.z = bz;
    return;
  }
  s.y = floor;
}

function flyDrone(r: Raid, s: Soldier) {
  // Round its loop while it sees nothing; holds and watches while it does.
  if (!(s.mode === "fight" && s.sees)) s.orbit += (s.spec.speed / DRONE.radius) * TICK;
  const x = s.post.x + Math.cos(s.orbit) * DRONE.radius;
  const z = s.post.z + Math.sin(s.orbit) * DRONE.radius;
  s.x += (x - s.x) * 0.05;
  s.z += (z - s.z) * 0.05;
  if (s.mode === "return") s.mode = "idle";
}

function charge(r: Raid, s: Soldier, dist: number) {
  const p = r.player;
  // Waits hidden; a player close and seen, or met in a search, sets it off.
  if (s.mode === "idle" && s.sees && dist < CHARGE.wake) provoke(r, s);
  const fromPost = Math.hypot(s.x - s.post.x, s.z - s.post.z);
  if (s.mode === "fight" && fromPost > s.spec.leash) {
    s.mode = "return";
    s.strike = 0;
  }
  s.cd = Math.max(0, s.cd - TICK);
  if (s.strike > 0) {
    s.strike -= TICK;
    if (s.strike <= 0) {
      if (Math.hypot(p.x - s.x, p.z - s.z) < CHARGE.reach + 0.6 && Math.abs(p.y - s.y) < 1.6) hurt(r, CHARGE.dmg * levelDmg(s.level), s.x, s.z);
      s.cd = CHARGE.cooldown;
    }
    return;
  }
  if (s.mode === "fight") {
    const g = s.sees ? p : s.known ?? p;
    if (dist > CHARGE.reach) walk(s, g, 1);
    else if (s.cd <= 0 && s.sees) {
      s.strike = CHARGE.windup;
      r.events.push({ type: "fire", id: s.id });
    }
  } else if (s.mode === "search" && s.known) walk(s, leashed(s, s.known), 0.6);
  else if (s.mode === "return") {
    walk(s, s.post, 0.6);
    if (Math.hypot(s.x - s.post.x, s.z - s.post.z) < 0.6) s.mode = "idle";
  }
}

function fireBolt(r: Raid, s: Soldier, dmg: number, speed: number, stray: number) {
  const p = r.player;
  const ox = s.x, oy = eyeY(s) - 0.1, oz = s.z;
  // Lead the target by its speed over the flight time, then stray: wider when it moves.
  let tx = p.x, ty = chest(r), tz = p.z;
  const t = Math.hypot(tx - ox, ty - oy, tz - oz) / speed;
  tx += p.vx * t;
  tz += p.vz * t;
  const moving = Math.hypot(p.vx, p.vz) > 3 ? 1.4 : 1;
  let dx = tx - ox, dy = ty - oy, dz = tz - oz;
  const d = Math.hypot(dx, dy, dz);
  dx /= d;
  dy /= d;
  dz /= d;
  // Two directions across the shot.
  const ux = -dz, uz = dx;
  const ul = Math.hypot(ux, uz) || 1;
  const a = gauss(r.rng) * stray * moving, b = gauss(r.rng) * stray * moving;
  dx += (ux / ul) * a;
  dz += (uz / ul) * a;
  dy += b;
  const l = Math.hypot(dx, dy, dz);
  r.bolts.push({ x: ox, y: oy, z: oz, vx: (dx / l) * speed, vy: (dy / l) * speed, vz: (dz / l) * speed, dmg, life: 2, from: s.id });
}

function stepBolts(r: Raid) {
  const p = r.player;
  const h = playerHeight(p);
  const keep: Bolt[] = [];
  for (const b of r.bolts) {
    const nx = b.x + b.vx * TICK, ny = b.y + b.vy * TICK, nz = b.z + b.vz * TICK;
    const wall = rayHit(b.x, b.y, b.z, nx, ny, nz, seeThrough);
    // Sample the path for the player's body, up to where it meets the world.
    const n = Math.max(1, Math.ceil((Math.hypot(nx - b.x, ny - b.y, nz - b.z) * wall) / 0.4));
    let hit = false;
    for (let i = 1; i <= n && !hit; i++) {
      const t = (i / n) * wall;
      const x = b.x + (nx - b.x) * t, y = b.y + (ny - b.y) * t, z = b.z + (nz - b.z) * t;
      if (Math.hypot(x - p.x, z - p.z) < MOVE.radius + 0.08 && y >= p.y && y <= p.y + h) hit = true;
    }
    if (hit) {
      const from = r.soldiers[b.from];
      hurt(r, b.dmg, from.x, from.z);
      continue;
    }
    if (wall < 1) {
      r.events.push({ type: "spark", x: b.x + (nx - b.x) * wall, y: b.y + (ny - b.y) * wall, z: b.z + (nz - b.z) * wall });
      continue;
    }
    b.x = nx;
    b.y = ny;
    b.z = nz;
    b.life -= TICK;
    if (b.life > 0) keep.push(b);
  }
  r.bolts = keep;
}

function hurt(r: Raid, dmg: number, fx: number, fz: number) {
  r.hp -= dmg;
  r.calm = 0;
  r.events.push({ type: "hurt", dmg, fx, fz });
}

// --- The core ---------------------------------------------------------------------------------

/** Whether a soldier still stands on the core's ground, which stops it being taken. */
export function guarded(r: Raid) {
  return r.soldiers.some((s) => alive(s) && s.kind !== "drone" && Math.hypot(s.x - CORE.x, s.z - CORE.z) < CAPTURE.guard);
}

function stepCapture(r: Raid) {
  const p = r.player;
  const on = Math.hypot(p.x - CORE.x, p.z - CORE.z) < CAPTURE.r && p.y < 2;
  if (on && !guarded(r)) {
    if (!r.alarm) {
      // Taking the core raises the alarm: every soldier comes to look.
      r.alarm = true;
      r.events.push({ type: "alarm" });
      for (const s of r.soldiers) {
        if (!alive(s) || s.mode === "fight") continue;
        s.known = { x: CORE.x, y: 0, z: CORE.z };
        s.mode = "search";
        s.searching = 0;
        s.aware = Math.max(s.aware, 0.6);
      }
    }
    r.capture = Math.min(1, r.capture + TICK / CAPTURE.time);
    if (r.capture >= 1) r.end = { won: true, time: r.time, downs: downs(r) };
  } else {
    r.capture = Math.max(0, r.capture - CAPTURE.decay * TICK);
  }
}
