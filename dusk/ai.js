import { counter, lineClear, wall } from "./combat.js";
import { cell, heart, lost, restore, rules } from "./parts.js";

// Hull, shield, height, radius, speed, sight, arc (degrees), reach, windup, recovery, damage
export const profiles = {
  Sentinel: [90, 30, 1.92, 0.5, 2.5, 29, 125, 24, 0.68, 0.85, 22],
  Bastion: [160, 50, 2.38, 0.76, 1.45, 25, 130, 22, 0.9, 1.05, 30],
  Wisp: [50, 10, 0.83, 0.49, 3.6, 34, 205, 17, 0.75, 1.8, 9],
  Hound: [85, 5, 1.1, 0.47, 6.3, 27, 165, 4.5, 0.65, 0.78, 25],
  Anchor: [120, 20, 1.75, 0.64, 0, 31, 92, 31, 1.04, 0.95, 36],
};
// Deployment rules 5. Keep the original chassis and damage for old tapes.
// A fast first shot still has the full precision-interrupt and sidestep window.
const tactics = {
  Sentinel: { speed: 3.25, sight: 31, arc: 150, turn: 5, leash: 19, windup: 0.52 },
  Bastion:  { speed: 1.9, sight: 27, arc: 140, turn: 1.12, leash: 8, windup: 0.9 },
  Wisp:     { speed: 4.8, sight: 38, arc: 290, turn: 6, leash: 21, windup: 0.75 },
  Hound:    { speed: 8.25, sight: 29, arc: 185, turn: 7, leash: 40, windup: 0.65 },
  Anchor:   { speed: 0, sight: 31, arc: 92, turn: 0, leash: 0, windup: 0.46 },
};
export function fieldUnit(spec) {
  const e = unit(spec);
  const role = tactics[e.type];
  e.tactics = role;
  e.sight = role.sight + e.level - 1;
  e.cone = role.arc * Math.PI / 360;
  e.speed = role.speed * (1 + 0.04 * (e.level - 1));
  e.windup = role.windup;
  if (e.type === "Anchor") e.recovery = 1.53;
  return e;
}
const memorySeconds = 4.6;
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const at = (a, h) => ({ x: a.x, y: a.y + h, z: a.z });
const eye = (e) => at(e, 0.78 * e.h);
const angle = (a, b) => Math.atan2(a.x - b.x, a.z - b.z);
const delta = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v, n) => Math.min(n, Math.max(-n, v));
export function unit(spec) {
  const { x, z, y = 0, type, yaw = Math.PI, level = 1, patrol = 2 } = spec;
  const [hp, shield, h, r, speed, sight, arc, reach, windup, recovery, damage] = profiles[type];
  const bonus = level - 1;
  return {
    ...spec,
    x,
    z,
    y: y + (type === "Wisp" ? 2.25 : 0),
    type,
    yaw,
    level,
    patrol,
    home: { x, z, yaw, y },
    hp: hp + 4 * bonus,
    shield,
    h,
    r,
    speed: speed * (1 + 0.04 * bonus),
    sight: sight + bonus,
    cone: (arc * Math.PI) / 360,
    reach,
    windup,
    recovery,
    damage: damage + bonus,
    state: "idle",
    warn: 0,
    dealt: 0,
    spotted: false,
    shared: 0,
    chased: 0,
    blocked: 0,
    ready: 0,
    sense: 0,
    side: 1,
    walk: 0,
    flash: 0,
    seen: -100,
    protecting: -1,
  };
}

// Cache inflated footprints per terrain. Ground units guard the floor where they were deployed.
const meshes = new WeakMap();
function terrain(e, boxes) {
  if (!meshes.has(boxes)) meshes.set(boxes, new Map());
  const cache = meshes.get(boxes),
    key = e.type + ":" + e.y;
  if (!cache.has(key)) {
    const walls = boxes
      .filter((b) => (b.b || 0) + b.h > e.y && (b.b || 0) < e.y + e.h)
      .map((b) => ({ ...b, w: b.w + 2 * e.r, d: b.d + 2 * e.r, b: -1, h: 2 }));
    const clear = (x, z) =>
      Math.abs(x) < 40 - e.r &&
      z > -40 + e.r && z < (boxes.south || 40) - e.r &&
      !walls.some((b) => Math.abs(b.x - x) <= b.w / 2 && Math.abs(b.z - z) <= b.d / 2);
    cache.set(key, { walls, clear, rows: (boxes.south || 40) + 41 });
  }
  return cache.get(key);
}
const direct = (a, b, m) => lineClear({ x: a.x, y: 0, z: a.z }, { x: b.x, y: 0, z: b.z }, m.walls);
const point = (i) => ({ x: (i % 81) - 40, z: Math.floor(i / 81) - 40 });
// Unit-cost four-way graph. Keep nearest accessible waypoint if the sound came from another floor.
function route(e, target, m) {
  const n = 81 * m.rows;
  if (!m.cells) m.cells = Uint8Array.from({ length: n }, (_, i) => m.clear(point(i).x, point(i).z));
  let start = -1,
    nearest = Infinity;
  for (let x = Math.floor(e.x) - 1; x <= Math.ceil(e.x) + 1; x++)
    for (let z = Math.floor(e.z) - 1; z <= Math.ceil(e.z) + 1; z++) {
      const i = (z + 40) * 81 + x + 40,
        d = distance(e, { x, z });
      if (m.cells[i] && d < nearest && direct(e, { x, z }, m)) {
        nearest = d;
        start = i;
      }
    }
  if (start < 0) return [];
  const prev = new Int16Array(n).fill(-1),
    queue = [start];
  prev[start] = start;
  let best = start,
    dist = Infinity;
  for (let k = 0; k < queue.length; k++) {
    const i = queue[k],
      d = distance(point(i), target);
    if (d < dist) {
      best = i;
      dist = d;
      if (d < 0.8) break;
    }
    for (const j of [i + 1, i - 1, i + 81, i - 81]) {
      if (m.cells[j] && prev[j] < 0) {
        prev[j] = i;
        queue.push(j);
      }
    }
  }
  const path = [];
  for (let i = best; i !== start; i = prev[i]) path.push(point(i));
  path.push(point(start));
  return path;
}
function travel(g, e, target, dt, pace = 1) {
  if (!e.speed || e.home.y > 0 || distance(e, target) < 0.1) return;
  const m = terrain(e, g.boxes);
  let dest = target;
  if (!direct(e, target, m)) {
    if (!e.path || g.t >= e.repath) {
      e.path = route(e, target, m);
      e.repath = g.t + (e.tactics && e.type === "Hound" ? 0.36 : 0.85);
    }
    while (e.path.length > 1 && direct(e, e.path.at(-2), m)) e.path.pop();
    dest = e.path.at(-1);
    if (!dest || distance(e, dest) < 0.08) return;
  } else e.path = null;
  const d = distance(e, dest);
  let dx = (dest.x - e.x) / d,
    dz = (dest.z - e.z) / d;
  for (const u of [...g.enemies, g.p]) {
    if (u === e || u.hp <= 0 || Math.abs(e.y - u.y) > 1.6) continue;
    const gap = distance(e, u),
      near = (u.r || 0.35) + e.r + 0.32;
    if (gap < near) {
      const push = (4 * (near - gap)) / (gap || 1);
      dx += (e.x - u.x) * push;
      dz += (e.z - u.z) * push;
    }
  }
  const cold = e.chill ? 1 - 0.6 * e.chill : 1;
  const f = Math.min(d, dt * e.speed * pace * cold) / Math.max(1, Math.hypot(dx, dz));
  const x = e.x + f * dx,
    z = e.z + f * dz;
  if (m.clear(x, e.z)) e.x = x;
  if (m.clear(e.x, z)) e.z = z;
}

function remember(e, pos, time) {
  e.last = { x: pos.x, z: pos.z };
  e.seen = time;
}
export function dispatch(e, site, time) {
  remember(e, site, time);
  e.dispatchUntil = time + 9;
}
// A relay reports its own location once, never the attacker's live position.
// Leave heavy core guards on post. A feint at the other relay can split patrols.
export function respond(g, site, reserve) {
  const patrol = g.enemies.filter(e =>
    e.hp > 0 && (!e.reserve || e === reserve) && e.speed >= 2 && !e.visible && !e.warn && distance(e,site) < 32
  ).sort((a,b) => Number(b === reserve) - Number(a === reserve) || distance(a,site) - distance(b,site)).slice(0,2);
  for (const e of patrol) {
    dispatch(e, site, g.t);
  }
  return patrol.length;
}
// Legacy published scouts shared instantly. New scouts must finish an interruptible call.
export const callDelay = 1.4;
const callRange = 22;
function relay(g, e, emit) {
  const recipient = (u) =>
    u !== e && u.hp > 0 && u.type !== "Anchor" && !u.visible && distance(e, u) < 14;
  if (!e.visible || distance(e, g.p) > callRange || !g.enemies.some(recipient)) {
    e.callAt = 0;
    return;
  }
  if (!e.callAt) {
    if (e.warn || !g.enemies.some(u => recipient(u) && g.t - u.seen >= memorySeconds)) return;
    e.callAt = g.t + callDelay;
    emit("uplink", { ...eye(e), enemy: e });
  }
  if (g.t < e.callAt) return;
  for (const u of g.enemies) {
    if (!recipient(u)) continue;
    if (g.t - u.seen >= memorySeconds) {
      e.shared++;
      e.sentUntil = g.t + 0.65;
    }
    remember(u, g.p, g.t);
  }
}
function sense(g, e, d, emit) {
  const { p, t, boxes, enemies } = g;
  const anchor = e.type === "Anchor";
  e.visible =
    !e.blind &&
    d < e.sight &&
    (Math.abs(delta(angle(e, p) - e.yaw)) < e.cone || (!anchor && d < 3)) &&
    lineClear(eye(e), at(p, p.eye), boxes);
  const calls = e.tactics || g.district || e.post != null;
  if (calls && e.type === "Wisp") relay(g, e, emit);
  if (e.visible) {
    remember(e, p, t);
    e.last.y = p.y + p.eye;
    if (!calls && e.type === "Wisp") {
      for (const u of enemies) {
        if (u === e || distance(e, u) >= 14 || u.visible) continue;
        // Count newly alerted recipients, not each 80 ms position refresh.
        // An ally can be alerted again after losing its target memory.
        if (u.hp > 0 && !(g.b && u.type === "Anchor") && t - u.seen >= memorySeconds) e.shared++;
        remember(u, p, t);
      }
    }
  } else if (!anchor && (e.flash > 0 || !e.reserve && d < (p.noise ? 19 : p.sprint ? (e.tactics && e.type === "Hound" ? 16 : 10) : 0))) {
    // A blind robot listens closer: it still hits a player who stands and shoots.
    const grid = e.blind ? 1 : 2;
    remember(e, { x: Math.round(p.x / grid) * grid, z: Math.round(p.z / grid) * grid }, t);
  }
  e.sense = 0.08;
}
// Award one close dodge per second. Ordinary movement can still avoid a hit.
export const dodge = { refund: 2, shield: 10, grace: 0.16, interval: 1 };
// Volleys: the first bolt goes where the player is, the rest where their run
// would take them, so holding one direction is no longer a way out.
function mark(e, p) {
  const lead = e.volley && e.round ? Math.min(e.warn || e.volley.gap, counter.window) : 0;
  return { x: p.x + (p.vx || 0) * lead, y: p.y + p.eye * 0.86, z: p.z + (p.vz || 0) * lead };
}
function follow(e, p) {
  e.round = (e.round || 0) + 1;
  if (!e.volley || e.charge || e.round >= e.volley.shots) {
    e.round = 0;
    return;
  }
  e.warn = e.volley.gap;
  e.state = "warn";
  if (!e.blind) e.aim = mark(e, p);
}
function discharge(g, e, emit) {
  // A precision interrupt cannot cancel the following attack, even if it misses.
  e.counterLocked = false;
  const { p, boxes, t } = g;
  const a = e.aim;
  const data = { ...a, enemy: e, damage: 0 };
  emit("attack", data);
  e.ready = t + e.recovery;
  e.state = "engage";
  if (e.big) return land(g, e, data, emit);
  // Test the locked ray against the current pose. Moving along the beam is unsafe.
  const origin = eye(e);
  const dx = a.x - e.x,
    dz = a.z - e.z;
  const f = ((p.x - e.x) * dx + (p.z - e.z) * dz) / Math.max(0.001, dx * dx + dz * dz);
  const q = { x: e.x + dx * f, y: origin.y + (a.y - origin.y) * f, z: e.z + dz * f };
  const gap = distance(p, q),
    radius = 0.65;
  if (
    f > 0 &&
    gap > radius &&
    gap < 4.4 &&
    distance(e, p) <= e.reach + 1 &&
    t - p.lastEvasive <= dodge.grace &&
    lineClear(origin, q, boxes) &&
    lineClear(origin, at(p, p.eye), boxes)
  ) {
    creditDodge(g, data, emit);
  }
  if (
    f < 0 ||
    distance(e, p) > e.reach + 0.5 ||
    gap > radius ||
    q.y < p.y ||
    q.y > p.y + p.eye + 0.17 ||
    !lineClear(origin, q, boxes) ||
    !lineClear(origin, at(p, p.eye), boxes)
  )
    return;
  hurt(g, e, data, emit);
}
// The shot of a cell bursts where it lands: a step aside is not enough, it takes a run, a wall or the
// cell itself.
function land(g, e, data, emit) {
  const { p, boxes, t } = g;
  const from = heart(e),
    hit = wall(from, data.x - from.x, data.y - from.y, data.z - from.z, boxes, 1);
  const at = { x: from.x + hit * (data.x - from.x), y: from.y + hit * (data.y - from.y), z: from.z + hit * (data.z - from.z) };
  emit("shell", { ...at, enemy: e, from });
  const gap = Math.hypot(p.x - at.x, p.y + 0.9 - at.y, p.z - at.z);
  // Seen from just short of where it landed, so that the wall it struck shields what is behind it.
  const near = { x: at.x + 0.02 * (from.x - at.x), y: at.y + 0.02 * (from.y - at.y), z: at.z + 0.02 * (from.z - at.z) };
  if (gap <= cell.splash && lineClear(near, eyeOf(p), boxes)) hurt(g, e, data, emit);
  else if (gap < cell.splash + 2.5 && t - p.lastEvasive <= dodge.grace) creditDodge(g, data, emit);
}
const eyeOf = (p) => at(p, p.eye);
function creditDodge(g, data, emit) {
  const { p, t } = g;
  if (t < (g.nextEvade || 0)) return;
  const refund = Math.min(p.cool || 0, dodge.refund),
    restored = Math.min(75 - p.shield, dodge.shield);
  p.cool = (p.cool || 0) - refund;
  p.shield += restored;
  g.nextEvade = t + dodge.interval;
  p.evades = (p.evades || 0) + 1;
  emit("evade", { ...data, refund, restored });
}
function hurt(g, e, data, emit) {
  const { p, t } = g;
  if (t < (g.safeUntil || 0)) return;
  g.safeUntil = t + 0.42;
  const damage = Math.min(e.big ? e.cell.damage : e.damage, Math.floor(p.shield) + p.hp);
  // Regeneration is continuous, but the HP display and damage accounting use whole points.
  const shield = Math.min(Math.floor(p.shield), damage);
  p.shield = shield === damage ? p.shield - shield : 0;
  p.hp -= damage - shield;
  p.taken = (p.taken || 0) + damage;
  p.cause = e.type;
  p.hurt = 4;
  e.dealt += damage;
  emit("hurt", { ...data, damage });
}
// A Hound commits to a straight ground path. Once released it has no steering
// or target updates, even if the player retreats or crosses behind it.
export const rush = { speed: 17, contact: 1.15, jump: 0.85, lock: 0.4 };
function canRush(e, boxes) {
  // A player against a wall can be reached even when the wider Hound would
  // overlap the wall at the player's centre. Check only up to first contact.
  const f = Math.min(1, 1 / Math.max(0.01, distance(e, e.last)));
  const near = { x: e.last.x + (e.x - e.last.x) * f, z: e.last.z + (e.z - e.last.z) * f };
  return direct(e, near, terrain(e, boxes));
}
function launch(e, emit) {
  const d = distance(e, e.aim);
  if (d > 0.01) e.yaw = angle(e, e.aim);
  e.rushLeft = Math.min(e.reach + 0.5, d + 0.5);
  e.rushOrigin = eye(e);
  e.rushDodge = false;
  e.state = "lunge";
  emit("attack", { ...e.aim, enemy: e, damage: 0 });
}
function lunge(g, e, dt, emit) {
  const { p, boxes, t } = g;
  // One that is already at arm's length strikes from where it stands.
  const near = e.contact && distance(e, p) <= e.contact;
  const travel = near ? 0 : Math.min(dt * (e.rushSpeed ?? rush.speed), e.rushLeft);
  const x = e.x - Math.sin(e.yaw) * travel,
    z = e.z - Math.cos(e.yaw) * travel;
  const clear =
    terrain(e, boxes).clear(x, z) &&
    !g.enemies.some(
      (u) => u !== e && u.hp > 0 && Math.abs(u.y - e.y) < 1.5 && distance(u, { x, z }) < u.r + e.r,
    );
  if (clear) {
    e.x = x;
    e.z = z;
    e.rushLeft -= travel;
  }
  const gap = distance(e, p);
  const touch = gap <= (e.contact ?? rush.contact) && p.y - e.y < rush.jump && lineClear(eye(e), at(p, 0.5), boxes);
  const data = { ...e.aim, enemy: e, damage: 0 };
  if (t - p.lastEvasive <= dodge.grace && gap < 4.4 && lineClear(e.rushOrigin, at(p, p.eye), boxes))
    e.rushDodge = true;
  if (!touch && clear && e.rushLeft > 0) return;
  if (touch) hurt(g, e, data, emit);
  else if (e.rushDodge && clear) creditDodge(g, data, emit);
  e.state = "recover";
  e.ready = t + e.recovery;
}

// Find a shadow of nearby solid cover using the last confirmed sightline.
// Commit to a brief hide and a return peek, instead of pursuing blindly
// the instant the obstacle breaks visibility.
function findCover(g, e) {
  const m = terrain(e, g.boxes),
    face = angle(e, e.last);
  for (const r of [1.25, 2.25, 3])
    for (const offset of [0, 0.55, -0.55])
      for (const side of [-1, 1]) {
        const a = face + offset;
        const q = { x: e.x + Math.cos(a) * r * side, z: e.z - Math.sin(a) * r * side, y: e.y };
        if (!m.clear(q.x, q.z) || !direct(e, q, m) || distance(q, e.home) > 11) continue;
        const threat = e.last;
        if (
          lineClear(eye({ ...q, h: e.h }), threat, g.boxes) ||
          lineClear(at(q, e.h * 0.45), threat, g.boxes)
        )
          continue;
        return {
          hide: q,
          peek: { x: e.x, z: e.z },
          until: g.t + r / e.speed + 0.4,
          expiry: g.t + (2 * r) / e.speed + 1,
        };
      }
}
function reposition(g, e, dt) {
  if (e.type !== "Sentinel" || e.home.y > 0 || e.lost?.length) return false;
  if (!e.retreat && g.t < (e.pressuredUntil || 0) && g.t >= (e.tryCover || 0) && e.visible) {
    e.retreat = findCover(g, e);
    e.tryCover = g.t + (e.retreat ? 4 : 0.4);
  }
  const r = e.retreat;
  if (!r) return false;
  const peek = g.t >= r.until;
  if (g.t > r.expiry || (peek && (e.visible || distance(e, r.peek) < 0.16))) {
    e.retreat = null;
    return false;
  }
  e.state = peek ? "peek" : "cover";
  e.yaw += clamp(delta(angle(e, e.last) - e.yaw), 4 * dt);
  travel(g, e, peek ? r.peek : r.hide, dt, 1.28);
  return true;
}

// Interpose the actual collision hull on a nearby ally's line to the intruder.
// The Bastion must see the threat and physically reach the intercept point.
function protect(g, e) {
  let goal = null,
    best = Infinity;
  // One with a slab to break walks out to cover an ally, until the slab or its legs are gone.
  if (e.lost?.length && (lost(e, "guard") || lost(e, "legs"))) return null;
  const [near, stray] = e.parts ? [9, 14] : [5, 3.5];
  for (const [index, u] of g.enemies.entries()) {
    if (
      u.hp <= 0 ||
      u.type === "Bastion" ||
      u.type === "Wisp" ||
      u.state === "disabled" ||
      distance(e, u) > near
    )
      continue;
    const d = distance(u, e.last);
    if (d < 3 || !lineClear(eye(u), e.last, g.boxes)) continue;
    const f = (e.r + u.r + 0.45) / d;
    const q = { x: u.x + (e.last.x - u.x) * f, z: u.z + (e.last.z - u.z) * f };
    const score = distance(e, q) + (u.flash > 0 ? 0 : 1);
    if (score >= best || distance(e.home, q) > stray || !direct(e, q, terrain(e, g.boxes))) continue;
    e.protecting = index;
    best = score;
    goal = q;
  }
  return goal;
}
// The mender flies to a robot that has lost a limb and puts it back. Any hit on it
// starts the work over, so it can be held off as well as shot down.
function mend(g, e, dt, emit) {
  const hurt = (u) => u !== e && u.hp > 0 && u.lost?.length && distance(e, u) < 22;
  if (!e.patient || !hurt(e.patient)) {
    e.patient = g.enemies.filter(hurt).sort((a, b) => distance(e, a) - distance(e, b))[0] || null;
    e.mending = 0;
  }
  // With nothing to mend it keeps behind an ally, ready to.
  const u = e.patient || g.enemies.find((u) => u !== e && u.hp > 0 && u.type !== "Wisp" && u.type !== "Hound");
  if (!u) return false;
  if (e.flash > 0) {
    e.mending = 0;
    e.shy = g.t + 0.7;
  }
  e.warn = 0;
  e.aim = null;
  e.state = "mend";
  e.yaw += clamp(delta(angle(e, u) - e.yaw), 6 * dt);
  // Work from the far side of the patient, out of the player's easy line.
  const d = Math.max(0.1, distance(u, g.p));
  const post = { x: u.x + ((u.x - g.p.x) / d) * 1.7, z: u.z + ((u.z - g.p.z) / d) * 1.7 };
  travel(g, e, terrain(e, g.boxes).clear(post.x, post.z) ? post : u, dt, 1);
  if (!e.patient || distance(e, u) > 3.4 || g.t < (e.shy || 0)) return true;
  if (!e.mending) emit("mend", { ...eye(e), enemy: e, host: u });
  e.mending += dt / rules.mend;
  if (e.mending >= 1) {
    e.mending = 0;
    const part = restore(u);
    emit("restore", { ...eye(u), enemy: u, part });
  }
  return true;
}
// Keep a consistent passing side. If the lane ends, turn away from the wall
// rather than waiting for a timer. The last sighting is the only target input.
function maneuver(g, e, face, d) {
  const scout = e.type === "Wisp";
  const tank = e.type === "Bastion";
  if (tank && d < 4.5) return e;
  if (!scout && !tank && g.t >= (e.switchAt || 0)) {
    e.side *= -1;
    e.switchAt = g.t + 1.45;
  }
  const toward = tank ? 1 : clamp((d - (scout ? 13 : 8)) / 6, 1);
  const lateral = tank ? 0 : scout ? 1 : 0.8;
  const sin = Math.sin(face), cos = Math.cos(face);
  const m = terrain(e, g.boxes);
  function step(side, forward) {
    const q = { x: e.x + cos * side - sin * forward, z: e.z - sin * side - cos * forward };
    return m.clear(q.x, q.z) && distance(q, e.home) <= Math.max(e.tactics.leash, distance(e, e.home))
      ? q : null;
  }
  if (tank) return step(0, 1) || e;
  for (const side of [e.side, -e.side]) {
    const q = step(side * lateral, toward) || step(side * lateral, 0);
    if (q) {
      if (side !== e.side) e.switchAt = g.t + 1.45;
      e.side = side;
      return q;
    }
  }
  return step(0, toward || 1) || e;
}
function shut(e) {
  e.big = false;
  if (e.cell.state === "open") e.cell.state = "shut";
}
function guard(g, e, dt, emit) {
  const { p, t, boxes } = g;
  e.clock = t;
  e.protecting = -1;
  if (e.callAt && (e.hp <= 0 || e.state === "interrupted")) e.callAt = 0;
  if (e.hp <= 0 || (g.b && e.type === "Anchor")) {
    e.state = e.hp <= 0 ? "dead" : "disabled";
    e.warn = 0;
    return;
  }
  // Frozen by a part of the run: it neither moves, turns, aims nor mends.
  if (e.frozen > t) return;
  // A cell left open by whatever stopped the robot shuts again.
  if (e.big && !e.warn) shut(e);
  // A robot that lost its gun fights as a Hound does: run up, commit, strike.
  const dog = e.type === "Hound" || e.charge;
  if (e.state === "lunge") return lunge(g, e, dt, emit);
  if ((e.state === "recover" || e.state === "interrupted" || e.state === "landing") && t < e.ready) return;
  if (e.flash > 0 && e.type === "Sentinel") e.pressuredUntil = t + 0.8;
  e.sense -= dt;
  const d = distance(e, p);
  if (e.sense <= 0) sense(g, e, d, emit);
  if (e.mends && mend(g, e, dt, emit)) return;
  if (e.warn > 0) {
    e.warn = Math.max(0, e.warn - dt);
    // Commit the firing position for the entire final locked-ray window.
    if (e.tactics && e.visible && !dog && !e.big && e.speed && e.warn > counter.window) {
      const face = angle(e, e.last);
      e.yaw += clamp(delta(face - e.yaw), e.tactics.turn * dt);
      travel(g, e, maneuver(g, e, face, d), dt, 0.7);
    }
    if (e.visible && e.warn > (dog ? rush.lock : counter.window) && lineClear(eye(e), at(p, p.eye), boxes))
      e.aim = mark(e, p);
    if (!e.warn) {
      if (dog) launch(e, emit);
      else {
        const { big } = e;
        discharge(g, e, emit);
        if (big) {
          e.ready += cell.rest;
          shut(e);
        } else follow(e, p);
      }
    }
    return;
  }
  if (reposition(g, e, dt)) return;
  const age = t - e.seen,
    base = e.home;
  const stationary = e.type === "Anchor";
  const turn = e.tactics?.turn ?? (e.type === "Bastion" ? 1.12 : 4);
  // A blind robot fires at the last place it heard, never at the player's own position.
  const visible = e.blind ? age < 0.6 : e.visible && age < 0.12;
  let goal = base,
    face = base.yaw,
    pace = 0.65;
  const responding = e.dispatchUntil > t;
  if (age < (dog && e.tactics ? 7 : memorySeconds) || responding) {
    face = angle(e, e.last);
    if (visible && d <= e.reach && (!dog || canRush(e, boxes))) {
      e.state = "engage";
      const intercept = e.type === "Bastion" && protect(g, e);
      if (
        t >= e.ready &&
        !(e.callAt > t) &&
        t >= (g.nextWarning || 0) &&
        (stationary || Math.abs(delta(face - e.yaw)) < 0.31) &&
        lineClear(eye(e), at(p, p.eye), boxes)
      ) {
        e.protecting = -1;
        // A wave of robots takes turns, so its shots stay readable.
        g.nextWarning = t + (g.turns ?? 0.42);
        e.warn = e.windup;
        e.state = "warn";
        e.round = 0;
        e.aim = e.blind ? { x: e.last.x, z: e.last.z, y: e.y + 1.39 } : mark(e, p);
        if (e.cell?.state === "shut" && !dog) {
          e.big = true;
          e.cell.state = "open";
          e.warn = cell.wind;
          // Its cell is the one way to stop it, so that there is one thing to look at.
          e.counterLocked = true;
          emit("swell", { ...eye(e), enemy: e });
          return;
        }
        emit("warn", { ...e.aim, enemy: e, damage: e.damage });
        return;
      }
      if (e.tactics && !intercept && !dog && !stationary) {
        goal = maneuver(g, e, face, d);
        pace = 1;
      } else if (e.type === "Sentinel" || e.type === "Wisp") {
        const side = Math.sin(t * 1.6 + base.z) > 0 ? 1 : -1;
        goal = { x: e.x + Math.cos(face) * side, z: e.z - Math.sin(face) * side };
        pace = 0.85;
        if (!direct(e, goal, terrain(e, boxes))) goal = e;
      } else if (intercept) {
        goal = intercept;
        pace = 1;
        e.state = "guard";
      } else goal = e;
    } else {
      goal = e.contact && distance(e, e.last) <= e.contact ? e : e.last;
      e.state = visible ? "pursue" : age < 0.35 ? "alert" : age < 1 ? "lost" : "investigate";
      pace = visible || responding || (dog && e.tactics) ? 1 : 0.72;
      if (distance(e, goal) < 0.5) face = e.yaw + 0.4;
    }
    const leash = e.tactics?.leash ?? (dog ? 30 : 12);
    if (!responding && distance(base, goal) > leash && distance(e, base) >= leash - 1)
      goal = e;
  } else if (distance(base, e) > e.patrol + 0.3) {
    e.state = "return";
    face = angle(e, base);
  } else if (e.patrol && e.speed) {
    if (!e.nextTurn || t >= e.nextTurn) {
      e.side *= -1;
      e.nextTurn = t + 1.5 + e.patrol / e.speed;
    }
    goal = {
      x: base.x + Math.cos(base.yaw) * e.side * e.patrol,
      z: base.z - Math.sin(base.yaw) * e.side * e.patrol,
    };
    if (!direct(e, goal, terrain(e, boxes))) goal = base;
    e.state = "patrol";
    face += 0.44 * Math.sin(t + base.x);
  } else e.state = "idle";
  if (!stationary) {
    e.yaw += clamp(delta(face - e.yaw), turn * dt);
    if (e.tactics || !(e.callAt > t)) travel(g, e, goal, dt, pace);
  }
}
// Whether a robot of this kind can stand at a point: the waves land only on open ground.
export const standable = (e, at, boxes) => terrain(e, boxes).clear(at.x, at.z);
export function think(game, dt, emit = () => {}) {
  for (const e of game.enemies) {
    if (game.rules >= 4 && Math.abs(e.z - game.p.z) > 46 && !e.visible && !e.warn) continue;
    const x = e.x,
      z = e.z;
    guard(game, e, dt, emit);
    // Time in visual pursuit only. Searching, aiming and lunging are separate.
    if (e.state === "pursue") e.chased += dt;
    e.walk += Math.hypot(e.x - x, e.z - z);
  }
}
