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

/**
 * A box: x0, z0, x1, z1, y0, y1, and what it is (0 built, 1 tree, 2 rock, 3 the landmark, 4 crate or
 * container, 5 steel, 6 a wall with windows, 7 ribbed cladding, 8 the ring's skin, 9 a roof).
 */
type B = [number, number, number, number, number, number, number];
/** What the ground is painted: 0 bare, 1 road, 2 water, 3 grass, 4 concrete, 5 rock, 6 a dry bed (walked). */
interface Place {
  id: string;
  title: string;
  ours: boolean;
  h: Float32Array;
  paint: Uint8Array;
  boxes: B[];
  /** Walkable tops off the ground, and the ways up that are not slopes (none known for ours). */
  decks: Deck[];
  links: Link[];
  /** Where the walk is measured from: a point on the floor everyone gets to. */
  start: P2;
  /** Where the eye-level views stand and look: in the place, on the way between, on high ground. */
  spots: Record<"yard" | "way" | "high" | "inside", { from: P2; to: P2; deck?: boolean }> & { street?: { from: P2; to: P2 } };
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
/** The town's second street, crossing the road at the square: the X that all its lanes lead to. */
const CROSS: P2[] = [
  [140, -230],
  [185, -160],
  [225, -105],
  [252, -50],
  [265, 25],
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
/**
 * The slot through the middle mesa: a crack its own width, walked from the north valley to the
 * centre under the bridge and the rock roof, the third way across the middle (Reece on World's
 * Edge: no one choke at the centre).
 */
const CHASM: P2[] = [
  [-165, -268],
  [-150, -250],
  [-90, -175],
  [-40, -120],
  [10, -60],
  [30, -32],
];
/** Ramps onto the rock: points with the height of the ramp there. */
const RAMPS: { pts: [number, number, number][]; w: number }[] = [
  // From the slot's mouth up onto the middle block's north-east tip.
  { pts: [[40, -22, FLOOR], [18, -5, 14], [-2, 8, 26], [-22, 18, 37]], w: 5 },
  // From the works up the west massif's south foot onto its first tier.
  { pts: [[-300, 150, 0], [-330, 110, 18], [-355, 70, 35], [-370, 30, 50.5], [-380, 14, 57.5]], w: 6 },
  // From the town up onto the east pillars' shelf.
  { pts: [[285, -60, BASIN], [320, -20, 22], [345, 20, 30]], w: 5 },
  // The cross street's south end: down from the town's edge to the valley floor.
  { pts: [[265, 25, BASIN], [272, 60, 7], [276, 95, FLOOR]], w: 7 },
  // A rock step from the west massif's tier down onto the middle mesa: the high way's first leg.
  { pts: [[-232, -40, 54], [-205, -48, 48], [-180, -55, 42]], w: 5 },
  // From the town's north-west corner up the middle mesa's east lobe, the town's own perch.
  { pts: [[118, -150, BASIN], [92, -138, 26], [68, -122, 40], [50, -108, 56]], w: 5 },
  // Onto the middle mesa's upper tier, one on each side of the slot: the summit the high way fights over.
  { pts: [[-150, -92, 45], [-125, -108, 50], [-104, -120, 55]], w: 4 },
  { pts: [[12, -120, 44], [-6, -142, 50], [-26, -158, 56.5]], w: 4 },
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
  // The middle block: rock across from the south-east mesa, so the road goes through a canyon here,
  // with the slot and the south valley as the other ways and the arch over it as the high one.
  { x: -10, z: 25, rx: 70, rz: 40, rot: -1.0, seed: 17, tiers: [[36, 0], [44, 22]] },
  // Fins on the valley floor: narrow rock that cuts the open ground into rooms.
  { x: -40, z: 220, rx: 30, rz: 7, rot: 0.5, seed: 18, tiers: [[12, 0]], jag: 0.35 },
  { x: 150, z: 240, rx: 34, rz: 8, rot: -0.2, seed: 19, tiers: [[14, 0]], jag: 0.35 },
  { x: -300, z: 330, rx: 26, rz: 7, rot: 1.2, seed: 20, tiers: [[10, 0]], jag: 0.35 },
  { x: 60, z: 300, rx: 22, rz: 6, rot: 0.3, seed: 21, tiers: [[9, 0]], jag: 0.35 },
  { x: -170, z: -20, rx: 24, rz: 7, rot: 1.4, seed: 22, tiers: [[11, 0]], jag: 0.35 },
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
  // The edge bays in and out, so it reads as rock worn back, not a ring.
  const bay = 26 * fbm(x, z, 55, 91);
  let f = FLOOR + BASIN * (1 - sstep(170 - 60 * (1 - soft) + bay, 176 + bay, db));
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
        let top = -Infinity,
          prev = 0;
        for (const [ht, inset] of m.tiers) {
          // Each tier's edge breaks on its own.
          // Each tier leans to one side, so the steps are not rings, and its edge breaks on its own.
          const e = inset * (1.4 + 1.1 * fbm(x, z, 60, m.seed * 13 + inset)) + 3 * fbm(x, z, 11, m.seed * 7 + inset);
          // The face is not a wall one cell thick: it leans back over a few metres, more in some
          // places than others, so its line follows the rock and not the grid, and its top lip is
          // sharp while its foot runs out a little into the scree.
          const lean = 2.5 + 7 * clamp(0.5 + fbm(x, z, 34, m.seed * 5 + inset), 0, 1);
          const t = (d - e + lean * 0.5) / lean;
          if (t > 0) {
            const f = t >= 1 ? 1 : 0.75 * t + 0.25 * t * t * (3 - 2 * t);
            top = Math.max(top, base + prev + f * (ht - prev + 1.2 * fbm(x, z, 23, m.seed + 9)) + 0.05 * Math.max(0, d - e - lean * 0.5));
          }
          prev = ht;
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
      if (y > f + 10 && ch.d < 6 + 3 * fbm(x, z, 9, 77)) {
        y = f - 3 * sstep(0.04, 0.2, ch.s) * (1 - sstep(0.85, 0.97, ch.s));
        p = 0;
      }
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
        if (cr.d < 5) p = 6;
      }
      if (road.d < 6 && y < f + 1.5) {
        y = f;
        p = 1;
      }
      if (Math.abs(y - BASIN) < 1.5 && along(x, z, CROSS).d < 4.5) p = 1;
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

/** A walkable top off the ground (x0, z0, x1, z1, y): a bridge's deck, the arch's back, a roof. */
type Deck = [number, number, number, number, number];
/** A way up that is not a slope: stairs, a ladder, a zipline (x, z, y from, x, z, y to). */
type Link = [number, number, number, number, number, number];

/** Builds boxes on the ground, each from the lowest ground under it. */
class Kit {
  boxes: B[] = [];
  decks: Deck[] = [];
  links: Link[] = [];
  /** Buildings that can be walked into. */
  rooms = 0;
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
        const cx = a[0] + (ux * (m0 + m1)) / 2,
          cz = a[1] + (uz * (m0 + m1)) / 2;
        const w = Math.abs(ux) > 0.5 ? m1 - m0 : 0.6,
          d = Math.abs(ux) > 0.5 ? 0.6 : m1 - m0;
        const y0 = this.base(cx - w / 2, cz - d / 2, cx + w / 2, cz + d / 2);
        this.box(cx, cz, w, d, y0, y0 + ht, 0);
      }
      s = c1;
    }
  }
  /** A walkway (or a pipe, with walk false) between two points, in steps of about 4 m. */
  span(a: [number, number, number], b: [number, number, number], width = 2.4, what = 5, walk = true, thick = 0.5) {
    const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) / 4));
    for (let n = 0; n < steps; n++) {
      const t0 = n / steps,
        t1 = (n + 1) / steps;
      const x0 = a[0] + (b[0] - a[0]) * t0,
        x1 = a[0] + (b[0] - a[0]) * t1;
      const z0 = a[2] + (b[2] - a[2]) * t0,
        z1 = a[2] + (b[2] - a[2]) * t1;
      const y = a[1] + ((b[1] - a[1]) * (t0 + t1)) / 2;
      const bx: B = [Math.min(x0, x1) - width / 2, Math.min(z0, z1) - width / 2, Math.max(x0, x1) + width / 2, Math.max(z0, z1) + width / 2, y - thick, y, what];
      this.boxes.push(bx);
      if (walk) this.decks.push([bx[0], bx[1], bx[2], bx[3], y]);
    }
  }
  /** A round tank as stacked boxes. */
  tank(cx: number, cz: number, r: number, ht: number, what = 0, y0 = this.base(cx - r, cz - r, cx + r, cz + r)) {
    for (let n = 0; n < 5; n++) {
      const a = (n / 5) * (Math.PI / 2);
      const w = 2 * r * Math.cos(a),
        d = 2 * r * Math.sin(a) + 0.01;
      this.box(cx, cz, Math.max(w, d), Math.min(w, d) || 2 * r * 0.38, y0, y0 + ht, what);
      this.box(cx, cz, Math.min(w, d) || 2 * r * 0.38, Math.max(w, d), y0, y0 + ht, what);
    }
    return y0 + ht;
  }
  /** An open steel tower with a stair inside and a platform on top. */
  tower(cx: number, cz: number, w: number, ht: number, what = 5) {
    const y0 = this.base(cx - w / 2, cz - w / 2, cx + w / 2, cz + w / 2);
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) this.box(cx + (sx * w) / 2, cz + (sz * w) / 2, 0.8, 0.8, y0, y0 + ht, what);
    for (let y = y0 + 8; y < y0 + ht; y += 8) this.box(cx, cz, w + 0.8, w + 0.8, y - 0.3, y, what);
    // Flights zig-zagging up between the landings.
    for (let y = y0; y < y0 + ht; y += 4) {
      const flip = Math.round((y - y0) / 4) % 2 ? 1 : -1;
      this.box(cx, cz + (flip * w) / 4, w * 0.8, 1.2, y + 1.6, y + 2.0, what);
    }
    this.box(cx, cz, w + 3, w + 3, y0 + ht, y0 + ht + 0.6, what);
    // A rail round the platform, waist high, open on one side.
    this.box(cx, cz - (w + 3) / 2, w + 3, 0.3, y0 + ht + 0.6, y0 + ht + 1.6, what);
    this.box(cx - (w + 3) / 2, cz, 0.3, w + 3, y0 + ht + 0.6, y0 + ht + 1.6, what);
    this.box(cx + (w + 3) / 2, cz, 0.3, w + 3, y0 + ht + 0.6, y0 + ht + 1.6, what);
    this.decks.push([cx - (w + 3) / 2, cz - (w + 3) / 2, cx + (w + 3) / 2, cz + (w + 3) / 2, y0 + ht + 0.6]);
    this.links.push([cx, cz + w, y0, cx, cz, y0 + ht + 0.6]);
    return y0 + ht + 0.6;
  }
  /** A low wall round a roof, open in the middle of one side. */
  parapet(cx: number, cz: number, w: number, d: number, y: number, ht = 1.1) {
    this.box(cx, cz - d / 2 + 0.15, w, 0.3, y, y + ht);
    this.box(cx - w / 2 + 0.15, cz, 0.3, d, y, y + ht);
    this.box(cx + w / 2 - 0.15, cz, 0.3, d, y, y + ht);
    this.box(cx - w / 4 - 0.6, cz + d / 2 - 0.15, w / 2 - 1.2, 0.3, y, y + ht);
    this.box(cx + w / 4 + 0.6, cz + d / 2 - 0.15, w / 2 - 1.2, 0.3, y, y + ht);
  }
  /** A pitched roof in steps along the short side. */
  gable(cx: number, cz: number, w: number, d: number, y: number) {
    const alongX = w >= d;
    const span = alongX ? d : w;
    for (let n = 0; n < 5; n++) {
      const s = span * (1 - n / 5) + 0.6;
      this.box(cx, cz, alongX ? w + 0.6 : s, alongX ? s : d + 0.6, y + n * 0.65, y + (n + 1) * 0.65, 9);
    }
  }
  /** A slab with a stairwell left open by the west wall. */
  slab(x0: number, z0: number, x1: number, z1: number, y: number, what = 0) {
    const cz = (z0 + z1) / 2;
    this.boxes.push([x0 + 2.2, z0, x1, z1, y - 0.3, y + 0.2, what]);
    this.boxes.push([x0, z0, x0 + 2.2, cz - 2.6, y - 0.3, y + 0.2, what]);
    this.boxes.push([x0, cz + 2.6, x0 + 2.2, z1, y - 0.3, y + 0.2, what]);
  }
  /**
   * A building to go into: walls with windows on every storey and a door, floors, and a stair by the
   * west wall up to a roof behind a parapet.
   */
  shell(cx: number, cz: number, w: number, d: number, storeys: number, door = 1, what = 0, on?: number) {
    const y0 = on ?? this.base(cx - w / 2, cz - d / 2, cx + w / 2, cz + d / 2);
    const x0 = cx - w / 2,
      x1 = cx + w / 2,
      z0 = cz - d / 2,
      z1 = cz + d / 2;
    this.box(cx, cz, w, d, on === undefined ? y0 - 1 : y0, y0 + 0.2, what);
    this.rooms++;
    for (let s = 0; s < storeys; s++) {
      const y = y0 + s * 4;
      if (s > 0) this.slab(x0, z0, x1, z1, y, what);
      // A wall's run: a band under the windows, one over them, piers between; the door on the ground.
      const run = (side: number) => {
        const alongX = side < 2;
        const len = alongX ? w : d;
        const at = side === 0 ? z0 : side === 1 ? z1 : side === 2 ? x0 : x1;
        const n = Math.max(1, Math.floor(len / 4));
        const holes: [number, number, number][] = [];
        for (let q = 0; q < n; q++) {
          const c = -len / 2 + (len / n) * (q + 0.5);
          const isDoor = s === 0 && side === door && q === Math.floor(n / 2);
          holes.push([c - (isDoor ? 0.9 : 0.8), c + (isDoor ? 0.9 : 0.8), isDoor ? 0 : 1]);
        }
        const put = (a: number, b: number, ya: number, yb: number) => {
          if (b - a < 0.05) return;
          const m = (a + b) / 2,
            l = b - a;
          if (alongX) this.box(cx + m, at + (side === 0 ? 0.2 : -0.2), l, 0.4, ya, yb, what);
          else this.box(at + (side === 2 ? 0.2 : -0.2), cz + m, 0.4, l, ya, yb, what);
        };
        put(-len / 2, len / 2, y + 2.6, y + 4);
        let from = -len / 2;
        for (const [a, b, sill] of holes) {
          put(from, a, y, y + 2.6);
          if (sill) put(a, b, y, y + 1);
          from = b;
        }
        put(from, len / 2, y, y + 2.6);
      };
      for (let side = 0; side < 4; side++) run(side);
      // The flight up to the next floor, by the west wall.
      for (let n = 0; n < 8; n++)
        this.boxes.push([x0 + 0.4, cz - 2.4 + n * 0.6, x0 + 2.2, cz - 1.8 + n * 0.6, y, y + 0.5 * (n + 1), what]);
    }
    const top = y0 + storeys * 4;
    this.slab(x0, z0, x1, z1, top, what);
    this.parapet(cx, cz, w, d, top + 0.2);
    this.decks.push([x0 + 2.2, z0, x1, z1, top + 0.2]);
    this.links.push([cx, z1 + 1, y0, cx, cz, top + 0.2]);
    return top + 0.2;
  }
  /**
   * A wall along one side of a box with holes in it: each hole [from, to, bottom, top] along the
   * side, measured from its middle, in metres over y0.
   */
  holed(side: number, x0: number, z0: number, x1: number, z1: number, y0: number, ht: number, holes: [number, number, number, number][], what: number, t = 0.5) {
    const alongX = side < 2;
    const len = alongX ? x1 - x0 : z1 - z0;
    const at = side === 0 ? z0 + t / 2 : side === 1 ? z1 - t / 2 : side === 2 ? x0 + t / 2 : x1 - t / 2;
    const mid = alongX ? (x0 + x1) / 2 : (z0 + z1) / 2;
    const put = (a: number, b: number, ya: number, yb: number) => {
      if (b - a < 0.05 || yb - ya < 0.05) return;
      if (alongX) this.box(mid + (a + b) / 2, at, b - a, t, y0 + ya, y0 + yb, what);
      else this.box(at, mid + (a + b) / 2, t, b - a, y0 + ya, y0 + yb, what);
    };
    let from = -len / 2;
    for (const [a, b, lo, hi] of [...holes].sort((p, q) => p[0] - q[0])) {
      put(from, a, 0, ht);
      put(a, b, 0, lo);
      put(a, b, hi, ht);
      from = b;
    }
    put(from, len / 2, 0, ht);
  }
  /**
   * A shed to go into: clad walls with roller doors at both ends and two on the yard side, a band of
   * high windows, columns, a mezzanine along the back wall up a stair, and a roof walked on top.
   * The long side runs along x; front is the side (0 or 1) the yard is on.
   */
  hallShell(cx: number, cz: number, w: number, d: number, ht: number, front = 0, what = 7) {
    const x0 = cx - w / 2,
      x1 = cx + w / 2,
      z0 = cz - d / 2,
      z1 = cz + d / 2;
    const y0 = this.base(x0, z0, x1, z1);
    this.box(cx, cz, w, d, y0 - 1, y0 + 0.2, 4);
    this.rooms++;
    const band = (len: number, doors: number[]): [number, number, number, number][] => {
      const holes: [number, number, number, number][] = doors.map((c) => [c - 3.5, c + 3.5, 0, 6]);
      for (let c = -len / 2 + 4; c < len / 2 - 4; c += 6)
        if (doors.every((dc) => Math.abs(dc - c) > 6)) holes.push([c - 1.6, c + 1.6, ht - 3.4, ht - 1.4]);
      return holes;
    };
    this.holed(front, x0, z0, x1, z1, y0, ht, band(w, [-w / 4, w / 4]), what);
    this.holed(1 - front, x0, z0, x1, z1, y0, ht, [[-1, 1, 0, 2.4], ...band(w, []).filter(([a]) => Math.abs(a) > 3)], what);
    this.holed(2, x0, z0, x1, z1, y0, ht, [[-3.5, 3.5, 0, 6]], what);
    this.holed(3, x0, z0, x1, z1, y0, ht, [[-3.5, 3.5, 0, 6]], what);
    for (let x = x0 + 12; x < x1 - 6; x += 12)
      for (const z of [z0 + d / 3, z1 - d / 3]) this.box(x, z, 0.6, 0.6, y0, y0 + ht, 5);
    // The mezzanine along the back wall, 6 m up, its stair at the west end.
    const back = front === 0 ? 1 : 0;
    const mz0 = back === 1 ? z1 - 5.5 : z0 + 0.5,
      mz1 = back === 1 ? z1 - 0.5 : z0 + 5.5;
    this.boxes.push([x0 + 6, mz0, x1 - 6, mz1, y0 + 5.7, y0 + 6, 5]);
    this.boxes.push([x0 + 6, back === 1 ? mz0 - 0.1 : mz1, x1 - 6, back === 1 ? mz0 : mz1 + 0.1, y0 + 6, y0 + 7.1, 5]);
    this.decks.push([x0 + 6, mz0, x1 - 6, mz1, y0 + 6]);
    for (let n = 0; n < 12; n++) this.boxes.push([x0 + 6 - 12 + n, mz0, x0 + 7 - 12 + n, mz1 - 2.5, y0, y0 + 0.5 * (n + 1), 5]);
    this.links.push([x0 + 2, (mz0 + mz1) / 2, y0, x0 + 8, (mz0 + mz1) / 2, y0 + 6]);
    // The roof: a slab on the walls.
    this.box(cx, cz, w, d, y0 + ht, y0 + ht + 0.4, what);
    const top = y0 + ht + 0.4;
    this.decks.push([x0, z0, x1, z1, top]);
    return top;
  }
  /** A stair down the outside of a wall from the roof to the ground, a flight a storey. */
  outStair(x: number, z0: number, z1: number, out: number, y0: number, top: number) {
    const dir = Math.sign(out);
    for (let y = y0, n = 0; y < top - 0.1; y += 4, n++) {
      const up = n % 2 === 0;
      for (let q = 0; q < 8; q++) {
        const t = up ? q : 7 - q;
        const zz = z0 + ((z1 - z0) * t) / 8;
        this.boxes.push([Math.min(x, x + dir * 1.4), Math.min(zz, zz + (z1 - z0) / 8), Math.max(x, x + dir * 1.4), Math.max(zz, zz + (z1 - z0) / 8), y + 0.5 * q, y + 0.5 * (q + 1), 5]);
      }
    }
    this.links.push([x + dir * 2, z0, y0, x, (z0 + z1) / 2, top]);
  }
  car(x: number, z: number, alongX: boolean) {
    const y0 = this.g(x, z);
    const [w, d] = alongX ? [4.4, 1.9] : [1.9, 4.4];
    this.box(x, z, w, d, y0 + 0.2, y0 + 1.1, 5);
    this.box(x + (alongX ? -0.3 : 0), z + (alongX ? 0 : -0.3), alongX ? 2.3 : 1.7, alongX ? 1.7 : 2.3, y0 + 1.1, y0 + 1.7, 5);
  }
  truck(x: number, z: number, alongX: boolean) {
    const y0 = this.g(x, z);
    const o = alongX ? [1, 0] : [0, 1];
    this.box(x + o[0] * 4.6, z + o[1] * 4.6, alongX ? 2.6 : 2.5, alongX ? 2.5 : 2.6, y0 + 0.4, y0 + 3, 5);
    this.box(x - o[0] * 1.4, z - o[1] * 1.4, alongX ? 8 : 2.6, alongX ? 2.6 : 8, y0 + 0.9, y0 + 4.2, 4);
  }
  /** A zipline between two points, a mast at each end and the cable sagging between. */
  zip(a: [number, number, number], b: [number, number, number]) {
    for (const [x, y, z] of [a, b]) this.box(x, z, 0.6, 0.6, this.g(x, z), y + 3, 5);
    // Each end is stood on behind its mast, away from the cable.
    const L0 = Math.hypot(b[0] - a[0], b[2] - a[2]),
      ux = (b[0] - a[0]) / L0,
      uz = (b[2] - a[2]) / L0;
    const L = Math.hypot(b[0] - a[0], b[2] - a[2]);
    const n = Math.ceil(L / 0.7);
    for (let q = 0; q < n; q++) {
      const t = (q + 0.5) / n;
      const x = a[0] + (b[0] - a[0]) * t,
        z = a[2] + (b[2] - a[2]) * t;
      const y = a[1] + 2.6 + (b[1] - a[1]) * t - 0.04 * L * Math.sin(Math.PI * t);
      this.box(x, z, Math.abs(b[0] - a[0]) / n + 0.15, Math.abs(b[2] - a[2]) / n + 0.15, y - 0.1, y + 0.1, 5);
    }
    this.links.push([a[0] - ux * 1.6, a[2] - uz * 1.6, a[1], b[0] + ux * 1.6, b[2] + uz * 1.6, b[1]]);
  }
  /**
   * A vertical zipline up a cliff: from the foot, step along (ux, uz) until the rock stands over it,
   * then a cable from the foot to a boom out over the top's edge.
   */
  vzip(x: number, z: number, ux: number, uz: number) {
    const y0 = this.g(x, z);
    let t = 0;
    while (t < 40 && this.g(x + ux * t, z + uz * t) < y0 + 6) t += 1;
    let top = y0;
    for (let q = 0; q < 8; q++) top = Math.max(top, this.g(x + ux * (t + q), z + uz * (t + q)));
    const fx = x + ux * (t - 2),
      fz = z + uz * (t - 2);
    this.box(fx, fz, 0.25, 0.25, y0, top + 3, 5);
    this.box(fx + ux * 3, fz + uz * 3, Math.abs(ux) * 6 + 0.4, Math.abs(uz) * 6 + 0.4, top + 2.6, top + 3.2, 5);
    this.box(fx + ux * 6, fz + uz * 6, 0.8, 0.8, top, top + 3.2, 5);
    this.box(fx, fz, 1.6, 1.6, y0, y0 + 0.3, 5);
    this.links.push([fx - ux * 1.6, fz - uz * 1.6, y0, fx + ux * 7, fz + uz * 7, top]);
    return top;
  }
  /**
   * A rock arch over the road at p, across (ux, uz): its ends set on the rock either side, thicker at
   * the ends, its back walked from one rock top to the other.
   */
  rockArch(px: number, pz: number, ux: number, uz: number) {
    const f = this.g(px, pz);
    const edge = (s: number) => {
      let t = 0;
      while (t < 80 && this.g(px + ux * t * s, pz + uz * t * s) < f + 25) t += 1;
      return t + 7;
    };
    const t0 = -edge(-1),
      t1 = edge(1);
    const ya = this.g(px + ux * t0, pz + uz * t0),
      yb = this.g(px + ux * t1, pz + uz * t1);
    const n = Math.ceil((t1 - t0) / 2.5);
    for (let q = 0; q <= n; q++) {
      const s = q / n;
      const t = t0 + (t1 - t0) * s;
      const x = px + ux * t,
        z = pz + uz * t;
      const y = ya + (yb - ya) * s + 0.3;
      const under = y - 5 - 16 * Math.pow(2 * s - 1, 4);
      this.box(x, z, 9, 9, under, y, 2);
      this.decks.push([x - 4.5, z - 4.5, x + 4.5, z + 4.5, y]);
    }
  }
}

function apexBuild(h: Float32Array, paint: Uint8Array) {
  const k = new Kit(h, paint);
  let seed = 3;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  // ---- Area A: the works on the valley floor (McCord's three questions: how is it attacked, looted,
  // held). Gates on all four sides; three halls whose roofs are walked from one to the next; the
  // gantry's girder, 46 m up by a stair tower, is the high ground inside; the massif's nest to the
  // west and the butte's lookout to the east look down on it, each with a zipline into the yard.
  k.pad(A.x, A.z, 230, 170);
  const ax = A.x,
    az = A.z;
  k.wall([ax - 110, az - 80], [ax + 110, az - 80], [60, 160]);
  k.wall([ax - 110, az + 80], [ax + 110, az + 80], [110]);
  k.wall([ax - 110, az - 80], [ax - 110, az + 80], [80]);
  k.wall([ax + 110, az - 80], [ax + 110, az + 80], [40, 120]);
  /** A hall: ribbed cladding and a sawtooth roof whose glass faces north. */
  const hall = (cx: number, cz: number, w: number, d: number, storeys: number, front = 1) => {
    const top = k.hallShell(cx, cz, w, d, storeys * 4, front);
    const teeth = Math.floor(d / 7);
    for (let t = 0; t < teeth; t++) {
      const z0 = cz - d / 2 + (d / teeth) * t;
      for (let q = 0; q < 3; q++) k.box(cx, z0 + (d / teeth) * (0.5 + q / 6), w - 1, (d / teeth) * (1 - q / 3), top + q * 1.1, top + (q + 1) * 1.1, 9);
    }
    return top;
  };
  const r1 = hall(ax - 60, az - 40, 56, 26, 4);
  const r2 = hall(ax - 60, az + 10, 56, 22, 3);
  const r3 = hall(ax + 55, az - 45, 30, 40, 5, 0);
  // Loading bays: lean-to canopies on hall 1's south face, a truck backed up to each.
  for (const dx of [-18, 0, 18]) {
    k.box(ax - 60 + dx, az - 24, 12, 6, r1 - 10, r1 - 9.6, 5);
    k.truck(ax - 60 + dx, az - 13, false);
  }
  // Hall 2's roof by an outside stair, hall 1's from it by a bridge, the tall hall's from hall 1.
  k.outStair(ax - 89, az + 2, az + 16, -1, k.base(ax - 90, az, ax - 88, az + 18), r2);
  k.span([ax - 60, r1, az - 27], [ax - 60, r2, az - 1], 3);
  k.span([ax - 32, r1, az - 40], [ax + 40, r3, az - 45], 2.4);
  const ot = k.shell(ax + 70, az + 35, 22, 16, 6, 1); // office block, floor by floor
  k.span([ax + 55, r3, az - 25], [ax + 66, ot, az + 27], 2.4);
  // The gantry: the landmark seen from the whole valley, its girder walked from a stair tower.
  const gy = k.base(ax - 20, az + 45, ax + 20, az + 55);
  for (const sx of [-34, 34]) {
    k.box(ax + sx, az + 50, 6, 6, gy, gy + 46, 3);
    k.box(ax + sx, az + 50, 10, 10, gy, gy + 3, 3);
  }
  k.box(ax, az + 50, 80, 7, gy + 40, gy + 46, 3);
  k.decks.push([ax - 40, az + 46.5, ax + 40, az + 53.5, gy + 46]);
  k.box(ax, az + 50, 20, 9, gy + 30, gy + 40, 3); // the hoist hanging from it
  k.box(ax, az + 50, 3, 3, gy + 14, gy + 30, 5);
  k.tower(ax - 44, az + 50, 5, 45);
  // A piece of the ring on the ground under the gantry, waiting to be lifted.
  for (let n = -4; n <= 4; n++) k.box(ax + n * 6, az + 50, 6.2, 10, gy, gy + 6 + Math.abs(n) * 0.8, 8);
  k.tank(ax - 15, az - 55, 7, 14);
  k.tank(ax + 5, az - 55, 7, 14);
  k.tank(ax - 15, az - 35, 5, 10);
  // The stack and a pipe rack from it along the yard's north side, walked on top.
  k.box(ax - 95, az - 60, 7, 7, k.base(ax - 99, az - 64, ax - 91, az - 56), 52, 0);
  for (let x = ax - 92; x <= ax + 30; x += 12) {
    k.box(x, az - 68, 0.6, 0.6, k.g(x, az - 68), 7, 5);
    k.box(x, az - 72, 0.6, 0.6, k.g(x, az - 72), 7, 5);
  }
  k.span([ax - 92, 7, az - 70], [ax + 30, 7, az - 70], 5, 5, true, 0.4);
  for (const dz of [-1.5, 0, 1.5]) k.box(ax - 31, az - 70 + dz, 122, 0.9, 7.4, 8.3, 5);
  k.outStair(ax + 33, az - 74, az - 66, 1, 0, 7);
  // Containers in rows by the east gate, stacked unevenly; crates round the yard.
  for (let n = 0; n < 6; n++) k.block(ax + 25 + (n % 3) * 4, az + 10 + Math.floor(n / 3) * 14, 3, 12, n % 2 ? 2 : 1, 4);
  for (const [cx, cz] of [[-90, 30], [-80, 60], [-20, -10], [20, 20], [30, -70], [-100, -20], [90, 70], [5, 70], [-40, 70], [60, 0]] as const)
    k.block(ax + cx, az + cz, 4, 3, 1, 4);

  // ---- Area B: the town in the basin (Skull Town, as McCord tells it: ringed by rock, a few ways in,
  // its lanes leading to a dense middle; a perch on the rock over it). Two streets cross at the
  // square; lots between them are cut unevenly, their lanes jogging; the buildings nearest the
  // square are walked into, floor by floor; the arch over the square is climbed by a stair tower.
  k.pad(B_.x, B_.z, 240, 190);
  const bx = B_.x,
    bz = B_.z;
  const lots: [number, number, number, number][] = [];
  const cut = (x0: number, z0: number, x1: number, z1: number, depth: number) => {
    const w = x1 - x0,
      d = z1 - z0;
    if ((w < 30 && d < 30) || depth > 7) return void lots.push([x0, z0, x1, z1]);
    const lane = 4 + rnd() * 3;
    const jog = rnd() < 0.5 && depth < 6;
    if (w >= d) {
      const m = x0 + w * (0.35 + rnd() * 0.3);
      if (jog && d > 36) {
        // The lane jogs halfway along, as a grown town's do.
        const zm = z0 + d * (0.4 + rnd() * 0.2),
          m2 = m + (rnd() < 0.5 ? -1 : 1) * (6 + rnd() * 8);
        cut(x0, z0, m - lane / 2, zm, depth + 1);
        cut(m + lane / 2, z0, x1, zm, depth + 1);
        cut(x0, zm, m2 - lane / 2, z1, depth + 1);
        cut(m2 + lane / 2, zm, x1, z1, depth + 1);
      } else {
        cut(x0, z0, m - lane / 2, z1, depth + 1);
        cut(m + lane / 2, z0, x1, z1, depth + 1);
      }
    } else {
      const m = z0 + d * (0.35 + rnd() * 0.3);
      if (jog && w > 36) {
        const xm = x0 + w * (0.4 + rnd() * 0.2),
          m2 = m + (rnd() < 0.5 ? -1 : 1) * (6 + rnd() * 8);
        cut(x0, z0, xm, m - lane / 2, depth + 1);
        cut(x0, m + lane / 2, xm, z1, depth + 1);
        cut(xm, z0, x1, m2 - lane / 2, depth + 1);
        cut(xm, m2 + lane / 2, x1, z1, depth + 1);
      } else {
        cut(x0, z0, x1, m - lane / 2, depth + 1);
        cut(x0, m + lane / 2, x1, z1, depth + 1);
      }
    }
  };
  cut(bx - 115, bz - 90, bx + 115, bz + 90, 0);
  // The streets' fronts: houses shoulder to shoulder along both sides of the two streets, each
  // square to the grid but set back to the street's line at its own corner, so the fronts step
  // along the diagonal as a row of houses does on a slope, and the street reads as one.
  const fronts: [number, number, number, number][] = [];
  const onLine = (line: P2[], ax: 0 | 1, a: number) => {
    for (let q = 1; q < line.length; q++) {
      const p0 = line[q - 1],
        p1 = line[q];
      const lo = Math.min(p0[ax], p1[ax]),
        hi = Math.max(p0[ax], p1[ax]);
      if (a >= lo && a <= hi && hi > lo) return p0[1 - ax] + ((a - p0[ax]) / (p1[ax] - p0[ax])) * (p1[1 - ax] - p0[1 - ax]);
    }
    return NaN;
  };
  const overlaps = (r: [number, number, number, number], list: [number, number, number, number][], gap = 0.5) =>
    list.some((o) => r[0] < o[2] + gap && r[2] > o[0] - gap && r[1] < o[3] + gap && r[3] > o[1] - gap);
  // Nothing is built across the foot of a ramp up out of the town.
  const onRamp = (r: [number, number, number, number]) =>
    RAMPS.some((rp) => {
      const pts = rp.pts.map(([a, b]) => [a, b] as P2);
      for (let u = 0; u <= 4; u++)
        for (let v = 0; v <= 4; v++) if (along(r[0] + ((r[2] - r[0]) * u) / 4, r[1] + ((r[3] - r[1]) * v) / 4, pts).d < rp.w + 4) return true;
      return false;
    });
  for (const [line, ax, other] of [[ROAD, 0, CROSS], [CROSS, 1, ROAD]] as const) {
    for (const side of [-1, 1]) {
      let a = (ax === 0 ? bx : bz) - (ax === 0 ? 112 : 88);
      const end = (ax === 0 ? bx : bz) + (ax === 0 ? 112 : 88);
      while (a < end) {
        const f = 8 + rnd() * 4;
        const b0 = onLine(line, ax, a),
          b1 = onLine(line, ax, a + f);
        const lane = rnd() < 0.12;
        if (!Number.isNaN(b0) && !Number.isNaN(b1) && !lane) {
          const D = 12 + rnd() * 6,
            o = 8;
          const near = side > 0 ? Math.max(b0, b1) + o : Math.min(b0, b1) - o;
          const n0 = side > 0 ? near : near - D,
            n1 = side > 0 ? near + D : near;
          const r: [number, number, number, number] = ax === 0 ? [a, n0, a + f, n1] : [n0, a, n1, a + f];
          const cx = (r[0] + r[2]) / 2,
            cz = (r[1] + r[3]) / 2;
          const inTown = r[0] > bx - 114 && r[2] < bx + 114 && r[1] > bz - 90 && r[3] < bz + 90;
          const clear =
            Math.hypot(cx - bx, cz - bz) > 46 &&
            [[r[0], r[1]], [r[2], r[1]], [r[0], r[3]], [r[2], r[3]], [cx, cz]].every(([x, z]) => along(x, z, other).d > 8) &&
            !overlaps(r, fronts) &&
            !onRamp(r);
          if (inTown && clear) {
            fronts.push(r);
            const door = ax === 0 ? (side > 0 ? 0 : 1) : side > 0 ? 2 : 3;
            const st = 2 + Math.floor(rnd() * 3);
            // Width along x and depth along z: a cross-street front runs along z.
            const [w, d] = ax === 0 ? [f - 0.4, D] : [D, f - 0.4];
            const top = k.shell(cx, cz, w, d, st, door);
            if (rnd() < 0.3) k.gable(cx, cz, w, d, top);
            // An awning over the shop door on the street.
            const y = k.g(cx, cz);
            if (rnd() < 0.5) {
              if (ax === 0) k.box(cx, side > 0 ? r[1] - 1.2 : r[3] + 1.2, f * 0.7, 2.4, y + 3, y + 3.25, 5);
              else k.box(side > 0 ? r[0] - 1.2 : r[2] + 1.2, cz, 2.4, f * 0.7, y + 3, y + 3.25, 5);
            }
          }
        }
        a += f;
      }
    }
  }
  const roofs: [number, number, number][] = [];
  for (const [x0, z0, x1, z1] of lots) {
    const cx = (x0 + x1) / 2,
      cz = (z0 + z1) / 2;
    const sq = Math.hypot(cx - bx, cz - bz);
    if (sq < 40) continue; // the square
    if (along(cx, cz, ROAD).d < 10 || along(cx, cz, CROSS).d < 9) continue; // the two streets
    if (rnd() < 0.06) continue; // an empty lot
    // A lot holds one to three buildings side by side, each its own height.
    const n = x1 - x0 > 22 || z1 - z0 > 22 ? 1 + Math.floor(rnd() * 3) : 1;
    const near = 1 - clamp(sq / 120, 0, 1);
    for (let q = 0; q < n; q++) {
      const alongX = x1 - x0 >= z1 - z0;
      const a0 = q / n,
        a1 = (q + 1) / n;
      const qx0 = alongX ? x0 + (x1 - x0) * a0 : x0,
        qx1 = alongX ? x0 + (x1 - x0) * a1 : x1;
      const qz0 = alongX ? z0 : z0 + (z1 - z0) * a0,
        qz1 = alongX ? z1 : z0 + (z1 - z0) * a1;
      const w = qx1 - qx0 - 0.6,
        d = qz1 - qz0 - 0.6;
      const qx = (qx0 + qx1) / 2,
        qz = (qz0 + qz1) / 2;
      if (overlaps([qx0, qz0, qx1, qz1], fronts, 1) || onRamp([qx0, qz0, qx1, qz1])) continue; // behind a street front, or on a ramp's foot
      const st = 2 + Math.floor(rnd() * (2 + near * 4)) + (rnd() < 0.06 ? 4 : 0);
      // The door faces the nearer street.
      const toSq = Math.abs(qx - bx) > Math.abs(qz - bz) ? (qx > bx ? 2 : 3) : qz > bz ? 0 : 1;
      let top: number;
      if (st <= 4 && w >= 7 && d >= 7 && w <= 32 && d <= 32) {
        // Every building of up to four storeys is walked into, floor by floor, out onto its roof.
        top = k.shell(qx, qz, w, d, st, toSq);
        if (st <= 3 && rnd() < 0.35) {
          k.gable(qx, qz, w, d, top);
          continue;
        }
      } else if (st >= 5 && w > 10 && d > 10) {
        // Tall ones step back: the upper storeys stand in from the street side, on the lower roof,
        // and are walked into from it.
        const low = Math.ceil(st * 0.55);
        const t0 = k.shell(qx, qz, w, d, low, toSq);
        const iw = Math.max(8, w * (0.55 + rnd() * 0.2)),
          id = Math.max(8, d * (0.55 + rnd() * 0.2));
        const sx = rnd() < 0.5 ? -1 : 1,
          sz = rnd() < 0.5 ? -1 : 1;
        const ox = ((w - iw) / 2) * sx,
          oz = ((d - id) / 2) * sz;
        const up = w - iw > d - id ? (sx < 0 ? 3 : 2) : sz < 0 ? 1 : 0;
        top = k.shell(qx + ox, qz + oz, iw, id, st - low, up, 0, t0);
      } else {
        top = k.block(qx, qz, w, d, st, 6);
        k.decks.push([qx - w / 2, qz - d / 2, qx + w / 2, qz + d / 2, top]);
        if (st <= 3 && rnd() < 0.45) {
          k.gable(qx, qz, w, d, top);
          continue;
        }
        k.parapet(qx, qz, w, d, top);
      }
      roofs.push([qx, top, qz]);
      // On the roof: a water tank, a stair hut, a few units.
      const r = rnd();
      if (r < 0.3) k.tank(qx + w * 0.2, qz - d * 0.2, 1.6, 2.6, 5, top);
      else if (r < 0.55) k.box(qx - w * 0.2, qz + d * 0.15, Math.min(4, w * 0.4), Math.min(5, d * 0.4), top, top + 3, 0);
      else if (r < 0.8) for (let u = 0; u < 3; u++) k.box(qx - w * 0.3 + u * 2.2, qz + d * 0.3, 1.4, 1.2, top, top + 1.2, 5);
      // Balconies on a long face, a storey apart; an awning over a shop door by the streets.
      if (st >= 3 && rnd() < 0.3) {
        const face = qz + (qz > bz ? -d / 2 - 0.7 : d / 2 + 0.7);
        for (let s = 1; s < st; s++) {
          const y = k.g(qx, qz) + s * 4;
          k.box(qx, face, w * 0.5, 1.4, y - 0.25, y, 0);
          k.box(qx, face + (qz > bz ? -0.65 : 0.65), w * 0.5, 0.15, y, y + 1.0, 5);
        }
      }
      if (Math.min(along(qx, qz, ROAD).d, along(qx, qz, CROSS).d) < 22) {
        const y = k.g(qx, qz);
        k.box(qx, qz + (qz > bz ? -d / 2 - 1.2 : d / 2 + 1.2), w * 0.8, 2.4, y + 3, y + 3.25, 5);
      }
      if (rnd() < 0.15 && st <= 5) k.outStair(qx + w / 2 + 0.1, qz - d / 2 + 1, qz + d / 2 - 1, 1, k.g(qx, qz), top);
    }
  }
  // Walkways between roofs of about the same height across a lane.
  for (let a = 0; a < roofs.length; a++)
    for (let b = a + 1; b < roofs.length; b++) {
      const [ax_, ay, az_] = roofs[a],
        [bx_, by_, bz_] = roofs[b];
      const dd = Math.hypot(ax_ - bx_, az_ - bz_);
      if (dd > 12 && dd < 24 && Math.abs(ay - by_) < 0.5 && rnd() < 0.3) k.span([ax_, ay, az_], [bx_, by_, bz_], 2);
    }
  // Cars along both streets, a market's stalls in the square.
  for (const line of [ROAD, CROSS])
    for (let s = 0.02; s < 1; s += 0.025) {
      let [x, z] = line[0];
      let best = Infinity;
      // The point at s along the line, found coarsely.
      for (let q = 1; q < line.length; q++)
        for (let t = 0; t <= 1; t += 0.05) {
          const px = line[q - 1][0] + (line[q][0] - line[q - 1][0]) * t,
            pz = line[q - 1][1] + (line[q][1] - line[q - 1][1]) * t;
          const e = Math.abs(along(px, pz, line).s - s);
          if (e < best) [best, x, z] = [e, px, pz];
        }
      if (Math.abs(x - bx) > 112 || Math.abs(z - bz) > 88 || Math.hypot(x - bx, z - bz) < 36 || rnd() < 0.45) continue;
      const side = rnd() < 0.5 ? -1 : 1;
      k.car(x + side * 3.5, z + side * 2, rnd() < 0.5);
    }
  for (let n = 0; n < 9; n++) {
    const a = (n / 9) * Math.PI * 2;
    const x = bx + Math.cos(a) * 24,
      z = bz + Math.sin(a) * 22;
    const y = k.g(x, z);
    k.box(x, z, 4, 3, y + 2.6, y + 2.9, n % 2 ? 3 : 5);
    k.box(x, z, 3, 1.2, y, y + 1.1, 4);
  }
  // The arch over the square, its back walked from a stair tower at its west leg.
  const sy = k.base(bx - 40, bz - 6, bx + 40, bz + 6);
  for (let n = -12; n <= 12; n++) {
    const a = (n / 12) * (Math.PI * 0.42);
    const x = bx + Math.sin(a) * 46,
      y = sy + Math.cos(a) * 44 - 6;
    k.box(x, bz + 4, 8, 12, y - 5, y + 2, 3);
    if (Math.abs(n) <= 6) k.decks.push([x - 4, bz - 2, x + 4, bz + 10, y + 2]);
  }
  k.box(bx - 40, bz + 4, 10, 14, sy - 1, sy + 6, 3);
  k.box(bx + 40, bz + 4, 10, 14, sy - 1, sy + 6, 3);
  k.tower(bx - 30, bz + 16, 5, 30);
  k.span([bx - 30, sy + 30.6, bz + 13], [bx - 24, sy + 33, bz + 6], 2.4);
  // Houses on the east shelf, with pitched roofs.
  for (const [cx, cz, st] of [[330, -40, 2], [350, -80, 3], [345, 40, 2], [325, 80, 2]] as const) k.gable(cx, cz, 12, 10, k.block(cx, cz, 12, 10, st, 6));

  // ---- The perches over the places, and the ways up to them. Each place has high ground inside it
  // and two over it from opposite sides, so whoever holds one is open to the other.
  // Over the works: the nest on the massif's tier (west) and the lookout on the butte (east).
  const nest = k.shell(-388, -8, 9, 8, 1, 1);
  k.zip([-384, nest, -4], [ax - 98, k.g(ax - 98, az - 10), az - 10]);
  const look = k.tower(-60, 300, 6, 18);
  k.zip([-60, look - 3, 296], [ax + 102, k.g(ax + 102, az + 46), az + 46]);
  k.vzip(-262, 120, -0.6, -0.8);
  // Over the town: the hut on the middle mesa's east lobe (west), the shelf's houses (east), the
  // arch inside it; a zipline from the hut down into the square.
  const hut = k.shell(40, -96, 8, 7, 1, 3);
  k.zip([46, hut - 1, -96], [bx - 26, k.g(bx - 26, bz - 22), bz - 22]);
  k.vzip(140, -228, -0.3, -0.95);
  k.vzip(-200, -262, 0, -1);
  k.vzip(300, -40, 1, 0);
  // Along the way between: a vertical line up the south-east mesa from the creek, and one up the
  // middle block from the road.
  k.vzip(150, 205, -0.2, -1);
  k.vzip(-70, 105, 0.6, -0.8);

  // ---- The high way: the massif's tier steps down onto the middle mesa, which is crossed over the
  // slot by a bridge and meets the middle block; an arch of rock carries it over the road to the
  // south-east mesa. Below it, the road, the slot and the creek valley are three ways across.
  const bridgeY = Math.max(k.g(-102, -150), k.g(-58, -172));
  k.span([-95, bridgeY, -140], [-55, bridgeY, -172], 4, 5);
  k.rockArch(40, 40, 0.85, 0.53);
  // A rock roof over the slot for 40 m: a cave on the way through.
  for (let s = 0.45; s < 0.58; s += 0.012) {
    let [x, z] = CHASM[0];
    let best = Infinity;
    for (let q = 1; q < CHASM.length; q++)
      for (let t = 0; t <= 1; t += 0.02) {
        const px = CHASM[q - 1][0] + (CHASM[q][0] - CHASM[q - 1][0]) * t,
          pz = CHASM[q - 1][1] + (CHASM[q][1] - CHASM[q - 1][1]) * t;
        const e = Math.abs(along(px, pz, CHASM).s - s);
        if (e < best) [best, x, z] = [e, px, pz];
      }
    const top = Math.max(k.g(x - 12, z), k.g(x + 12, z), k.g(x, z - 12), k.g(x, z + 12));
    k.box(x, z, 18, 18, top - 9, top + 0.4, 2);
  }

  // ---- Between: camps beside each place (Reece's spill-off camps) and on the ways, rock fins and
  // wrecks, so no stretch of the valley floor is one open field.
  const shack = (x: number, z: number, door: number) => k.shell(x, z, 8, 9, 1, door);
  const camp = (x: number, z: number, n: number) => {
    for (let q = 0; q < n; q++) {
      const a = rnd() * Math.PI * 2,
        r = 6 + rnd() * 16;
      const sx = x + Math.cos(a) * r,
        sz = z + Math.sin(a) * r;
      if (rnd() < 0.55) shack(sx, sz, Math.floor(rnd() * 4));
      else if (rnd() < 0.5) k.truck(sx, sz, rnd() < 0.5);
      else k.block(sx, sz, 2.6, 12, 1 + (rnd() < 0.4 ? 1 : 0), 4);
    }
    for (let q = 0; q < 5; q++) k.block(x + (rnd() - 0.5) * 34, z + (rnd() - 0.5) * 34, 3 + rnd() * 2, 1, 1, 0);
  };
  camp(-360, 255, 5); // by the works' west gate
  camp(-110, 170, 4); // by the works' east gate, on the road
  camp(278, 120, 5); // under the town's south ramp
  camp(345, -160, 4); // by the town's north-east way out
  camp(60, 225, 4); // the pump camp by the creek
  camp(-200, -230, 4); // the north valley, at the slot's west mouth
  camp(60, -40, 3); // the slot's east mouth
  k.tank(70, 245, 6, 9);
  k.tank(84, 238, 4, 6);
  // Wrecked cars along the road out of the places, in twos and threes.
  for (const [x, z] of [[-430, 250], [-290, 236], [-140, 225], [-40, 150], [20, 80], [90, -5], [140, -50], [330, -195], [420, -240]] as const) {
    const n = 1 + Math.floor(rnd() * 3);
    for (let q = 0; q < n; q++) k.car(x + (rnd() - 0.5) * 14, z + (rnd() - 0.5) * 10, rnd() < 0.5);
  }
  // A piece of the ring fallen on the valley floor, between the works and the town's south ramp.
  for (let n = 0; n < 9; n++) k.box(150 + n * 7, 160 - n * 3.5, 8, 9, k.g(150 + n * 7, 160 - n * 3.5) - 2, k.g(150 + n * 7, 160 - n * 3.5) + 5 + Math.sin(n * 0.7) * 3, 8);

  // ---- The landmark over everything: a shard of the ring standing on the north wall, leaning out
  // over the town, 170 m over the valley, seen from the dropship and from every street.
  const lx = 30,
    lz = -322;
  const ly = k.base(lx - 14, lz - 14, lx + 14, lz + 14);
  for (let n = 0; n < 24; n++) {
    const s = 34 - n * 0.9;
    const off = n * n * 0.075;
    k.box(lx + off, lz + off * 0.4, s, s * 0.6, ly + n * 8 - 1, ly + (n + 1) * 8, 8);
    if (n % 4 === 2) k.box(lx + off, lz + off * 0.4, s + 5, s * 0.6 + 5, ly + n * 8 + 2, ly + n * 8 + 4.5, 5);
  }
  for (let q = 0; q < 7; q++) {
    const off = 24 * 24 * 0.075;
    k.box(lx + off + (rnd() - 0.5) * 12, lz + off * 0.4 + (rnd() - 0.5) * 6, 3 + rnd() * 5, 3 + rnd() * 4, ly + 190, ly + 193 + rnd() * 18, 8);
  }

  // ---- Overhangs: slabs jutting off cliff tops and ledges half way down, so the rock's edge is not
  // one line and there is something to stand under.
  for (let j = 6; j < NZ - 6; j += 3)
    for (let i = 6; i < NX - 6; i += 3) {
      const kk = j * NX + i;
      const y = h[kk];
      let best = 0,
        bd = [0, 0];
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const drop = y - h[(j + dj * 6) * NX + i + di * 6];
        const behind = Math.abs(y - h[(j - dj * 3) * NX + i - di * 3]);
        if (drop > best && behind < 2) [best, bd] = [drop, [di, dj]];
      }
      if (best < 16 || paint[kk] !== 5) continue;
      const x = X0 + i * C,
        z = Z0 + j * C;
      if (Math.abs(x - ax) < 125 && Math.abs(z - az) < 95) continue;
      if (Math.abs(x - bx) < 125 && Math.abs(z - bz) < 100) continue;
      const r = rnd();
      const [di, dj] = bd;
      if (r < 0.05) {
        const out = 3 + rnd() * 5,
          wide = 6 + rnd() * 10,
          thick = 2 + rnd() * 3;
        const cx = x + di * (out / 2),
          cz = z + dj * (out / 2);
        k.box(cx, cz, di ? out + 3 : wide, dj ? out + 3 : wide, y - thick, y + 0.2 + rnd() * 0.6, 2);
      } else if (r < 0.08) {
        const yl = y - best * (0.35 + rnd() * 0.3);
        const out = 2 + rnd() * 2.5,
          wide = 8 + rnd() * 14;
        k.box(x + di * (2 + out / 2), z + dj * (2 + out / 2), di ? out + 2 : wide, dj ? out + 2 : wide, yl - 1.5, yl, 2);
      }
    }

  // ---- Trees in groves on the grass, boulders where the rock meets the floor.
  let s2 = 11;
  const r2n = () => (s2 = (s2 * 16807) % 2147483647) / 2147483647;
  for (let n = 0; n < 160; n++) {
    const x = X0 + r2n() * W,
      z = Z0 + r2n() * D;
    const i = Math.round((x - X0) / C),
      j = Math.round((z - Z0) / C);
    if (paint[j * NX + i] !== 3) continue;
    const m = 3 + Math.floor(r2n() * 9);
    for (let q = 0; q < m; q++) {
      const tx = x + (r2n() - 0.5) * 30,
        tz = z + (r2n() - 0.5) * 30;
      const ti = clamp(Math.round((tx - X0) / C), 0, NX - 1),
        tj = clamp(Math.round((tz - Z0) / C), 0, NZ - 1);
      const p = paint[tj * NX + ti];
      if (p === 1 || p === 4 || p === 2 || p === 6) continue;
      const r = 2 + r2n() * 2.5;
      const y = h[tj * NX + ti];
      k.box(tx, tz, r, r, y, y + 5 + r2n() * 6, 1);
    }
  }
  for (let n = 0; n < 900; n++) {
    const x = X0 + r2n() * W,
      z = Z0 + r2n() * D;
    const i = Math.round((x - X0) / C),
      j = Math.round((z - Z0) / C);
    const p = paint[j * NX + i];
    const y = h[j * NX + i];
    if (p !== 5 || r2n() > 0.35) continue;
    const r = 2 + r2n() * 4;
    k.box(x, z, r, r * (0.7 + r2n() * 0.6), y - 1, y + r * 0.7, 2);
  }
  console.log(`入れる建物 ${k.rooms} 棟・箱 ${k.boxes.length}`);
  return { boxes: k.boxes, decks: k.decks, links: k.links };
}

function apexPlace(): Place {
  const { h, paint } = apexGround();
  const { boxes, decks, links } = apexBuild(h, paint);
  return {
    id: "apex",
    title: "Apex の作り方で：谷の工場と岩の間の町",
    ours: false,
    h,
    paint,
    boxes,
    decks,
    links,
    start: [-470, 255],
    spots: { yard: { from: [-150, 215], to: [-330, 60] }, way: { from: [-20, 140], to: [175, -70] }, high: { from: [57, -101], to: [225, -105], deck: true },
      // Inside the long hall, along it past the mezzanine to the roller doors; down the main street
      // through the stepped fronts to the square.
      inside: { from: [-243, 153], to: [-292, 144] },
      street: { from: [168, -64], to: [300, -170] },
    },
  };
}

/** The launch site's control centre and assembly building with the spine between, as the game has them. */
async function ourPlace(): Promise<Place> {
  const { terrainHeight, offshore, groundOf, surfaceAt } = await import("../src/ringfall/sim/terrain");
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
      const g = groundOf(surfaceAt(x, z));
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
    decks: [],
    links: [],
    start: [10, 110],
    spots: { yard: { from: [90, -195], to: [-40, 120] }, way: { from: [10, 110], to: [90, -200] }, high: { from: [80, 20], to: [90, -230] }, inside: { from: [-36, 296], to: [-70, 245] } },
  };
}

// ---- numbers -----------------------------------------------------------------------------------

/** Boxes by 16 m square, so a point is tested against those near it only. */
function boxGrid(boxes: B[]) {
  const S = 16,
    cols = Math.ceil(W / S) + 1,
    rows = Math.ceil(D / S) + 1;
  const cells: number[][] = Array.from({ length: cols * rows }, () => []);
  boxes.forEach((b, n) => {
    for (let j = Math.max(0, Math.floor((b[1] - Z0) / S)); j <= Math.min(rows - 1, Math.floor((b[3] - Z0) / S)); j++)
      for (let i = Math.max(0, Math.floor((b[0] - X0) / S)); i <= Math.min(cols - 1, Math.floor((b[2] - X0) / S)); i++) cells[j * cols + i].push(n);
  });
  return {
    /** Whether a box (trees aside, unless asked) stands at the point. */
    solid(x: number, y: number, z: number, trees = false) {
      const i = Math.floor((x - X0) / S),
        j = Math.floor((z - Z0) / S);
      if (i < 0 || j < 0 || i >= cols || j >= rows) return false;
      for (const n of cells[j * cols + i]) {
        const b = boxes[n];
        if ((trees || b[6] !== 1) && x > b[0] && x < b[2] && z > b[1] && z < b[3] && y > b[4] && y < b[5]) return true;
      }
      return false;
    },
    /**
     * Whether the level segment at height y from (ax, az) to (bx, bz) passes through a box (trees
     * aside, unless asked): a slab test against the boxes of the cells at its ends, so a wall
     * thinner than the steps a ray takes still stops it. Segments are short (a few metres).
     */
    cut(ax: number, az: number, bx: number, bz: number, y: number, trees = false) {
      const dx = bx - ax,
        dz = bz - az;
      const seen = new Set<number>();
      for (const [cx, cz] of [[ax, az], [bx, bz], [ax, bz], [bx, az]] as const) {
        const i = Math.floor((cx - X0) / S),
          j = Math.floor((cz - Z0) / S);
        if (i < 0 || j < 0 || i >= cols || j >= rows) continue;
        for (const n of cells[j * cols + i]) {
          if (seen.has(n)) continue;
          seen.add(n);
          const b = boxes[n];
          if ((!trees && b[6] === 1) || !(y > b[4] && y < b[5])) continue;
          let t0 = 0,
            t1 = 1;
          for (const [a, d, lo, hi] of [[ax, dx, b[0], b[2]], [az, dz, b[1], b[3]]] as const) {
            if (Math.abs(d) < 1e-9) {
              if (a <= lo || a >= hi) t0 = 2;
              continue;
            }
            const u = (lo - a) / d,
              v = (hi - a) / d;
            t0 = Math.max(t0, Math.min(u, v));
            t1 = Math.min(t1, Math.max(u, v));
          }
          if (t0 < t1) return true;
        }
      }
      return false;
    },
  };
}

/**
 * Where a player gets to on foot from the valley road's west end: over the ground and the decks, up
 * steps of 0.75 m at most, down any drop, and up the links (stairs, ladders, ziplines). Returns the
 * height stood at per cell (NaN where nobody gets) and the share of the high ground that is reached.
 */
function walk(p: Place) {
  const { h } = p;
  const N = NX * NZ;
  // The ground's walked height and what stands on it: a box under knee height is stepped onto, one
  // across the body blocks the cell.
  const gw = Float32Array.from(h),
    blocked = new Uint8Array(N);
  const order = [...p.boxes].sort((a, b) => a[5] - b[5]);
  for (const b of order)
    for (let j = Math.max(0, Math.ceil((b[1] - Z0) / C)); j <= Math.min(NZ - 1, Math.floor((b[3] - Z0) / C)); j++)
      for (let i = Math.max(0, Math.ceil((b[0] - X0) / C)); i <= Math.min(NX - 1, Math.floor((b[2] - X0) / C)); i++) {
        const k = j * NX + i;
        if (b[5] <= gw[k] + 0.75 && b[5] > gw[k]) gw[k] = b[5];
        else if (b[4] < gw[k] + 1.8 && b[5] > gw[k] + 0.75) blocked[k] = 1;
      }
  // Decks over the ground: nodes of their own, past N.
  const deckY: number[] = [],
    deckCell: number[] = [];
  const decksAt = new Map<number, number[]>();
  // A deck under a gable or an upper tier is no place to stand: the body must fit over it.
  const grid = boxGrid(p.boxes);
  for (const d of p.decks)
    for (let j = Math.max(0, Math.ceil((d[1] - Z0) / C)); j <= Math.min(NZ - 1, Math.floor((d[3] - Z0) / C)); j++)
      for (let i = Math.max(0, Math.ceil((d[0] - X0) / C)); i <= Math.min(NX - 1, Math.floor((d[2] - X0) / C)); i++) {
        const k = j * NX + i;
        if (d[4] < gw[k] + 1.8 || grid.solid(X0 + i * C, d[4] + 1, Z0 + j * C, true)) continue;
        const list = decksAt.get(k) ?? [];
        if (list.some((n) => Math.abs(deckY[n - N] - d[4]) < 0.3)) continue;
        list.push(N + deckY.length);
        deckY.push(d[4]);
        deckCell.push(k);
        decksAt.set(k, list);
      }
  const total = N + deckY.length;
  const yOf = (n: number) => (n < N ? gw[n] : deckY[n - N]);
  const cellOf = (n: number) => (n < N ? n : deckCell[n - N]);
  const seen = new Uint8Array(total);
  const cellAt = (x: number, z: number) => clamp(Math.round((z - Z0) / C), 0, NZ - 1) * NX + clamp(Math.round((x - X0) / C), 0, NX - 1);
  // A link's end is the node at its own height: the nearest within 18 m whose floor is within a
  // step and a half of it (a roof's middle may be under a tier built on it), or none.
  const near = (x: number, z: number, y: number) => {
    const i0 = Math.round((x - X0) / C),
      j0 = Math.round((z - Z0) / C);
    let best = -1,
      e = Infinity;
    for (let dj = -12; dj <= 12; dj++)
      for (let di = -12; di <= 12; di++) {
        const i = i0 + di,
          j = j0 + dj,
          r = Math.hypot(di, dj);
        if (i < 0 || j < 0 || i >= NX || j >= NZ || r > 12 || r >= e) continue;
        const k = j * NX + i;
        for (const n of [k, ...(decksAt.get(k) ?? [])]) if (Math.abs(yOf(n) - y) <= 1.5 && r + Math.abs(yOf(n) - y) * 0.01 < e) [best, e] = [n, r + Math.abs(yOf(n) - y) * 0.01];
      }
    return best;
  };
  const links = new Map<number, number[]>();
  let lost = 0;
  for (const [x0, z0, y0, x1, z1, y1] of p.links) {
    const a = near(x0, z0, y0),
      b = near(x1, z1, y1);
    if (a < 0 || b < 0) {
      lost++;
      continue;
    }
    links.set(a, [...(links.get(a) ?? []), b]);
    links.set(b, [...(links.get(b) ?? []), a]);
  }
  if (lost) console.log(`  ${p.id}: ${lost} link(s) with no floor at their height, left out`);
  const queue = new Int32Array(total);
  let head = 0,
    tail = 0;
  const start = cellAt(p.start[0], p.start[1]);
  seen[start] = 1;
  queue[tail++] = start;
  while (head < tail) {
    const n = queue[head++];
    const k = cellOf(n),
      y = yOf(n);
    const i = k % NX,
      j = (k - i) / NX;
    const go = (m: number) => {
      if (!seen[m]) {
        seen[m] = 1;
        queue[tail++] = m;
      }
    };
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const ii = i + di,
        jj = j + dj;
      if (ii < 0 || jj < 0 || ii >= NX || jj >= NZ) continue;
      const m = jj * NX + ii;
      // A wall thinner than a cell stands between two open cells: the step across it is checked too,
      // at the knee and at the head of whoever walks it.
      const ax = X0 + i * C,
        az = Z0 + j * C,
        bx = X0 + ii * C,
        bz = Z0 + jj * C;
      const open = (yy: number) => !grid.cut(ax, az, bx, bz, yy + 0.8, true) && !grid.cut(ax, az, bx, bz, yy + 1.7, true);
      if (!seen[m] && !blocked[m] && gw[m] <= y + 0.75 && p.paint[m] !== 2 && open(Math.max(y, gw[m]))) go(m);
      for (const d of decksAt.get(m) ?? []) if (!seen[d] && deckY[d - N] <= y + 0.75 && deckY[d - N] > y - 6 && open(Math.max(y, deckY[d - N]))) go(d);
    }
    for (const m of links.get(n) ?? []) go(m);
  }
  const at = new Float32Array(N).fill(NaN);
  for (let n = 0; n < total; n++) if (seen[n]) at[cellOf(n)] = Math.max(Number.isNaN(at[cellOf(n)]) ? -Infinity : at[cellOf(n)], yOf(n));
  return at;
}

/**
 * How far a player sees along the ground: from points 12 m apart where they can stand, sixteen
 * directions at eye height until the ground or a box (trees too) stands in the way, out to 400 m.
 */
function sight(p: Place, at: Float32Array, floor: number) {
  const grid = boxGrid(p.boxes);
  const g = (x: number, z: number) => p.h[clamp(Math.round((z - Z0) / C), 0, NZ - 1) * NX + clamp(Math.round((x - X0) / C), 0, NX - 1)];
  // Split by where the eye stands: on the floors, or up on the high ground (12 m and more over the floor).
  const low: number[] = [],
    high: number[] = [];
  for (let z = Z0 + 12; z < Z0 + D - 12; z += 12)
    for (let x = X0 + 12; x < X0 + W - 12; x += 12) {
      const k = Math.round((z - Z0) / C) * NX + Math.round((x - X0) / C);
      if (Number.isNaN(at[k]) || p.paint[k] === 2) continue;
      const eye = at[k] + 1.7;
      if (grid.solid(x, eye, z, true)) continue;
      for (let a = 0; a < 16; a++) {
        const ux = Math.cos((a / 16) * Math.PI * 2),
          uz = Math.sin((a / 16) * Math.PI * 2);
        let t = 2;
        for (; t < 400; t += 2) {
          const px = x + ux * t,
            pz = z + uz * t;
          if (px < X0 || px > X0 + W || pz < Z0 || pz > Z0 + D) break;
          if (g(px, pz) > eye || grid.cut(px - ux * 2, pz - uz * 2, px, pz, eye, true)) break;
        }
        (at[k] > floor + 12 ? high : low).push(t);
      }
    }
  const sum = (lens: number[]) => {
    lens.sort((a, b) => a - b);
    return lens.length ? { median: lens[Math.floor(lens.length / 2)], far: lens.filter((t) => t >= 200).length / lens.length } : null;
  };
  return { low: sum(low), high: sum(high) };
}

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
  // The high ground a player gets onto: of the ground 20 m and more over the floor, the share walked.
  const at = walk(p);
  let hi = 0,
    hiWalk = 0;
  for (let k = 0; k < NX * NZ; k++)
    if (p.paint[k] !== 2 && p.h[k] > floor + 20) {
      hi++;
      if (!Number.isNaN(at[k]) && at[k] > floor + 20) hiWalk++;
    }
  let up = 0;
  for (let k = 0; k < NX * NZ; k++) if (!Number.isNaN(at[k]) && at[k] > floor + 20) up++;
  const see = sight(p, at, floor);
  return {
    upHa: (up * C * C) / 10000,
    upShare: hi ? hiWalk / hi : 0,
    see,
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
  CONC = lin(178, 178, 172), ROCK = lin(150, 124, 98), ROCK2 = lin(118, 96, 78), GRAVEL = lin(150, 140, 122);
for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
  const k = j * NX + i;
  pos.set([X0 + i * C, h[k], Z0 + j * C], k * 3);
  const hx = h[j * NX + Math.min(NX - 1, i + 1)] - h[j * NX + Math.max(0, i - 1)];
  const hz = h[Math.min(NZ - 1, j + 1) * NX + i] - h[Math.max(0, j - 1) * NX + i];
  const slope = Math.hypot(hx, hz) / (2 * C);
  const p = paint[k];
  let c = p === 1 ? ROAD : p === 2 ? WATER : p === 3 ? GRASS : p === 4 ? CONC : p === 5 ? ROCK : p === 6 ? GRAVEL : BARE;
  if (slope > 1.1 && p !== 1 && p !== 4) c = ROCK2;
  else if (p === 5 && slope < 0.5) c = GRASS.clone().lerp(ROCK, 0.35);
  col.set([c.r, c.g, c.b], k * 3);
  lv[k] = slope > 1.1 ? 1 : 0;
}
const index = new Uint32Array((NX - 1) * (NZ - 1) * 6);
let n = 0;
for (let j = 0; j + 1 < NZ; j++) for (let i = 0; i + 1 < NX; i++) {
  const a = j * NX + i, b = a + 1, c = a + NX, d = c + 1;
  // Split each square along the diagonal that crosses the least height, so a cliff's line runs at
  // any angle and not in steps of the grid.
  if (Math.abs(h[a] - h[d]) < Math.abs(h[b] - h[c])) index.set([a, c, d, a, d, b], n);
  else index.set([a, c, b, b, c, d], n);
  n += 6;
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
  sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\\nvarying float vC; varying vec3 vW; varying vec3 vN;").replace("#include <color_fragment>", "#include <color_fragment>\\n{ float steep = 1.0 - smoothstep(0.45, 0.7, normalize(vN).y); float wav = sin(vW.x * 0.031) * 1.7 + sin(vW.z * 0.027 + 1.3) * 1.7; float stratum = 0.5 + 0.5 * sin(vW.y * 0.33 + wav); float fine = 0.5 + 0.5 * sin(vW.y * 2.1 + wav * 1.6); vec3 face = mix(ROCKFACE, ROCKFACE * vec3(1.32, 1.22, 1.08), smoothstep(0.35, 0.8, stratum)); face *= 0.9 + 0.1 * fine; diffuseColor.rgb = mix(diffuseColor.rgb, face, steep); float bed = sin(vW.y * 1.15 + sin(vW.x * 0.05) * 2.0 + sin(vW.z * 0.043) * 2.0); diffuseColor.rgb *= 1.0 - max(vC, steep) * (0.1 + 0.1 * smoothstep(0.4, 1.0, bed)); vec2 g = abs(fract(vW.xz / 10.0) - 0.5); float e = max(g.x, g.y); float fw = fwidth(vW.x / 10.0) + fwidth(vW.z / 10.0); diffuseColor.rgb *= 1.0 - (1.0 - max(vC, steep)) * 0.06 * smoothstep(0.5 - fw * 1.2, 0.5, e); }");
};
const land = new THREE.Mesh(geo, mat);
land.castShadow = land.receiveShadow = true;
scene.add(land);
const nb = bx.length / 7;
const cube = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
const tint = [lin(226, 226, 230), lin(84, 112, 66), lin(140, 116, 94), lin(214, 96, 52), lin(120, 132, 150), lin(150, 156, 166),
  lin(222, 216, 204), lin(168, 176, 182), lin(206, 216, 228), lin(132, 104, 88)];
const bmat = new THREE.MeshLambertMaterial({ color: 0xffffff });
bmat.onBeforeCompile = (sh) => {
  sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\\nattribute float kind; varying float vK; varying vec3 vW; varying vec3 vN;").replace("#include <begin_vertex>", "#include <begin_vertex>\\nvK = kind; vW = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz; vN = normalize(mat3(modelMatrix * instanceMatrix) * objectNormal);");
  // Storey lines on what is built; windows on the walls that have them; ribs on cladding.
  sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\\nvarying float vK; varying vec3 vW; varying vec3 vN;").replace("#include <color_fragment>", "#include <color_fragment>\\n{ vec3 n = normalize(vN); float wall = 1.0 - step(0.5, abs(n.y)); float u = abs(n.x) > 0.5 ? vW.z : vW.x; if (vK < 0.5 || vK > 4.5 && vK < 7.5) { float s = abs(fract(vW.y / 4.0) - 0.5); float fw = fwidth(vW.y / 4.0); diffuseColor.rgb *= 1.0 - 0.13 * smoothstep(0.5 - fw * 1.5, 0.5, s); } if (vK > 5.5 && vK < 6.5 && wall > 0.5) { float a = abs(fract(u / 3.2) - 0.5); float b = fract(vW.y / 4.0); float win = step(a, 0.2) * step(0.3, b) * step(b, 0.68); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.06, 0.08, 0.1), win * 0.85); } if (vK > 6.5 && vK < 7.5 && wall > 0.5) { diffuseColor.rgb *= 1.0 - 0.18 * step(0.82, fract(u / 1.4)); } }");
};
const kinds = new Float32Array(Math.max(1, nb));
for (let b = 0; b < nb; b++) kinds[b] = bx[b * 7 + 6];
cube.setAttribute("kind", new THREE.InstancedBufferAttribute(kinds, 1));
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
  const grid = boxGrid(p.boxes);
  const solid = (x: number, y: number, z: number) => g(x, z) > y || grid.solid(x, y, z);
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
  // How far the eye is from the nearest thing in the way across the view's middle (±50°), up to 12 m:
  // a view standing hard against a wall or a rock face shows nothing.
  const clear = (x: number, y: number, z: number, to: P2) => {
    const a0 = Math.atan2(to[1] - z, to[0] - x);
    let m = 12;
    for (let a = -50; a <= 50; a += 10) {
      const ux = Math.cos(a0 + (a * Math.PI) / 180),
        uz = Math.sin(a0 + (a * Math.PI) / 180);
      for (let t = 1; t < m; t += 1) if (solid(x + ux * t, y, z + uz * t)) m = t;
    }
    return m;
  };
  // On foot: the nearest open ground to the spot from which the view toward the target is clear.
  const foot = (x: number, z: number, to: P2) => {
    let best = { x, z, y: g(x, z), s: Infinity };
    for (let dz = -40; dz <= 40; dz += 4)
      for (let dx = -40; dx <= 40; dx += 4) {
        const y = g(x + dx, z + dz);
        const sl = Math.abs(g(x + dx + 3, z + dz) - y) + Math.abs(g(x + dx, z + dz + 3) - y);
        if (sl > 1.5 || solid(x + dx, y + 1.7, z + dz) || clear(x + dx, y + 1.7, z + dz, to) < 6) continue;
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
        if (solid(x + dx, y + 1.7, z + dz) || clear(x + dx, y + 1.7, z + dz, to) < 10) continue;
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
  const onDeck = (x: number, z: number) => {
    let y = g(x, z);
    for (const d of p.decks) if (x >= d[0] && x <= d[2] && z >= d[1] && z <= d[3]) y = Math.max(y, d[4]);
    return { x, z, y };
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
    // A perch named by its deck (a roof, a platform) is stood on as it is; else the best high ground near.
    high: eye(p.spots.high, p.spots.high.deck ? onDeck(...p.spots.high.from) : high(...p.spots.high.from, p.spots.high.to)),
    // Indoors the eye stands where it is put, a little over the floor; the target is under the roof.
    inside: { ...eye(p.spots.inside, { x: p.spots.inside.from[0], y: g(...p.spots.inside.from) + 0.3, z: p.spots.inside.from[1] }), ty: g(...p.spots.inside.to) + 4, fov: 72 },
    ...(p.spots.street ? { street: eye(p.spots.street, { x: p.spots.street.from[0], y: g(...p.spots.street.from), z: p.spots.street.from[1] }) } : {}),
  } as Record<string, Record<string, number | boolean>>;
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const places = [await ourPlace(), apexPlace()];
  for (const p of places) {
    const m = measure(p);
    console.log(
      `${p.title}: 高低差 ${m.span.toFixed(0)} m / 120 m 四方の起伏 ${m.relief.toFixed(0)} m / 床より 12 m 以上高い地面 ${(m.rock * 100).toFixed(0)}% / 崖の面 ${(m.cliff * 100).toFixed(0)}% / 15 m 以上の崖がある 30 m 四方 ${(m.walls * 100).toFixed(0)}% / 30 m を超える建物 ${m.tall} / 歩いて上がれる床+20 m 以上 ${m.upHa.toFixed(1)} ha（その高さの地面の ${(m.upShare * 100).toFixed(0)}%） / 視線（床から）中央値 ${m.see.low?.median ?? "—"} m・200 m 以上 ${((m.see.low?.far ?? 0) * 100).toFixed(0)}% / 視線（高所から）中央値 ${m.see.high?.median ?? "—"} m・200 m 以上 ${((m.see.high?.far ?? 0) * 100).toFixed(0)}%`,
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
      if (!p.ours && (name === "air" || name === "street")) await sharp(img).toFile(`${OUT}/apex-${name}.jpg`);
      if (name === "street") continue;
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
