/**
 * Our places beside the way other games build theirs, as greyboxes at one scale
 * (docs/ringfall/greybox.md, 「作りを他のゲームと並べる」).
 *
 * Each tile is 480 m square: the ground as a height field on a 2 m grid and everything on it as
 * boxes. Five are cut out of today's world exactly as the game has them (four POIs and the ground
 * between two), one out of plan 1 of scripts/ringfall-greybox.ts, and six are blockouts of our own
 * of how other games build a place, laid out from the design traits their makers and players
 * describe in public (links in the doc). None copies another game's map or uses its material: they
 * are archetypes, meant to show the kind of ground and placing, not a place itself.
 *
 * Every tile is drawn from the same three cameras (from above, at 45° from the south-west, and at
 * eye height walking in from the south) and measured with the same numbers: the ground's relief,
 * the buildings and the gaps between them, cover and sight on the open ground, and how closed the
 * place is round its middle.
 *
 *   npx tsx scripts/ringfall-greybox-compare.ts            draw and measure every tile
 *   MEASURE_ONLY=1 npx tsx scripts/ringfall-greybox-compare.ts   the numbers alone
 *
 * Writes docs/ringfall/img/greybox/cmp-<view>.jpg. It changes nothing in the game.
 */
import { mkdirSync } from "node:fs";
import sharp from "sharp";
import { PLANS, build, nowWorld, sample, type World } from "./ringfall-greybox";

const OUT = "docs/ringfall/img/greybox";
const HALF = 240;
const C = 2;
const N = (2 * HALF) / C;
const EYE = 1.7;
const SEA_Y = -40;

/** A box: x0, z0, x1, z1, y0, y1, and what it is (0 built, 1 tree or bush, 2 rock). */
type B = [number, number, number, number, number, number, number];
interface Tile {
  id: string;
  title: string;
  /** Ours, as the game has it, or another game's way of building, as our own sketch. */
  ours: boolean;
  ground: (x: number, z: number) => number;
  sea?: (x: number, z: number) => boolean;
  boxes: B[];
}

// ---- noise -------------------------------------------------------------------------------------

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
  noise(x / scale, z / scale, s) * 0.6 +
  noise((x / scale) * 2.1, (z / scale) * 2.1, s + 1) * 0.28 +
  noise((x / scale) * 4.3, (z / scale) * 4.3, s + 2) * 0.12;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const sstep = (a: number, b: number, v: number) =>
  smooth(clamp((v - a) / (b - a), 0, 1));
function segDist(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
) {
  const dx = bx - ax,
    dz = bz - az;
  const t = clamp(
    ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1),
    0,
    1,
  );
  return Math.hypot(px - ax - dx * t, pz - az - dz * t);
}
const lineDist = (x: number, z: number, pts: [number, number][]) => {
  let d = Infinity;
  for (let k = 1; k < pts.length; k++)
    d = Math.min(
      d,
      segDist(x, z, pts[k - 1][0], pts[k - 1][1], pts[k][0], pts[k][1]),
    );
  return d;
};

// ---- building blocks for the sketches ----------------------------------------------------------

class Kit {
  boxes: B[] = [];
  constructor(readonly g: (x: number, z: number) => number) {}
  /** The ground's lowest point under a footprint, so a block never floats. */
  base(x0: number, z0: number, x1: number, z1: number) {
    return Math.min(
      this.g(x0, z0),
      this.g(x1, z0),
      this.g(x0, z1),
      this.g(x1, z1),
      this.g((x0 + x1) / 2, (z0 + z1) / 2),
    );
  }
  block(
    x: number,
    z: number,
    w: number,
    d: number,
    h: number,
    what = 0,
    y?: number,
  ) {
    const x0 = x - w / 2,
      z0 = z - d / 2,
      x1 = x + w / 2,
      z1 = z + d / 2;
    const y0 = y ?? this.base(x0, z0, x1, z1) - 0.3;
    this.boxes.push([x0, z0, x1, z1, y0, y0 + h + 0.3, what]);
    return y0;
  }
  /** A building of `storeys` storeys of `storey` metres, a roof slab over it and a parapet or not. */
  house(
    x: number,
    z: number,
    w: number,
    d: number,
    storeys: number,
    storey = 3.4,
  ) {
    return this.block(x, z, w, d, storeys * storey);
  }
  /** A thin wall from a to b along x or z, `t` thick. */
  wall(
    ax: number,
    az: number,
    bx: number,
    bz: number,
    h: number,
    t = 0.5,
    what = 0,
  ) {
    const x0 = Math.min(ax, bx) - (ax === bx ? t / 2 : 0),
      x1 = Math.max(ax, bx) + (ax === bx ? t / 2 : 0);
    const z0 = Math.min(az, bz) - (az === bz ? t / 2 : 0),
      z1 = Math.max(az, bz) + (az === bz ? t / 2 : 0);
    const y0 = this.base(x0, z0, x1, z1) - 0.3;
    this.boxes.push([x0, z0, x1, z1, y0, y0 + h + 0.3, what]);
  }
  /** A wall with gaps: along the line, segments of `seg` metres with `gap` metres between. */
  fence(
    ax: number,
    az: number,
    bx: number,
    bz: number,
    h: number,
    seg: number,
    gap: number,
    s: number,
  ) {
    const len = Math.hypot(bx - ax, bz - az);
    for (
      let t = 0;
      t < len;
      t += seg + gap * (0.6 + 0.8 * hash(Math.round(t), s, 5))
    ) {
      const e = Math.min(len, t + seg);
      this.wall(
        ax + ((bx - ax) * t) / len,
        az + ((bz - az) * t) / len,
        ax + ((bx - ax) * e) / len,
        az + ((bz - az) * e) / len,
        h,
      );
    }
  }
  tree(x: number, z: number, h = 9) {
    const y = this.g(x, z) - 0.3;
    this.boxes.push([x - 0.4, z - 0.4, x + 0.4, z + 0.4, y, y + h * 0.5, 1]);
    this.boxes.push([
      x - 2.4,
      z - 2.4,
      x + 2.4,
      z + 2.4,
      y + h * 0.45,
      y + h,
      1,
    ]);
  }
  bush(x: number, z: number) {
    this.block(x, z, 2.6, 2.6, 1.5, 1);
  }
  rock(x: number, z: number, w: number, d: number, h: number) {
    this.block(x, z, w, d, h, 2);
  }
}

/** Points spread over a disc or square on a jittered grid, from a seed. */
function scatter(
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  step: number,
  s: number,
  keep: (x: number, z: number) => boolean,
) {
  const out: [number, number][] = [];
  for (let z = z0; z < z1; z += step)
    for (let x = x0; x < x1; x += step) {
      const px =
          x + step * (0.15 + 0.7 * hash(Math.round(x), Math.round(z), s)),
        pz =
          z + step * (0.15 + 0.7 * hash(Math.round(x), Math.round(z), s + 1));
      if (keep(px, pz)) out.push([px, pz]);
    }
  return out;
}

// ---- other games' ways of building a place, as sketches of our own ------------------------------

/**
 * Apex Legends' kind of POI: a town of two- and three-storey buildings packed round a plaza, on a
 * floor ringed by rock ridges with a few ways in, high ground over it on one side, one tall
 * landmark, and rocks breaking up the ground outside.
 */
function apexTown(): Tile {
  const ridge = (x: number, z: number) => {
    const r = Math.hypot(x, z) * (1 + 0.1 * fbm(x, z, 50, 11));
    const a = (Math.atan2(x, -z) * 180) / Math.PI;
    // Four ways in through the ring: north, east, south-west, west.
    const gap = [0, 95, 215, 280].some(
      (g) => Math.abs(((a - g + 540) % 360) - 180) < 9 + 4 * hash(g, 1, 3),
    );
    if (gap) return 0;
    // Higher on the north-east: the high ground over the town.
    const top = 16 + 10 * sstep(-1, 1, Math.cos(((a - 45) * Math.PI) / 180));
    return r < 108
      ? 0
      : r < 118
        ? top * sstep(108, 116, r)
        : top * (1 - sstep(130, 190, r));
  };
  const g = (x: number, z: number) =>
    ridge(x, z) + 3 * fbm(x, z, 70, 12) * sstep(110, 160, Math.hypot(x, z));
  const k = new Kit(g);
  // The town: blocks round a plaza 40 m across, alleys 8 to 12 m wide.
  const lots: [number, number, number, number, number][] = [
    [-52, -46, 18, 14, 3],
    [-28, -52, 14, 12, 2],
    [-4, -58, 16, 12, 2],
    [22, -52, 14, 16, 3],
    [48, -44, 16, 14, 2],
    [-62, -18, 14, 18, 2],
    [62, -14, 14, 18, 3],
    [-60, 14, 16, 16, 3],
    [60, 18, 14, 14, 2],
    [-50, 46, 16, 14, 2],
    [-24, 54, 14, 12, 3],
    [2, 58, 18, 12, 2],
    [28, 52, 14, 14, 2],
    [52, 42, 14, 16, 3],
    [-82, 52, 12, 12, 2],
    [80, -60, 12, 12, 2],
  ];
  for (const [x, z, w, d, s] of lots) k.house(x, z, w, d, s, 3.6);
  // Walkways between rooftops on the north side.
  k.block(-16, -55, 10, 2.5, 0.4, 0, 7.2);
  k.block(9, -55, 10, 2.5, 0.4, 0, 7.2);
  // The landmark in the plaza: a spire 42 m high.
  k.block(0, 0, 8, 8, 42);
  // Low cover in the streets and the plaza: cars, crates, barriers.
  for (const [x, z] of scatter(
    -100,
    -100,
    100,
    100,
    14,
    21,
    (x, z) =>
      Math.hypot(x, z) < 96 &&
      Math.hypot(x, z) > 7 &&
      !lots.some(
        ([lx, lz, w, d]) =>
          Math.abs(x - lx) < w / 2 + 3 && Math.abs(z - lz) < d / 2 + 3,
      ),
  ))
    k.block(
      x,
      z,
      2 + 2 * hash(Math.round(x), 1, 4),
      2 + 2.5 * hash(Math.round(z), 2, 4),
      1.2 + 0.6 * hash(Math.round(x + z), 3, 4),
    );
  // Rocks outside the ring, and on the ridge.
  for (const [x, z] of scatter(
    -HALF,
    -HALF,
    HALF,
    HALF,
    34,
    22,
    (x, z) =>
      Math.hypot(x, z) > 125 && hash(Math.round(x), Math.round(z), 23) < 0.3,
  ))
    k.rock(
      x,
      z,
      8 + 10 * hash(Math.round(x), 4, 6),
      8 + 10 * hash(Math.round(z), 5, 6),
      5 + 8 * hash(Math.round(x + z), 6, 6),
    );
  return {
    id: "apex-town",
    title: "Apex 型の町（尾根に囲まれた街区）",
    ours: false,
    ground: g,
    boxes: k.boxes,
  };
}

/**
 * Apex Legends' kind of ground between POIs: two canyon corridors 40 to 60 m wide between ridges
 * 20 to 34 m high, joined by a pass, rocks at their bends, a small building now and then and a
 * relay tower on the ridge.
 */
function apexCanyon(): Tile {
  const lanes: [number, number][][] = [
    [
      [-260, 150],
      [-120, 120],
      [-30, 60],
      [60, 70],
      [160, 10],
      [260, -10],
    ],
    [
      [-260, -140],
      [-150, -110],
      [-60, -150],
      [40, -100],
      [140, -150],
      [260, -120],
    ],
    // The pass joining them.
    [
      [-30, 60],
      [-20, -20],
      [40, -100],
    ],
  ];
  const g = (x: number, z: number) => {
    let d = Infinity;
    for (const l of lanes)
      d = Math.min(
        d,
        lineDist(x + 10 * fbm(x, z, 60, 31), z + 10 * fbm(x, z, 60, 32), l) -
          (l.length === 3 ? 6 : 0),
      );
    const top = 22 + 12 * (0.5 + 0.5 * fbm(x, z, 120, 33));
    // The floor rolls 3 m; the walls rise over 14 m from 22 m out, steep.
    return 3 * fbm(x, z, 40, 34) + top * sstep(22, 36, d);
  };
  const k = new Kit(g);
  for (const l of lanes)
    for (let s = 1; s < l.length - 1; s++) {
      const [x, z] = l[s];
      k.rock(x + 8, z - 6, 10, 7, 4);
      k.rock(x - 9, z + 7, 6, 9, 3);
    }
  for (const [x, z] of scatter(-HALF, -HALF, HALF, HALF, 26, 41, () => true)) {
    const floor = Math.abs(g(x, z) - 3 * fbm(x, z, 40, 34)) < 2;
    if (floor && hash(Math.round(x), Math.round(z), 42) < 0.55)
      k.rock(
        x,
        z,
        3 + 4 * hash(Math.round(x), 1, 43),
        3 + 4 * hash(Math.round(z), 2, 43),
        1.4 + 1.4 * hash(Math.round(x + z), 3, 43),
      );
  }
  k.house(-120, 120 - 2, 12, 10, 2, 3.6);
  k.house(140, -150 + 2, 14, 10, 1, 3.6);
  k.block(-20, -20, 9, 9, 6);
  k.block(60, -10, 4, 4, 38);
  return {
    id: "apex-canyon",
    title: "Apex 型の間の地面（尾根の間の谷道）",
    ours: false,
    ground: g,
    boxes: k.boxes,
  };
}

/**
 * PUBG's kind of village: thirty-odd one- and two-storey houses along crooked streets on rolling
 * open ground, low walls round the plots, a church tower, and fields round it with tree lines and a
 * few rocks.
 */
function pubgVillage(): Tile {
  const g = (x: number, z: number) =>
    9 * fbm(x, z, 220, 51) + 2 * fbm(x, z, 50, 52);
  const k = new Kit(g);
  const streets: [number, number][][] = [
    [
      [-200, 10],
      [-90, 0],
      [-20, 18],
      [60, 6],
      [200, -20],
    ],
    [
      [-10, -200],
      [-6, -80],
      [-20, 18],
      [-4, 110],
      [20, 220],
    ],
    [
      [-90, 0],
      [-100, -90],
    ],
    [
      [60, 6],
      [80, 100],
    ],
  ];
  const near = (x: number, z: number) =>
    Math.min(...streets.map((l) => lineDist(x, z, l)));
  let n = 0;
  for (const l of streets)
    for (let s = 1; s < l.length; s++) {
      const [ax, az] = l[s - 1],
        [bx, bz] = l[s];
      const len = Math.hypot(bx - ax, bz - az);
      for (let t = 10; t < len - 6; t += 26 + 8 * hash(s, Math.round(t), 53)) {
        const px = ax + ((bx - ax) * t) / len,
          pz = az + ((bz - az) * t) / len;
        if (Math.hypot(px, pz) > 130) continue;
        const nx = -(bz - az) / len,
          nz = (bx - ax) / len;
        for (const side of [-1, 1]) {
          if (hash(Math.round(t), s * side, 54) < 0.18) continue;
          const off = 14 + 4 * hash(Math.round(t), s * side, 55);
          const hx = px + nx * off * side,
            hz = pz + nz * off * side;
          if (near(hx, hz) < 9) continue;
          const w = 9 + 6 * hash(n, 1, 56),
            d = 8 + 5 * hash(n, 2, 56);
          k.house(hx, hz, w, d, hash(n, 3, 56) < 0.45 ? 2 : 1, 3.4);
          // The plot's low wall on its back and sides, a gate to the street.
          const wx = w / 2 + 5,
            wz = d / 2 + 5;
          k.fence(hx - wx, hz + wz, hx + wx, hz + wz, 1.2, 6, 2.5, n);
          k.fence(hx - wx, hz - wz, hx - wx, hz + wz, 1.2, 6, 2.5, n + 1);
          n++;
        }
      }
    }
  k.block(-20, 18 - 16, 12, 22, 9);
  k.block(-20, 18 - 30, 6, 6, 24);
  // The fields: tree lines along field edges, lone trees and rocks.
  for (const [x, z] of scatter(
    -HALF,
    -HALF,
    HALF,
    HALF,
    9,
    57,
    (x, z) =>
      Math.hypot(x, z) > 140 &&
      (Math.abs(((x + 60) % 120) - 60) < 3 ||
        Math.abs(((z + 60) % 140) - 70) < 3),
  ))
    if (hash(Math.round(x), Math.round(z), 58) < 0.6) k.tree(x, z, 10);
  for (const [x, z] of scatter(
    -HALF,
    -HALF,
    HALF,
    HALF,
    50,
    59,
    (x, z) => Math.hypot(x, z) > 140,
  ))
    k.rock(x, z, 3, 3, 1.6);
  for (const [x, z] of scatter(
    -HALF,
    -HALF,
    HALF,
    HALF,
    30,
    60,
    (x, z) => Math.hypot(x, z) < 130 && near(x, z) > 6,
  ))
    if (hash(Math.round(x), 1, 61) < 0.5) k.tree(x, z, 9);
  return {
    id: "pubg-village",
    title: "PUBG 型の村（起伏のある野の家並み）",
    ours: false,
    ground: g,
    boxes: k.boxes,
  };
}

/**
 * Hunt: Showdown's kind of compound: a fenced yard about 120 by 90 m with a barn, houses and sheds,
 * wooden fences with gaps, a creek in a ditch, and woods and brush close round it on low ground.
 */
function huntCompound(): Tile {
  const creek: [number, number][] = [
    [-260, 90],
    [-120, 70],
    [-60, 110],
    [40, 90],
    [140, 130],
    [260, 110],
  ];
  const g = (x: number, z: number) =>
    3 * fbm(x, z, 90, 71) - 2.5 * (1 - sstep(4, 12, lineDist(x, z, creek)));
  const k = new Kit(g);
  const yard = { x0: -60, z0: -50, x1: 60, z1: 40 };
  k.house(-30, -20, 22, 14, 3, 3.4);
  k.house(18, -28, 12, 10, 2, 3.2);
  k.house(36, 6, 10, 9, 2, 3.2);
  k.house(-34, 18, 9, 8, 1, 3.2);
  k.house(4, 22, 14, 6, 1, 3.2);
  k.house(-6, -4, 8, 7, 1, 3.2);
  // The fence round the yard, gaps in it, and fences inside dividing pens.
  k.fence(yard.x0, yard.z0, yard.x1, yard.z0, 1.8, 10, 3, 1);
  k.fence(yard.x0, yard.z1, yard.x1, yard.z1, 1.8, 10, 3, 2);
  k.fence(yard.x0, yard.z0, yard.x0, yard.z1, 1.8, 10, 3, 3);
  k.fence(yard.x1, yard.z0, yard.x1, yard.z1, 1.8, 10, 3, 4);
  k.fence(-10, yard.z0, -10, -10, 1.4, 6, 2, 5);
  k.fence(10, 8, yard.x1, 8, 1.4, 6, 2, 6);
  for (const [x, z] of scatter(
    yard.x0,
    yard.z0,
    yard.x1,
    yard.z1,
    12,
    72,
    () => true,
  ))
    if (hash(Math.round(x), Math.round(z), 73) < 0.3)
      k.block(x, z, 2.5, 1.2, 1.2);
  // Woods and brush outside the yard: trees every 9 m or so, brush between.
  const out = (x: number, z: number) =>
    x < yard.x0 - 12 ||
    x > yard.x1 + 12 ||
    z < yard.z0 - 12 ||
    z > yard.z1 + 12;
  for (const [x, z] of scatter(
    -HALF,
    -HALF,
    HALF,
    HALF,
    10,
    74,
    (x, z) => out(x, z) && lineDist(x, z, creek) > 6,
  ))
    if (hash(Math.round(x), Math.round(z), 75) < 0.6) k.tree(x, z, 12);
  for (const [x, z] of scatter(-HALF, -HALF, HALF, HALF, 11, 76, (x, z) =>
    out(x, z),
  ))
    if (hash(Math.round(x), Math.round(z), 77) < 0.45) k.bush(x, z);
  return {
    id: "hunt-compound",
    title: "Hunt 型の敷地（柵の囲いと林）",
    ours: false,
    ground: g,
    boxes: k.boxes,
  };
}

/**
 * Breath of the Wild's kind of open ground: big landforms that hide what is behind them (hills and
 * ridges seen one after another), a plateau with cliff walls, a tower on a hill as the landmark, a
 * ruin in a hollow and a stable by the road, few buildings and groves of trees.
 */
function botwHills(): Tile {
  const hills: [number, number, number, number][] = [
    [-120, -120, 90, 46],
    [110, -60, 70, 30],
    [-30, 90, 80, 24],
    [150, 150, 60, 18],
    [-180, 120, 50, 16],
  ];
  const plateau = (x: number, z: number) => {
    const r =
      Math.hypot((x + 120) / 1.1, z + 120) * (1 + 0.08 * fbm(x, z, 40, 81));
    return r < 70 ? 46 : 46 * (1 - sstep(70, 78, r));
  };
  const g = (x: number, z: number) => {
    let v = 4 * fbm(x, z, 120, 82);
    for (const [hx, hz, r, h] of hills.slice(1)) {
      // A ridge, longer one way than the other, as the triangle-shaped hills that hide what follows.
      const t = Math.hypot((x - hx) / r, (z - hz) / (r * 0.55));
      if (t < 1) v = Math.max(v, h * (1 - t) ** 1.2);
    }
    return Math.max(v, plateau(x, z));
  };
  const k = new Kit(g);
  // The tower on the east hill's top.
  k.block(110, -60, 7, 7, 55);
  // A ruin in the hollow between the hills: a few broken walls.
  k.wall(30, 30, 52, 30, 5);
  k.wall(30, 30, 30, 50, 3.5);
  k.wall(48, 46, 60, 46, 2.5);
  k.block(56, 36, 6, 6, 7);
  // A stable by the road on the south.
  k.house(-60, 190, 26, 14, 2, 4);
  for (const [x, z] of scatter(
    -HALF,
    -HALF,
    HALF,
    HALF,
    14,
    83,
    (x, z) =>
      fbm(x, z, 70, 84) > 0.25 &&
      Math.abs(g(x, z) - 4 * fbm(x, z, 120, 82)) < 6,
  ))
    k.tree(x, z, 12);
  for (const [x, z] of scatter(-HALF, -HALF, HALF, HALF, 60, 85, () => true))
    k.rock(x, z, 5, 4, 3);
  return {
    id: "botw-hills",
    title: "BotW 型の野（隠す丘と台地、塔）",
    ours: false,
    ground: g,
    boxes: k.boxes,
  };
}

/**
 * Elden Ring's kind of open ground: a walled fort on a rise over a road, towers at its corners and
 * a gate, ruins along the road, a cliff dropping to a lower field on one side, a few trees.
 */
function eldenFort(): Tile {
  const road: [number, number][] = [
    [-260, 170],
    [-120, 140],
    [-40, 80],
    [40, 60],
    [140, 110],
    [260, 90],
  ];
  const g = (x: number, z: number) => {
    const rise = 22 * (1 - sstep(50, 130, Math.hypot(x - 20, (z + 60) * 1.2)));
    const drop = -26 * sstep(140, 152, x + 0.25 * z + 12 * fbm(x, z, 40, 91));
    const v = 5 * fbm(x, z, 110, 92) + rise + drop;
    const r = lineDist(x, z, road);
    return r < 6 ? Math.min(v, 5 * fbm(x, z, 110, 92) + rise * 0.6 + drop) : v;
  };
  const k = new Kit(g);
  // The fort: curtain walls 10 m high round a court 70 by 56 m, towers 20 m at the corners, a keep.
  const [fx0, fz0, fx1, fz1] = [-15, -88, 55, -32];
  k.wall(fx0, fz0, fx1, fz0, 10, 2.5);
  k.wall(fx0, fz0, fx0, fz1, 10, 2.5);
  k.wall(fx1, fz0, fx1, fz1, 10, 2.5);
  k.wall(fx0, fz1, 12, fz1, 10, 2.5);
  k.wall(28, fz1, fx1, fz1, 10, 2.5);
  for (const [x, z] of [
    [fx0, fz0],
    [fx1, fz0],
    [fx0, fz1],
    [fx1, fz1],
  ])
    k.block(x, z, 8, 8, 20);
  k.house(18, -66, 20, 16, 4, 5);
  k.house(-2, -48, 10, 8, 1, 4);
  // Ruins along the road: broken walls and a pillar or two.
  for (const [x, z] of [
    [-150, 150],
    [-60, 110],
    [90, 70],
    [190, 120],
  ]) {
    k.wall(x - 8, z + 12, x + 6, z + 12, 3);
    k.wall(x - 8, z + 12, x - 8, z + 22, 2.4);
    k.block(x + 10, z + 18, 2, 2, 6);
  }
  for (const [x, z] of scatter(
    -HALF,
    -HALF,
    HALF,
    HALF,
    24,
    93,
    (x, z) => lineDist(x, z, road) > 10 && Math.hypot(x - 20, z + 60) > 70,
  ))
    if (hash(Math.round(x), Math.round(z), 94) < 0.35) k.tree(x, z, 11);
  for (const [x, z] of scatter(
    -HALF,
    -HALF,
    HALF,
    HALF,
    50,
    95,
    (x, z) => lineDist(x, z, road) > 10,
  ))
    k.rock(x, z, 4, 4, 2.5);
  return {
    id: "elden-fort",
    title: "エルデンリング型の野（丘の砦と街道）",
    ours: false,
    ground: g,
    boxes: k.boxes,
  };
}

// ---- our own, cut out of the worlds ------------------------------------------------------------

async function ourTiles(): Promise<Tile[]> {
  const { terrainHeight, offshore } =
    await import("../src/ringfall/sim/terrain");
  const { POIS, BOXES } = await import("../src/ringfall/sim/map");
  const cut = (
    id: string,
    title: string,
    at: { x: number; z: number },
  ): Tile => ({
    id,
    title,
    ours: true,
    ground: (x, z) => terrainHeight(x + at.x, z + at.z),
    sea: (x, z) => offshore(x + at.x, z + at.z) > 0,
    // Fences stop bodies, not sight or shots (CLAUDE.md), so they are left out here as in the field tool.
    boxes: BOXES.filter(
      (b) =>
        b.kind !== "fence" &&
        b.x1 > at.x - HALF &&
        b.x0 < at.x + HALF &&
        b.z1 > at.z - HALF &&
        b.z0 < at.z + HALF,
    ).map(
      (b) =>
        [
          b.x0 - at.x,
          b.z0 - at.z,
          b.x1 - at.x,
          b.z1 - at.z,
          b.y0,
          b.h,
          // Rocks are ground cover, as in the archetypes, not buildings.
          b.kind === "rock" ? 2 : 0,
        ] as B,
    ),
  });
  const poi = (id: string) => POIS.find((p) => p.id === id)!;
  const mid = (a: string, b: string) => ({
    x: (poi(a).x + poi(b).x) / 2,
    z: (poi(a).z + poi(b).z) / 2,
  });
  return [
    cut("our-supply", "うち：補給所（ダム湖）", poi("supply")),
    cut("our-quarry", "うち：石切り場（段の穴）", poi("quarry")),
    cut("our-highrise", "うち：高層街（機械都市）", poi("highrise")),
    cut("our-control", "うち：管制センターと背骨（発射場）", {
      x: poi("control").x,
      z: poi("control").z + 90,
    }),
    cut(
      "our-between",
      "うち：拠点の間（補給所と中継所の間）",
      mid("supply", "relay"),
    ),
  ];
}

async function planTile(now: World): Promise<Tile> {
  const w = build(PLANS[0], now);
  const a = w.plan.nodes.supply,
    b = w.plan.nodes.relay;
  const at = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
  return {
    id: "plan-between",
    title: `案1：拠点の間（${w.plan.title.replace(/^案1\s*/, "")}）`,
    ours: true,
    ground: (x, z) => sample(w.ground, x + at.x, z + at.z),
    sea: (x, z) => sample(w.ground, x + at.x, z + at.z) < SEA_Y + 5,
    boxes: w.boxes
      .filter(
        ([x0, z0, x1, z1]) =>
          x1 > at.x - HALF &&
          x0 < at.x + HALF &&
          z1 > at.z - HALF &&
          z0 < at.z + HALF,
      )
      .map(
        ([x0, z0, x1, z1, y0, y1]) =>
          [x0 - at.x, z0 - at.z, x1 - at.x, z1 - at.z, y0, y1, 0] as B,
      ),
  };
}

// ---- the grid ----------------------------------------------------------------------------------

interface Grid {
  t: Tile;
  /** The ground; the top of what stands rooted on it (sight and cover); sea; roofed over; open ground to stand on. */
  g: Float32Array;
  top: Float32Array;
  hard: Float32Array;
  tall: Float32Array;
  sea: Uint8Array;
  roof: Uint8Array;
  built: Uint8Array;
  open: Uint8Array;
  slope: Float32Array;
}
const at = (i: number, j: number) => j * N + i;
const wx = (i: number) => -HALF + (i + 0.5) * C;

function grid(t: Tile): Grid {
  const g = new Float32Array(N * N),
    sea = new Uint8Array(N * N);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const k = at(i, j);
      if (t.sea?.(wx(i), wx(j))) {
        sea[k] = 1;
        g[k] = SEA_Y;
      } else g[k] = t.ground(wx(i), wx(j));
    }
  const top = g.slice(),
    hard = g.slice(),
    // The top of what is built here, floors and roofs above the ground included: a building's height.
    tall = g.slice();
  const roof = new Uint8Array(N * N),
    built = new Uint8Array(N * N);
  for (const [x0, z0, x1, z1, y0, y1, what] of t.boxes) {
    const thick = x1 - x0 >= 1.5 && z1 - z0 >= 1.5;
    for (
      let j = Math.max(0, Math.floor((z0 + HALF) / C));
      j <= Math.min(N - 1, Math.floor((z1 + HALF) / C));
      j++
    )
      for (
        let i = Math.max(0, Math.floor((x0 + HALF) / C));
        i <= Math.min(N - 1, Math.floor((x1 + HALF) / C));
        i++
      ) {
        const k = at(i, j);
        const centre = wx(i) > x0 && wx(i) < x1 && wx(j) > z0 && wx(j) < z1;
        // Rooted: standing on the ground here (a wall, a block, a trunk, a bush), so it hides and covers.
        if (y0 <= g[k] + 1) {
          top[k] = Math.max(top[k], y1);
          if (what !== 1) hard[k] = Math.max(hard[k], y1);
        } else if (thick && centre && what === 0 && y0 > g[k] + EYE)
          roof[k] = 1;
        if (thick && centre && what === 0 && y1 > g[k] + 3) built[k] = 1;
        if (what === 0) tall[k] = Math.max(tall[k], y1);
      }
  }
  const slope = new Float32Array(N * N);
  const open = new Uint8Array(N * N);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const k = at(i, j);
      const hx =
        g[at(Math.min(N - 1, i + 1), j)] - g[at(Math.max(0, i - 1), j)];
      const hz =
        g[at(i, Math.min(N - 1, j + 1))] - g[at(i, Math.max(0, j - 1))];
      slope[k] = Math.hypot(hx, hz) / (2 * C);
      open[k] =
        !sea[k] && top[k] <= g[k] + 0.6 && !roof[k] && slope[k] <= 1 ? 1 : 0;
    }
  return { t, g, top, hard, tall, sea, roof, built, open, slope };
}

/** How far a person standing at `k` sees a person standing, along one bearing, before one is hidden. */
function clearRun(
  G: Grid,
  i0: number,
  j0: number,
  dx: number,
  dz: number,
  max: number,
) {
  const y0 = G.g[at(i0, j0)] + EYE;
  let maxSlope = -Infinity;
  for (let d = C; d <= max; d += C) {
    const i = Math.round(i0 + (dx * d) / C),
      j = Math.round(j0 + (dz * d) / C);
    if (i < 0 || j < 0 || i >= N || j >= N) return d;
    const k = at(i, j);
    const target = (G.g[k] + EYE - y0) / d;
    if (target < maxSlope - 1e-6) return d;
    maxSlope = Math.max(maxSlope, (G.top[k] - y0) / d);
  }
  return max;
}

const median = (a: number[]) => {
  if (!a.length) return 0;
  const s = [...a].sort((p, q) => p - q);
  return s[Math.floor(s.length / 2)];
};
const quant = (a: number[], q: number) => {
  const s = [...a].sort((p, r) => p - r);
  return s[Math.floor((s.length - 1) * q)] ?? 0;
};

function measure(G: Grid) {
  const land: number[] = [];
  for (let k = 0; k < N * N; k++) if (!G.sea[k]) land.push(G.g[k]);
  // Relief: the ground's spread, and its local rise and fall over 40 m.
  const local: number[] = [];
  for (let j = 10; j < N - 10; j += 10)
    for (let i = 10; i < N - 10; i += 10) {
      let lo = Infinity,
        hi = -Infinity;
      for (let b = -10; b < 10; b++)
        for (let a = -10; a < 10; a++) {
          const k = at(i + a, j + b);
          if (G.sea[k]) continue;
          lo = Math.min(lo, G.g[k]);
          hi = Math.max(hi, G.g[k]);
        }
      if (hi > lo) local.push(hi - lo);
    }
  let cliff = 0,
    landN = 0,
    high = 0;
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const k = at(i, j);
      if (G.sea[k]) continue;
      landN++;
      if (G.slope[k] > 1) cliff++;
    }
  // High ground: open ground 6 m or more over the median of the ground within 30 m.
  for (let j = 15; j < N - 15; j += 3)
    for (let i = 15; i < N - 15; i += 3) {
      const k = at(i, j);
      if (!G.open[k]) continue;
      const round: number[] = [];
      for (let b = -15; b <= 15; b += 5)
        for (let a = -15; a <= 15; a += 5)
          if (!G.sea[at(i + a, j + b)]) round.push(G.g[at(i + a, j + b)]);
      if (G.g[k] >= median(round) + 6) high++;
    }
  let openN = 0;
  for (let j = 15; j < N - 15; j += 3)
    for (let i = 15; i < N - 15; i += 3) if (G.open[at(i, j)]) openN++;
  // Buildings: the cells under a roof or a block 2.5 m or more high, gathered into pieces.
  const label = new Int32Array(N * N).fill(-1);
  const pieces: { cells: number; top: number }[] = [];
  for (let k = 0; k < N * N; k++) {
    if (!G.built[k] || label[k] >= 0) continue;
    const id = pieces.length;
    const stack = [k];
    label[k] = id;
    let cells = 0,
      top = 0;
    while (stack.length) {
      const q = stack.pop()!;
      cells++;
      top = Math.max(top, G.tall[q] - G.g[q]);
      const qi = q % N,
        qj = (q - qi) / N;
      for (let b = -1; b <= 1; b++)
        for (let a = -1; a <= 1; a++) {
          const i = qi + a,
            j = qj + b;
          if (i < 0 || j < 0 || i >= N || j >= N) continue;
          const n = at(i, j);
          if (G.built[n] && label[n] < 0) {
            label[n] = id;
            stack.push(n);
          }
        }
    }
    pieces.push({ cells, top });
  }
  const real = pieces
    .map((p, id) => ({ ...p, id }))
    .filter((p) => p.cells * C * C >= 50);
  const keep = new Set(real.map((p) => p.id));
  // The gap from each building to its nearest: a breadth-first spread from them all at once.
  const dist = new Int32Array(N * N).fill(-1),
    owner = new Int32Array(N * N).fill(-1);
  let front: number[] = [];
  for (let k = 0; k < N * N; k++)
    if (label[k] >= 0 && keep.has(label[k])) {
      dist[k] = 0;
      owner[k] = label[k];
      front.push(k);
    }
  const gap = new Map<number, number>();
  for (let d = 0; front.length && d < 100; d++) {
    const next: number[] = [];
    for (const q of front) {
      const qi = q % N,
        qj = (q - qi) / N;
      for (const [a, b] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const i = qi + a,
          j = qj + b;
        if (i < 0 || j < 0 || i >= N || j >= N) continue;
        const n = at(i, j);
        if (dist[n] < 0) {
          dist[n] = d + 1;
          owner[n] = owner[q];
          next.push(n);
        } else if (owner[n] !== owner[q]) {
          const m = (dist[n] + d + 1) * C;
          for (const o of [owner[n], owner[q]])
            gap.set(o, Math.min(gap.get(o) ?? Infinity, m));
        }
      }
    }
    front = next;
  }
  let builtN = 0;
  for (let k = 0; k < N * N; k++)
    if (G.built[k] && keep.has(label[k])) builtN++;
  // Cover and sight on the open ground, every 8 m.
  const sight: number[] = [],
    covered: number[] = [];
  let exposed = 0,
    samples = 0,
    concealed = 0;
  const dirs = Array.from({ length: 16 }, (_, a) => [
    Math.cos((a / 16) * Math.PI * 2),
    Math.sin((a / 16) * Math.PI * 2),
  ]);
  for (let j = 20; j < N - 20; j += 4)
    for (let i = 20; i < N - 20; i += 4) {
      const k = at(i, j);
      if (!G.open[k]) continue;
      samples++;
      let cover = false,
        soft = false;
      for (let b = -4; b <= 4 && !cover; b++)
        for (let a = -4; a <= 4; a++) {
          if (a * a + b * b > 16) continue;
          const n = at(i + a, j + b);
          if (G.hard[n] >= G.g[k] + 1.2) {
            cover = true;
            break;
          }
          if (G.top[n] >= G.g[k] + 1.2) soft = true;
        }
      covered.push(cover ? 1 : 0);
      if (!cover && soft) concealed++;
      const runs = dirs.map(([dx, dz]) => clearRun(G, i, j, dx, dz, 300));
      sight.push(median(runs));
      if (runs.filter((r) => r >= 100).length >= 8) exposed++;
    }
  // Closed or open round the middle: of 360 bearings out from it, those where walking straight out
  // between 90 and 170 m meets a cliff, a wall or a building, and the ways out between them.
  const shut: boolean[] = [];
  for (let a = 0; a < 360; a++) {
    const dx = Math.cos((a * Math.PI) / 180),
      dz = Math.sin((a * Math.PI) / 180);
    let hit = false;
    for (let d = 90; d <= 170 && !hit; d += 1) {
      const i = Math.round((dx * d + HALF) / C - 0.5),
        j = Math.round((dz * d + HALF) / C - 0.5);
      const k = at(i, j);
      if (G.sea[k] || G.slope[k] > 1 || G.hard[k] >= G.g[k] + 2.5 || G.built[k])
        hit = true;
    }
    shut.push(hit);
  }
  // A way out is a run of open bearings 3° or wider; the runs are counted round the circle.
  let ways = 0;
  const start = shut.indexOf(true);
  if (start >= 0)
    for (let s = 0, run = 0; s <= 360; s++) {
      const open = !shut[(start + s) % 360];
      if (open) run++;
      else {
        if (run >= 3) ways++;
        run = 0;
      }
    }
  const closed = shut.filter(Boolean).length / 360;
  return {
    span: quant(land, 0.95) - quant(land, 0.05),
    local: median(local),
    cliff: cliff / landN,
    high: high / Math.max(1, openN),
    buildings: real.length,
    builtShare: (builtN * C * C) / (4 * HALF * HALF),
    gap: median(real.map((p) => gap.get(p.id) ?? 200)),
    height: median(real.map((p) => p.top)),
    tallest: Math.max(0, ...pieces.map((p) => p.top)),
    cover: covered.reduce((s, v) => s + v, 0) / Math.max(1, samples),
    concealed: concealed / Math.max(1, samples),
    sight: median(sight),
    sightFar: quant(sight, 0.9),
    exposed: exposed / Math.max(1, samples),
    closed,
    ways: start < 0 ? -1 : ways,
  };
}

// ---- drawing -----------------------------------------------------------------------------------

const PAGE = `<!doctype html><meta charset="utf-8"><body style="margin:0"><script type="module">
import * as THREE from "/three/build/three.module.js";
const { N, HALF, C } = await (await fetch("/data/meta.json")).json();
const raw = await (await fetch("/data/field.bin")).arrayBuffer();
const ground = new Float32Array(raw, 0, N * N);
const sea = new Uint8Array(raw, N * N * 4, N * N);
const bx = new Float32Array(await (await fetch("/data/boxes.bin")).arrayBuffer());
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
const sky = new THREE.Color().setRGB(0.78, 0.84, 0.9, THREE.SRGBColorSpace);
scene.background = sky;
const lin = (r, g, b) => new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
const pos = new Float32Array(N * N * 3), col = new Float32Array(N * N * 3);
const SAND = lin(212, 198, 168), ROCK = lin(132, 120, 108), SEAC = lin(78, 108, 136);
let lo = Infinity;
for (let k = 0; k < N * N; k++) if (!sea[k]) lo = Math.min(lo, ground[k]);
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
  const k = j * N + i;
  const y = sea[k] ? lo - 4 : ground[k];
  pos.set([-HALF + (i + 0.5) * C, y, -HALF + (j + 0.5) * C], k * 3);
  const gy = (q) => (sea[q] ? lo - 4 : ground[q]);
  const hx = gy(j * N + Math.min(N - 1, i + 1)) - gy(j * N + Math.max(0, i - 1));
  const hz = gy(Math.min(N - 1, j + 1) * N + i) - gy(Math.max(0, j - 1) * N + i);
  const slope = Math.hypot(hx, hz) / (2 * C);
  const t = Math.min(1, Math.max(0, (ground[k] - lo) / 60));
  const c = sea[k] ? SEAC : slope > 1 ? ROCK : new THREE.Color(SAND.r * (1 - 0.25 * t), SAND.g * (1 - 0.2 * t), SAND.b * (1 - 0.08 * t));
  col.set([c.r, c.g, c.b], k * 3);
}
const index = new Uint32Array((N - 1) * (N - 1) * 6);
let n = 0;
for (let j = 0; j + 1 < N; j++) for (let i = 0; i + 1 < N; i++) {
  const a = j * N + i, b = a + 1, c = a + N, d = c + 1;
  index.set([a, c, b, b, c, d], n); n += 6;
}
const geo = new THREE.BufferGeometry();
geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
geo.setIndex(new THREE.BufferAttribute(index, 1));
geo.computeVertexNormals();
// Grid lines every 10 m on the ground, and a band every storey's 4.5 m on the blocks, for scale.
const gridded = (mat, boxes) => {
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\\nvarying vec3 vW;").replace("#include <begin_vertex>", "#include <begin_vertex>\\n#ifdef USE_INSTANCING\\nvW = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;\\n#else\\nvW = (modelMatrix * vec4(transformed, 1.0)).xyz;\\n#endif");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\\nvarying vec3 vW;").replace("#include <color_fragment>", "#include <color_fragment>\\n" + (boxes
      ? "{ float s = abs(fract(vW.y / 4.5) - 0.5); float fw = fwidth(vW.y / 4.5); diffuseColor.rgb *= 1.0 - 0.14 * smoothstep(0.5 - fw * 1.5, 0.5, s); }"
      : "{ vec2 g = abs(fract(vW.xz / 10.0) - 0.5); float e = max(g.x, g.y); float fw = fwidth(vW.x / 10.0) + fwidth(vW.z / 10.0); diffuseColor.rgb *= 1.0 - 0.12 * smoothstep(0.5 - fw * 1.2, 0.5, e); }"));
  };
  return mat;
};
const land = new THREE.Mesh(geo, gridded(new THREE.MeshLambertMaterial({ vertexColors: true }), false));
land.castShadow = land.receiveShadow = true;
scene.add(land);
const nb = bx.length / 7;
const cube = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
const tint = [lin(228, 228, 232), lin(112, 150, 96), lin(150, 138, 124)];
const blocks = new THREE.InstancedMesh(cube, gridded(new THREE.MeshLambertMaterial({ color: 0xffffff }), true), Math.max(1, nb));
const m4 = new THREE.Matrix4();
for (let b = 0; b < nb; b++) {
  const [x0, z0, x1, z1, y0, h, what] = bx.subarray(b * 7, b * 7 + 7);
  m4.makeScale(Math.max(0.2, x1 - x0), Math.max(0.2, h - y0), Math.max(0.2, z1 - z0)).setPosition((x0 + x1) / 2, y0, (z0 + z1) / 2);
  blocks.setMatrixAt(b, m4);
  blocks.setColorAt(b, tint[what] ?? tint[0]);
}
blocks.count = nb;
blocks.castShadow = blocks.receiveShadow = true;
scene.add(blocks);
scene.add(new THREE.HemisphereLight(lin(214, 226, 240), lin(120, 108, 92), 0.95));
const sun = new THREE.DirectionalLight(lin(255, 246, 232), 3.1);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.4;
Object.assign(sun.shadow.camera, { left: -340, right: 340, top: 340, bottom: -340, near: 1, far: 1600 });
sun.target.position.set(0, 0, 0);
sun.position.set(-0.5, 0.75, -0.45).normalize().multiplyScalar(700);
scene.add(sun, sun.target);
window.shot = (v) => {
  renderer.setPixelRatio(1);
  renderer.setSize(v.w, v.h);
  let cam;
  if (v.top) {
    cam = new THREE.OrthographicCamera(-HALF, HALF, HALF, -HALF, 1, 3000);
    cam.position.set(0, 900, 0);
    cam.up.set(0, 0, -1);
    cam.lookAt(0, 0, 0);
    scene.fog = null;
  } else {
    cam = new THREE.PerspectiveCamera(v.fov, v.w / v.h, 0.3, 3000);
    cam.position.set(v.x, v.y, v.z);
    cam.lookAt(v.tx, v.ty, v.tz);
    scene.fog = new THREE.Fog(sky, 300, 1400);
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
  const dir = await mkdtemp(join(tmpdir(), "ringfall-greybox-cmp-"));
  const server = createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url!, "http://x").pathname);
    try {
      if (path === "/")
        res.writeHead(200, { "content-type": "text/html" }).end(PAGE);
      else if (path.startsWith("/three/"))
        res
          .writeHead(200, { "content-type": "text/javascript" })
          .end(await readFile(join("node_modules/three", path.slice(7))));
      else if (path.startsWith("/data/"))
        res.writeHead(200).end(await readFile(join(dir, path.slice(6))));
      else res.writeHead(404).end();
    } catch {
      res.writeHead(404).end();
    }
  }).listen(0);
  const port = (server.address() as { port: number }).port;
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: [
      "--use-gl=angle",
      "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader",
    ],
  });
  const page = await browser.newPage();
  page.on("pageerror", (e) => console.log("pageerror", e.message));
  return {
    async load(G: Grid) {
      const field = Buffer.alloc(N * N * 5);
      Buffer.from(G.g.buffer, G.g.byteOffset, G.g.byteLength).copy(field, 0);
      Buffer.from(G.sea.buffer, G.sea.byteOffset, G.sea.byteLength).copy(
        field,
        N * N * 4,
      );
      await writeFile(join(dir, "field.bin"), field);
      const inside = G.t.boxes.filter(
        ([x0, z0, x1, z1]) =>
          x1 > -HALF && x0 < HALF && z1 > -HALF && z0 < HALF,
      );
      await writeFile(
        join(dir, "boxes.bin"),
        Buffer.from(new Float32Array(inside.flat()).buffer),
      );
      await writeFile(join(dir, "meta.json"), JSON.stringify({ N, HALF, C }));
      await page.goto(`http://localhost:${port}/`);
      await page.waitForFunction(
        () => (window as unknown as { ready?: boolean }).ready,
        null,
        { timeout: 120000 },
      );
    },
    async shot(v: Record<string, number | boolean>) {
      const url = (await page.evaluate(
        (view) =>
          (window as unknown as { shot: (v: unknown) => string }).shot(view),
        v,
      )) as string;
      return Buffer.from(url.slice(url.indexOf(",") + 1), "base64");
    },
    async close() {
      await browser.close();
      server.close();
    },
  };
}

/** The open spot nearest (x, z), searched outward on the grid. */
function openNear(G: Grid, x: number, z: number) {
  const i0 = Math.round((x + HALF) / C - 0.5),
    j0 = Math.round((z + HALF) / C - 0.5);
  for (let r = 0; r < 60; r++)
    for (let b = -r; b <= r; b++)
      for (let a = -r; a <= r; a++) {
        if (Math.max(Math.abs(a), Math.abs(b)) !== r) continue;
        const i = i0 + a,
          j = j0 + b;
        if (i < 0 || j < 0 || i >= N || j >= N) continue;
        if (G.open[at(i, j)]) return { x: wx(i), z: wx(j), y: G.g[at(i, j)] };
      }
  return { x, z, y: G.g[at(i0, j0)] };
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const now = await nowWorld();
  const tiles = [
    ...(await ourTiles()),
    await planTile(now),
    apexTown(),
    apexCanyon(),
    pubgVillage(),
    huntCompound(),
    botwHills(),
    eldenFort(),
  ];
  const draw = !process.env.MEASURE_ONLY;
  const r = draw ? await renderer() : null;
  const rows: string[] = [];
  const shots: Record<string, Buffer[]> = { top: [], air: [], eye: [] };
  for (const t of tiles) {
    const G = grid(t);
    const m = measure(G);
    rows.push(
      [
        t.title,
        `${m.span.toFixed(0)} / ${m.local.toFixed(0)}`,
        `${(m.cliff * 100).toFixed(0)}%`,
        `${(m.high * 100).toFixed(0)}%`,
        `${m.buildings}（${(m.builtShare * 100).toFixed(0)}%）`,
        `${m.gap.toFixed(0)} m`,
        `${m.height.toFixed(0)} / ${m.tallest.toFixed(0)} m`,
        `${(m.cover * 100).toFixed(0)}%${m.concealed > 0.02 ? `（+茂み ${(m.concealed * 100).toFixed(0)}%）` : ""}`,
        `${m.sight.toFixed(0)} / ${m.sightFar.toFixed(0)} m`,
        `${(m.exposed * 100).toFixed(0)}%`,
        m.ways < 0
          ? `0% / どこからでも`
          : `${(m.closed * 100).toFixed(0)}% / ${m.ways}`,
      ].join(" | "),
    );
    console.log(`${t.id}: ${rows.at(-1)}`);
    if (!r) continue;
    await r.load(G);
    const centre = G.g[at(N / 2, N / 2)];
    const label = (png: Buffer, w: number, h: number) =>
      sharp(png)
        .resize(w, h)
        .composite([
          {
            input: Buffer.from(
              `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" font-family="Noto Sans CJK JP"><rect x="8" y="8" width="${14 + t.title.length * 17}" height="32" rx="5" fill="${t.ours ? "#1d4e89" : "#000"}" fill-opacity="0.7"/><text x="16" y="31" font-size="17" fill="#fff">${t.title}</text></svg>`,
            ),
            top: 0,
            left: 0,
          },
        ])
        .toBuffer();
    shots.top.push(
      await label(await r.shot({ top: true, w: 960, h: 960 }), 640, 640),
    );
    // From the south-west, 45° down, 420 m off the middle.
    const d = 420;
    shots.air.push(
      await label(
        await r.shot({
          w: 1280,
          h: 800,
          fov: 50,
          x: -d * 0.6,
          y: centre + d * 0.71,
          z: d * 0.6,
          tx: 0,
          ty: centre,
          tz: 0,
        }),
        800,
        500,
      ),
    );
    // Walking in from the south, 150 m out, looking at the middle.
    const e = openNear(G, 0, 150);
    const tgt = G.g[at(N / 2, N / 2)];
    shots.eye.push(
      await label(
        await r.shot({
          w: 1280,
          h: 720,
          fov: 59,
          x: e.x,
          y: e.y + EYE,
          z: e.z,
          tx: 0,
          ty: e.y + EYE + (tgt - e.y) * 0.25,
          tz: 0,
        }),
        800,
        450,
      ),
    );
  }
  await r?.close();
  console.log(
    `\n| | 高低差 全体/40 m 四方 | 崖 | 見下ろせる地面 | 建物（面積） | 建物の間 | 建物の高さ 真ん中/最高 | 8 m 以内に遮蔽 | 見通し 真ん中/遠い1割 | さらされる地面 | 囲われた方角 / 入り口 |`,
  );
  for (const row of rows) console.log(`| ${row} |`);
  if (!draw) return;
  for (const [view, [w, h]] of Object.entries({
    top: [640, 640],
    air: [800, 500],
    eye: [800, 450],
  }) as [string, [number, number]][]) {
    const cols = 4;
    const list = shots[view];
    const sheetRows = Math.ceil(list.length / cols);
    await sharp({
      create: {
        width: w * cols,
        height: h * sheetRows,
        channels: 3,
        background: "#000",
      },
    })
      .composite(
        list.map((input, n) => ({
          input,
          left: (n % cols) * w,
          top: Math.floor(n / cols) * h,
        })),
      )
      .jpeg({ quality: 80 })
      .toFile(`${OUT}/cmp-${view}.jpg`);
  }
  console.log(`${OUT}/cmp-top.jpg, cmp-air.jpg, cmp-eye.jpg`);
}
main();
