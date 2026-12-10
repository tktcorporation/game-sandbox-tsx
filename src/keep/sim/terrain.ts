/*
 * The open ground's relief outside the walls (docs/keep/look.md, 地面の起伏): sand dunes that
 * break the long open runs an attacker crosses into short lanes, with the dry wash left flat
 * between them. Everything else in KEEP is a box; the dunes are a height over the ground at 0,
 * read by `groundAt()` (where a body stands) and `rayHit()` (what a shot or a look meets) in
 * geom.ts, and drawn by the view from the same function, so what is seen is what stops.
 *
 * A dune is a rotated oval of a cosine bell, its lee side (+v) steeper than its windward side
 * (-v). Its slopes stay under `MAX_SLOPE`, so a body walks over any of it and nobody climbs onto
 * a box from it: no dune comes within `CLEAR` metres of a box standing on the ground, or within
 * `ENTRY_CLEAR` of a way in (scripts/keep-check.ts keeps all three).
 */

export interface Dune {
  x: number;
  z: number;
  /** Half its length along its own axis. */
  rx: number;
  /** Half its width: windward (-v), lee (+v). */
  rz: readonly [number, number];
  /** Its crest's height. */
  h: number;
  /** Its axis's turn from +x toward +z, in radians. */
  a: number;
}

/** The steepest a dune's side may be (rise over run): about 24 degrees. */
export const MAX_SLOPE = 0.45;
/** How far a dune keeps from a box on the ground, and from a way in. */
export const CLEAR = 1.2;
export const ENTRY_CLEAR = 10;

const deg = Math.PI / 180;

export const DUNES: readonly Dune[] = [
  // South: ridges either side of the wash that runs up from the south way in to the gate, the
  // south-west corner's, and low ones in front of the wall.
  { x: -26, z: 90, rx: 15, rz: [9.5, 9.2], h: 2.6, a: 0 },
  { x: 32, z: 86, rx: 16, rz: [11, 10.5], h: 3.0, a: 6 * deg },
  { x: 80, z: 80, rx: 12, rz: [8, 7.8], h: 2.2, a: -10 * deg },
  { x: -100, z: 82, rx: 12, rz: [8, 7.8], h: 2.2, a: 8 * deg },
  { x: 45, z: 53, rx: 9, rz: [6, 5.6], h: 1.6, a: -6 * deg },
  { x: -52, z: 48, rx: 10, rz: [5, 5], h: 1.4, a: 0 },
  // West: one ridge either side of the way in.
  { x: -100, z: -42, rx: 13, rz: [8, 7.8], h: 2.2, a: 90 * deg },
  { x: -106, z: 42, rx: 12, rz: [6.5, 6.5], h: 1.8, a: 90 * deg },
  // East: a hummock in the open ground between the rock tables.
  { x: 88, z: -18, rx: 6, rz: [4.5, 4.5], h: 1.2, a: 0 },
];

/**
 * The dry wash: a flat bed of gravel from the south way in up to the gate, between the south
 * ridges, as a line of points and a half width. Only the view paints it; no dune rises on it.
 */
export const WASH = { points: [[1, 100], [3, 84], [-1, 66], [-4, 52], [-4, 42]] as const, half: 4 };

/** How far (x, z) is from the wash's middle line. */
export function washDistance(x: number, z: number): number {
  let best = 1e9;
  const p = WASH.points;
  for (let i = 0; i + 1 < p.length; i++) {
    const [ax, az] = p[i], [bx, bz] = p[i + 1];
    const ex = bx - ax, ez = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez)));
    best = Math.min(best, Math.hypot(x - ax - ex * t, z - az - ez * t));
  }
  return best;
}

for (const d of DUNES) {
  const r = Math.min(d.rx, ...d.rz);
  if ((d.h * Math.PI) / (2 * r) > MAX_SLOPE + 1e-9) throw new Error(`dune at (${d.x}, ${d.z}) is steeper than ${MAX_SLOPE}`);
}

/** Each dune's reach as a square, to skip it at once. */
const REACH = DUNES.map((d) => {
  const r = Math.max(d.rx, ...d.rz);
  return { x0: d.x - r, x1: d.x + r, z0: d.z - r, z1: d.z + r };
});

/** The ground's height at (x, z): 0 but on a dune. */
export function duneAt(x: number, z: number): number {
  let h = 0;
  for (let i = 0; i < DUNES.length; i++) {
    const b = REACH[i];
    if (x <= b.x0 || x >= b.x1 || z <= b.z0 || z >= b.z1) continue;
    const d = DUNES[i];
    const c = Math.cos(d.a), s = Math.sin(d.a);
    const dx = x - d.x, dz = z - d.z;
    const u = dx * c + dz * s, v = -dx * s + dz * c;
    const q = Math.hypot(u / d.rx, v / (v < 0 ? d.rz[0] : d.rz[1]));
    if (q < 1) h = Math.max(h, d.h * 0.5 * (1 + Math.cos(Math.PI * q)));
  }
  return h;
}

/** The highest the ground stands anywhere over a rectangle (sampled every half metre). */
export function duneOver(x0: number, z0: number, x1: number, z1: number): number {
  if (!REACH.some((b) => x1 > b.x0 && x0 < b.x1 && z1 > b.z0 && z0 < b.z1)) return 0;
  let h = 0;
  const nx = Math.max(1, Math.ceil((x1 - x0) / 0.5)), nz = Math.max(1, Math.ceil((z1 - z0) / 0.5));
  for (let i = 0; i <= nx; i++) for (let k = 0; k <= nz; k++) h = Math.max(h, duneAt(x0 + ((x1 - x0) * i) / nx, z0 + ((z1 - z0) * k) / nz));
  return h;
}

/**
 * Where a ray from a to a + d first goes under a dune, as a share of the way (0..1), or 1. It
 * walks the stretch over each dune's square in steps of 0.4 m and closes in on the crossing.
 */
export function duneHit(ax: number, ay: number, az: number, dx: number, dy: number, dz: number): number {
  let best = 1;
  const len = Math.hypot(dx, dz);
  for (const b of REACH) {
    // The share of the ray over this dune's square.
    let t0 = 0, t1 = 1;
    for (const [o, dd, lo, hi] of [[ax, dx, b.x0, b.x1], [az, dz, b.z0, b.z1]] as const) {
      if (Math.abs(dd) < 1e-9) {
        if (o <= lo || o >= hi) t0 = 2;
        continue;
      }
      let ta = (lo - o) / dd, tb = (hi - o) / dd;
      if (ta > tb) [ta, tb] = [tb, ta];
      t0 = Math.max(t0, ta);
      t1 = Math.min(t1, tb);
    }
    if (t0 >= t1 || t0 >= best) continue;
    const under = (t: number) => ay + dy * t < duneAt(ax + dx * t, az + dz * t);
    const n = Math.max(1, Math.ceil(((t1 - t0) * len) / 0.4));
    let prev = t0;
    for (let k = 0; k <= n; k++) {
      const t = t0 + ((t1 - t0) * k) / n;
      if (t >= best) break;
      if (under(t)) {
        let lo = prev, hi = t;
        if (k === 0) {
          best = t;
          break;
        }
        for (let j = 0; j < 10; j++) {
          const mid = (lo + hi) / 2;
          if (under(mid)) hi = mid;
          else lo = mid;
        }
        best = Math.min(best, hi);
        break;
      }
      prev = t;
    }
  }
  return best;
}
