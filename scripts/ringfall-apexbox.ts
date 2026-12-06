/**
 * Two areas built as a greybox in the way Apex Legends builds its ground, beside two of ours under
 * the same cameras (docs/ringfall/apexbox.md).
 *
 * What it takes from Apex is the way of building, read off aerial shots and play, never a map or
 * its material: the ground is flat floors at a few levels and rock masses with flat, tiered tops
 * standing out of them on near-vertical cliffs 25 to 80 m high, covering a large share of the
 * land; the ways between places are canyons cut through that rock; a POI is a dense compound on a
 * flat pad with one silhouette of its own; ramps, ledges and bridges lead onto the rock.
 *
 * Area A is a works on the valley floor, area B a town in a raised basin among the rock, joined by
 * a canyon road and by a high way over the mesas across a chasm. Our two are the launch site's
 * control centre and assembly building with the spine between them, cut out of the game as it is.
 *
 *   npx tsx scripts/ringfall-apexbox.ts             draw both and print their numbers
 *   MEASURE_ONLY=1 npx tsx scripts/ringfall-apexbox.ts   the numbers alone
 *
 * Writes docs/ringfall/img/apexbox/pair-*.jpg (ours over the other) and apex-air.jpg. It changes nothing in the game.
 */
import { mkdirSync } from "node:fs";
import sharp from "sharp";

const OUT = "docs/ringfall/img/apexbox";
const X0 = -480,
  Z0 = -360,
  W = 960,
  D = 720,
  C = 1.5;
const NX = W / C + 1,
  NZ = D / C + 1;

/** A box: x0, z0, x1, z1, y0, y1, and what it is (0 built, 1 tree, 2 rock, 3 the landmark, 4 crate or container, 5 steel). */
type B = [number, number, number, number, number, number, number];
/** What the ground is painted: 0 bare, 1 road, 2 water, 3 grass, 4 concrete, 5 rock. */
interface Place {
  id: string;
  title: string;
  ours: boolean;
  h: Float32Array;
  paint: Uint8Array;
  boxes: B[];
  /** Where the eye-level views stand and look: in the place, on the way between, on high ground. */
  spots: Record<"yard" | "way" | "high", { from: P2; to: P2 }>;
}

// ---- noise and shapes --------------------------------------------------------------------------

const hash = (i: number, j: number, s: number) => {
  let h = (i * 374761393 + j * 668265263 + s * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const smooth = (t: number) => t * t * (3 - 2 * t);
function noise(x: number, z: number, s: number) {
  const i = Math.floor(x),
    j = Math.floor(z);
  const tx = smooth(x - i),
    tz = smooth(z - j);
  const a = hash(i, j, s),
    b = hash(i + 1, j, s),
    c = hash(i, j + 1, s),
    d = hash(i + 1, j + 1, s);
  return (a + (b - a) * tx + (c - a) * tz + (a - b - c + d) * tx * tz) * 2 - 1;
}
const fbm = (x: number, z: number, scale: number, s: number) =>
  noise(x / scale, z / scale, s) * 0.55 +
  noise((x / scale) * 2.1, (z / scale) * 2.1, s + 1) * 0.27 +
  noise((x / scale) * 4.4, (z / scale) * 4.4, s + 2) * 0.13 +
  noise((x / scale) * 9.1, (z / scale) * 9.1, s + 3) * 0.05;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const sstep = (a: number, b: number, v: number) => smooth(clamp((v - a) / (b - a), 0, 1));
type P2 = [number, number];
function segT(px: number, pz: number, a: P2, b: P2) {
  const dx = b[0] - a[0],
    dz = b[1] - a[1];
  const t = clamp(((px - a[0]) * dx + (pz - a[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1);
  return { t, d: Math.hypot(px - a[0] - dx * t, pz - a[1] - dz * t) };
}
/** Distance to a polyline, and how far along it (0..1 of its length) the nearest point is. */
function along(x: number, z: number, pts: P2[]) {
  let best = { d: Infinity, s: 0 };
  let run = 0,
    total = 0;
  for (let k = 1; k < pts.length; k++) total += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
  for (let k = 1; k < pts.length; k++) {
    const len = Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
    const { t, d } = segT(x, z, pts[k - 1], pts[k]);
    if (d < best.d) best = { d, s: (run + t * len) / total };
    run += len;
  }
  return best;
}

/**
 * A rock mass: an outline with a jagged edge, rotated and stretched, and tiers stepping up inside
 * it. Returns how far inside the outline a point is (metres, negative outside).
 */
interface Mass {
  x: number;
  z: number;
  rx: number;
  rz: number;
  rot: number;
  seed: number;
  /** Heights above the floor, each tier this many metres in from the one below. */
  tiers: [number, number][];
  /** How jagged the edge is, as a share of the radius. */
  jag?: number;
}
function inside(m: Mass, x: number, z: number) {
  const c = Math.cos(m.rot),
    s = Math.sin(m.rot);
  const dx = x - m.x,
    dz = z - m.z;
  const u = (dx * c + dz * s) / m.rx,
    v = (-dx * s + dz * c) / m.rz;
  const r = Math.hypot(u, v);
  const th = Math.atan2(v, u);
  const R = Math.min(m.rx, m.rz);
  // Lobes and bays at a few scales, then a fine jag so the cliff's line breaks every few metres.
  const jag = m.jag ?? 0.16;
  const edge =
    1 +
    0.14 * Math.sin(2 * th + m.seed) +
    0.1 * Math.sin(3 * th + m.seed * 1.7) +
    jag * fbm(Math.cos(th) * R * 0.9 + m.seed * 31, Math.sin(th) * R * 0.9, 38, m.seed) +
    0.05 * fbm(x, z, 9, m.seed + 7);
  return (edge - r) * R;
}

// ---- the greybox -------------------------------------------------------------------------------

/** Area A, the works on the valley floor, and area B, the town in the basin. */
const A = { x: -205, z: 190 },
  B_ = { x: 225, z: -105 };
const FLOOR = 0,
  BASIN = 14;
/** The road: from the west edge past the works, up the canyon into the town and out to the north-east. */
const ROAD: P2[] = [
  [-480, 255],
  [-330, 240],
  [-205, 268],
  [-80, 190],
  [-10, 120],
  [40, 40],
  [110, -25],
  [175, -70],
  [225, -105],
  [300, -170],
  [380, -230],
  [480, -260],
];
/** A dry creek across the valley floor. */
const CREEK: P2[] = [
  [-480, 110],
  [-360, 80],
  [-260, 110],
  [-120, 140],
  [-60, 230],
  [40, 300],
  [180, 300],
  [320, 330],
  [480, 310],
];
/** The chasm through the middle mesa, crossed by a bridge. */
const CHASM: P2[] = [
  [-150, -250],
  [-90, -175],
  [-40, -120],
  [10, -60],
];
/** Ramps onto the rock: points with the height of the ramp there. */
const RAMPS: { pts: [number, number, number][]; w: number }[] = [
  // From the canyon road up the middle mesa's east face to its top.
  { pts: [[55, 15, 4], [20, -20, 16], [-20, -50, 30], [-55, -70, 40]], w: 5 },
  // From the works up the west massif's south foot onto its first tier.
  { pts: [[-300, 150, 0], [-330, 110, 14], [-355, 70, 28], [-370, 30, 44]], w: 6 },
  // From the town up onto the east pillars' shelf.
  { pts: [[285, -60, BASIN], [320, -20, 22], [345, 20, 30]], w: 5 },
];

const MASSES: Mass[] = [
  // The west massif: the highest ground, two tiers, a long wall on the works' west.
  { x: -370, z: -60, rx: 150, rz: 200, rot: 0.25, seed: 1, tiers: [[54, 0], [72, 70]] },
  // The middle mesa, cut by the chasm, between the valley and the town.
  { x: -40, z: -150, rx: 165, rz: 115, rot: -0.45, seed: 2, tiers: [[42, 0], [54, 55]] },
  // The south-east mesa: the canyon road runs between it and the middle mesa.
  { x: 130, z: 110, rx: 105, rz: 75, rot: 0.6, seed: 3, tiers: [[38, 0]] },
  // The butte by the works, with a lookout on top.
  { x: -60, z: 300, rx: 45, rz: 38, rot: 0.2, seed: 4, tiers: [[26, 0], [34, 14]] },
  // The north wall behind the town, stepped high.
  { x: -150, z: -345, rx: 210, rz: 70, rot: 0.05, seed: 5, tiers: [[66, 0], [86, 50]] },
  { x: 200, z: -330, rx: 170, rz: 75, rot: -0.1, seed: 6, tiers: [[62, 0], [80, 55]] },
  { x: 430, z: -250, rx: 80, rz: 130, rot: 0.2, seed: 7, tiers: [[58, 0]] },
  // The east pillars: a shelf with stacked columns on it, the town's east side.
  { x: 380, z: 20, rx: 95, rz: 150, rot: 0.1, seed: 8, tiers: [[22, 0]], jag: 0.22 },
  { x: 340, z: -10, rx: 26, rz: 22, rot: 0, seed: 9, tiers: [[44, 0], [56, 9]], jag: 0.25 },
  { x: 410, z: 70, rx: 32, rz: 28, rot: 0.5, seed: 10, tiers: [[52, 0], [64, 10]], jag: 0.25 },
  { x: 395, z: -60, rx: 22, rz: 26, rot: 0.3, seed: 11, tiers: [[60, 0], [72, 8]], jag: 0.25 },
  { x: 440, z: 150, rx: 40, rz: 34, rot: 0.9, seed: 12, tiers: [[38, 0], [50, 12]], jag: 0.25 },
  { x: 330, z: 190, rx: 30, rz: 24, rot: 0.4, seed: 13, tiers: [[30, 0], [40, 9]], jag: 0.25 },
  // Rock knuckles on the valley floor, cover on the way between.
  { x: -130, z: 60, rx: 34, rz: 22, rot: 0.8, seed: 14, tiers: [[14, 0], [20, 8]], jag: 0.3 },
  { x: 250, z: 230, rx: 40, rz: 26, rot: -0.3, seed: 15, tiers: [[18, 0], [24, 10]], jag: 0.3 },
  { x: -420, z: 300, rx: 70, rz: 45, rot: 0.1, seed: 16, tiers: [[30, 0], [40, 18]] },
];

function floorAt(x: number, z: number, road = Infinity) {
  // The town's ground stands 14 m over the valley behind a sheer edge, which the road climbs in a
  // long ramp; then a little roll over all of it.
  const db = Math.hypot((x - B_.x) / 1.15, z - B_.z);
  const soft = sstep(8, 40, road);
  let f = FLOOR + BASIN * (1 - sstep(170 - 60 * (1 - soft), 176, db));
  f += 1.4 * fbm(x, z, 70, 40);
  // The pads the places stand on are flat.
  const pa = Math.max(Math.abs(x - A.x) / 115, Math.abs(z - A.z) / 85);
  if (pa < 1.15) f = FLOOR + (f - FLOOR) * sstep(1, 1.15, pa);
  const pb = Math.max(Math.abs(x - B_.x) / 120, Math.abs(z - B_.z) / 95);
  if (pb < 1.12) f = BASIN + (f - BASIN) * sstep(1, 1.12, pb);
  return f;
}

function apexGround() {
  const h = new Float32Array(NX * NZ),
    paint = new Uint8Array(NX * NZ);
  for (let j = 0; j < NZ; j++)
    for (let i = 0; i < NX; i++) {
      const x = X0 + i * C,
        z = Z0 + j * C,
        k = j * NX + i;
      const road = along(x, z, ROAD);
      const f = floorAt(x, z, road.d);
      let y = f;
      let p = 0;
      // The rock stands back from the road, so the road runs in a canyon where it crosses rock.
      for (const m of MASSES) {
        let d = inside(m, x, z);
        d = Math.min(d, road.d - 13 + 4 * fbm(x, z, 14, m.seed + 50));
        if (d <= -9) continue;
        const base = f;
        let top = -Infinity;
        for (const [ht, inset] of m.tiers) {
          // Each tier's edge breaks on its own.
          // Each tier leans to one side, so the steps are not rings, and its edge breaks on its own.
          const e = inset * (1.4 + 1.1 * fbm(x, z, 60, m.seed * 13 + inset)) + 3 * fbm(x, z, 11, m.seed * 7 + inset);
          if (d > e) top = Math.max(top, base + ht + 1.2 * fbm(x, z, 23, m.seed + 9) + 0.05 * (d - e));
        }
        if (top > -Infinity) {
          y = Math.max(y, top);
          p = 5;
        } else {
          // Scree at the cliff's foot, here and there.
          const scree = Math.max(0, fbm(x, z, 26, m.seed + 21) + 0.1);
          const ht = m.tiers[0][0];
          const s = scree * ht * 0.18 * sstep(-9, 0, d);
          if (s > 0.4) {
            y = Math.max(y, base + s);
            p = 5;
          }
        }
      }
      // The chasm: a crack down to well under the floor, only where there is rock.
      const ch = along(x, z, CHASM);
      if (y > f + 10 && ch.d < 7 + 3 * fbm(x, z, 9, 77)) y = f - 22;
      // Ramps cut into the rock or built out from it.
      for (const r of RAMPS) {
        const q = along(x, z, r.pts.map(([a, b]) => [a, b] as P2));
        if (q.d < r.w) {
          // The ramp's height at that point along it.
          let run = 0,
            total = 0;
          for (let n = 1; n < r.pts.length; n++)
            total += Math.hypot(r.pts[n][0] - r.pts[n - 1][0], r.pts[n][1] - r.pts[n - 1][1]);
          let yy = r.pts[0][2];
          for (let n = 1; n < r.pts.length; n++) {
            const len = Math.hypot(r.pts[n][0] - r.pts[n - 1][0], r.pts[n][1] - r.pts[n - 1][1]);
            const s0 = run / total,
              s1 = (run + len) / total;
            if (q.s >= s0 && q.s <= s1) yy = r.pts[n - 1][2] + ((q.s - s0) / (s1 - s0)) * (r.pts[n][2] - r.pts[n - 1][2]);
            run += len;
          }
          y = yy;
          p = 4;
        }
      }
      // The creek: a dry bed sunk into the valley floor.
      const cr = along(x, z, CREEK);
      if (y < f + 1 && cr.d < 14) {
        y -= 3.6 * (1 - sstep(5, 14, cr.d));
        if (cr.d < 5) p = 2;
      }
      if (road.d < 6 && y < f + 1.5) {
        y = f;
        p = 1;
      }
      if (p === 0) {
        // Grass on the higher ground and in patches below.
        const g = fbm(x, z, 40, 60);
        if (y > f + 8 || g > 0.25) p = 3;
      }
      h[k] = y;
      paint[k] = p;
    }
  return { h, paint };
}

/** Builds boxes on the ground, each from the lowest ground under it. */
class Kit {
  boxes: B[] = [];
  constructor(
    readonly h: Float32Array,
    readonly paint: Uint8Array,
  ) {}
  g(x: number, z: number) {
    const i = clamp(Math.round((x - X0) / C), 0, NX - 1),
      j = clamp(Math.round((z - Z0) / C), 0, NZ - 1);
    return this.h[j * NX + i];
  }
  base(x0: number, z0: number, x1: number, z1: number) {
    return Math.min(this.g(x0, z0), this.g(x1, z0), this.g(x0, z1), this.g(x1, z1), this.g((x0 + x1) / 2, (z0 + z1) / 2));
  }
  box(cx: number, cz: number, w: number, d: number, y0: number, y1: number, what = 0) {
    this.boxes.push([cx - w / 2, cz - d / 2, cx + w / 2, cz + d / 2, y0, y1, what]);
  }
  /** A block of storeys standing on the ground. */
  block(cx: number, cz: number, w: number, d: number, storeys: number, what = 0) {
    const y0 = this.base(cx - w / 2, cz - d / 2, cx + w / 2, cz + d / 2);
    this.box(cx, cz, w, d, y0 - 1, y0 + storeys * 4, what);
    return y0 + storeys * 4;
  }
  /** Concrete under a place. */
  pad(cx: number, cz: number, w: number, d: number) {
    for (let j = 0; j < NZ; j++)
      for (let i = 0; i < NX; i++) {
        const x = X0 + i * C,
          z = Z0 + j * C;
        if (Math.abs(x - cx) < w / 2 && Math.abs(z - cz) < d / 2 && this.paint[j * NX + i] !== 1 && this.paint[j * NX + i] !== 5)
          this.paint[j * NX + i] = 4;
      }
  }
  /** A wall from a to b with gaps where gates are. */
  wall(a: P2, b: P2, gates: number[] = [], ht = 3.5) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const ux = (b[0] - a[0]) / len,
      uz = (b[1] - a[1]) / len;
    let s = 0;
    const cuts = [...gates.map((g) => [g - 6, g + 6]), [len, len]].sort((p, q) => p[0] - q[0]);
    for (const [c0, c1] of cuts) {
      if (c0 > s + 1) {
        const m0 = s,
          m1 = c0;
        const cx = a[0] + ux * (m0 + m1) / 2,
          cz = a[1] + uz * (m0 + m1) / 2;
        const w = Math.abs(ux) > 0.5 ? m1 - m0 : 0.6,
          d = Math.abs(ux) > 0.5 ? 0.6 : m1 - m0;
        const y0 = this.base(cx - w / 2, cz - d / 2, cx + w / 2, cz + d / 2);
        this.box(cx, cz, w, d, y0, y0 + ht, 0);
      }
      s = c1;
    }
  }
  /** A walkway between two roofs. */
  span(a: [number, number, number], b: [number, number, number], width = 2.4, what = 5) {
    const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) / 4));
    for (let n = 0; n < steps; n++) {
      const t0 = n / steps,
        t1 = (n + 1) / steps;
      const x0 = a[0] + (b[0] - a[0]) * t0,
        x1 = a[0] + (b[0] - a[0]) * t1;
      const z0 = a[2] + (b[2] - a[2]) * t0,
        z1 = a[2] + (b[2] - a[2]) * t1;
      const y = a[1] + (b[1] - a[1]) * (t0 + t1) / 2;
      this.boxes.push([Math.min(x0, x1) - width / 2, Math.min(z0, z1) - width / 2, Math.max(x0, x1) + width / 2, Math.max(z0, z1) + width / 2, y - 0.5, y, what]);
    }
  }
  /** A round tank as stacked boxes. */
  tank(cx: number, cz: number, r: number, ht: number, what = 0) {
    const y0 = this.base(cx - r, cz - r, cx + r, cz + r);
    for (let n = 0; n < 5; n++) {
      const a = (n / 5) * (Math.PI / 2);
      const w = 2 * r * Math.cos(a),
        d = 2 * r * Math.sin(a) + 0.01;
      this.box(cx, cz, Math.max(w, d), Math.min(w, d) || 2 * r * 0.38, y0, y0 + ht, what);
      this.box(cx, cz, Math.min(w, d) || 2 * r * 0.38, Math.max(w, d), y0, y0 + ht, what);
    }
  }
  /** An open steel tower with a platform on top. */
  tower(cx: number, cz: number, w: number, ht: number, what = 5) {
    const y0 = this.base(cx - w / 2, cz - w / 2, cx + w / 2, cz + w / 2);
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) this.box(cx + (sx * w) / 2, cz + (sz * w) / 2, 0.8, 0.8, y0, y0 + ht, what);
    for (let y = y0 + 8; y < y0 + ht; y += 8) this.box(cx, cz, w + 0.8, w + 0.8, y - 0.3, y, what);
    this.box(cx, cz, w + 3, w + 3, y0 + ht, y0 + ht + 0.6, what);
    this.box(cx, cz, w * 0.6, w * 0.6, y0 + ht + 0.6, y0 + ht + 3.4, 0);
    return y0 + ht + 0.6;
  }
}

function apexBuild(h: Float32Array, paint: Uint8Array) {
  const k = new Kit(h, paint);
  // ---- Area A: the works on the valley floor. A walled yard, three big halls joined at their
  // roofs, an office block, tanks, a stack and its landmark: the ring-lift gantry, two legs 46 m high
  // with a girder across them over the yard's middle.
  k.pad(A.x, A.z, 230, 170);
  const ax = A.x,
    az = A.z;
  k.wall([ax - 110, az - 80], [ax + 110, az - 80], [60, 160]);
  k.wall([ax - 110, az + 80], [ax + 110, az + 80], [110]);
  k.wall([ax - 110, az - 80], [ax - 110, az + 80], [80]);
  k.wall([ax + 110, az - 80], [ax + 110, az + 80], [40, 120]);
  const r1 = k.block(ax - 60, az - 40, 56, 26, 4); // hall 1
  const r2 = k.block(ax - 60, az + 10, 56, 22, 3); // hall 2
  const r3 = k.block(ax + 55, az - 45, 30, 40, 5); // the tall hall
  k.block(ax + 70, az + 35, 22, 16, 6); // office block
  k.block(ax + 70, az + 35, 12, 8, 7); // its stair core over the roof
  k.span([ax - 60, r1, az - 27], [ax - 60, r2, az - 1], 3);
  k.span([ax - 32, r1, az - 40], [ax + 40, r3, az - 45], 2.4);
  k.span([ax + 55, r3, az - 25], [ax + 70, az + 24 > 0 ? k.base(ax + 59, az + 27, ax + 81, az + 43) + 24 : 24, az + 27], 2.4);
  // The gantry: the landmark seen from the whole valley.
  const gy = k.base(ax - 20, az + 45, ax + 20, az + 55);
  for (const sx of [-34, 34]) {
    k.box(ax + sx, az + 50, 6, 6, gy, gy + 46, 3);
    k.box(ax + sx, az + 50, 10, 10, gy, gy + 3, 3);
  }
  k.box(ax, az + 50, 80, 7, gy + 40, gy + 46, 3);
  k.box(ax, az + 50, 20, 9, gy + 30, gy + 40, 3); // the hoist hanging from it
  k.box(ax, az + 50, 3, 3, gy + 14, gy + 30, 5);
  // A piece of the ring on the ground under the gantry, waiting to be lifted.
  for (let n = -4; n <= 4; n++) k.box(ax + n * 6, az + 50, 6.2, 10, gy, gy + 6 + Math.abs(n) * 0.8, 0);
  k.tank(ax - 15, az - 55, 7, 14);
  k.tank(ax + 5, az - 55, 7, 14);
  k.tank(ax - 15, az - 35, 5, 10);
  // The stack and the pipes from it to hall 1.
  k.box(ax - 95, az - 60, 7, 7, k.base(ax - 99, az - 64, ax - 91, az - 56), 52, 0);
  k.span([ax - 95, 18, az - 60], [ax - 88, 18, az - 40], 1.6);
  // Containers in rows by the east gate, crates round the yard.
  for (let n = 0; n < 6; n++) {
    k.block(ax + 25 + (n % 3) * 4, az + 10 + Math.floor(n / 3) * 14, 3, 12, n % 2 ? 2 : 1, 4);
  }
  for (const [cx, cz] of [[-90, 30], [-80, 60], [-20, -10], [20, 20], [30, -70], [-100, -20], [90, 70], [5, 70]] as const)
    k.block(ax + cx, az + cz, 4, 3, 1, 4);
  // ---- Area B: the town in the basin. Dense blocks of two to five storeys with narrow lanes,
  // some on the shelf and ledges against the rock, round a square with its landmark: a span of the
  // fallen ring standing over it as an arch.
  k.pad(B_.x, B_.z, 240, 190);
  const bx = B_.x,
    bz = B_.z;
  let seed = 3;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  // Lots cut out of the town's ground one split at a time, a lane of 4 to 7 m left at each cut, so
  // the blocks and lanes are uneven as a grown town's are; the square and the main street are kept.
  const lots: [number, number, number, number][] = [];
  const cut = (x0: number, z0: number, x1: number, z1: number, depth: number) => {
    const w = x1 - x0,
      d = z1 - z0;
    if ((w < 30 && d < 30) || depth > 7) return void lots.push([x0, z0, x1, z1]);
    const lane = 4 + rnd() * 3;
    if (w >= d) {
      const m = x0 + w * (0.35 + rnd() * 0.3);
      cut(x0, z0, m - lane / 2, z1, depth + 1);
      cut(m + lane / 2, z0, x1, z1, depth + 1);
    } else {
      const m = z0 + d * (0.35 + rnd() * 0.3);
      cut(x0, z0, x1, m - lane / 2, depth + 1);
      cut(x0, m + lane / 2, x1, z1, depth + 1);
    }
  };
  cut(bx - 115, bz - 90, bx + 115, bz + 90, 0);
  const roofs: [number, number, number][] = [];
  for (const [x0, z0, x1, z1] of lots) {
    const cx = (x0 + x1) / 2,
      cz = (z0 + z1) / 2;
    if (Math.hypot(cx - bx, cz - bz) < 40) continue; // the square
    if (along(cx, cz, ROAD).d < 9) continue; // the main street
    if (rnd() < 0.08) continue; // an empty lot
    // A lot holds one to three buildings side by side, each its own height.
    const n = x1 - x0 > 22 || z1 - z0 > 22 ? 1 + Math.floor(rnd() * 3) : 1;
    const near = 1 - clamp(Math.hypot(cx - bx, cz - bz) / 120, 0, 1);
    for (let q = 0; q < n; q++) {
      const alongX = x1 - x0 >= z1 - z0;
      const a0 = q / n,
        a1 = (q + 1) / n;
      const qx0 = alongX ? x0 + (x1 - x0) * a0 : x0,
        qx1 = alongX ? x0 + (x1 - x0) * a1 : x1;
      const qz0 = alongX ? z0 : z0 + (z1 - z0) * a0,
        qz1 = alongX ? z1 : z0 + (z1 - z0) * a1;
      const st = 2 + Math.floor(rnd() * (2 + near * 4)) + (rnd() < 0.06 ? 4 : 0);
      const top = k.block((qx0 + qx1) / 2, (qz0 + qz1) / 2, qx1 - qx0 - 0.6, qz1 - qz0 - 0.6, st);
      roofs.push([(qx0 + qx1) / 2, top, (qz0 + qz1) / 2]);
      const rw = (qx1 - qx0) * (0.3 + rnd() * 0.3),
        rd = (qz1 - qz0) * (0.3 + rnd() * 0.3);
      if (rnd() < 0.4) k.box((qx0 + qx1) / 2 + (rnd() - 0.5) * 4, (qz0 + qz1) / 2 + (rnd() - 0.5) * 4, rw, rd, top, top + 3.5, 0);
    }
  }
  // Walkways between roofs of about the same height across a lane.
  for (let a = 0; a < roofs.length; a++)
    for (let b = a + 1; b < roofs.length; b++) {
      const [ax_, ay, az_] = roofs[a],
        [bx_, by_, bz_] = roofs[b];
      const dd = Math.hypot(ax_ - bx_, az_ - bz_);
      if (dd > 14 && dd < 24 && Math.abs(ay - by_) < 0.1 && rnd() < 0.22) k.span([ax_, ay, az_], [bx_, by_, bz_], 2);
    }
  // The arch over the square.
  const sy = k.base(bx - 40, bz - 6, bx + 40, bz + 6);
  for (let n = -12; n <= 12; n++) {
    const a = (n / 12) * (Math.PI * 0.42);
    const x = bx + Math.sin(a) * 46,
      y = sy + Math.cos(a) * 44 - 6;
    k.box(x, bz + 4, 8, 12, y - 5, y + 2, 3);
  }
  k.box(bx - 40, bz + 4, 10, 14, sy - 1, sy + 6, 3);
  k.box(bx + 40, bz + 4, 10, 14, sy - 1, sy + 6, 3);
  // Houses on the east shelf, stairs up to them.
  for (const [cx, cz, st] of [[330, -40, 2], [350, -80, 3], [345, 40, 2], [325, 80, 2]] as const) k.block(cx, cz, 12, 10, st);
  // ---- Between them: a lookout on the butte, a relay on the middle mesa, the chasm's bridge,
  // cabins on the west massif's tier, boulders at cliff feet and trees on the tops.
  k.tower(-60, 300, 6, 18);
  k.block(-30, -150, 14, 10, 2);
  k.tower(-10, -175, 5, 30);
  k.span([-95, Math.max(k.g(-102, -150), k.g(-58, -172)), -140], [-55, Math.max(k.g(-102, -150), k.g(-58, -172)), -172], 4, 5);
  k.block(-340, -20, 12, 10, 2);
  k.block(-380, 40, 10, 8, 1);
  let s2 = 11;
  const r2n = () => (s2 = (s2 * 16807) % 2147483647) / 2147483647;
  for (let n = 0; n < 700; n++) {
    const x = X0 + r2n() * W,
      z = Z0 + r2n() * D;
    const i = Math.round((x - X0) / C),
      j = Math.round((z - Z0) / C);
    const p = paint[j * NX + i];
    const y = h[j * NX + i];
    if (p === 4 || p === 1) continue;
    if (p === 3 && r2n() < 0.7) {
      const r = 2 + r2n() * 2.5;
      k.box(x, z, r, r, y, y + 4 + r2n() * 5, 1);
    } else if (p === 5 && r2n() < 0.3) {
      const r = 2 + r2n() * 4;
      k.box(x, z, r, r * (0.7 + r2n() * 0.6), y - 1, y + r * 0.7, 2);
    }
  }
  return k.boxes;
}

function apexPlace(): Place {
  const { h, paint } = apexGround();
  const boxes = apexBuild(h, paint);
  return {
    id: "apex",
    title: "Apex の作り方で：谷の工場と岩の間の町",
    ours: false,
    h,
    paint,
    boxes,
    spots: { yard: { from: [-130, 250], to: [-330, 60] }, way: { from: [-20, 140], to: [175, -70] }, high: { from: [70, -120], to: [225, -105] } },
  };
}

/** The launch site's control centre and assembly building with the spine between, as the game has them. */
async function ourPlace(): Promise<Place> {
  const { terrainHeight, offshore, groundOf } = (await import("../src/ringfall/sim/terrain")) as unknown as {
    terrainHeight: (x: number, z: number) => number;
    offshore: (x: number, z: number) => number;
    groundOf: (x: number, z: number) => string;
  };
  const { BOXES } = await import("../src/ringfall/sim/map");
  const cx = -860,
    cz = 0;
  const h = new Float32Array(NX * NZ),
    paint = new Uint8Array(NX * NZ);
  for (let j = 0; j < NZ; j++)
    for (let i = 0; i < NX; i++) {
      const x = cx + X0 + i * C,
        z = cz + Z0 + j * C;
      const k = j * NX + i;
      h[k] = offshore(x, z) > 0 ? -30 : terrainHeight(x, z);
      const g = groundOf(x, z);
      paint[k] = offshore(x, z) > 0 ? 2 : g === "concrete" || g === "paved" || g === "asphalt" ? 4 : g === "scrub" ? 3 : 0;
    }
  const boxes = BOXES.filter((b) => b.kind !== "fence" && b.x1 > cx + X0 && b.x0 < cx + X0 + W && b.z1 > cz + Z0 && b.z0 < cz + Z0 + D).map(
    (b) => [b.x0 - cx, b.z0 - cz, b.x1 - cx, b.z1 - cz, b.y0, b.h, b.kind === "rock" ? 2 : b.kind === "container" || b.kind === "crate" || b.kind === "prop" ? 4 : b.kind === "steel" ? 5 : 0] as B,
  );
  // The control centre's yard looking at the spine, between the spine and the assembly building, and
  // the spine's crest looking down at the control centre (this frame is the world's less x -860).
  return {
    id: "ours",
    title: "うち：発射場（管制センター・背骨・組立棟）",
    ours: true,
    h,
    paint,
    boxes,
    spots: { yard: { from: [90, -195], to: [-40, 120] }, way: { from: [10, 110], to: [90, -200] }, high: { from: [80, 20], to: [90, -230] } },
  };
}

// ---- numbers -----------------------------------------------------------------------------------

/** What the ground is made of, in the terms the doc compares. */
function measure(p: Place) {
  const { h } = p;
  let rock = 0,
    cliff = 0,
    land = 0;
  const lv: number[] = [];
  for (let j = 1; j < NZ - 1; j++)
    for (let i = 1; i < NX - 1; i++) {
      const k = j * NX + i;
      if (p.paint[k] === 2 && h[k] < -20) continue;
      land++;
      const sl = Math.hypot(h[k + 1] - h[k - 1], h[k + NX] - h[k - NX]) / (2 * C);
      if (sl > 2) cliff++;
      lv.push(h[k]);
    }
  lv.sort((a, b) => a - b);
  const floor = lv[Math.floor(lv.length * 0.2)];
  for (const y of lv) if (y > floor + 12) rock++;
  // Relief in 120 m windows, median.
  const rel: number[] = [];
  for (let z = Z0 + 60; z <= Z0 + D - 60; z += 60)
    for (let x = X0 + 60; x <= X0 + W - 60; x += 60) {
      let lo = Infinity,
        hi = -Infinity;
      for (let dz = -60; dz <= 60; dz += 6)
        for (let dx = -60; dx <= 60; dx += 6) {
          const i = Math.round((x + dx - X0) / C),
            j = Math.round((z + dz - Z0) / C);
          const y = h[j * NX + i];
          lo = Math.min(lo, y);
          hi = Math.max(hi, y);
        }
      rel.push(hi - lo);
    }
  rel.sort((a, b) => a - b);
  // Cliffs: faces 15 m and more high, as the share of 30 m squares that hold one.
  let walls = 0,
    sq = 0;
  for (let z = Z0; z + 30 <= Z0 + D; z += 30)
    for (let x = X0; x + 30 <= X0 + W; x += 30) {
      sq++;
      let lo = Infinity,
        hi = -Infinity;
      for (let dz = 0; dz <= 30; dz += 3)
        for (let dx = 0; dx <= 30; dx += 3) {
          const y = h[Math.round((z + dz - Z0) / C) * NX + Math.round((x + dx - X0) / C)];
          lo = Math.min(lo, y);
          hi = Math.max(hi, y);
        }
      if (hi - lo > 15) walls++;
    }
  const tall = p.boxes.filter((b) => b[6] !== 1 && b[6] !== 2 && b[5] - b[4] > 30).length;
  return {
    span: lv[Math.floor(lv.length * 0.98)] - lv[Math.floor(lv.length * 0.02)],
    rock: rock / land,
    cliff: cliff / land,
    walls: walls / sq,
    relief: rel[Math.floor(rel.length / 2)],
    tall,
  };
}

// ---- drawing -----------------------------------------------------------------------------------

const PAGE = `<!doctype html><meta charset="utf-8"><body style="margin:0"><script type="module">
import * as THREE from "/three/build/three.module.js";
const { NX, NZ, C, X0, Z0 } = await (await fetch("/data/meta.json")).json();
const h = new Float32Array(await (await fetch("/data/h.bin")).arrayBuffer());
const paint = new Uint8Array(await (await fetch("/data/paint.bin")).arrayBuffer());
const bx = new Float32Array(await (await fetch("/data/boxes.bin")).arrayBuffer());
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
const sky = new THREE.Color().setRGB(0.74, 0.8, 0.88, THREE.SRGBColorSpace);
scene.background = sky;
const lin = (r, g, b) => new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
const N = NX * NZ;
const pos = new Float32Array(N * 3), col = new Float32Array(N * 3), lv = new Float32Array(N);
const BARE = lin(196, 178, 146), ROAD = lin(70, 72, 76), WATER = lin(80, 104, 112), GRASS = lin(104, 128, 72),
  CONC = lin(178, 178, 172), ROCK = lin(150, 124, 98), ROCK2 = lin(118, 96, 78);
for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
  const k = j * NX + i;
  pos.set([X0 + i * C, h[k], Z0 + j * C], k * 3);
  const hx = h[j * NX + Math.min(NX - 1, i + 1)] - h[j * NX + Math.max(0, i - 1)];
  const hz = h[Math.min(NZ - 1, j + 1) * NX + i] - h[Math.max(0, j - 1) * NX + i];
  const slope = Math.hypot(hx, hz) / (2 * C);
  const p = paint[k];
  let c = p === 1 ? ROAD : p === 2 ? WATER : p === 3 ? GRASS : p === 4 ? CONC : p === 5 ? ROCK : BARE;
  if (slope > 1.1 && p !== 1 && p !== 4) c = ROCK2;
  else if (p === 5 && slope < 0.5) c = GRASS.clone().lerp(ROCK, 0.35);
  col.set([c.r, c.g, c.b], k * 3);
  lv[k] = slope > 1.1 ? 1 : 0;
}
const index = new Uint32Array((NX - 1) * (NZ - 1) * 6);
let n = 0;
for (let j = 0; j + 1 < NZ; j++) for (let i = 0; i + 1 < NX; i++) {
  const a = j * NX + i, b = a + 1, c = a + NX, d = c + 1;
  index.set([a, c, b, b, c, d], n); n += 6;
}
const geo = new THREE.BufferGeometry();
geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
geo.setAttribute("cliff", new THREE.BufferAttribute(lv, 1));
geo.setIndex(new THREE.BufferAttribute(index, 1));
geo.computeVertexNormals();
// Beds across the rock every few metres, a 10 m grid on the floors for scale.
const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
mat.onBeforeCompile = (sh) => {
  sh.fragmentShader = "#define ROCKFACE vec3(" + [ROCK2.r, ROCK2.g, ROCK2.b].map((v) => v.toFixed(4)).join(",") + ")\\n" + sh.fragmentShader;
  sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\\nattribute float cliff; varying float vC; varying vec3 vW; varying vec3 vN;").replace("#include <begin_vertex>", "#include <begin_vertex>\\nvC = cliff; vW = (modelMatrix * vec4(transformed, 1.0)).xyz; vN = normalize(mat3(modelMatrix) * objectNormal);");
  sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\\nvarying float vC; varying vec3 vW; varying vec3 vN;").replace("#include <color_fragment>", "#include <color_fragment>\\n{ float steep = 1.0 - smoothstep(0.45, 0.7, normalize(vN).y); diffuseColor.rgb = mix(diffuseColor.rgb, ROCKFACE, steep); float bed = sin(vW.y * 1.15 + sin(vW.x * 0.05) * 2.0 + sin(vW.z * 0.043) * 2.0); diffuseColor.rgb *= 1.0 - max(vC, steep) * (0.1 + 0.1 * smoothstep(0.4, 1.0, bed)); vec2 g = abs(fract(vW.xz / 10.0) - 0.5); float e = max(g.x, g.y); float fw = fwidth(vW.x / 10.0) + fwidth(vW.z / 10.0); diffuseColor.rgb *= 1.0 - (1.0 - max(vC, steep)) * 0.06 * smoothstep(0.5 - fw * 1.2, 0.5, e); }");
};
const land = new THREE.Mesh(geo, mat);
land.castShadow = land.receiveShadow = true;
scene.add(land);
const nb = bx.length / 7;
const cube = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
const tint = [lin(226, 226, 230), lin(84, 112, 66), lin(140, 116, 94), lin(214, 96, 52), lin(120, 132, 150), lin(150, 156, 166)];
const bmat = new THREE.MeshLambertMaterial({ color: 0xffffff });
bmat.onBeforeCompile = (sh) => {
  sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\\nvarying vec3 vW;").replace("#include <begin_vertex>", "#include <begin_vertex>\\nvW = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;");
  sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\\nvarying vec3 vW;").replace("#include <color_fragment>", "#include <color_fragment>\\n{ float s = abs(fract(vW.y / 4.0) - 0.5); float fw = fwidth(vW.y / 4.0); diffuseColor.rgb *= 1.0 - 0.13 * smoothstep(0.5 - fw * 1.5, 0.5, s); }");
};
const blocks = new THREE.InstancedMesh(cube, bmat, Math.max(1, nb));
const m4 = new THREE.Matrix4();
for (let b = 0; b < nb; b++) {
  const [x0, z0, x1, z1, y0, y1, what] = bx.subarray(b * 7, b * 7 + 7);
  m4.makeScale(Math.max(0.2, x1 - x0), Math.max(0.2, y1 - y0), Math.max(0.2, z1 - z0)).setPosition((x0 + x1) / 2, y0, (z0 + z1) / 2);
  blocks.setMatrixAt(b, m4);
  blocks.setColorAt(b, tint[what] ?? tint[0]);
}
blocks.count = nb;
blocks.castShadow = blocks.receiveShadow = true;
scene.add(blocks);
scene.add(new THREE.HemisphereLight(lin(210, 222, 238), lin(116, 100, 84), 0.9));
const sun = new THREE.DirectionalLight(lin(255, 244, 226), 3.2);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.5;
Object.assign(sun.shadow.camera, { left: -620, right: 620, top: 620, bottom: -620, near: 1, far: 2400 });
sun.target.position.set(0, 0, 0);
sun.position.set(-0.55, 0.62, 0.35).normalize().multiplyScalar(1000);
scene.add(sun, sun.target);
window.shot = (v) => {
  renderer.setPixelRatio(1);
  renderer.setSize(v.w, v.h);
  let cam;
  if (v.top) {
    cam = new THREE.OrthographicCamera(X0, X0 + (NX - 1) * C, -Z0, -(Z0 + (NZ - 1) * C), 1, 3000);
    cam.position.set(0, 900, 0);
    cam.up.set(0, 0, -1);
    cam.lookAt(0, 0, 0);
    scene.fog = null;
  } else {
    cam = new THREE.PerspectiveCamera(v.fov, v.w / v.h, 0.3, 4000);
    cam.position.set(v.x, v.y, v.z);
    cam.lookAt(v.tx, v.ty, v.tz);
    scene.fog = new THREE.Fog(sky, 500, 2200);
  }
  renderer.render(scene, cam);
  return renderer.domElement.toDataURL("image/png");
};
window.ready = true;
</script>`;

async function renderer() {
  const { chromium } = await import("playwright-core");
  const { createServer } = await import("node:http");
  const { readFile, writeFile, mkdtemp } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const dir = await mkdtemp(join(tmpdir(), "ringfall-apexbox-"));
  const server = createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url!, "http://x").pathname);
    try {
      if (path === "/") res.writeHead(200, { "content-type": "text/html" }).end(PAGE);
      else if (path.startsWith("/three/"))
        res.writeHead(200, { "content-type": "text/javascript" }).end(await readFile(join("node_modules/three", path.slice(7))));
      else if (path.startsWith("/data/")) res.writeHead(200).end(await readFile(join(dir, path.slice(6))));
      else res.writeHead(404).end();
    } catch {
      res.writeHead(404).end();
    }
  }).listen(0);
  const port = (server.address() as { port: number }).port;
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  const page = await browser.newPage();
  page.on("pageerror", (e) => console.log("pageerror", e.message));
  return {
    async load(p: Place) {
      await writeFile(join(dir, "h.bin"), Buffer.from(p.h.buffer));
      await writeFile(join(dir, "paint.bin"), Buffer.from(p.paint.buffer));
      await writeFile(join(dir, "boxes.bin"), Buffer.from(new Float32Array(p.boxes.flat()).buffer));
      await writeFile(join(dir, "meta.json"), JSON.stringify({ NX, NZ, C, X0, Z0 }));
      await page.goto(`http://localhost:${port}/`);
      await page.waitForFunction(() => (window as unknown as { ready?: boolean }).ready, null, { timeout: 240000 });
    },
    async shot(v: Record<string, number | boolean>) {
      const url = (await page.evaluate((view) => (window as unknown as { shot: (v: unknown) => string }).shot(view), v)) as string;
      return Buffer.from(url.slice(url.indexOf(",") + 1), "base64");
    },
    async close() {
      await browser.close();
      server.close();
    },
  };
}

/** The views, the same for both places: from above, from the air as a dropship sees it, and on foot. */
function views(p: Place) {
  const g = (x: number, z: number) => p.h[clamp(Math.round((z - Z0) / C), 0, NZ - 1) * NX + clamp(Math.round((x - X0) / C), 0, NX - 1)];
  const solid = (x: number, y: number, z: number) =>
    g(x, z) > y || p.boxes.some((b) => b[6] !== 1 && x > b[0] && x < b[2] && z > b[1] && z < b[3] && y > b[4] && y < b[5]);
  // How far the eye sees toward the target before something stands in the way, up to 80 m.
  const reach = (x: number, y: number, z: number, to: P2) => {
    const ty = g(to[0], to[1]) + 5;
    const L = Math.hypot(to[0] - x, to[1] - z);
    for (let t = 2; t <= 80; t += 2) {
      const f = t / L;
      if (solid(x + (to[0] - x) * f, y + (ty - y) * f, z + (to[1] - z) * f)) return t;
    }
    return 80;
  };
  // On foot: the nearest open ground to the spot from which the view toward the target is clear.
  const foot = (x: number, z: number, to: P2) => {
    let best = { x, z, y: g(x, z), s: Infinity };
    for (let dz = -40; dz <= 40; dz += 4)
      for (let dx = -40; dx <= 40; dx += 4) {
        const y = g(x + dx, z + dz);
        const sl = Math.abs(g(x + dx + 3, z + dz) - y) + Math.abs(g(x + dx, z + dz + 3) - y);
        if (sl > 1.5 || solid(x + dx, y + 1.7, z + dz)) continue;
        const s = Math.hypot(dx, dz) + (80 - reach(x + dx, y + 1.7, z + dz, to)) * 3;
        if (s < best.s) best = { x: x + dx, z: z + dz, y, s };
      }
    return best;
  };
  // On high ground: the open ground near the spot that sees farthest toward the target, then the highest.
  const high = (x: number, z: number, to: P2) => {
    let best = { x, z, y: g(x, z), s: -Infinity };
    for (let dz = -60; dz <= 60; dz += 4)
      for (let dx = -60; dx <= 60; dx += 4) {
        const y = g(x + dx, z + dz);
        if (solid(x + dx, y + 1.7, z + dz)) continue;
        const L = Math.hypot(to[0] - x - dx, to[1] - z - dz);
        const ty = g(to[0], to[1]) + 5;
        let t = 2;
        for (; t < L; t += 3) {
          const f = t / L;
          if (solid(x + dx + (to[0] - x - dx) * f, y + 1.7 + (ty - y - 1.7) * f, z + dz + (to[1] - z - dz) * f)) break;
        }
        const s = Math.min(t, L) + y * 2 - Math.hypot(dx, dz) * 0.5;
        if (s > best.s) best = { x: x + dx, z: z + dz, y, s };
      }
    return best;
  };
  const mid = g(0, 0);
  const eye = (s: { from: P2; to: P2 }, at: { x: number; y: number; z: number }) => {
    const ty = g(s.to[0], s.to[1]);
    return { w: 1600, h: 900, fov: 64, x: at.x, y: at.y + 1.7, z: at.z, tx: s.to[0], ty: ty + 8, tz: s.to[1] };
  };
  const { yard, way } = p.spots;
  return {
    top: { top: true, w: 1280, h: 960 },
    air: { w: 1600, h: 1000, fov: 55, x: 40, y: mid + 330, z: 620, tx: 0, ty: mid + 10, tz: -60 },
    low: { w: 1600, h: 1000, fov: 55, x: -520, y: mid + 120, z: 420, tx: 40, ty: mid + 20, tz: -60 },
    yard: eye(yard, foot(...yard.from, yard.to)),
    way: eye(way, foot(...way.from, way.to)),
    high: eye(p.spots.high, high(...p.spots.high.from, p.spots.high.to)),
  } as Record<string, Record<string, number | boolean>>;
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const places = [await ourPlace(), apexPlace()];
  for (const p of places) {
    const m = measure(p);
    console.log(
      `${p.title}: 高低差 ${m.span.toFixed(0)} m / 120 m 四方の起伏 ${m.relief.toFixed(0)} m / 床より 12 m 以上高い地面 ${(m.rock * 100).toFixed(0)}% / 崖の面 ${(m.cliff * 100).toFixed(0)}% / 15 m 以上の崖がある 30 m 四方 ${(m.walls * 100).toFixed(0)}% / 30 m を超える建物 ${m.tall}`,
    );
  }
  if (process.env.MEASURE_ONLY) return;
  const r = await renderer();
  const sheets: Record<string, Buffer[]> = {};
  for (const p of places) {
    await r.load(p);
    for (const [name, v] of Object.entries(views(p))) {
      const png = await r.shot(v);
      const w = name === "top" ? 800 : 960,
        hh = name === "top" ? 600 : name === "air" || name === "low" ? 600 : 540;
      const label = Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${hh}" font-family="Noto Sans CJK JP"><rect x="8" y="8" width="${16 + p.title.length * 17}" height="32" rx="5" fill="${p.ours ? "#1d4e89" : "#000"}" fill-opacity="0.72"/><text x="16" y="31" font-size="17" fill="#fff">${p.title}</text></svg>`,
      );
      const img = await sharp(png).resize(w, hh).composite([{ input: label, top: 0, left: 0 }]).jpeg({ quality: 84 }).toBuffer();
      if (!p.ours && name === "air") await sharp(img).toFile(`${OUT}/apex-air.jpg`);
      (sheets[name] ??= []).push(img);
    }
  }
  await r.close();
  for (const [name, list] of Object.entries(sheets)) {
    const meta = await sharp(list[0]).metadata();
    await sharp({ create: { width: meta.width!, height: meta.height! * list.length, channels: 3, background: "#000" } })
      .composite(list.map((input, n) => ({ input, left: 0, top: n * meta.height! })))
      .jpeg({ quality: 82 })
      .toFile(`${OUT}/pair-${name}.jpg`);
  }
  console.log(`${OUT}/pair-*.jpg`);
}
main();
