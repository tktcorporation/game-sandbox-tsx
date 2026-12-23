import { fire, worth as formed } from "./forms.js";
import { follow, worth } from "./mods.js";
import { shapes, wound } from "./parts.js";

// Units in metres and seconds. Slots are one-based to match the HUD.
export const gear = {
  1: { capacity: 30, interval: 0.1, refill: 1.45, damage: 15, range: 38 },
  2: { capacity: 4, interval: 0.34, refill: 1.8, damage: 95, range: 14, windup: 0.55, minimum: 0.5 },
};

// Intersect the closed solid against a parametric ray. Handle parallel
// components explicitly so an axis-aligned view does not produce 0 * Infinity.
export function wall(a, dx, dy, dz, boxes, limit) {
  let first = limit;
  for (const box of boxes) {
    const x = box.x - a.x,
      y = (box.b ?? 0) - a.y,
      z = box.z - a.z;
    const w = box.w / 2,
      d = box.d / 2;
    if ((!dx && Math.abs(x) > w) || (!dy && (y > 0 || y + box.h < 0)) || (!dz && Math.abs(z) > d)) continue;
    const near = Math.max(
      0,
      dx ? (dx > 0 ? x - w : x + w) / dx : -Infinity,
      dy ? (dy > 0 ? y : y + box.h) / dy : -Infinity,
      dz ? (dz > 0 ? z - d : z + d) / dz : -Infinity,
    );
    if (near >= first) continue;
    const far = Math.min(
      dx ? (dx > 0 ? x + w : x - w) / dx : Infinity,
      dy ? (dy > 0 ? y + box.h : y) / dy : Infinity,
      dz ? (dz > 0 ? z + d : z - d) / dz : Infinity,
    );
    if (near <= far) first = near;
  }
  return first;
}

export function lineClear(a, b, boxes) {
  return wall(a, b.x - a.x, b.y - a.y, b.z - a.z, boxes, 1) === 1;
}

export function contact(a, dx, dy, dz, e) {
  const x = e.x - a.x,
    z = e.z - a.z,
    y = e.y - a.y;
  const dot = x * dx + z * dz,
    planar = dx * dx + dz * dz;
  const det = dot * dot - planar * (x * x + z * z - e.r * e.r);
  if (det < 0 || (!dy && (y > 0 || y + e.h < 0))) return Infinity;
  const disc = Math.sqrt(det);
  const enter = Math.max(0, (dot - disc) / planar, dy ? (dy > 0 ? y : y + e.h) / dy : -Infinity);
  const exit = Math.min((dot + disc) / planar, dy ? (dy > 0 ? y + e.h : y) / dy : Infinity);
  return enter <= exit ? enter : Infinity;
}

export const handling = { buffer: 0.085, settle: 14, swap: 0.18 };
export const counter = { window: 0.35, recovery: 0.7, shield: 6 };

// Local centre of each exposed optic in the locked pose (right, up, forward, radius).
// The HUD and the simulation use the same point, independent of render cadence.
const optics = {
  Sentinel: [0.04, 1.62, 0.42, 0.14],
  Bastion: [0.06, 2, 0.53, 0.19],
  Wisp: [0, 0.3, 0.29, 0.16],
  Anchor: [0, 1.25, 0.4, 0.22],
};
export function counterTarget(e, from, boxes) {
  if (!(e.hp > 0 && e.warn > 0 && e.warn <= counter.window) || e.counterLocked || e.blind || !optics[e.type])
    return null;
  const [right, up, forward, r] = optics[e.type];
  const s = Math.sin(e.yaw),
    c = Math.cos(e.yaw);
  const facing = -(from.x - e.x) * s - (from.z - e.z) * c;
  if (facing <= forward) return null;
  const sensor = {
    x: e.x + right * c - forward * s,
    y: e.y + up + (e.type === "Wisp" ? 0.123 * Math.sin((e.clock || 0) * 2.6) : 0),
    z: e.z - right * s - forward * c,
    r,
  };
  return lineClear(from, sensor, boxes) ? sensor : null;
}

export function releaseTrigger(p) {
  p.fireHeld = false;
  p.bufferedFire = 0;
  p.charge = 0;
}
function pulse(p, g, boxes, enemies, emit, power = 1) {
  trace(p, g, boxes, enemies, emit, power);
  const shot = p.fired;
  p.fired = null;
  if (!shot) return;
  if (p.forms) fire(p, shot, boxes, enemies, emit);
  else follow(p, shot, enemies, shot.reach, emit);
}
const fade = (p, g, dist) => Math.max(0.38, Math.min(1, 1.52 - (dist / g.range) * (1.4 - 0.72 * p.ads)));
// What a shot is worth to the other robots a part of the run brings it to.
const worthOf = (p, g, power, dist) => formed(p, {}, g.damage * power * fade(p, g, dist));
function trace(p, g, boxes, enemies, emit, power) {
  const a = { x: p.x, y: p.y + p.eye, z: p.z };
  const dx = -Math.sin(p.yaw) * Math.cos(p.pitch);
  const dz = -Math.cos(p.yaw) * Math.cos(p.pitch);
  const dy = Math.sin(p.pitch);
  let dist = wall(a, dx, dy, dz, boxes, g.range);
  if (dy < 0) dist = Math.min(dist, -a.y / dy);
  const limit = dist;
  let enemy = null,
    part;
  for (const e of enemies) {
    if (e.hp <= 0) continue;
    for (const volume of e.parts ? shapes(e) : [e]) {
      const t = contact(a, dx, dy, dz, volume);
      if (t < dist) {
        dist = t;
        enemy = e;
        part = volume.part;
      }
    }
  }
  const data = {
    x: a.x + dist * dx,
    y: a.y + dist * dy,
    z: a.z + dist * dz,
    enemy,
    damage: 0,
    slot: p.slot,
    power,
    ads: p.ads,
    ammo: p.ammo - 1,
    origin: a,
    yaw: p.yaw,
    pitch: p.pitch,
  };
  p.ammo--;
  p.shots++;
  p.charge = 0;
  p.noise = 0.36;
  p.kick = 1;
  emit("shot", data);
  // Kick is applied to the actual sight line after tracing. No random cone.
  const kick = (p.slot === 1 ? 0.005 : 0.026 * power) * (1 - 0.64 * p.ads);
  const nextPitch = Math.min(1.53, p.pitch + kick);
  // A short impulse settles, while sustained bursts still require manual correction.
  p.settlePitch += (nextPitch - p.pitch) * (p.slot === 1 ? 0.62 : 0.81);
  p.pitch = nextPitch;
  // A part of the run may send the shot on past what it met, or past nothing at all.
  const onward = p.forms && { a, d: { x: dx, y: dy, z: dz }, limit, range: g.range, data };
  if (!enemy) {
    if (data.linkHit) p.hits++;
    if (onward) p.fired = Object.assign(onward, { damage: worthOf(p, g, power, limit) });
    return;
  }
  p.hits++;
  // What the same line meets next, past the first robot or past the slab it holds.
  const beyond = (host, first) => {
    let near = limit,
      found = null;
    for (const e of enemies) {
      if (e.hp <= 0 || !e.parts || (e === host && first !== "guard")) continue;
      for (const volume of shapes(e)) {
        if (e === host && volume.part === "guard") continue;
        const t = contact(a, dx, dy, dz, volume);
        if (t < dist || t >= near) continue;
        near = t;
        found = { enemy: e, part: volume.part, x: a.x + t * dx, y: a.y + t * dy, z: a.z + t * dz };
      }
    }
    return found;
  };
  const front = -Math.sin(enemy.yaw) * (p.x - enemy.x) - Math.cos(enemy.yaw) * (p.z - enemy.z);
  const armored =
    !enemy.parts && enemy.type.toLowerCase() === "bastion" && front > 0.55 * Math.hypot(p.x - enemy.x, p.z - enemy.z);
  const falloff = fade(p, g, dist);
  const plain = Math.round(g.damage * power * falloff * (armored ? 0.76 : 1)),
    damage = p.forms ? formed(p, enemy, plain) : p.mods ? worth(p, enemy, plain) : plain,
    behind = front < 0;
  const shield = enemy.shield ?? 0;
  if (enemy.parts) Object.assign(data, { part }, wound(enemy, part, damage, behind));
  else {
    data.damage = Math.min(shield + enemy.hp, damage);
    enemy.shield = Math.max(0, shield - damage);
    enemy.hp = Math.max(0, enemy.hp - Math.max(0, damage - shield));
  }
  enemy.flash = 0.1;
  emit("hit", data);
  if (onward) p.fired = Object.assign(onward, { damage: worthOf(p, g, power, dist) });
  else if (p.mods && enemy.parts) p.fired = { data, damage, behind, reach: beyond };
  if (shield && !enemy.shield) emit("break", data);
  if (!enemy.hp) {
    p.kills++;
    emit("kill", data);
    return;
  }
  if (data.severed) {
    emit("sever", data);
    return;
  }
  // Test only the first hull hit. The optic can sit behind its cylinder surface.
  const sensor = counterTarget(enemy, a, boxes);
  if (!sensor) return;
  const x = sensor.x - a.x,
    y = sensor.y - a.y,
    z = sensor.z - a.z;
  const t = x * dx + y * dy + z * dz;
  if (t <= 0 || t >= limit || Math.hypot(x - dx * t, y - dy * t, z - dz * t) > sensor.r) return;
  enemy.warn = 0;
  enemy.aim = null;
  enemy.state = "interrupted";
  enemy.ready = (enemy.clock || 0) + counter.recovery;
  enemy.counterLocked = true;
  enemy.sense = 0;
  p.counters = (p.counters || 0) + 1;
  p.shield ??= 0;
  const restored = Math.min(counter.shield, 75 - p.shield);
  p.shield += restored;
  emit("counter", { ...data, restored });
}

export function combat(p, keys, dt, boxes, enemies, emit = () => {}) {
  p.slot ??= 1;
  p.ammo ??= gear[p.slot].capacity;
  p.reserve ??= { 1: gear[1].capacity, 2: gear[2].capacity };
  p.shots ??= 0;
  p.kills ??= 0;
  p.hits ??= 0;
  p.charge ??= 0;
  p.reload ??= 0;
  p.ads ??= 0;
  const relax = (p.settlePitch || 0) * (1 - Math.exp(-dt * handling.settle));
  p.pitch = Math.max(-1.53, p.pitch - relax);
  p.settlePitch = (p.settlePitch || 0) - relax;
  const trigger = keys.Fire && !p.fireHeld;
  p.fireHeld = !!keys.Fire;
  p.bufferedFire = Math.max(0, (p.bufferedFire || 0) - dt);
  p.kick = Math.max(0, (p.kick || 0) - dt * 8);
  p.noise = Math.max(0, (p.noise || 0) - dt);
  for (const e of enemies) e.flash = Math.max(0, (e.flash || 0) - dt);
  const slot = keys.Digit1 ? 1 : keys.Digit2 ? 2 : p.slot;
  const g = gear[slot];
  if (slot !== p.slot) {
    p.reserve[p.slot] = p.ammo;
    p.slot = slot;
    p.ammo = p.reserve[slot];
    p.reload = p.charge = 0;
    p.delay = handling.swap;
    p.bufferedFire = 0;
    emit("switch", { slot });
  }
  p.delay = Math.max(0, (p.delay || 0) - dt);
  if (trigger && !g.windup) p.bufferedFire = handling.buffer;
  // With rounds left, firing can interrupt a voluntary recharge. In its final
  // few milliseconds finish the refill first, then consume the queued tap.
  if (trigger && p.ammo > 0 && p.reload > handling.buffer) {
    p.reload = 0;
    emit("cancel", { slot });
  }
  if (p.reload > 0) {
    p.reload -= dt;
    if (p.reload > 1e-8) return;
    p.reload = 0;
    p.ammo = g.capacity;
  }
  if (!p.ammo || (!trigger && keys.KeyR && !p.heldReload && p.ammo < g.capacity)) {
    p.heldReload = !!keys.KeyR;
    p.charge = 0;
    p.bufferedFire = 0;
    p.reload = g.refill;
    emit("reload", { slot });
    return;
  }
  p.heldReload = !!keys.KeyR;
  if (!keys.Fire && !p.bufferedFire) {
    if (g.windup && p.charge + 1e-8 >= g.minimum && p.delay <= 1e-8) {
      pulse(p, g, boxes, enemies, emit, Math.max(g.minimum, p.charge));
      p.delay = g.interval;
    }
    p.charge = 0;
    return;
  }
  if (p.delay > 1e-8) return;
  if (g.windup) {
    if (!p.charge) emit("charge", { slot });
    p.charge = Math.min(1, p.charge + dt / g.windup);
    if (p.charge < 1 - 1e-8) return;
  }
  p.bufferedFire = 0;
  pulse(p, g, boxes, enemies, emit);
  p.delay = g.interval;
}
