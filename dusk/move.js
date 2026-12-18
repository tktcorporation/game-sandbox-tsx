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
  minDash: 0.075,
  brakeADS: 0.35,
  recharge: 5,
  slideTime: 0.68,
  slideTop: 10.4,
  slideRecovery: 0.55,
  slideBuffer: 0.13,
  slideGrace: 0.075,
  airTurn: 10,
  coastDrag: 0.22,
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
    const max = axis === "z" && boxes.south ? boxes.south - r : limit;
    if (p[axis] < -limit || p[axis] > max) {
      p[axis] = clamp(p[axis], -limit, max);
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
// Steering changes heading within the current speed budget. Turning across
// a slide jump cannot generate extra speed, even when alternating left/right.
function steer(p, x, z, speed, dt) {
  const v = Math.hypot(p.vx, p.vz);
  const align = v ? (x * p.vx + z * p.vz) / v : 0;
  if (p.glide && v > speed && align > -0.3) {
    const next = Math.max(speed, v * Math.exp(-motion.coastDrag * dt));
    const turn = ((p.vx * z - p.vz * x) * motion.airTurn * dt) / (v * v);
    const c = Math.cos(turn),
      s = Math.sin(turn);
    const vx = p.vx;
    p.vx = ((vx * c - p.vz * s) * next) / v;
    p.vz = ((vx * s + p.vz * c) * next) / v;
    return;
  }
  // Brake on deliberate reversal. On ordinary jumps allow some lateral
  // correction without treating every sideways tap as a full stop.
  const t = decay(2.3, dt);
  if (v > 1 && (x || z) && Math.abs(align) < 0.3) {
    const vx = p.vx + x * motion.airTurn * dt;
    const vz = p.vz + z * motion.airTurn * dt;
    const scale = Math.min(1, Math.max(v, speed) / Math.hypot(vx, vz));
    p.vx = vx * scale;
    p.vz = vz * scale;
  } else {
    p.vx += (x * speed - p.vx) * t;
    p.vz += (z * speed - p.vz) * t;
  }
}

export function spring(p, boxes) {
  return p.y < 0.08 && boxes.springs?.find(b => Math.max(Math.abs(p.x-b.x), Math.abs(p.z-b.z)) <= 1.55);
}

function step(p, k, dt, boxes) {
  const terrain = boxes;
  if (boxes.nearby) boxes = boxes.nearby[Math.floor((p.z + 40) / 8)];
  for (const key of ["cool", "slide", "dash", "buffer", "grace", "pendingSlide", "slideLock", "slideGrace"])
    p[key] = Math.max(0, p[key] - dt);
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
  const wantsRun = forward > 0 && (k.ShiftLeft || k.ShiftRight) && ads < 0.1;
  if (p.ground) p.glide = false;
  // A late crouch can carry an unobstructed dash into a low slide. Queue
  // the request until dash expiry so the two impulses never stack.
  if (low && !p.lowHeld && (p.sprint || wantsRun || p.dash) && !p.slideLock) {
    p.pendingSlide = motion.slideBuffer;
  }
  p.lowHeld = low;
  if (!low) p.slide = p.pendingSlide = 0;
  if (p.pendingSlide && p.ground && !p.dash) {
    const v = Math.hypot(p.vx, p.vz);
    if (v > 6 && ads < 0.1) {
      p.slide = motion.slideTime;
      p.slideLock = motion.slideRecovery;
      const boost = Math.min(1.36, motion.slideTop / v);
      p.vx *= boost;
      p.vz *= boost;
    }
    p.pendingSlide = 0;
  }
  if (p.slide) p.slideGrace = motion.slideGrace;
  p.crouch = low || blocked(p, boxes, p.y, motion.height);
  const h = p.crouch ? motion.low : motion.height;
  p.sprint = !!(wantsRun && !p.crouch);
  const speed = (p.sprint ? motion.run : p.crouch ? 2.6 : motion.walk) * (1 - 0.37 * ads);
  if (k.KeyQ && !p.dashHeld && !p.cool) {
    p.cool = p.dashCooldown ?? motion.recharge;
    p.dash = motion.duration;
    p.brakeQueued = false;
    p.vx = (forward || right ? x : -sin) * motion.dash;
    p.vz = (forward || right ? z : -cos) * motion.dash;
    p.slide = p.slideGrace = p.pendingSlide = 0;
    p.glide = false;
  }
  // Pressing aim *after* launching trades the end of a dash for an early
  // return to normal ADS handling. A dodge begun in ADS keeps its range.
  if (p.dash && p.dash < motion.duration && k.Aim && !p.aimHeld) p.brakeQueued = true;
  p.dashHeld = !!k.KeyQ;
  p.aimHeld = !!k.Aim;
  const brakeDash = p.dash && p.brakeQueued && p.dash <= motion.duration - motion.minDash;
  if (p.ground && ads >= motion.brakeADS && (p.slide || brakeDash)) {
    p.slide = p.slideGrace = p.pendingSlide = p.dash = 0;
  }
  const jump = p.buffer && p.grace && !blocked(p, boxes, p.y, h + 0.04);
  if (jump && p.slideGrace) p.glide = true;
  if (!p.dash) {
    if (p.glide || (!p.ground && !p.slide)) steer(p, x, z, speed, dt);
    else {
      const t = decay(p.slide ? 1.35 : forward || right ? 16 : 23, dt);
      p.vx += (x * speed - p.vx) * t;
      p.vz += (z * speed - p.vz) * t;
    }
  }
  if (jump) {
    p.vaultLimit = p.y + 1.4;
    p.vy = spring(p, terrain) ? 16 : motion.jump;
    p.buffer = p.grace = p.slide = p.slideGrace = 0;
    p.ground = false;
  }
  collide(p, boxes, h, dt);
  // A direct impact used to freeze lateral input until the full dash
  // elapsed. Keep glancing motion along a wall but release a stalled boost.
  if ((p.dash || p.slide) && Math.hypot(p.vx, p.vz) < 1) {
    p.dash = p.slide = p.slideGrace = p.pendingSlide = 0;
  }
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
      "slideLock",
      "pendingSlide",
      "slideGrace",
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
