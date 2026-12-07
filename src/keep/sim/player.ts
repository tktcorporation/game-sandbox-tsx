import { ceilingAt, collide, groundAt, STEP_UP } from "./geom";
import { near } from "./geom";

/*
 * The player's body, after Ringfall's (src/ringfall/sim/player.ts): walk, sprint, crouch, slide,
 * jump, and a mantle onto a ledge within reach. Pure: one step per tick.
 */

export const TICK = 1 / 60;

export const MOVE = {
  radius: 0.4,
  height: 1.75,
  heightCrouch: 1.1,
  eye: 1.6,
  eyeCrouch: 1.0,
  walk: 4.6,
  sprint: 7.6,
  crouch: 2.6,
  accel: 70,
  airAccel: 14,
  gravity: 15,
  jump: 5.4,
  slideStart: 10,
  slideFriction: 4.2,
  slideMin: 4.0,
  /** A ledge this far over the feet is climbed onto (hands, then over). */
  mantleReach: 1.9,
  mantleTime: 0.45,
};

export interface Input {
  /** Move: x right, z forward, each -1..1. */
  mx: number;
  mz: number;
  yaw: number;
  pitch: number;
  jump: boolean;
  sprint: boolean;
  crouch: boolean;
}

export interface Player {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  ground: boolean;
  crouched: boolean;
  sliding: boolean;
  /** A mantle under way: where it ends and how long is left. */
  mantle: { x: number; y: number; z: number; left: number } | null;
}

export function newPlayer(x: number, z: number, yaw: number): Player {
  return { x, y: 0, z, vx: 0, vy: 0, vz: 0, yaw, pitch: 0, ground: true, crouched: false, sliding: false, mantle: null };
}

export const eyeOf = (p: Player) => p.y + (p.crouched ? MOVE.eyeCrouch : MOVE.eye);

export function stepPlayer(p: Player, input: Input, prevJump: boolean) {
  p.yaw = input.yaw;
  p.pitch = input.pitch;

  if (p.mantle) {
    const m = p.mantle;
    const k = Math.min(1, TICK / m.left);
    p.x += (m.x - p.x) * k;
    p.y += (m.y - p.y) * k;
    p.z += (m.z - p.z) * k;
    m.left -= TICK;
    if (m.left <= 0) {
      p.x = m.x;
      p.y = m.y;
      p.z = m.z;
      p.mantle = null;
      p.ground = true;
      const f = forward(p.yaw);
      p.vx = f.x * 3;
      p.vz = f.z * 3;
      p.vy = 0;
    }
    return;
  }

  // Crouch: stand up only where the head has room.
  const wantCrouch = input.crouch;
  if (wantCrouch) p.crouched = true;
  else if (p.crouched && ceilingAt(p.x, p.z, p.y, MOVE.radius) >= p.y + MOVE.height) p.crouched = false;

  const f = forward(p.yaw);
  const rx = -f.z, rz = f.x;
  let wx = f.x * input.mz + rx * input.mx;
  let wz = f.z * input.mz + rz * input.mx;
  const wl = Math.hypot(wx, wz);
  if (wl > 1) {
    wx /= wl;
    wz /= wl;
  }
  const speed = Math.hypot(p.vx, p.vz);

  // Slide: crouching at a run keeps the speed and bleeds it slowly.
  if (p.ground && p.crouched && !p.sliding && speed > MOVE.walk && input.mz > 0) {
    p.sliding = true;
    const s = Math.max(speed, MOVE.slideStart);
    p.vx = (p.vx / speed) * s;
    p.vz = (p.vz / speed) * s;
  }
  if (p.sliding && (!p.crouched || !p.ground || speed < MOVE.slideMin)) p.sliding = !p.ground ? p.sliding : false;

  if (p.sliding && p.ground) {
    const s = Math.max(0, speed - MOVE.slideFriction * TICK);
    if (speed > 1e-6) {
      p.vx = (p.vx / speed) * s;
      p.vz = (p.vz / speed) * s;
    }
  } else {
    const top = p.crouched ? MOVE.crouch : input.sprint && input.mz > 0 ? MOVE.sprint : MOVE.walk;
    const tx = wx * top, tz = wz * top;
    const a = (p.ground ? MOVE.accel : MOVE.airAccel) * TICK;
    const dx = tx - p.vx, dz = tz - p.vz;
    const dl = Math.hypot(dx, dz);
    if (dl <= a) {
      p.vx = tx;
      p.vz = tz;
    } else if (p.ground || wl > 0.1) {
      p.vx += (dx / dl) * a;
      p.vz += (dz / dl) * a;
    }
  }

  // Jump, on the press.
  if (input.jump && !prevJump && p.ground) {
    p.vy = MOVE.jump;
    p.ground = false;
    p.sliding = false;
  }

  // Move, then stand on what is underfoot.
  const height = p.crouched ? MOVE.heightCrouch : MOVE.height;
  const bx = p.x, bz = p.z;
  p.x += p.vx * TICK;
  p.z += p.vz * TICK;
  const hit = collide(p, MOVE.radius, height);
  if (hit) {
    // Keep the velocity along what was hit.
    p.vx = (p.x - bx) / TICK;
    p.vz = (p.z - bz) / TICK;
    if (wl > 0.1 && (input.mz > 0 || input.jump)) tryMantle(p, f);
    if (p.mantle) return;
  }

  p.vy -= MOVE.gravity * TICK;
  p.y += p.vy * TICK;
  const head = ceilingAt(p.x, p.z, p.y, MOVE.radius * 0.8);
  if (p.vy > 0 && p.y + height > head) {
    p.y = head - height;
    p.vy = 0;
  }
  const g = groundAt(p.x, p.z, Math.max(p.y, p.y - p.vy * TICK), MOVE.radius, p.ground ? STEP_UP : 0.05);
  if (p.y <= g) {
    p.y = g;
    p.vy = 0;
    p.ground = true;
  } else if (p.ground && p.y - g < STEP_UP && p.vy <= 0) {
    // Walking down a step stays on the ground.
    p.y = g;
    p.vy = 0;
  } else {
    p.ground = false;
  }
}

/** Climbs onto a ledge ahead whose top is within reach and has room to stand. */
function tryMantle(p: Player, f: { x: number; z: number }) {
  const ax = p.x + f.x * (MOVE.radius + 0.35);
  const az = p.z + f.z * (MOVE.radius + 0.35);
  let top = -Infinity;
  for (const b of near(ax, az, 0.1)) {
    if (ax < b.x0 || ax > b.x1 || az < b.z0 || az > b.z1) continue;
    if (b.h <= p.y + STEP_UP || b.h > p.y + MOVE.mantleReach) continue;
    if (b.y0 > p.y + MOVE.height) continue;
    top = Math.max(top, b.h);
  }
  if (top === -Infinity) return;
  const lx = p.x + f.x * (MOVE.radius + 0.6);
  const lz = p.z + f.z * (MOVE.radius + 0.6);
  // Room to stand on top, and nothing higher there.
  if (groundAt(lx, lz, top, MOVE.radius * 0.5, 0.01) !== top) return;
  if (ceilingAt(lx, lz, top, MOVE.radius) < top + MOVE.heightCrouch) return;
  for (const b of near(lx, lz, MOVE.radius)) {
    if (lx + MOVE.radius < b.x0 || lx - MOVE.radius > b.x1 || lz + MOVE.radius < b.z0 || lz - MOVE.radius > b.z1) continue;
    if (b.h > top + STEP_UP && b.y0 < top + MOVE.heightCrouch) return;
  }
  p.mantle = { x: lx, y: top, z: lz, left: MOVE.mantleTime * Math.max(0.4, (top - p.y) / MOVE.mantleReach) };
  p.vx = p.vy = p.vz = 0;
  p.sliding = false;
}

/** The way a yaw faces on the ground: yaw 0 looks north (-z), increasing turns to the east. */
export const forward = (yaw: number) => ({ x: Math.sin(yaw), z: -Math.cos(yaw) });
