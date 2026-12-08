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
  slideMax: 15,
  /** A jump out of a slide adds this, up to `slideJumpMax` (Ringfall's slide-jump). */
  slideJumpBoost: 1.4,
  slideJumpMax: 11,
  /** Faster than the top speed and still pushing that way, the ground bleeds it off at this. */
  overspeedDecel: 9,
  /** A jump pressed this long before landing still jumps. */
  jumpBuffer: 0.15,
  /** Forward held this long without firing or aiming turns into a sprint (Ringfall's auto-sprint). */
  autoSprintAfter: 0.2,
  /** Aiming down sights: how long it takes, and how fast the body moves while aimed. */
  adsTime: 0.08,
  adsMove: 0.75,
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
  /** Firing and aiming: they hold the run back to a walk. */
  fire?: boolean;
  aim?: boolean;
}

/** What the body did this tick, for the view's feel and the sound. */
export type MoveEvent =
  | { type: "jump" }
  | { type: "slideJump"; speed: number }
  | { type: "land"; speed: number }
  | { type: "slide"; chain: boolean }
  | { type: "mantle" };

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
  sprinting: boolean;
  /** 0..1 into the aim. */
  ads: number;
  /** Seconds forward has been held without firing or aiming. */
  forwardHeld: number;
  /** A jump pressed and not yet taken: seconds it still waits for the ground. */
  jumpBuf: number;
  /** Whether jump and crouch were held last tick (their presses are edges). */
  jumpHeld: boolean;
  crouchHeld: boolean;
  /** A mantle under way: where it ends and how long is left. */
  mantle: { x: number; y: number; z: number; left: number } | null;
  moves: MoveEvent[];
}

export function newPlayer(x: number, z: number, yaw: number): Player {
  return {
    x, y: 0, z, vx: 0, vy: 0, vz: 0, yaw, pitch: 0, ground: true, crouched: false, sliding: false, sprinting: false,
    ads: 0, forwardHeld: 0, jumpBuf: 0, jumpHeld: false, crouchHeld: false, mantle: null, moves: [],
  };
}

export const eyeOf = (p: Player) => p.y + (p.crouched ? MOVE.eyeCrouch : MOVE.eye);

export function stepPlayer(p: Player, input: Input) {
  p.moves = [];
  p.yaw = input.yaw;
  p.pitch = input.pitch;
  const jumpPress = input.jump && !p.jumpHeld;
  const crouchPress = input.crouch && !p.crouchHeld;
  p.jumpHeld = input.jump;
  p.crouchHeld = input.crouch;
  p.ads += ((input.aim && !p.mantle ? 1 : 0) - p.ads) * Math.min(1, TICK / MOVE.adsTime);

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
  p.jumpBuf = jumpPress ? MOVE.jumpBuffer : Math.max(0, p.jumpBuf - TICK);

  // Running: forward held a moment without firing or aiming runs by itself; Shift runs at once.
  if (input.mz > 0.5 && !input.fire && p.ads < 0.1) p.forwardHeld += TICK;
  else p.forwardHeld = 0;
  p.sprinting = p.ground && !p.sliding && !input.crouch && input.mz > 0.5 && !input.fire && p.ads < 0.1 && (input.sprint || p.forwardHeld > MOVE.autoSprintAfter);

  // Slide: the crouch pressed at a run keeps the speed (at least `slideStart`) and bleeds it slowly.
  if (crouchPress && p.ground && !p.sliding && speed > MOVE.walk + 0.3) {
    p.sliding = true;
    const k = Math.max(speed, MOVE.slideStart) / Math.max(speed, 0.01);
    p.vx *= k;
    p.vz *= k;
    p.moves.push({ type: "slide", chain: false });
  }

  // Crouch (and slide) keep the body low; stand up only where the head has room.
  if (input.crouch || p.sliding) p.crouched = true;
  else if (p.crouched && ceilingAt(p.x, p.z, p.y, MOVE.radius) >= p.y + MOVE.height) p.crouched = false;

  if (p.sliding) {
    const sp = Math.hypot(p.vx, p.vz);
    const ns = Math.min(MOVE.slideMax, Math.max(0, sp - MOVE.slideFriction * TICK));
    if (sp > 0) {
      p.vx = (p.vx / sp) * ns + wx * 3 * TICK;
      p.vz = (p.vz / sp) * ns + wz * 3 * TICK;
    }
    if (ns < MOVE.slideMin || !input.crouch || !p.ground) p.sliding = false;
  } else {
    let top = p.crouched ? MOVE.crouch : p.sprinting ? MOVE.sprint : MOVE.walk;
    if (p.ads > 0.5) top *= MOVE.adsMove;
    if (p.ground) {
      // Faster than the top speed (out of a slide-jump) and still pushing that way: the speed
      // bleeds off over a moment, so a jump or a slide on landing keeps it.
      const along = speed > 0.01 && wl > 0.01 ? (p.vx * wx + p.vz * wz) / (speed * Math.min(1, wl)) : 0;
      const wk = Math.min(1, wl);
      if (wk > 0.01 && speed > Math.max(top, MOVE.sprint) * wk + 0.05 && along > 0.7) top = Math.max(top * wk, speed - MOVE.overspeedDecel * TICK) / wk;
      const tx = wx * top - p.vx, tz = wz * top - p.vz;
      const tl = Math.hypot(tx, tz);
      const a = MOVE.accel * TICK;
      if (tl <= a) {
        p.vx += tx;
        p.vz += tz;
      } else {
        p.vx += (tx / tl) * a;
        p.vz += (tz / tl) * a;
      }
    } else {
      // Air: steer, but never gain speed past the take-off speed (a slide-jump keeps its own).
      const cap = Math.max(speed, top);
      p.vx += wx * MOVE.airAccel * TICK;
      p.vz += wz * MOVE.airAccel * TICK;
      const ns = Math.hypot(p.vx, p.vz);
      if (ns > cap) {
        p.vx *= cap / ns;
        p.vz *= cap / ns;
      }
    }
  }

  // Jump: a press waits `jumpBuffer` for the ground. Out of a slide it carries the slide on, faster.
  if (p.jumpBuf > 0 && p.ground) {
    p.jumpBuf = 0;
    p.vy = MOVE.jump;
    p.ground = false;
    if (p.sliding) {
      const sp = Math.hypot(p.vx, p.vz);
      const ns = Math.max(sp, Math.min(MOVE.slideJumpMax, sp + MOVE.slideJumpBoost));
      if (sp > 0.01) {
        p.vx *= ns / sp;
        p.vz *= ns / sp;
      }
      p.moves.push({ type: "slideJump", speed: ns });
    }
    p.sliding = false;
    if (!input.crouch && ceilingAt(p.x, p.z, p.y, MOVE.radius) >= p.y + MOVE.height) p.crouched = false;
    p.moves.push({ type: "jump" });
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
    if (p.mantle) {
      p.moves.push({ type: "mantle" });
      return;
    }
  }

  const wasGround = p.ground;
  p.vy -= MOVE.gravity * TICK;
  p.y += p.vy * TICK;
  const head = ceilingAt(p.x, p.z, p.y, MOVE.radius * 0.8);
  if (p.vy > 0 && p.y + height > head) {
    p.y = head - height;
    p.vy = 0;
  }
  const g = groundAt(p.x, p.z, Math.max(p.y, p.y - p.vy * TICK), MOVE.radius, p.ground ? STEP_UP : 0.05);
  if (p.y <= g) {
    if (!wasGround) {
      if (p.vy < -5) p.moves.push({ type: "land", speed: -p.vy });
      // Landing with the crouch held at speed slides on, keeping the air's speed.
      if (input.crouch && Math.hypot(p.vx, p.vz) > MOVE.walk + 0.3) {
        p.sliding = true;
        p.crouched = true;
        p.moves.push({ type: "slide", chain: true });
      }
    }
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
