import { CORE, ENTRIES } from "./map";
import { clear, collide, groundAt, near, rayHit, STEP_UP } from "./geom";
import { CHARGE, DRONE, KINDS, levelDmg, levelHp, type Kind, type KindSpec } from "./kinds";
import type { Layout } from "./layouts";
import { eyeOf, MOVE, newPlayer, stepPlayer, TICK, type Input, type MoveEvent, type Player } from "./player";

/*
 * One attack on a layout (docs/keep/design.md, 攻め): the player walks in from an entry, the
 * soldiers notice, fight and call each other, and the attack is won by standing on the core
 * long enough, lost when the player falls. Pure: `stepRaid()` once per 1/60 s.
 */

/**
 * The player's rifle, after Ringfall's PIKE (src/ringfall/sim/config.ts): spread as a disc of
 * degrees from the hip to the sight, a climb and a sideways kick along `KICK_PATTERN` that the
 * view rides and settles over 0.12 s, and the damage falling off past 40 m.
 */
export const GUN = {
  dmg: 15, interval: 0.1, mag: 30, reload: 1.8, range: 160, head: 2,
  hipSpread: 1.3, adsSpread: 0.3, recoil: 0.32, kick: 0.32,
  falloffStart: 40, falloffEnd: 70, falloffMin: 0.7,
};
/** Ringfall's spray: each shot's sideways kick along it, restarting after `KICK_RESET` s without a shot. */
export const KICK_PATTERN = [0.3, 0.6, 0.9, 1, 0.7, 0.2, -0.4, -0.9, -1, -0.8, -0.3, 0.3, 0.8, 1, 0.6, 0, -0.6, -1, -0.9, -0.4];
export const KICK_RESET = 0.35;
/**
 * Aim assist, Ringfall's (ASSIST): a shot that misses the body by less than `hipCone` to `adsCone`
 * degrees still lands; the look slows near a soldier, and while aiming it is drawn onto it.
 */
export const ASSIST = { hipCone: 1.5, adsCone: 2.1, touchCone: 1.35, farPadding: 0.2, slowdown: 0.55, slowCone: 9, pull: 1.6, touchPull: 1.8, pullCone: 12, range: 70 };
/**
 * How a fighting rifle moves (Ringfall's DODGE): it strafes across the player's view about its
 * post, keeps stepping through its wind-up, changes way now and then, and jinks on the first hit
 * after a quiet spell.
 */
export const DODGE = { roam: 3, windup: 0.6, every: [0.4, 1.1] as const, flip: 0.65, jinkTime: 0.35, jinkSpeed: 1.5, jinkQuiet: 1.2 };
/** Damage counts toward a stagger over this window; weak-point hits count more; then it shrugs hits off a while. */
export const STAGGER = { window: 0.7, weak: 1.6, steady: 1.8, knock: 2.5 };
const DEG = Math.PI / 180;
export const BODY = { hp: 100, regenAfter: 5, regen: 12 };
/** Taking the core: stand within `r` of it for `time` seconds; the meter falls back when off it. */
export const CAPTURE = { r: 3.5, time: 10, decay: 0.15, guard: 5 };
/** How far a sound carries: a shot, a sprint's steps. A soldier that notices calls those near it. */
export const NOISE = { shot: 40, sprint: 8, call: 18 };
/** Hit from behind or unaware: more damage (Ringfall's FLANK). */
export const FLANK = { front: 0.8, side: 1, back: 1.6, unaware: 1.5 };
/** Seconds without sight before a fighting soldier goes to look, and how long it looks. */
export const AWARE = { lose: 5, search: 9, close: 4 };
/**
 * A soldier's fire, after Ringfall's SHOT and AWARE.react (src/ringfall/sim/config.ts). Soldiers
 * that start a fight get their first chance to fire one after another (`react[0]`, then `react[1]`
 * more for each already waiting), so each glow can be read. Shots aim at the chest led by `lead` of
 * the player's motion. Standing still is what is punished: at a player slower than `still` m/s the
 * stray is `steady` of itself, a burst gets `extra` shots, its pause is `press` of itself and the
 * next wind-up, within `followWindow` s, takes `follow` of its time. Soldiers firing at the player
 * share the work: each other one winding up, firing or done within `shareWindow` s adds `share`
 * times the pause, so two do not fire twice as hard as one. Ringfall's 5 made two rifles at a
 * standing player do less than one (418 against 583 in 20 s); a keep is soldiers together, so 1.5
 * keeps two at about 1.3 times one.
 */
export const SHOT = { lead: 0.85, still: 1, steady: 0.77, extra: 1, press: 0.23, follow: 0.6, followWindow: 1.5, share: 1.5, shareWindow: 2.5, react: [0.25, 0.45] as const };
/**
 * A rifle's cover, after Ringfall's grunt (COVER, `fromCover()` in src/ringfall/sim/enemies.ts):
 * its first burst comes from where it stands; then it finds a spot within `search` m where a squatting
 * head, `tall` m up, is hidden from the player's head (KEEP's low cover is 1.2 m, Ringfall's 1.5),
 * squats there (DUCK) through its pause, and steps
 * `peek` m out to the side to wind up and fire, the other side next time. It rethinks the spot every
 * `rethink` s and at once when hit; a spot it gets no closer to for `stuck` s counts as reached. A
 * player out of sight more than `hold` s is no longer hidden from but gone after (PURSUE).
 */
export const COVER = { tall: 1.1, peek: 1.4, search: 7, minFromPlayer: 6, maxFromPlayer: 34, hold: 3, rethink: 2.5, stuck: 0.4 };
/** Squatting behind cover: the body, head and eye drop `drop` m, `rate` of the way a second. */
export const DUCK = { drop: 0.8, rate: 5 };
/**
 * A fighting soldier that loses sight goes after the player (Ringfall's PURSUE): to the last
 * sighting carried on `lead` s along their motion (at most `leadMax` m), the first straight at it
 * and the others `spread` m to either side, then after `approach` s sweeps round it, a new point up
 * to `sweep` m off every `sweepEvery` s, all within its leash.
 */
export const PURSUE = { lead: 1.5, leadMax: 9, spread: 7, approach: 5, sweep: 10, sweepEvery: 3.5 };

export interface RaidInput extends Input {
  fire: boolean;
  aim: boolean;
  reload: boolean;
  /** A touch screen: the hit cone is wider and the pull works from the hip too. */
  touch?: boolean;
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
  /** Damage counted toward a stagger; seconds left reeling; seconds it shrugs hits off after. */
  stagger: number;
  reel: number;
  steady: number;
  /** Which way it is knocked while reeling (unit). */
  knockX: number;
  knockZ: number;
  /** Strafing: which way (±1), seconds to the next chance to turn, seconds of a jink left. */
  strafe: number;
  strafeT: number;
  jink: number;
  /** Seconds since it was last hit. */
  lastHit: number;
  /** Its first burst of a fight is still to come (fired from where it stands, SHOT.react). */
  opener: boolean;
  /** Seconds since its last burst ended (SHOT.follow, SHOT.share). */
  fired: number;
  /** A rifle's cover and the spot it steps out to (COVER), when to rethink them, which side next. */
  cover: { x: number; z: number } | null;
  peek: { x: number; z: number } | null;
  coverT: number;
  peekSide: number;
  /** Seconds it has got no closer to where it walks. */
  stuck: number;
  /** 0..1, squatting behind its cover (DUCK). */
  duck: number;
  /** The player's motion when last seen, and which side of the chase it takes (−1, 0, 1). */
  seenVx: number;
  seenVz: number;
  side: number;
  /** A point of its sweep round the last sighting, and seconds to the next. */
  sweep: { x: number; z: number } | null;
  sweepT: number;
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
  /**
   * The player's bullet on a soldier: `back` when from behind or unaware (more damage, FLANK);
   * `facing` how it faced the shooter, `ambush` that it had not noticed them.
   */
  | { type: "hit"; id: number; head: boolean; kill: boolean; dmg: number; back: boolean; facing: "front" | "side" | "back"; ambush: boolean; x: number; y: number; z: number; fx: number; fz: number }
  | { type: "stagger"; id: number }
  | { type: "hurt"; dmg: number; fx: number; fz: number }
  | { type: "spark"; x: number; y: number; z: number }
  /** A soldier starts a wind-up (a rifle's aim, a charger's swing). */
  | { type: "fire"; id: number }
  /** A soldier's bolt leaves the muzzle. */
  | { type: "bolt"; id: number }
  | { type: "notice"; id: number }
  | { type: "alarm" }
  | { type: "reload" }
  | { type: "reloaded" }
  | MoveEvent;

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
  /** The rifle's climb and kick, in degrees, settling back; the spray's place and when it last fired. */
  recoil: number;
  recoilYaw: number;
  spray: number;
  lastShot: number;
  soldiers: Soldier[];
  bolts: Bolt[];
  /** 0..1 of the core taken. */
  capture: number;
  alarm: boolean;
  end: null | { won: boolean; time: number; downs: number };
  events: RaidEvent[];
  rng: () => number;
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
      stagger: 0, reel: 0, steady: 0, knockX: 0, knockZ: 0, strafe: id % 2 ? 1 : -1, strafeT: 0, jink: 0, lastHit: 99,
      opener: false, fired: 99, cover: null, peek: null, coverT: 0, peekSide: id % 2 ? 1 : -1, stuck: 0, duck: 0,
      seenVx: 0, seenVz: 0, side: 0, sweep: null, sweepT: 0,
    };
  });
  return {
    layout, entry, time: 0, player: newPlayer(e.x, e.z, e.yaw), hp: BODY.hp, calm: 99, ammo: GUN.mag, reloading: 0, shotT: 0,
    recoil: 0, recoilYaw: 0, spray: 0, lastShot: -9,
    soldiers, bolts: [], capture: 0, alarm: false, end: null, events: [], rng: rng(seed),
  };
}

const gauss = (r: () => number) => Math.sqrt(-2 * Math.log(Math.max(1e-9, r()))) * Math.cos(2 * Math.PI * r());
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const yawTo = (dx: number, dz: number) => Math.atan2(dx, -dz);
export const alive = (s: Soldier) => s.mode !== "down";
/** What sight and shots pass: the core's pillar, and railings (Ringfall's fences): they stop bodies only. */
export const seeThrough = (b: { kind: string }) => b.kind === "core" || b.kind === "rail";
/** How far a squatting soldier's body, head and eye have dropped (DUCK). */
export const dropOf = (s: Soldier) => s.duck * DUCK.drop;
/** The soldier's eye. */
export const eyeY = (s: Soldier) => (s.kind === "drone" ? s.y : s.kind === "turret" ? s.y + 1.1 : s.y + s.spec.head - dropOf(s));
/** The player's chest. */
const chest = (r: Raid) => r.player.y + (r.player.crouched ? 0.75 : 1.2);
const playerHeight = (p: Player) => (p.crouched ? MOVE.heightCrouch : MOVE.height);

export function stepRaid(r: Raid, input: RaidInput) {
  r.events = [];
  if (r.end) return;
  r.time += TICK;
  const p = r.player;
  stepPlayer(p, input);
  r.events.push(...p.moves);
  if (p.sprinting && Math.hypot(p.vx, p.vz) > MOVE.walk + 0.5) hear(r, p.x, p.y, p.z, NOISE.sprint);
  pull(r, input);
  r.recoil *= RECOIL_DECAY;
  r.recoilYaw *= RECOIL_DECAY;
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

const RECOIL_DECAY = Math.exp(-TICK / 0.12);

function stepGun(r: Raid, input: RaidInput) {
  r.shotT = Math.max(0, r.shotT - TICK);
  if (r.reloading > 0) {
    r.reloading -= TICK;
    if (r.reloading <= 0) {
      r.ammo = GUN.mag;
      r.events.push({ type: "reloaded" });
    }
    return;
  }
  if ((input.reload && r.ammo < GUN.mag) || r.ammo <= 0) {
    r.reloading = GUN.reload;
    r.events.push({ type: "reload" });
    return;
  }
  const p = r.player;
  // No shooting while climbing over a ledge.
  if (!input.fire || r.shotT > 0 || p.mantle) return;
  r.shotT = GUN.interval;
  r.ammo--;
  // Spread as a disc round where the view, recoil and all, points.
  const spread = (GUN.hipSpread + (GUN.adsSpread - GUN.hipSpread) * p.ads) * DEG;
  const a = r.rng() * Math.PI * 2;
  const k = Math.sqrt(r.rng()) * spread;
  const yaw = p.yaw + r.recoilYaw * DEG + (Math.cos(a) * k) / Math.max(0.2, Math.cos(p.pitch));
  const pitch = p.pitch + r.recoil * DEG + Math.sin(a) * k;
  const c = Math.cos(pitch);
  const d = { x: Math.sin(yaw) * c, y: Math.sin(pitch), z: -Math.cos(yaw) * c };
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
  // A near miss lands on the soldier it nearly met (the hit cone), never through a wall.
  if (!who) {
    const near = assistTarget(r, (ASSIST.hipCone + (ASSIST.adsCone - ASSIST.hipCone) * p.ads) * (input.touch ? ASSIST.touchCone : 1), d, true);
    if (near && near.dist < far) {
      who = near.s;
      best = Math.max(0, near.dist - near.s.spec.r * 0.5);
    }
  }
  const tx = ex + d.x * best, ty = ey + d.y * best, tz = ez + d.z * best;
  r.events.push({ type: "shot", x: ex, y: ey, z: ez, tx, ty, tz });
  if (who) strike(r, who, head, best, tx, ty, tz);
  else if (best < GUN.range) r.events.push({ type: "spark", x: tx, y: ty, z: tz });
  // The kick: a climb, and a sideways push along the spray; half as much through the sight.
  const steady = 1 - 0.5 * p.ads;
  r.recoil += GUN.recoil * steady;
  if (r.time - r.lastShot > KICK_RESET) r.spray = 0;
  r.recoilYaw += GUN.kick * KICK_PATTERN[r.spray % KICK_PATTERN.length] * steady;
  r.spray++;
  r.lastShot = r.time;
  // The shot is heard after it lands, so the first one still finds its mark unaware.
  hear(r, p.x, p.y, p.z, NOISE.shot);
}

/** A soldier's middle, where the assist aims. */
const middle = (s: Soldier) => (s.kind === "drone" ? s.y : s.y + Math.min(s.spec.h * 0.55, s.spec.head || s.spec.h));

/**
 * The soldier nearest the line of `dir` (the view when not given) within `cone` degrees of its
 * body, in reach and in sight; soldiers that have not noticed the player come after those that have.
 */
export function assistTarget(r: Raid, cone: number, dir = lookDir(r.player), hitCone = false): { s: Soldier; dist: number } | null {
  const p = r.player;
  const ex = p.x, ey = eyeOf(p), ez = p.z;
  let best: { s: Soldier; dist: number; rank: number } | null = null;
  for (const s of r.soldiers) {
    if (!alive(s)) continue;
    const vx = s.x - ex, vy = middle(s) - ey, vz = s.z - ez;
    const d = Math.hypot(vx, vy, vz);
    if (d > ASSIST.range || d < 0.01) continue;
    const ang = Math.acos(Math.max(-1, Math.min(1, (vx * dir.x + vy * dir.y + vz * dir.z) / d)));
    const pad = Math.atan(s.spec.r / Math.max(d, 1)) + (hitCone ? Math.atan(ASSIST.farPadding / Math.max(d, 1)) : 0);
    if (ang - pad > cone * DEG) continue;
    const rank = s.mode === "idle" && s.aware < 1 ? ang + 10 : ang;
    if (best && rank >= best.rank) continue;
    if (!clear(ex, ey, ez, s.x, middle(s), s.z, seeThrough)) continue;
    best = { s, dist: d, rank };
  }
  return best && { s: best.s, dist: best.dist };
}

/** How much the look slows with the view near a soldier (the screen's turning is multiplied by it). */
export function lookScale(r: Raid): number {
  return assistTarget(r, ASSIST.slowCone) ? ASSIST.slowdown : 1;
}

/** Draws the view onto the soldier near it while aiming (on a touch screen, while firing too). */
function pull(r: Raid, input: RaidInput) {
  const p = r.player;
  if (p.mantle || !(p.ads > 0.5 || (input.touch && input.fire))) return;
  const t = assistTarget(r, ASSIST.pullCone);
  if (!t) return;
  const s = t.s;
  const ey = eyeOf(p);
  const wantYaw = yawTo(s.x - p.x, s.z - p.z);
  const wantPitch = Math.atan2(middle(s) - ey, Math.hypot(s.x - p.x, s.z - p.z));
  const k = Math.min(1, ASSIST.pull * (input.touch ? ASSIST.touchPull : 1) * TICK);
  p.yaw += wrap(wantYaw - p.yaw) * k;
  p.pitch += (wantPitch - p.pitch) * k;
}

const falloff = (d: number) =>
  d <= GUN.falloffStart ? 1 : d >= GUN.falloffEnd ? GUN.falloffMin : 1 - ((d - GUN.falloffStart) / (GUN.falloffEnd - GUN.falloffStart)) * (1 - GUN.falloffMin);

/** The player's bullet lands on a soldier `dist` off, at (x, y, z). */
function strike(r: Raid, who: Soldier, head: boolean, dist: number, x: number, y: number, z: number) {
  const p = r.player;
  // Damage by where it struck, how the soldier faced and how far it flew.
  const f = Math.cos(wrap(yawTo(p.x - who.x, p.z - who.z) - who.yaw));
  const side = f > 0.5 ? FLANK.front : f < -0.3 ? FLANK.back : FLANK.side;
  const unaware = who.mode === "idle" && who.aware < 1 ? FLANK.unaware : 1;
  const dmg = GUN.dmg * side * unaware * (head ? GUN.head : 1) * falloff(dist);
  who.hp -= dmg;
  const kill = who.hp <= 0;
  const facing = f > 0.5 ? "front" : f < -0.3 ? "back" : "side";
  r.events.push({ type: "hit", id: who.id, head, kill, dmg, back: f < -0.3 || unaware > 1, facing, ambush: unaware > 1, x, y, z, fx: p.x, fz: p.z });
  if (kill) {
    who.mode = "down";
    who.hp = 0;
    who.tele = who.burst = who.strike = 0;
    who.reel = 0;
    who.aimAt = null;
    return;
  }
  // The first hit after a quiet spell makes a strafing soldier jink the other way.
  if (who.lastHit > DODGE.jinkQuiet && who.kind === "rifle") {
    who.strafe = -who.strafe;
    who.jink = DODGE.jinkTime;
  }
  who.lastHit = 0;
  // Enough damage at once reels it back, and the wind-up or burst it was in is lost.
  who.stagger += dmg * (head ? STAGGER.weak : 1);
  if (who.steady <= 0 && who.stagger >= who.spec.stagger.share * who.maxHp) {
    who.reel = who.spec.stagger.time;
    who.steady = who.reel + STAGGER.steady;
    who.stagger = 0;
    who.tele = who.burst = who.strike = 0;
    who.aimAt = null;
    const kx = who.x - p.x, kz = who.z - p.z, kl = Math.hypot(kx, kz) || 1;
    who.knockX = kx / kl;
    who.knockZ = kz / kl;
    r.events.push({ type: "stagger", id: who.id });
  }
  // A hit soldier knows where the shot came from and calls those near it.
  provoke(r, who);
}

/** Where a ray (unit direction) meets a soldier, within `max`: body cylinder or head sphere. */
export function hitSoldier(s: Soldier, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number): { t: number; head: boolean } | null {
  let best: { t: number; head: boolean } | null = null;
  const spec = s.spec;
  if (spec.headR > 0) {
    // The weak point: over the body, or on its front (the charger's, the drone's lens).
    const fx = Math.sin(s.yaw) * spec.fwd, fz = -Math.cos(s.yaw) * spec.fwd;
    const t = sphere(ox - (s.x + fx), oy - (s.y + spec.head - dropOf(s)), oz - (s.z + fz), dx, dy, dz, spec.headR);
    if (t !== null && t < max) best = { t, head: true };
  }
  // The body: the drone is centred on its height; one with its head on top stops below it.
  const bot = s.kind === "drone" ? s.y - spec.h / 2 : s.y;
  const top = (s.kind === "drone" ? s.y + spec.h / 2 : spec.headR > 0 && spec.head > spec.h * 0.75 ? s.y + spec.head - spec.headR : s.y + spec.h) - dropOf(s);
  const t = cylinder(ox - s.x, oy, oz - s.z, dx, dy, dz, spec.r, bot, top);
  // The nearer of the two; a head behind the body is behind armour.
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
    if (!alive(s)) continue;
    if (Math.hypot(s.x - x, s.z - z) > range) continue;
    if (s.mode === "fight") {
      // Fighting and out of sight, a sound tells it where the player is now (PURSUE): no lead on it.
      if (!s.sees) {
        s.known = { x, y, z };
        s.seenVx = s.seenVz = 0;
        s.unseen = Math.min(s.unseen, 0.6);
      }
      continue;
    }
    s.known = { x, y, z };
    if (s.mode !== "search") s.searching = 0;
    s.mode = "search";
    s.aware = Math.max(s.aware, 0.5);
  }
}

/** A soldier hit or that has seen the player: fights at once and calls those near it. */
function provoke(r: Raid, s: Soldier) {
  const p = r.player;
  if (s.mode !== "fight") {
    r.events.push({ type: "notice", id: s.id });
    // Its first chance to fire waits its turn behind those already waiting for theirs (SHOT.react),
    // and the chase's sides go first straight, then either side (PURSUE).
    const waiting = r.soldiers.filter((o) => o !== s && alive(o) && o.mode === "fight" && o.opener).length;
    const fighting = r.soldiers.filter((o) => o !== s && alive(o) && o.mode === "fight").length;
    s.opener = !!s.spec.weapon;
    s.cd = Math.max(s.cd, SHOT.react[0] + SHOT.react[1] * waiting);
    s.side = fighting === 0 ? 0 : fighting % 2 ? 1 : -1;
    s.sweep = null;
  }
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

const STAGGER_DECAY = Math.exp(-TICK / STAGGER.window);

function stepSoldier(r: Raid, s: Soldier) {
  const p = r.player;
  const spec = s.spec;
  s.lastHit += TICK;
  s.stagger *= STAGGER_DECAY;
  s.steady = Math.max(0, s.steady - TICK);
  s.jink = Math.max(0, s.jink - TICK);
  s.fired += TICK;
  // Standing up unless its cover keeps it squatting (fromCover()).
  s.duck = Math.max(0, s.duck - DUCK.rate * TICK);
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
      s.seenVx = p.vx;
      s.seenVz = p.vz;
      s.unseen = 0;
      s.sweep = null;
    }
  } else if (s.mode === "idle") {
    s.aware = Math.max(0, s.aware - TICK * 0.25);
  }

  // A drone that sees the player marks them for every soldier in its reach.
  if (s.kind === "drone" && s.mode === "fight" && s.sees) call(r, s, DRONE.tell);

  // Fight, search, return.
  if (s.mode === "fight") {
    if (!s.sees) {
      // Just lost: where they were going, not where they stood (PURSUE.lead).
      if (s.unseen === 0 && s.known) {
        const lx = s.seenVx * PURSUE.lead, lz = s.seenVz * PURSUE.lead;
        const k = Math.min(1, PURSUE.leadMax / (Math.hypot(lx, lz) || 1));
        s.known = { x: s.known.x + lx * k, y: s.known.y, z: s.known.z + lz * k };
      }
      s.unseen += TICK;
      if (s.unseen > AWARE.lose) {
        s.mode = "search";
        s.searching = 0;
        s.opener = false;
        s.cover = s.peek = null;
      }
    }
  } else if (s.mode === "search") {
    s.searching += TICK;
    if (s.searching > AWARE.search) {
      s.mode = "return";
      s.aware = 0.4;
      s.sweep = null;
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

  // Reeling from a stagger: knocked back a little, and nothing else.
  if (s.reel > 0) {
    s.reel -= TICK;
    if (s.kind !== "drone" && spec.speed > 0) {
      const k = STAGGER.knock * (s.reel / spec.stagger.time);
      walk(s, { x: s.x + s.knockX, z: s.z + s.knockZ }, (k / spec.speed) * 1);
    }
    return;
  }

  if (s.kind === "drone") return flyDrone(r, s);
  if (s.kind === "charger") return charge(r, s, dist);

  // Walk: a rifle strafes across the player's view about its post in a fight, goes to look within
  // its leash, and goes back.
  if (spec.speed > 0) {
    if (s.mode === "fight" && s.kind === "rifle" && fromCover(r, s)) {
      // Behind its cover, or stepping out of it.
    } else if (s.mode === "fight" && s.sees) strafe(r, s, dx, dz);
    else {
      let goal: { x: number; z: number } | null = null;
      if (s.mode === "fight") goal = s.unseen > 0.5 && s.known ? leashed(s, chaseGoal(r, s)) : leashed(s, s.post, DODGE.roam);
      else if (s.mode === "search" && s.known) goal = leashed(s, searchGoal(r, s));
      else if (s.mode === "return") goal = s.post;
      if (goal) walk(s, goal, 1);
    }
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
  const still = Math.hypot(p.vx, p.vz) < SHOT.still;
  if (s.burst > 0) {
    s.gapT -= TICK;
    if (s.gapT <= 0) {
      fireBolt(r, s, w.dmg * levelDmg(s.level), w.speed, w.stray);
      s.burst--;
      s.gapT = w.gap;
      if (s.burst === 0) {
        // The pause: short at a player standing still, longer while others fire at them (SHOT).
        s.cd = w.cooldown * (0.8 + r.rng() * 0.4) * (still ? SHOT.press : 1) * (1 + SHOT.share * othersFiring(r, s));
        s.fired = 0;
        s.opener = false;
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
        s.burst = w.shots + (still && w.shots > 1 && s.kind !== "turret" ? SHOT.extra : 0);
        s.gapT = 0;
      }
    }
  } else if (inReach && s.cd <= 0) {
    s.tele = w.telegraph * (s.fired < SHOT.followWindow ? SHOT.follow : 1);
    s.aimAt = { x: p.x, y: chest(r), z: p.z };
    r.events.push({ type: "fire", id: s.id });
  }
}

/** Soldiers other than `s` winding up, firing or just done firing at the player (SHOT.share). */
function othersFiring(r: Raid, s: Soldier): number {
  let n = 0;
  for (const o of r.soldiers) if (o !== s && alive(o) && o.spec.weapon && o.mode === "fight" && (o.tele > 0 || o.burst > 0 || o.fired < SHOT.shareWindow)) n++;
  return n;
}

/** Where a soldier that lost sight goes: the last sighting, from its side of the chase (PURSUE). */
function chaseGoal(r: Raid, s: Soldier): { x: number; z: number } {
  const k = s.known!;
  const dx = k.x - s.x, dz = k.z - s.z;
  const d = Math.hypot(dx, dz) || 1;
  // Across its own way in, so the corner is come round from more than one side; less once close.
  const off = s.side * PURSUE.spread * Math.min(1, d / PURSUE.spread);
  return { x: k.x + (-dz / d) * off, z: k.z + (dx / d) * off };
}

/** Where a searching soldier walks: the chase's spot, then points swept round it (PURSUE). */
function searchGoal(r: Raid, s: Soldier): { x: number; z: number } {
  if (s.searching < PURSUE.approach) return chaseGoal(r, s);
  s.sweepT -= TICK;
  if (!s.sweep || s.sweepT <= 0) {
    const a = r.rng() * Math.PI * 2, d = r.rng() * PURSUE.sweep;
    s.sweep = { x: s.known!.x + Math.cos(a) * d, z: s.known!.z + Math.sin(a) * d };
    s.sweepT = PURSUE.sweepEvery;
  }
  return s.sweep;
}

/** Whether a body of the soldier's size stands free at (x, z) on floor y, with that floor under it. */
function standsAt(s: Soldier, x: number, z: number, y: number): boolean {
  if (Math.abs(groundAt(x, z, y, s.spec.r) - y) > 0.3) return false;
  const r = s.spec.r * 0.9;
  for (const b of near(x, z, r)) {
    if (b.h <= y + STEP_UP || b.y0 >= y + s.spec.h) continue;
    if (x + r > b.x0 && x - r < b.x1 && z + r > b.z0 && z - r < b.z1) return false;
  }
  return true;
}

/**
 * A spot near the rifle hidden from the player's head at `COVER.tall`, with one `COVER.peek` m to
 * its side that shows the player's chest, the side it did not use last time first.
 */
function findCover(r: Raid, s: Soldier): { cover: { x: number; z: number }; peek: { x: number; z: number } } | null {
  const p = r.player;
  const head = eyeOf(p), body = chest(r);
  const taken = r.soldiers.filter((o) => o !== s && alive(o) && o.cover).map((o) => o.cover!);
  const cands: { x: number; z: number; score: number }[] = [];
  for (const rad of [0, 1.5, 3, 4.5, 6, COVER.search]) {
    const n = rad === 0 ? 1 : Math.round(rad * 2.2);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + s.id;
      const x = s.x + Math.cos(a) * rad, z = s.z + Math.sin(a) * rad;
      if (Math.hypot(x - s.post.x, z - s.post.z) > s.spec.leash) continue;
      const dp = Math.hypot(x - p.x, z - p.z);
      if (dp < COVER.minFromPlayer || dp > COVER.maxFromPlayer) continue;
      if (taken.some((t) => Math.hypot(t.x - x, t.z - z) < 1.5)) continue;
      cands.push({ x, z, score: rad + Math.abs(dp - 16) * 0.3 });
    }
  }
  cands.sort((a, b) => a.score - b.score);
  for (const c of cands.slice(0, 16)) {
    if (!standsAt(s, c.x, c.z, s.y)) continue;
    if (clear(c.x, s.y + COVER.tall, c.z, p.x, head, p.z, seeThrough)) continue;
    // Reached by walking straight there.
    if (!clear(s.x, s.y + 0.6, s.z, c.x, s.y + 0.6, c.z, seeThrough)) continue;
    const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz) || 1;
    const tx = -dz / d, tz = dx / d;
    for (const side of [s.peekSide, -s.peekSide]) {
      const k = { x: c.x + tx * side * COVER.peek, z: c.z + tz * side * COVER.peek };
      if (!standsAt(s, k.x, k.z, s.y) || !clear(c.x, s.y + 0.6, c.z, k.x, s.y + 0.6, k.z, seeThrough)) continue;
      if (clear(k.x, s.y + s.spec.head, k.z, p.x, body, p.z, seeThrough)) {
        s.peekSide = side;
        return { cover: { x: c.x, z: c.z }, peek: k };
      }
    }
  }
  return null;
}

/**
 * A fighting rifle's turn at cover (COVER): squat behind it through its pause, step out when the
 * pause is over and wind up as soon as it sees the player. False when it fights in the open: its
 * opening burst, a wind-up or burst under way, a player it has lost, or no cover near.
 */
function fromCover(r: Raid, s: Soldier): boolean {
  if (s.tele > 0 || s.burst > 0) return false;
  if (s.opener && s.sees) return false;
  if (s.unseen > COVER.hold) return false;
  s.coverT -= TICK;
  if (s.coverT <= 0 || s.lastHit < TICK * 1.5) {
    const f = findCover(r, s);
    s.cover = f?.cover ?? null;
    s.peek = f?.peek ?? null;
    s.coverT = COVER.rethink;
  }
  if (!s.cover || !s.peek) return false;
  const out = s.cd <= 0;
  const to = out ? s.peek : s.cover;
  const before = Math.hypot(to.x - s.x, to.z - s.z);
  walk(s, to, 1);
  const after = Math.hypot(to.x - s.x, to.z - s.z);
  s.stuck = before - after < s.spec.speed * TICK * 0.2 ? s.stuck + TICK : 0;
  const there = after < 0.25 || s.stuck >= COVER.stuck;
  if (!out && there) s.duck = Math.min(1, s.duck + 2 * DUCK.rate * TICK);
  // Out and nothing to see from this side: the other side next.
  if (out && there && !s.sees) {
    s.peekSide = -s.peekSide;
    s.coverT = 0;
    s.cd = 0.4;
  }
  return true;
}

/** The goal pulled back within `leash` of the soldier's post. */
function leashed(s: Soldier, g: { x: number; z: number }, leash = s.spec.leash) {
  const dx = g.x - s.post.x, dz = g.z - s.post.z;
  const d = Math.hypot(dx, dz);
  const k = d > leash ? leash / d : 1;
  return { x: s.post.x + dx * k, z: s.post.z + dz * k };
}

/**
 * A step across the player's view (Ringfall's DODGE): slower through a wind-up or burst, now and
 * then the other way, the other way at once past `DODGE.roam` from its post or against a wall.
 */
function strafe(r: Raid, s: Soldier, dx: number, dz: number) {
  s.strafeT -= TICK;
  if (s.strafeT <= 0) {
    s.strafeT = DODGE.every[0] + r.rng() * (DODGE.every[1] - DODGE.every[0]);
    if (r.rng() < DODGE.flip) s.strafe = -s.strafe;
  }
  const d = Math.hypot(dx, dz) || 1;
  // Across the line to the player.
  let ax = (-dz / d) * s.strafe, az = (dx / d) * s.strafe;
  // About its post, or about the spot it stepped out to from cover.
  const at = s.peek ?? s.post;
  const nx = s.x + ax - at.x, nz = s.z + az - at.z;
  if (Math.hypot(nx, nz) > DODGE.roam) {
    s.strafe = -s.strafe;
    ax = -ax;
    az = -az;
  }
  const pace = (s.tele > 0 || s.burst > 0 ? DODGE.windup : 1) * (s.jink > 0 ? DODGE.jinkSpeed : 1);
  const bx = s.x, bz = s.z;
  walk(s, { x: s.x + ax, z: s.z + az }, pace);
  // Blocked (a wall, an edge): the other way next time.
  if (Math.hypot(s.x - bx, s.z - bz) < s.spec.speed * pace * TICK * 0.3) s.strafe = -s.strafe;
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
  tx += p.vx * t * SHOT.lead;
  tz += p.vz * t * SHOT.lead;
  const moving = Math.hypot(p.vx, p.vz) < SHOT.still ? SHOT.steady : 1;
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
  r.events.push({ type: "bolt", id: s.id });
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
