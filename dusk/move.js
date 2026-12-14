// Metres, seconds, feet origin. Vertical cylinder with a round footprint.
export const motion = {
  radius: 0.33,
  height: 1.8,
  low: 1.12,
  step: 0.34,
  walk: 5.25,
  run: 7.65,
  gravity: 22,
  jump: 7.12,
  dash: 18,
  duration: 0.19,
  recharge: 5,
  slideTime: 0.68,
};
const clamp = (a, l, h) => Math.min(h, Math.max(l, a));
const decay = (rate, dt) => 1 - Math.exp(-rate * dt);
const bottom = (b) => b.b ?? 0;
const top = (b) => bottom(b) + b.h;
const overlap = (p, b) => {
  const x = Math.max(0, Math.abs(p.x - b.x) - b.w / 2);
  const z = Math.max(0, Math.abs(p.z - b.z) - b.d / 2);
  return x * x + z * z < motion.radius ** 2 - 1e-9;
};
function blocked(p, boxes, y, height) {
  return boxes.some((b) => bottom(b) < y + height && top(b) > y && overlap(p, b));
}

function collide(p, boxes, h, dt) {
  const r = motion.radius;
  p.x += p.vx * dt;
  p.z += p.vz * dt;
  for (let pass = 0; pass < 3; pass++) {
    let contact = false;
    for (const b of boxes) {
      if (top(b) <= p.y || bottom(b) >= p.y + h || !overlap(p, b)) continue;
      const rise = top(b) - p.y;
      const vault = p.jumpHeld && p.vy > 0 && p.vy < 1.8 && top(b) <= p.vaultLimit;
      if ((p.ground || vault) && rise <= motion.step && !blocked(p, boxes, top(b), h)) {
        if (vault) p.vy = 0;
        p.y = top(b);
        p.stair = Math.max(-0.35, p.stair - rise);
        continue;
      }
      const dx = p.x - clamp(p.x, b.x - b.w / 2, b.x + b.w / 2);
      const dz = p.z - clamp(p.z, b.z - b.d / 2, b.z + b.d / 2);
      const length = Math.hypot(dx, dz);
      if (!length) continue; // only possible with an invalid initial spawn
      const nx = dx / length,
        nz = dz / length;
      p.x += nx * (r - length);
      p.z += nz * (r - length);
      const into = Math.min(0, p.vx * nx + p.vz * nz);
      p.vx -= into * nx;
      p.vz -= into * nz;
      contact = true;
    }
    if (!contact) break;
  }
  const limit = 40 - r;
  for (const axis of ["x", "z"]) {
    if (Math.abs(p[axis]) > limit) {
      p[axis] = clamp(p[axis], -limit, limit);
      p["v" + axis] = 0;
    }
  }
  let floor = 0,
    ceiling = Infinity;
  for (const b of boxes) {
    if (!overlap(p, b)) continue;
    if (top(b) <= p.y) floor = Math.max(floor, top(b));
    if (bottom(b) >= p.y + h) ceiling = Math.min(ceiling, bottom(b) - h);
  }
  p.vy -= motion.gravity * dt;
  p.y += p.vy * dt;
  if (p.y > ceiling) {
    p.y = ceiling;
    p.vy = 0;
  }
  if (p.ground && p.y > floor && p.y - floor <= motion.step) {
    p.stair = Math.min(0.12, p.stair + p.y - floor);
    p.y = floor;
  }
  if (p.y <= floor) {
    if (!p.ground) p.land = clamp(-p.vy * 0.014, 0, 0.16);
    p.ground = true;
    p.y = floor;
    p.vy = 0;
  } else p.ground = false;
}
function step(p, k, dt, boxes) {
  for (const key of ["cool", "slide", "dash", "buffer", "grace"]) p[key] = Math.max(0, p[key] - dt);
  p.land *= Math.exp(-13 * dt);
  p.stair *= Math.exp(-18 * dt);
  if (p.ground) p.grace = 0.09;
  if (k.Space && !p.jumpHeld) p.buffer = 0.135;
  p.jumpHeld = !!k.Space;
  const forward = +!!k.KeyW - +!!k.KeyS,
    right = +!!k.KeyD - +!!k.KeyA;
  const mag = Math.hypot(forward, right) || 1;
  const sin = Math.sin(p.yaw),
    cos = Math.cos(p.yaw);
  const x = (right * cos - forward * sin) / mag,
    z = (-right * sin - forward * cos) / mag;
  const low = !!(k.KeyC || k.ControlLeft || k.ControlRight);
  const ads = clamp(+p.ads || 0, 0, 1);
  if (low && !p.lowHeld && p.ground && p.sprint && Math.hypot(p.vx, p.vz) > 6) {
    p.slide = motion.slideTime;
    p.vx *= 1.36;
    p.vz *= 1.36;
  }
  p.lowHeld = low;
  if (!low) p.slide = 0;
  p.crouch = low || blocked(p, boxes, p.y, motion.height);
  const h = p.crouch ? motion.low : motion.height;
  p.sprint = !!(forward > 0 && !p.crouch && (k.ShiftLeft || k.ShiftRight) && ads < 0.1);
  const speed = (p.sprint ? motion.run : p.crouch ? 2.6 : motion.walk) * (1 - 0.37 * ads);
  if (k.KeyQ && !p.dashHeld && !p.cool) {
    p.cool = motion.recharge;
    p.dash = motion.duration;
    p.vx = (forward || right ? x : -sin) * motion.dash;
    p.vz = (forward || right ? z : -cos) * motion.dash;
    p.slide = 0;
  }
  p.dashHeld = !!k.KeyQ;
  if (!p.dash) {
    const rate = p.slide ? 1.35 : p.ground ? (forward || right ? 16 : 23) : 2.3;
    const t = decay(rate, dt);
    p.vx += (x * speed - p.vx) * t;
    p.vz += (z * speed - p.vz) * t;
  }
  if (p.buffer && p.grace && !blocked(p, boxes, p.y, h + 0.04)) {
    p.vaultLimit = p.y + 1.4;
    p.vy = motion.jump;
    p.buffer = p.grace = p.slide = 0;
    p.ground = false;
  }
  collide(p, boxes, h, dt);
  if (p.ground && !p.slide) p.bob += Math.hypot(p.vx, p.vz) * dt * 1.93;
  p.eyeBase += ((p.crouch ? 0.96 : 1.64) - p.eyeBase) * decay(18, dt);
  // The trace, renderer and AI all read this same eye height.
  const bob =
    p.ground && !p.slide ? Math.sin(2 * p.bob) * 0.014 * Math.min(1, Math.hypot(p.vx, p.vz) / 7) : 0;
  p.eye = p.eyeBase + p.stair + (bob - p.land * 0.38) * (p.shake ?? 0) * (1 - ads);
  if (p.crouch || p.stair > 0) {
    for (const b of boxes) {
      if (bottom(b) >= p.y + h && overlap(p, b)) p.eye = Math.min(p.eye, bottom(b) - p.y - 0.07);
    }
  }
}
export function move(p, keys, dt, boxes) {
  if (p.eyeBase == null) {
    for (const name of [
      "vx",
      "vy",
      "vz",
      "cool",
      "dash",
      "slide",
      "bob",
      "land",
      "buffer",
      "grace",
      "stair",
      "yaw",
      "y",
    ])
      p[name] ??= 0;
    p.eyeBase = p.eye = 1.64;
    p.ground = p.y === 0;
  }
  const n = Math.max(1, Math.ceil(dt * 120));
  for (let i = 0; i < n; i++) step(p, keys, dt / n, boxes);
}
