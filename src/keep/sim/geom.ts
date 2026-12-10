import { BOXES, WORLD, type Box } from "./map";
import { duneAt, duneHit } from "./terrain";

/*
 * Bodies against the boxes: a body is an upright cylinder (its feet at y, `r` wide, `height`
 * tall) and a box stops it where their spans in y overlap above the step-up height. A coarse grid
 * finds the boxes near a point.
 */

export const STEP_UP = 0.45;
const CELL = 8;
const cols = Math.ceil((WORLD.x1 - WORLD.x0) / CELL);
const rows = Math.ceil((WORLD.z1 - WORLD.z0) / CELL);
const grid: Box[][] = Array.from({ length: cols * rows }, () => []);
const cellX = (x: number) => Math.max(0, Math.min(cols - 1, Math.floor((x - WORLD.x0) / CELL)));
const cellZ = (z: number) => Math.max(0, Math.min(rows - 1, Math.floor((z - WORLD.z0) / CELL)));
for (const b of BOXES) {
  for (let i = cellX(b.x0); i <= cellX(b.x1); i++) for (let j = cellZ(b.z0); j <= cellZ(b.z1); j++) grid[j * cols + i].push(b);
}

/** The boxes within `r` of a point (each once). */
export function near(x: number, z: number, r: number): Box[] {
  const i0 = cellX(x - r), i1 = cellX(x + r), j0 = cellZ(z - r), j1 = cellZ(z + r);
  if (i0 === i1 && j0 === j1) return grid[j0 * cols + i0];
  const seen = new Set<Box>();
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (const b of grid[j * cols + i]) seen.add(b);
  return [...seen];
}

export interface Body {
  x: number;
  y: number;
  z: number;
}

/** Pushes a body out of every box it overlaps above its step; true if one touched it. */
export function collide(p: Body, r: number, height: number): boolean {
  let touched = false;
  for (const b of near(p.x, p.z, r)) {
    if (b.h <= p.y + STEP_UP || b.y0 >= p.y + height) continue;
    const cx = Math.max(b.x0, Math.min(p.x, b.x1));
    const cz = Math.max(b.z0, Math.min(p.z, b.z1));
    const dx = p.x - cx;
    const dz = p.z - cz;
    const d2 = dx * dx + dz * dz;
    if (d2 >= r * r) continue;
    touched = true;
    if (d2 > 1e-8) {
      const d = Math.sqrt(d2);
      p.x = cx + (dx / d) * r;
      p.z = cz + (dz / d) * r;
    } else {
      const o = [p.x - b.x0 + r, b.x1 - p.x + r, p.z - b.z0 + r, b.z1 - p.z + r];
      const m = Math.min(...o);
      if (m === o[0]) p.x = b.x0 - r;
      else if (m === o[1]) p.x = b.x1 + r;
      else if (m === o[2]) p.z = b.z0 - r;
      else p.z = b.z1 + r;
    }
  }
  p.x = Math.max(WORLD.x0 + r, Math.min(WORLD.x1 - r, p.x));
  p.z = Math.max(WORLD.z0 + r, Math.min(WORLD.z1 - r, p.z));
  return touched;
}

/** The highest floor under a body of radius r whose top is at most `reach` over its feet (the ground is 0 but on a dune, sim/terrain.ts). */
export function groundAt(x: number, z: number, y: number, r: number, reach = STEP_UP): number {
  let g = duneAt(x, z);
  for (const b of near(x, z, r)) {
    if (b.h > y + reach || b.h <= g) continue;
    if (x + r * 0.7 < b.x0 || x - r * 0.7 > b.x1 || z + r * 0.7 < b.z0 || z - r * 0.7 > b.z1) continue;
    g = b.h;
  }
  return g;
}

/** The lowest box bottom above a body's feet over its head, or Infinity. */
export function ceilingAt(x: number, z: number, y: number, r: number): number {
  let c = Infinity;
  for (const b of near(x, z, r)) {
    if (b.y0 <= y + STEP_UP || b.y0 >= c) continue;
    if (x + r < b.x0 || x - r > b.x1 || z + r < b.z0 || z - r > b.z1) continue;
    c = b.y0;
  }
  return c;
}

/**
 * Where a ray from a to b first enters a box, as a share of the way (0..1), or 1 when nothing is
 * in the way. `skip` leaves boxes out (the target's own).
 */
export function rayHit(ax: number, ay: number, az: number, bx: number, by: number, bz: number, skip?: (b: Box) => boolean): number {
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  // The dunes first: a box behind a crest is never met.
  let best = duneHit(ax, ay, az, dx, dy, dz);
  // Walk the grid cells the ray's footprint crosses.
  const len = Math.hypot(dx, dz);
  const steps = Math.max(1, Math.ceil(len / (CELL / 2)));
  const seen = new Set<Box>();
  for (let k = 0; k <= steps; k++) {
    const t = k / steps;
    for (const b of near(ax + dx * t, az + dz * t, CELL / 2)) {
      if (seen.has(b)) continue;
      seen.add(b);
      if (skip?.(b)) continue;
      const h = slabHit(ax, ay, az, dx, dy, dz, b);
      if (h < best) best = h;
    }
    if (best < t) break;
  }
  return best;
}

function slabHit(ax: number, ay: number, az: number, dx: number, dy: number, dz: number, b: Box): number {
  let t0 = 0, t1 = 1;
  const axes: [number, number, number, number][] = [
    [ax, dx, b.x0, b.x1],
    [ay, dy, b.y0, b.h],
    [az, dz, b.z0, b.z1],
  ];
  for (const [o, d, lo, hi] of axes) {
    if (Math.abs(d) < 1e-9) {
      if (o <= lo || o >= hi) return 1;
      continue;
    }
    let ta = (lo - o) / d, tb = (hi - o) / d;
    if (ta > tb) [ta, tb] = [tb, ta];
    if (ta > t0) t0 = ta;
    if (tb < t1) t1 = tb;
    if (t0 >= t1) return 1;
  }
  return t0;
}

/** True when nothing stands between two points. */
export const clear = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, skip?: (b: Box) => boolean) => rayHit(ax, ay, az, bx, by, bz, skip) >= 1;
