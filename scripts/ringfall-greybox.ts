/**
 * Greybox layouts of the whole RINGFALL world (docs/ringfall/greybox.md): the land as one height
 * field, the POIs carried over from today's world with their buildings as plain blocks, and the
 * ground between shaped for exploring (hills, washes, craters, tiers, the ring's wreck). Each plan
 * is drawn from above and seen in first person at the same spots, next to today's world drawn the
 * same way, and measured with the same numbers, so the plans compare at the level of terrain and
 * layout before anything is built.
 *
 *   npx tsx scripts/ringfall-greybox.ts             every plan and today's world
 *   npx tsx scripts/ringfall-greybox.ts hills now   only those named
 *   MEASURE_ONLY=1 npx tsx scripts/ringfall-greybox.ts   the numbers alone, in seconds
 *
 * Writes docs/ringfall/img/greybox/<plan>-top.jpg and <plan>-<view>.jpg, and prints the numbers.
 * It changes nothing in the game: the plans are sketches to choose between.
 */
import { mkdirSync } from "node:fs";
import sharp from "sharp";
import { WORLD } from "../src/ringfall/sim/config";

const OUT = "docs/ringfall/img/greybox";
/** Metres a cell of the height field. */
const CELL = 4;
const X0 = -1300;
const X1 = 1300;
const Z0 = -1150;
const Z1 = 950;
const GW = (X1 - X0) / CELL;
const GH = (Z1 - Z0) / CELL;
/** Ground steeper than this (rise over run) is a wall, as `STEEP` in terrain.ts. */
const STEEP = 1.0;
const EYE = 1.7;

export type P = { x: number; z: number };
type Region = "reservoir" | "harbor" | "city" | "launch";
const SEA = 1;
const BLOCK = 2;
const PAD = 3;
/** The height the plans give the sea, below any land. */
const SEA_Y = -40;

const NAME: Record<string, string> = {
  supply: "補給所", quarry: "採掘場", relay: "中継塔", station: "観測所", waterworks: "浄水場",
  lodge: "峠の宿舎", smelter: "製錬所", yard: "コンテナヤード", cannery: "缶詰工場", coldstore: "冷凍倉庫", wreck: "難破船",
  carpark: "立体駐車場", highrise: "高層街区", terminal: "中央駅", powerplant: "発電所", robotworks: "ロボット工場",
  control: "管制センター", fuel: "燃料基地", assembly: "組立棟", radar: "追跡レーダー", launchpad: "発射台",
};
const TIER: Record<string, number> = {
  supply: 0, quarry: 1, relay: 1, station: 1, waterworks: 1,
  lodge: 2, smelter: 2, yard: 2, cannery: 2, coldstore: 2, wreck: 3,
  carpark: 1, highrise: 2, terminal: 2, powerplant: 2, robotworks: 3,
  control: 1, fuel: 1, assembly: 2, radar: 2, launchpad: 3,
};
const REGION_OF: Record<string, Region> = {
  supply: "reservoir", quarry: "reservoir", relay: "reservoir", station: "reservoir", waterworks: "reservoir",
  lodge: "harbor", smelter: "harbor", yard: "harbor", cannery: "harbor", coldstore: "harbor", wreck: "harbor",
  carpark: "city", highrise: "city", terminal: "city", powerplant: "city", robotworks: "city",
  control: "launch", fuel: "launch", assembly: "launch", radar: "launch", launchpad: "launch",
};
const REGION_NAME: Record<Region, string> = { reservoir: "ダム湖", harbor: "港湾", city: "機械都市", launch: "発射場" };
/** The links inside each region, as `FRONT_LINKS` has them. */
const INNER: [string, string][] = [
  ["supply", "quarry"], ["supply", "relay"], ["supply", "station"], ["station", "quarry"], ["supply", "waterworks"], ["waterworks", "relay"],
  ["lodge", "yard"], ["lodge", "smelter"], ["yard", "cannery"], ["cannery", "wreck"], ["smelter", "coldstore"], ["coldstore", "wreck"],
  ["carpark", "terminal"], ["terminal", "robotworks"], ["carpark", "highrise"], ["highrise", "terminal"], ["terminal", "powerplant"], ["powerplant", "robotworks"],
  ["control", "assembly"], ["assembly", "launchpad"], ["assembly", "fuel"], ["assembly", "radar"],
];
/** Each region's places in its own frame: u away from where it is entered, v to the right. */
const TEMPLATE: Record<Region, [string, number, number][]> = {
  reservoir: [["supply", 0, 0], ["station", 130, -250], ["waterworks", 120, 250], ["quarry", 340, -190], ["relay", 340, 200]],
  harbor: [["lodge", 0, -150], ["smelter", 30, 170], ["yard", 250, -240], ["cannery", 290, 20], ["coldstore", 270, 270], ["wreck", 500, 90]],
  city: [["carpark", 0, -20], ["highrise", 180, 250], ["terminal", 230, -40], ["powerplant", 420, 190], ["robotworks", 450, -200]],
  launch: [["control", 0, 130], ["fuel", 30, -170], ["assembly", 250, -20], ["radar", 430, 230], ["launchpad", 470, -200]],
};

// ---- noise -------------------------------------------------------------------------------------

const hash = (i: number, j: number, s: number) => {
  let h = (i * 374761393 + j * 668265263 + s * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const smooth = (t: number) => t * t * (3 - 2 * t);
function noise(x: number, z: number, s: number) {
  const i = Math.floor(x);
  const j = Math.floor(z);
  const fx = smooth(x - i);
  const fz = smooth(z - j);
  const a = hash(i, j, s), b = hash(i + 1, j, s), c = hash(i, j + 1, s), d = hash(i + 1, j + 1, s);
  return (a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz) * 2 - 1;
}
const fbm = (x: number, z: number, scale: number, s: number) =>
  noise(x / scale, z / scale, s) * 0.6 + noise((x / scale) * 2.1, (z / scale) * 2.1, s + 1) * 0.3 + noise((x / scale) * 4.3, (z / scale) * 4.3, s + 2) * 0.1;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const sstep = (a: number, b: number, v: number) => smooth(clamp((v - a) / (b - a), 0, 1));

function segDist(p: P, a: P, b: P) {
  const dx = b.x - a.x, dz = b.z - a.z;
  const t = clamp(((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1);
  return { d: Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t), t };
}
function lineDist(p: P, pts: P[]) {
  let best = Infinity;
  for (let k = 0; k + 1 < pts.length; k++) best = Math.min(best, segDist(p, pts[k], pts[k + 1]).d);
  return best;
}
const bearing = (deg: number) => ({ x: Math.sin((deg * Math.PI) / 180), z: -Math.cos((deg * Math.PI) / 180) });

// ---- a plan ------------------------------------------------------------------------------------

export interface Plan {
  id: string;
  title: string;
  nodes: Record<string, P>;
  camp: P;
  /** The macro terrain: sea below 0. */
  base: (x: number, z: number) => number;
  /** Region pairs and how many ways cross between them. */
  joins: [Region, Region, number][];
  /** Ramps down a cliff, as segments from top to foot. */
  ramps?: { a: P; b: P; w: number }[];
  regionLabel: Record<Region, P>;
  order: string;
  /** Hills on the land, a cone each, cut to a cliff on one side where `scarp` names its bearing. */
  hills?: Hill[];
  /** Washes and canyons cut along a line. */
  washes?: Wash[];
  /** Bowls with a low rim. */
  craters?: Crater[];
  /** Today's ground and works carried to the plan beside the POIs (the anchor's shaft). */
  extras?: { from: P; to: P; r: number }[];
  /** Works the plan adds after the POIs are carried over, given the ground. */
  structures?: (g: (x: number, z: number) => number) => Bx[];
  /** Landmarks besides each region's tallest works, by where they stand. */
  landmarks?: P[];
  /** The places worth a detour off the ways, a small ruin each. */
  spots: P[];
}
interface Hill {
  at: P;
  r: number;
  h: number;
  scarp?: number;
}
interface Wash {
  pts: P[];
  /** Half the floor's width. */
  w: number;
  /** How deep it cuts, or the level its floor is cut down to with `floor`. */
  d: number;
  floor?: number;
  /** Rise over run of its sides: under 1 walked, over 1 a cliff. */
  side: number;
}
interface Crater {
  at: P;
  r: number;
  d: number;
}
export type Bx = [number, number, number, number, number, number];
export interface World {
  plan: Plan;
  /** Today's world: its cliffs exactly as the game's own `steepAt()` has them. */
  steep?: Uint8Array;
  /** The ground with the blocks on it (walking and seeing), the ground alone (drawing), and the blocks. */
  h: Float32Array;
  ground: Float32Array;
  boxes: Bx[];
  kind: Uint8Array;
  /** Blocks standing clear of the ground (a girder overhead), walked under but seen against: each cell's spans, bottom then top. */
  over: Map<number, number[]>;
  /** Walls thinner than a cell, which `h` leaves out: each cell's, for sight to be tested against. */
  thin: Map<number, Bx[]>;
  /** Fences: they stop a walker (a way crosses one only at a gate) but neither cover nor sight. */
  fences: Bx[];
  links: { a: string; b: string; cross: boolean }[];
  /** Where each node is walked to: its core, moved with the POI it stands in. */
  cores: Record<string, P>;
}

const frame = (o: P, deg: number, scale = 1) => (u: number, v: number): P => {
  const f = bearing(deg);
  const r = bearing(deg + 90);
  return { x: o.x + (f.x * u + r.x * v) * scale, z: o.z + (f.z * u + r.z * v) * scale };
};
function place(frames: Record<Region, (u: number, v: number) => P>): Record<string, P> {
  const out: Record<string, P> = {};
  for (const r of Object.keys(TEMPLATE) as Region[]) for (const [id, u, v] of TEMPLATE[r]) out[id] = frames[r](u, v);
  return out;
}
const ellipse = (c: P, rx: number, rz: number, deg: number, rn: number): P => {
  const b = bearing(deg);
  return { x: c.x + b.x * rx * rn, z: c.z + b.z * rz * rn };
};
/** How far out of an ellipse a point is, 1 on its edge, wobbled so the coast is not a curve. */
const ellipseR = (x: number, z: number, c: P, rx: number, rz: number, s: number) =>
  Math.hypot((x - c.x) / rx, (z - c.z) / rz) * (1 + 0.06 * fbm(x, z, 260, s));

// The plans share one island and where its regions stand, so they differ in the ground alone: the
// camp on the south shore, the reservoir round it, the launch site west and the city east of the
// middle, the harbor far north. A region is opened by how far it lies from where the player can set
// out (the camp, then rooted holdings), not by a narrow way: every border is wide open ground.
const ISLE = { x: 0, z: -100 };
const isleR = (x: number, z: number, s: number) => ellipseR(x, z, ISLE, 1140, 890, s);
const FRAMES_ALL = {
  reservoir: frame({ x: 0, z: 650 }, 0, 0.95),
  launch: frame({ x: -560, z: 40 }, 270, 0.9),
  city: frame({ x: 560, z: -20 }, 90, 0.9),
  harbor: frame({ x: 0, z: -470 }, 0, 0.85),
};
const CAMP_AT = { x: 0, z: 760 };
const LABELS: Record<Region, P> = { reservoir: { x: 0, z: 560 }, launch: { x: -860, z: -330 }, city: { x: 880, z: -330 }, harbor: { x: 0, z: -980 } };
const JOINS: [Region, Region, number][] = [["reservoir", "launch", 2], ["reservoir", "city", 2], ["reservoir", "harbor", 2], ["launch", "harbor", 1], ["city", "harbor", 1]];
/** Where today's anchor and the tether's shaft stand, carried to each plan as its middle's landmark. */
const ANCHOR_FROM = { x: 0, z: -150 };

/**
 * The places worth a detour, besides the POIs: one on top of each tall hill, one in each crater,
 * one every so often down each wash, and the gaps filled so that nothing on the land is far from
 * the next one. Each is a small ruin (`ruins()`) with a bin's worth to find.
 */
function spotsFor(plan: Omit<Plan, "spots">, spacing: number, seed: number): P[] {
  const out: P[] = [];
  const taken = [...Object.values(plan.nodes), plan.camp, ...(plan.extras ?? []).map((e) => e.to)];
  const free = (p: P, d: number) => taken.every((q) => Math.hypot(q.x - p.x, q.z - p.z) > 150) && out.every((q) => Math.hypot(q.x - p.x, q.z - p.z) > d);
  const land = (p: P) => plan.base(p.x, p.z) > 2 && isleR(p.x, p.z, 3) < 0.93;
  for (const hl of plan.hills ?? []) if (hl.h >= 28 && free(hl.at, 120) && land(hl.at)) out.push(hl.at);
  for (const c of plan.craters ?? []) if (free(c.at, 100) && land(c.at)) out.push(c.at);
  for (const wsh of plan.washes ?? [])
    for (let k = 0; k + 1 < wsh.pts.length; k++) {
      const a = wsh.pts[k], b = wsh.pts[k + 1];
      const l = Math.hypot(b.x - a.x, b.z - a.z);
      for (let s = 0.5; s < 1; s += 0.5) {
        const p = { x: a.x + (b.x - a.x) * s, z: a.z + (b.z - a.z) * s };
        if (l > 120 && free(p, 140) && land(p)) out.push(p);
      }
    }
  for (let z = Z0 + spacing / 2; z < Z1; z += spacing)
    for (let x = X0 + spacing / 2; x < X1; x += spacing) {
      const p = { x: x + (hash(Math.round(x), Math.round(z), seed) - 0.5) * spacing * 0.6, z: z + (hash(Math.round(z), Math.round(x), seed + 1) - 0.5) * spacing * 0.6 };
      if (free(p, spacing * 0.85) && land(p)) out.push(p);
    }
  return out;
}

/** Hills strewn over the land as a jittered grid, clear of the POIs and the camp. */
function hillsFor(nodes: Record<string, P>, avoid: P[], step: number, size: [number, number], height: [number, number], scarps: number, seed: number): Hill[] {
  const out: Hill[] = [];
  for (let z = Z0 + step / 2; z < Z1; z += step)
    for (let x = X0 + step / 2; x < X1; x += step) {
      const u = hash(Math.round(x), Math.round(z), seed);
      const at = { x: x + (u - 0.5) * step * 0.7, z: z + (hash(Math.round(z), Math.round(x), seed + 1) - 0.5) * step * 0.7 };
      const r = size[0] + (size[1] - size[0]) * hash(Math.round(x), Math.round(z), seed + 2);
      if (isleR(at.x, at.z, 3) > 0.9) continue;
      if ([...Object.values(nodes), ...avoid].some((n) => Math.hypot(n.x - at.x, n.z - at.z) < r + 110)) continue;
      const h = height[0] + (height[1] - height[0]) * hash(Math.round(x), Math.round(z), seed + 3);
      out.push({ at, r, h, scarp: hash(Math.round(x), Math.round(z), seed + 4) < scarps ? Math.floor(hash(Math.round(x), Math.round(z), seed + 5) * 360) : undefined });
    }
  return out;
}

const coast = (rn: number) => 4 + 14 * (1 - sstep(0.7, 1, rn));
const lake = (x: number, z: number) => -10 * Math.exp(-((x / 160) ** 2 + ((z - 470) / 95) ** 2));

// Plan "hills": rolling land strewn with hills, tilted mesas and washes, so that the next thing is
// always just over a rise; one landmark in the middle (the anchor's broken shaft on a low dome)
// and each region's own tallest works seen over the hills.
const planHills: Plan = (() => {
  const nodes = place(FRAMES_ALL);
  const centre = { x: 0, z: -110 };
  const p: Omit<Plan, "spots"> = {
    id: "hills",
    title: "案1 起伏の島（丘と涸れ川、真ん中に塔）",
    nodes,
    camp: CAMP_AT,
    base: (x, z) => {
      const rn = isleR(x, z, 3);
      if (rn > 1) return SEA_Y;
      const dome = 30 * Math.exp(-((x / 560) ** 2 + ((z - centre.z) / 420) ** 2));
      return coast(rn) + dome + lake(x, z) + 8 * fbm(x, z, 240, 5) + 2.5 * fbm(x, z, 70, 6);
    },
    hills: hillsFor(nodes, [CAMP_AT, centre], 175, [55, 120], [16, 52], 0.45, 61),
    washes: [
      { pts: [{ x: -90, z: -170 }, { x: -280, z: -300 }, { x: -430, z: -470 }, { x: -620, z: -620 }, { x: -800, z: -760 }], w: 12, d: 11, side: 0.8 },
      { pts: [{ x: 110, z: -190 }, { x: 320, z: -320 }, { x: 500, z: -500 }, { x: 700, z: -660 }], w: 12, d: 11, side: 0.8 },
      { pts: [{ x: -170, z: 20 }, { x: -340, z: 110 }, { x: -380, z: 300 }, { x: -340, z: 520 }, { x: -400, z: 720 }], w: 10, d: 9, side: 0.8 },
      { pts: [{ x: 170, z: 10 }, { x: 330, z: 140 }, { x: 370, z: 380 }, { x: 330, z: 600 }, { x: 390, z: 760 }], w: 10, d: 9, side: 0.8 },
    ],
    craters: [{ at: { x: -560, z: -470 }, r: 55, d: 14 }, { at: { x: 560, z: -500 }, r: 55, d: 14 }, { at: { x: -330, z: -730 }, r: 45, d: 12 }],
    extras: [{ from: ANCHOR_FROM, to: centre, r: 125 }],
    joins: JOINS,
    regionLabel: LABELS,
    order: "ダム湖 → 発射場・機械都市（野営地から800 m）→ 港湾（1.3 km、根づいた拠点から）",
  };
  return { ...p, spots: spotsFor(p, 190, 71) };
})();

// The fallen ring's arc, as a quadratic curve across the island from the south-west shore to the
// north-east one, through the anchor it once stood on.
const RING_A = { x: -1250, z: 420 }, RING_B = { x: -60, z: -160 }, RING_C = { x: 1250, z: -700 };
const ringAt = (t: number): P => ({
  x: (1 - t) ** 2 * RING_A.x + 2 * (1 - t) * t * RING_B.x + t * t * RING_C.x,
  z: (1 - t) ** 2 * RING_A.z + 2 * (1 - t) * t * RING_B.z + t * t * RING_C.z,
});
const RING_PTS = Array.from({ length: 41 }, (_, k) => ringAt(k / 40));

// Plan "ring": the ring's wreck lies across the whole island, high on its own legs over most of its
// length and walked under anywhere; where it struck it left craters and a long scar, a lower land
// of hollows under it. Its back, broken and leaning in places, is the high ground to climb.
const planRing: Plan = (() => {
  const nodes = place(FRAMES_ALL);
  const centre = { x: 0, z: -170 };
  const scar = RING_PTS.map((q, k) => {
    const a = RING_PTS[Math.max(0, k - 1)], b = RING_PTS[Math.min(40, k + 1)];
    const l = Math.hypot(b.x - a.x, b.z - a.z);
    return { x: q.x - ((b.z - a.z) / l) * 75, z: q.z + ((b.x - a.x) / l) * 75 };
  });
  const craters: Crater[] = [];
  for (const t of [0.16, 0.34, 0.62, 0.8]) {
    const at = ringAt(t);
    if (Object.values(nodes).every((n) => Math.hypot(n.x - at.x, n.z - at.z) > 200)) craters.push({ at, r: 85, d: 18 });
  }
  const p: Omit<Plan, "spots"> = {
    id: "ring",
    title: "案2 落ちた環（島を横切る環の残骸と、その傷あと）",
    nodes,
    camp: CAMP_AT,
    base: (x, z) => {
      const rn = isleR(x, z, 9);
      if (rn > 1) return SEA_Y;
      const dome = 24 * Math.exp(-((x / 620) ** 2 + ((z - centre.z) / 460) ** 2));
      return coast(rn) + dome + lake(x, z) + 7 * fbm(x, z, 230, 15) + 2.5 * fbm(x, z, 70, 16);
    },
    hills: hillsFor(nodes, [CAMP_AT, centre, ...RING_PTS], 230, [50, 100], [12, 34], 0.35, 81),
    washes: [{ pts: scar, w: 22, d: 10, side: 0.7 }],
    craters,
    extras: [{ from: ANCHOR_FROM, to: centre, r: 125 }],
    structures: (g) => ringWreck(g, [...Object.values(nodes), centre]),
    landmarks: [0.2, 0.4, 0.6, 0.8].map(ringAt),
    joins: JOINS,
    regionLabel: LABELS,
    order: "ダム湖 → 発射場・機械都市 → 港湾（環の下をくぐってどこからでも）",
  };
  return { ...p, spots: spotsFor(p, 200, 91) };
})();

/**
 * The ring's girder along its arc: 22 m across, its belly 18 to 30 m over the ground on legs, with
 * pieces leaning down to the ground (walked up onto its back), lying on it, and gaps; broken off
 * wherever it would cross a POI.
 */
function ringWreck(g: (x: number, z: number) => number, keep: P[]): Bx[] {
  const out: Bx[] = [];
  const N = 420;
  let s = 0;
  for (let k = 0; k < N; k++) {
    const q = ringAt(k / N), n = ringAt((k + 1) / N);
    s += Math.hypot(n.x - q.x, n.z - q.z);
    if (isleR(q.x, q.z, 9) > 0.98) continue;
    if (keep.some((c) => Math.hypot(c.x - q.x, c.z - q.z) < 125)) continue;
    const phase = s % 420;
    const ground = g(q.x, q.z);
    const belly = ground + 20 + 8 * Math.sin(s / 170);
    const half = 11;
    if (phase > 380) continue; // a gap
    if (phase > 300) {
      // Lying on the ground: a wall to go round, its back a long low block.
      out.push([q.x - half, q.z - half, q.x + half, q.z + half, ground - 2, ground + 12]);
      continue;
    }
    if (phase > 250) {
      // Leaning: from the ground up to the girder's height.
      const t = (phase - 250) / 50;
      out.push([q.x - half, q.z - half, q.x + half, q.z + half, ground - 2, ground + 2 + (belly + 12 - ground) * (1 - t)]);
      continue;
    }
    out.push([q.x - half, q.z - half, q.x + half, q.z + half, belly, belly + 12]);
    if (k % 18 === 0) out.push([q.x - 4, q.z - 4, q.x + 4, q.z + 4, ground - 1, belly]);
  }
  return out;
}

// Plan "steps": the land in tiers. The reservoir's basin and the harbor's shore low; the launch
// site on a high plateau, the city on a terrace, an upland in the middle cut through by two
// canyons. Every edge is a cliff broken by wide ramps every 200 m or so, so going up is a choice
// made anywhere, and the top of each edge is a view over the tier below.
const UPLAND = { c: { x: 0, z: -170 }, rx: 320, rz: 180, top: 34 };
const MESA = { c: { x: -810, z: 40 }, rx: 360, rz: 360, top: 40 };
const TERRACE = { c: { x: 800, z: 0 }, rx: 330, rz: 320, top: 22 };
const TIERS = [UPLAND, MESA, TERRACE];
const tierRn = (x: number, z: number, t: (typeof TIERS)[number], s: number) => ellipseR(x, z, t.c, t.rx, t.rz, s);
const planSteps: Plan = (() => {
  const nodes = place(FRAMES_ALL);
  const ramps: { a: P; b: P; w: number }[] = [];
  TIERS.forEach((t, n) => {
    for (let deg = 15 + n * 10; deg < 375; deg += 34) {
      const a = ellipse(t.c, t.rx, t.rz, deg, 0.74), b = ellipse(t.c, t.rx, t.rz, deg, 1.1);
      const why = isleR(b.x, b.z, 21) > 0.9 ? "sea" : TIERS.some((o) => o !== t && tierRn(b.x, b.z, o, 31) < 1.0) ? "tier" : Object.values(nodes).some((q) => Math.hypot(q.x - b.x, q.z - b.z) < 80) ? "node" : "";
      if (why) continue;
      ramps.push({ a, b, w: 24 });
    }
  });
  const canyons: Wash[] = [
    { pts: [{ x: -170, z: 60 }, { x: -140, z: -80 }, { x: -200, z: -230 }, { x: -150, z: -400 }], w: 26, d: 0, floor: 12, side: 2.4 },
    { pts: [{ x: 190, z: 50 }, { x: 150, z: -120 }, { x: 210, z: -260 }, { x: 170, z: -400 }], w: 26, d: 0, floor: 12, side: 2.4 },
    { pts: [{ x: -700, z: -260 }, { x: -760, z: -80 }, { x: -880, z: 60 }, { x: -1000, z: 200 }], w: 14, d: 0, floor: 30, side: 0.9 },
  ];
  const p: Omit<Plan, "spots"> = {
    id: "steps",
    title: "案3 段々の台地（高さの違う台地、切り込む峡谷）",
    nodes,
    camp: CAMP_AT,
    base: (x, z) => {
      const rn = isleR(x, z, 21);
      if (rn > 1) return SEA_Y;
      let v = coast(rn) * 0.8 + lake(x, z) + 6 * fbm(x, z, 230, 22) + 2 * fbm(x, z, 70, 23);
      for (const t of TIERS) v = Math.max(v, coast(rn) * 0.8 + t.top * (1 - sstep(0.965, 1.0, tierRn(x, z, t, 31))) + 4 * fbm(x, z, 160, 24));
      return v;
    },
    hills: hillsFor(nodes, [CAMP_AT, ...TIERS.map((t) => t.c)], 240, [45, 90], [10, 24], 0.3, 101).filter((hl) => TIERS.every((t) => tierRn(hl.at.x, hl.at.z, t, 31) > 1.15)),
    washes: canyons,
    ramps,
    joins: JOINS,
    regionLabel: LABELS,
    order: "ダム湖 → 機械都市（段丘）→ 発射場（高い台地）→ 港湾（台地の向こう）",
  };
  return { ...p, spots: spotsFor(p, 200, 111) };
})();

export const PLANS = [planHills, planRing, planSteps];

// ---- building a plan's field -------------------------------------------------------------------

const idx = (i: number, j: number) => j * GW + i;
const cx = (i: number) => X0 + (i + 0.5) * CELL;
const cz = (j: number) => Z0 + (j + 0.5) * CELL;

function crossLinks(plan: Plan): [string, string][] {
  const out: [string, string][] = [];
  for (const [ra, rb, n] of plan.joins) {
    const pairs: [string, string, number][] = [];
    for (const a of Object.keys(plan.nodes)) for (const b of Object.keys(plan.nodes)) {
      if (REGION_OF[a] !== ra || REGION_OF[b] !== rb) continue;
      pairs.push([a, b, Math.hypot(plan.nodes[a].x - plan.nodes[b].x, plan.nodes[a].z - plan.nodes[b].z)]);
    }
    pairs.sort((p, q) => p[2] - q[2]);
    const used = new Set<string>();
    for (const [a, b] of pairs) {
      if (out.filter(([x, y]) => REGION_OF[x] === ra && REGION_OF[y] === rb).length >= n) break;
      if (used.has(a) || used.has(b)) continue;
      used.add(a);
      used.add(b);
      out.push([a, b]);
    }
  }
  return out;
}

export function build(plan: Plan, src: World): World {
  const h = new Float32Array(GW * GH);
  const kind = new Uint8Array(GW * GH);
  const cross = crossLinks(plan);
  const links = [...INNER.map(([a, b]) => ({ a, b, cross: false })), { a: "camp", b: "supply", cross: false }, ...cross.map(([a, b]) => ({ a, b, cross: true }))];
  for (let j = 0; j < GH; j++)
    for (let i = 0; i < GW; i++) {
      const x = cx(i), z = cz(j);
      const b = plan.base(x, z);
      let v = b;
      if (b > SEA_Y) {
        let up = 0;
        for (const hl of plan.hills ?? []) {
          const dx = x - hl.at.x, dz = z - hl.at.z;
          if (Math.abs(dx) > hl.r * 1.3 || Math.abs(dz) > hl.r * 1.3) continue;
          const t = (Math.hypot(dx, dz) / hl.r) * (1 + 0.16 * fbm(x, z, 60, 33));
          if (t >= 1) continue;
          let top = hl.h * Math.min(1, (1 - t) * 1.25);
          if (hl.scarp !== undefined) {
            // The scarp: the cone cut off a third of the way out over a quarter of its round.
            const a = ((Math.atan2(dx, -dz) * 180) / Math.PI - hl.scarp + 540) % 360 - 180;
            const cut = 1 - sstep(40, 70, Math.abs(a));
            top *= 1 - cut * sstep(0.3, 0.42, t);
          }
          up = Math.max(up, top);
        }
        v += up;
        for (const ws of plan.washes ?? []) {
          const d = lineDist({ x: x + 14 * fbm(x, z, 90, 43), z: z + 14 * fbm(x, z, 90, 44) }, ws.pts);
          const reach = ws.w + (ws.floor !== undefined ? 80 : ws.d) / ws.side;
          if (d > reach) continue;
          const wall = Math.max(0, d - ws.w) * ws.side;
          v = ws.floor !== undefined ? Math.min(v, ws.floor + wall) : v - Math.max(0, ws.d - wall);
        }
        for (const c of plan.craters ?? []) {
          const d = Math.hypot(x - c.at.x, z - c.at.z) / c.r;
          if (d < 1) v -= c.d * (1 - d * d);
          else if (d < 1.5) v += c.d * 0.3 * (1 - Math.abs(d - 1.2) / 0.3) * (d < 1.2 ? (d - 1) / 0.2 : 1);
        }
      }
      for (const r of plan.ramps ?? []) {
        const { d, t } = segDist({ x, z }, r.a, r.b);
        // The ramp is laid as a road is: cut down into the cliff's top and built up over its foot,
        // so its slope is even all the way down.
        if (d < r.w && t > 0 && t < 1) v = plan.base(r.a.x, r.a.z) + (plan.base(r.b.x, r.b.z) - plan.base(r.a.x, r.a.z)) * t;
      }
      h[idx(i, j)] = v;
      kind[idx(i, j)] = b <= SEA_Y ? SEA : 0;
    }
  // Today's POIs carried over whole, ground and buildings, each moved to its place in the plan and
  // lifted to the plan's ground there (as an area's frame is moved in areas.ts), and the extras.
  const boxes: Bx[] = [];
  const fences: Bx[] = [];
  flatten(h, kind, plan.camp, 30);
  for (const id of Object.keys(plan.nodes)) transplant(h, kind, boxes, fences, src, src.plan.nodes[id], plan.nodes[id], id === "supply" ? 130 : 105);
  for (const e of plan.extras ?? []) transplant(h, kind, boxes, fences, src, e.from, e.to, e.r);
  const ground = h.slice();
  const g = (x: number, z: number) => sample(ground, x, z);
  boxes.push(...(plan.structures?.(g) ?? []));
  for (const s of plan.spots) boxes.push(...ruins(s, g));
  const { over, thin } = mark(h, kind, boxes);
  const cores: Record<string, P> = {};
  for (const id of Object.keys(plan.nodes)) {
    const from = src.plan.nodes[id], to = plan.nodes[id], c = src.cores[id] ?? from;
    cores[id] = { x: c.x + to.x - from.x, z: c.z + to.z - from.z };
  }
  return { plan, h, ground, boxes, kind, over, thin, fences, links, cores };
}

/** A spot's ruin: a few walls round a yard, now and then a lookout tower, from a hash of where it is. */
function ruins(at: P, g: (x: number, z: number) => number): Bx[] {
  const u = hash(Math.round(at.x), Math.round(at.z), 7);
  const y = g(at.x, at.z) - 0.5;
  const out: Bx[] = [];
  const wall = (x0: number, z0: number, x1: number, z1: number, hgt: number) => out.push([at.x + x0, at.z + z0, at.x + x1, at.z + z1, y, y + hgt]);
  wall(-9, -9, 9, -8.4, 3.2 + 2 * u);
  wall(-9, -9, -8.4, 4, 2.6 + 2 * u);
  if (u > 0.3) wall(4, 8.4, 9, 9, 2.2);
  if (u > 0.55) out.push([at.x + 2, at.z - 6, at.x + 7, at.z - 1, y, y + 9 + 9 * u]);
  else out.push([at.x - 3, at.z - 2, at.x + 3, at.z + 2.4, y, y + 2.6]);
  return out;
}

/** Carries the ground within `r` of `from` in today's world, and the boxes standing on it, to `to`. */
function transplant(h: Float32Array, kind: Uint8Array, boxes: Bx[], fences: Bx[], src: World, from: P, to: P, r: number) {
  let rim = 0, nr = 0;
  for (let a = 0; a < 48; a++) {
    const p = { x: from.x + Math.cos((a / 48) * Math.PI * 2) * r, z: from.z + Math.sin((a / 48) * Math.PI * 2) * r };
    const k = idx(clamp(Math.floor((p.x - X0) / CELL), 0, GW - 1), clamp(Math.floor((p.z - Z0) / CELL), 0, GH - 1));
    if (src.kind[k] === SEA) continue;
    rim += src.ground[k];
    nr++;
  }
  rim /= nr || 1;
  const level = Math.max(1, sample(h, to.x, to.z));
  const dy = level - rim;
  const B = 30;
  const ci = Math.round((to.x - X0) / CELL), cj = Math.round((to.z - Z0) / CELL);
  const span = Math.ceil((r + B) / CELL);
  for (let j = cj - span; j <= cj + span; j++)
    for (let i = ci - span; i <= ci + span; i++) {
      if (i < 0 || j < 0 || i >= GW || j >= GH || kind[idx(i, j)] === SEA) continue;
      const d = Math.hypot(cx(i) - to.x, cz(j) - to.z);
      if (d > r + B) continue;
      const sx = cx(i) - to.x + from.x, sz = cz(j) - to.z + from.z;
      if (sx < X0 || sz < Z0 || sx >= X1 || sz >= Z1) continue;
      const sk = idx(Math.floor((sx - X0) / CELL), Math.floor((sz - Z0) / CELL));
      if (src.kind[sk] === SEA) continue;
      const t = d < r ? 1 : 1 - sstep(r, r + B, d);
      const k = idx(i, j);
      h[k] = h[k] * (1 - t) + (src.ground[sk] + dy) * t;
      if (d < r) kind[k] = PAD;
    }
  const ox = to.x - from.x, oz = to.z - from.z;
  for (const [list, into] of [[src.boxes, boxes], [src.fences, fences]] as const)
    for (const [x0, z0, x1, z1, y0, y1] of list)
      if (Math.hypot((x0 + x1) / 2 - from.x, (z0 + z1) / 2 - from.z) < r) into.push([x0 + ox, z0 + oz, x1 + ox, z1 + oz, y0 + dy, y1 + dy]);
}

/**
 * Closes the cells a box stands on, as a wall to walk round and a top to see over. A wall thinner
 * than 1.5 m closes no cell (a walker steps through it where `thinWalls()` finds no door), but it
 * is kept by the cells it crosses, so sight is still stopped by it (`thinCut()`).
 */
function mark(h: Float32Array, kind: Uint8Array, boxes: Bx[]) {
  const over = new Map<number, number[]>();
  const thin = new Map<number, Bx[]>();
  for (const b of boxes) {
    const [x0, z0, x1, z1, y0, y1] = b;
    if (x1 - x0 < 1.5 || z1 - z0 < 1.5) {
      for (let j = Math.floor((z0 - Z0) / CELL); j <= Math.floor((z1 - Z0) / CELL); j++)
        for (let i = Math.floor((x0 - X0) / CELL); i <= Math.floor((x1 - X0) / CELL); i++) {
          if (i < 0 || j < 0 || i >= GW || j >= GH) continue;
          const k = idx(i, j);
          const s = thin.get(k);
          if (s) s.push(b);
          else thin.set(k, [b]);
        }
      continue;
    }
    for (let j = Math.floor((z0 - Z0) / CELL); j <= Math.floor((z1 - Z0) / CELL); j++)
      for (let i = Math.floor((x0 - X0) / CELL); i <= Math.floor((x1 - X0) / CELL); i++) {
        if (i < 0 || j < 0 || i >= GW || j >= GH) continue;
        const k = idx(i, j);
        if (kind[k] === SEA || y1 < h[k] + WORLD.stepUp) continue;
        if (y0 > h[k] + 2.5) {
          const s = over.get(k);
          if (s) s.push(y0, y1);
          else over.set(k, [y0, y1]);
          continue;
        }
        h[k] = Math.max(h[k], y1);
        kind[k] = BLOCK;
      }
  }
  return { over, thin };
}

/** A POI's ground pressed flat round its middle. */
function flatten(h: Float32Array, kind: Uint8Array, c: P, r: number) {
  const level = Math.max(1, sample(h, c.x, c.z));
  const ci = Math.round((c.x - X0) / CELL), cj = Math.round((c.z - Z0) / CELL);
  const span = Math.ceil((r + 45) / CELL);
  for (let j = cj - span; j <= cj + span; j++)
    for (let i = ci - span; i <= ci + span; i++) {
      if (i < 0 || j < 0 || i >= GW || j >= GH) continue;
      const d = Math.hypot(cx(i) - c.x, cz(j) - c.z);
      if (d > r + 45) continue;
      const w = 1 - sstep(r, r + 45, d);
      const k = idx(i, j);
      h[k] = h[k] + (level - h[k]) * w;
      if (d < r) kind[k] = PAD;
    }
}

export function sample(h: Float32Array, x: number, z: number) {
  const fx = (x - X0) / CELL - 0.5, fz = (z - Z0) / CELL - 0.5;
  const i = clamp(Math.floor(fx), 0, GW - 2), j = clamp(Math.floor(fz), 0, GH - 2);
  const tx = clamp(fx - i, 0, 1), tz = clamp(fz - j, 0, 1);
  const a = h[idx(i, j)], b = h[idx(i + 1, j)], c = h[idx(i, j + 1)], d = h[idx(i + 1, j + 1)];
  return a + (b - a) * tx + (c - a) * tz + (a - b - c + d) * tx * tz;
}

// ---- today's world, drawn the same way ----------------------------------------------------------

export async function nowWorld(): Promise<World> {
  const { terrainHeight, offshore, steepAt } = await import("../src/ringfall/sim/terrain");
  const { POIS, BOXES, CAMP, FRONT_LINKS, DECKS, FRAMES, NODES } = await import("../src/ringfall/sim/map");
  const h = new Float32Array(GW * GH);
  const kind = new Uint8Array(GW * GH);
  for (let j = 0; j < GH; j++)
    for (let i = 0; i < GW; i++) {
      const x = cx(i), z = cz(j);
      const k = idx(i, j);
      if (offshore(x, z) > 0) {
        h[k] = SEA_Y;
        kind[k] = SEA;
      } else h[k] = terrainHeight(x, z);
    }
  const ground = h.slice();
  const boxes: Bx[] = BOXES.filter((b) => b.kind !== "fence").map((b) => [b.x0, b.z0, b.x1, b.z1, b.y0, b.h]);
  const fences: Bx[] = BOXES.filter((b) => b.kind === "fence").map((b) => [b.x0, b.z0, b.x1, b.z1, b.y0, b.h]);
  const { over, thin } = mark(h, kind, boxes);
  const nodes: Record<string, P> = {};
  for (const p of POIS) if (p.id in NAME) nodes[p.id] = { x: p.x, z: p.z };
  // A node is walked to at its core, which a raid takes; the middle of some (the assembly building's)
  // is inside a hall with no door on that side.
  const cores: Record<string, P> = {};
  for (const n of NODES) if (n.id in nodes) cores[n.id] = { x: n.core.x, z: n.core.z };
  // Today's places off the POIs: the hamlets, outposts and towns.
  const ids = new Set<string>(POIS.map((p) => p.id));
  const spots = Object.entries(FRAMES).filter(([k]) => !ids.has(k) && !k.startsWith("area:")).map(([, v]) => ({ x: v.x, z: v.z }));
  const regions: Record<Region, P> = { reservoir: { x: -60, z: 260 }, harbor: { x: 0, z: -620 }, city: { x: 880, z: -40 }, launch: { x: -980, z: -40 } };
  const plan: Plan = {
    id: "now",
    title: "今のマップ",
    nodes,
    camp: { x: (CAMP.gate.x0 + CAMP.gate.x1) / 2, z: CAMP.gate.z - 10 },
    base: () => 0,
    joins: [],
    spots,
    regionLabel: regions,
    order: "ダム湖から3地域へ同時に（地域をまたぐつながり6本）",
  };
  const links = FRONT_LINKS.map(([a, b]) => ({ a, b, cross: a !== "camp" && REGION_OF[a] !== REGION_OF[b] }));
  const steep = new Uint8Array(GW * GH);
  for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) if (steepAt(cx(i), cz(j))) steep[idx(i, j)] = 1;
  // The bridges' decks are ground to the game's path finding, so they are here.
  for (const d of DECKS)
    for (let j = Math.ceil((d.z0 - Z0) / CELL - 0.5); cz(j) <= d.z1; j++)
      for (let i = Math.ceil((d.x0 - X0) / CELL - 0.5); cx(i) <= d.x1; i++) {
        if (i < 0 || j < 0 || i >= GW || j >= GH) continue;
        const k = idx(i, j);
        h[k] = d.y;
        kind[k] = 0;
        steep[k] = 0;
      }
  return { plan, h, ground, boxes, kind, over, thin, fences, links, steep, cores };
}

// ---- walking and seeing ------------------------------------------------------------------------

const NB = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
/** Cells whose ground, measured across both axes, is steeper than STEEP: cliffs, as `steepAt()` has them. */
const STEEPS = new WeakMap<World, Uint8Array>();
function steepCells(w: World) {
  let s = w.steep ?? STEEPS.get(w);
  if (s) return s;
  s = new Uint8Array(GW * GH);
  const g = w.ground;
  for (let j = 1; j < GH - 1; j++)
    for (let i = 1; i < GW - 1; i++) {
      const k = idx(i, j);
      const dx = (g[idx(i + 1, j)] - g[idx(i - 1, j)]) / (2 * CELL);
      const dz = (g[idx(i, j + 1)] - g[idx(i, j - 1)]) / (2 * CELL);
      if (Math.hypot(dx, dz) > STEEP) s[k] = 1;
    }
  STEEPS.set(w, s);
  return s;
}
function walkable(w: World, k: number) {
  return w.kind[k] !== SEA && w.kind[k] !== BLOCK && !steepCells(w)[k];
}
/**
 * Walls too thin to close a 4 m cell (thinner than 1.5 m across, but longer than that) by the cells
 * they run through, those that stop a standing person there: a step between two cells may not cross
 * one, so a way never passes through a wall but still goes through a door or a gate in it.
 */
const THIN = new WeakMap<World, Map<number, Bx[]>>();
function thinWalls(w: World) {
  let m = THIN.get(w);
  if (m) return m;
  m = new Map();
  for (const b of [...w.boxes, ...w.fences]) {
    const [x0, z0, x1, z1, y0, y1] = b;
    const thin = x1 - x0 < 1.5 || z1 - z0 < 1.5;
    if (!thin || (x1 - x0 < 1.5 && z1 - z0 < 1.5)) continue;
    for (let j = Math.floor((z0 - Z0) / CELL); j <= Math.floor((z1 - Z0) / CELL); j++)
      for (let i = Math.floor((x0 - X0) / CELL); i <= Math.floor((x1 - X0) / CELL); i++) {
        if (i < 0 || j < 0 || i >= GW || j >= GH) continue;
        const k = idx(i, j);
        const g = w.h[k];
        if (y0 > g + 2.5 || y1 < g + WORLD.stepUp) continue;
        const list = m.get(k);
        if (list) list.push(b);
        else m.set(k, [b]);
      }
  }
  THIN.set(w, m);
  return m;
}
/** Whether the step from cell `k` to cell `n` (centre to centre) passes through a thin wall. */
function throughWall(w: World, k: number, n: number) {
  const m = thinWalls(w);
  const a = m.get(k), b = m.get(n);
  if (!a && !b) return false;
  const ax = cx(k % GW), az = cz(Math.floor(k / GW));
  const dx = cx(n % GW) - ax, dz = cz(Math.floor(n / GW)) - az;
  for (const list of [a, b])
    for (const [x0, z0, x1, z1] of list ?? []) {
      // The segment against the box's footprint, slab by slab.
      let t0 = 0, t1 = 1;
      for (const [o, d, lo, hi] of [[ax, dx, x0, x1], [az, dz, z0, z1]]) {
        if (Math.abs(d) < 1e-9) {
          if (o < lo || o > hi) t0 = 2;
        } else {
          let u = (lo - o) / d, v = (hi - o) / d;
          if (u > v) [u, v] = [v, u];
          t0 = Math.max(t0, u);
          t1 = Math.min(t1, v);
        }
      }
      if (t0 <= t1) return true;
    }
  return false;
}
function nearestWalkable(w: World, p: P) {
  const ci = Math.round((p.x - X0) / CELL - 0.5), cj = Math.round((p.z - Z0) / CELL - 0.5);
  for (let r = 0; r < 30; r++)
    for (let j = cj - r; j <= cj + r; j++)
      for (let i = ci - r; i <= ci + r; i++) if (i >= 0 && j >= 0 && i < GW && j < GH && walkable(w, idx(i, j))) return idx(i, j);
  return idx(ci, cj);
}
/** A* over the cells, stepping only where the rise is walkable. */
function walk(w: World, a: P, b: P): P[] | null {
  const s = nearestWalkable(w, a), t = nearestWalkable(w, b);
  const g = new Float32Array(GW * GH).fill(Infinity);
  const from = new Int32Array(GW * GH).fill(-1);
  const heap: number[] = [];
  const f: number[] = [];
  const ti = t % GW, tj = Math.floor(t / GW);
  const est = (k: number) => Math.hypot((k % GW) - ti, Math.floor(k / GW) - tj) * CELL;
  const push = (k: number, v: number) => {
    heap.push(k);
    f.push(v);
    let n = heap.length - 1;
    while (n > 0) {
      const p = (n - 1) >> 1;
      if (f[p] <= f[n]) break;
      [heap[p], heap[n]] = [heap[n], heap[p]];
      [f[p], f[n]] = [f[n], f[p]];
      n = p;
    }
  };
  const pop = () => {
    const top = heap[0];
    const lk = heap.pop()!, lf = f.pop()!;
    if (heap.length) {
      heap[0] = lk;
      f[0] = lf;
      let n = 0;
      for (;;) {
        const l = 2 * n + 1, r = l + 1;
        let m = n;
        if (l < heap.length && f[l] < f[m]) m = l;
        if (r < heap.length && f[r] < f[m]) m = r;
        if (m === n) break;
        [heap[m], heap[n]] = [heap[n], heap[m]];
        [f[m], f[n]] = [f[n], f[m]];
        n = m;
      }
    }
    return top;
  };
  g[s] = 0;
  push(s, est(s));
  const closed = new Uint8Array(GW * GH);
  while (heap.length) {
    const k = pop();
    if (closed[k]) continue;
    closed[k] = 1;
    if (k === t) break;
    const i = k % GW, j = Math.floor(k / GW);
    for (const [di, dj] of NB) {
      const ni = i + di, nj = j + dj;
      if (ni < 0 || nj < 0 || ni >= GW || nj >= GH) continue;
      const n = idx(ni, nj);
      if (!walkable(w, n)) continue;
      // A diagonal step needs both cells beside it open, or it slips between two blocked corners.
      if (di && dj && (!walkable(w, idx(i + di, j)) || !walkable(w, idx(i, j + dj)))) continue;
      if (throughWall(w, k, n)) continue;
      const run = (di && dj ? Math.SQRT2 : 1) * CELL;
      const rise = Math.abs(w.h[n] - w.h[k]);
      if (rise / run > STEEP) continue;
      const v = g[k] + run + rise * 1.5;
      if (v < g[n]) {
        g[n] = v;
        from[n] = k;
        push(n, v + est(n));
      }
    }
  }
  if (!closed[t]) return null;
  const path: P[] = [];
  for (let k = t; k !== -1; k = from[k]) path.push({ x: cx(k % GW), z: cz(Math.floor(k / GW)) });
  return path.reverse();
}
const pathLen = (p: P[]) => p.reduce((s, q, k) => (k ? s + Math.hypot(q.x - p[k - 1].x, q.z - p[k - 1].z) : 0), 0);

/** The share of the land within 250 m that a person standing at `p` sees. */
function seen(w: World, p: P) {
  const eye = sample(w.h, p.x, p.z) + EYE;
  let vis = 0, all = 0;
  for (let r = 0; r < 48; r++) {
    const a = (r / 48) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
    let maxSlope = -Infinity;
    for (let d = 6; d <= 250; d += 4) {
      const x = p.x + ca * d, z = p.z + sa * d;
      if (x < X0 || z < Z0 || x >= X1 || z >= Z1) break;
      // A thin wall crossed since the last step hides what lies past it below its top.
      const from = d === 6 ? 0 : d - 4;
      for (const { b, t } of thinCut(w, p.x + ca * from, p.z + sa * from, x, z, cuts)) maxSlope = Math.max(maxSlope, (b[5] - eye) / Math.max(1, from + (d - from) * t));
      const k = idx(Math.floor((x - X0) / CELL), Math.floor((z - Z0) / CELL));
      const top = w.h[k];
      const slope = (top + (w.kind[k] === BLOCK ? 0 : 1) - eye) / d;
      if (w.kind[k] !== SEA) {
        all++;
        if (slope >= maxSlope) vis++;
      }
      if ((top - eye) / d > maxSlope) maxSlope = (top - eye) / d;
    }
  }
  return all ? vis / all : 0;
}

function measure(w: World) {
  let land = 0;
  const hs: number[] = [];
  for (let k = 0; k < GW * GH; k++)
    if (w.kind[k] !== SEA) {
      land++;
      if (w.kind[k] !== BLOCK) hs.push(w.h[k]);
    }
  hs.sort((a, b) => a - b);
  const q = (a: number[], t: number) => a[Math.min(a.length - 1, Math.floor(a.length * t))];
  // Local relief and sight on the ground between, 100 m and more from every POI's middle.
  const rel: number[] = [];
  const sight: number[] = [];
  const far = (x: number, z: number) => Object.values(w.plan.nodes).every((n) => Math.hypot(n.x - x, n.z - z) > 100);
  for (let z = Z0 + 30; z < Z1; z += 60)
    for (let x = X0 + 30; x < X1; x += 60) {
      const k = idx(Math.floor((x - X0) / CELL), Math.floor((z - Z0) / CELL));
      if (w.kind[k] === SEA || w.kind[k] === BLOCK || !far(x, z)) continue;
      let lo = Infinity, hi = -Infinity;
      for (let dz = -60; dz <= 60; dz += 8)
        for (let dx = -60; dx <= 60; dx += 8) {
          const v = sample(w.ground, x + dx, z + dz);
          lo = Math.min(lo, v);
          hi = Math.max(hi, v);
        }
      rel.push(hi - lo);
      sight.push(seen(w, { x, z }));
    }
  rel.sort((a, b) => a - b);
  sight.sort((a, b) => a - b);
  const paths: { a: string; b: string; cross: boolean; straight: number; walk: number; path: P[] | null }[] = [];
  for (const l of w.links) {
    const a = l.a === "camp" ? w.plan.camp : w.plan.nodes[l.a];
    const b = w.plan.nodes[l.b];
    const path = walk(w, l.a === "camp" ? a : w.cores[l.a], w.cores[l.b]);
    paths.push({ ...l, straight: Math.hypot(a.x - b.x, a.z - b.z), walk: path ? pathLen(path) : NaN, path });
  }
  const straights = paths.filter((p) => p.a !== "camp").map((p) => p.straight).sort((a, b) => a - b);
  const ratios = paths.filter((p) => p.path).map((p) => p.walk / p.straight).sort((a, b) => a - b);
  const cross = paths.filter((p) => p.cross);
  return {
    area: (land * CELL * CELL) / 1e6,
    range: [q(hs, 0.02), q(hs, 0.98)],
    relief: q(rel, 0.5),
    sight: q(sight, 0.5),
    linkMid: q(straights, 0.5),
    // Each node's nearest other node, as maps of other games are compared: their named places' spacing.
    nearMid: q(Object.values(w.plan.nodes).map((a) => Math.min(...Object.values(w.plan.nodes).filter((b) => b !== a).map((b) => Math.hypot(a.x - b.x, a.z - b.z)))).sort((a, b) => a - b), 0.5),
    // Walked, not straight: a long way round is what the player feels.
    long: paths.filter((p) => p.a !== "camp" && p.walk > 400).length,
    links: straights.length,
    ratioMid: q(ratios, 0.5),
    ratioMax: ratios[ratios.length - 1],
    unreached: paths.filter((p) => !p.path).length,
    unreachedNames: paths.filter((p) => !p.path).map((p) => `${NAME[p.a] ?? p.a}→${NAME[p.b] ?? p.b}`),
    cross: cross.map((p) => `${NAME[p.a]}→${NAME[p.b]} ${Math.round(p.straight)} m`),
    crossMid: q(cross.map((p) => p.straight).sort((a, b) => a - b), 0.5),
    paths,
    ex: explore(w, paths),
  };
}

// ---- exploring ---------------------------------------------------------------------------------

const cellAt = (x: number, z: number) => idx(clamp(Math.floor((x - X0) / CELL), 0, GW - 1), clamp(Math.floor((z - Z0) / CELL), 0, GH - 1));

/** The cells walked to from the camp's gate. */
function reached(w: World) {
  const out = new Uint8Array(GW * GH);
  const s = nearestWalkable(w, w.plan.camp);
  const queue = new Int32Array(GW * GH);
  let head = 0, tail = 0;
  out[s] = 1;
  queue[tail++] = s;
  while (head < tail) {
    const k = queue[head++];
    const i = k % GW, j = Math.floor(k / GW);
    for (const [di, dj] of NB) {
      const ni = i + di, nj = j + dj;
      if (ni < 0 || nj < 0 || ni >= GW || nj >= GH) continue;
      const n = idx(ni, nj);
      if (out[n] || !walkable(w, n)) continue;
      if (di && dj && (!walkable(w, idx(i + di, j)) || !walkable(w, idx(i, j + dj)))) continue;
      if (throughWall(w, k, n)) continue;
      if (Math.abs(w.h[n] - w.h[k]) / ((di && dj ? Math.SQRT2 : 1) * CELL) > STEEP) continue;
      out[n] = 1;
      queue[tail++] = n;
    }
  }
  return out;
}

/**
 * The thin walls the flat segment from a to b crosses, each with the share of the way along it
 * where the segment enters the wall. Looks in the cells at both ends and every 2 m between.
 */
function thinCut(w: World, ax: number, az: number, bx: number, bz: number, out: { b: Bx; t: number }[]) {
  out.length = 0;
  const dx = bx - ax, dz = bz - az;
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 2));
  let last = -1;
  for (let s = 0; s <= n; s++) {
    const x = ax + (dx * s) / n, z = az + (dz * s) / n;
    if (x < X0 || z < Z0 || x >= X1 || z >= Z1) continue;
    const k = cellAt(x, z);
    if (k === last) continue;
    last = k;
    const list = w.thin.get(k);
    if (!list) continue;
    for (const b of list) {
      if (out.some((o) => o.b === b)) continue;
      // The slab test: the share of the segment inside the box's x span, then its z span.
      let t0 = 0, t1 = 1;
      for (const [a, d, lo, hi] of [[ax, dx, b[0], b[2]], [az, dz, b[1], b[3]]] as const) {
        if (Math.abs(d) < 1e-9) {
          if (a < lo || a > hi) t0 = 2;
          continue;
        }
        const u = (lo - a) / d, v = (hi - a) / d;
        t0 = Math.max(t0, Math.min(u, v));
        t1 = Math.min(t1, Math.max(u, v));
      }
      if (t0 <= t1) out.push({ b, t: t0 });
    }
  }
  return out;
}
const cuts: { b: Bx; t: number }[] = [];

/** Marks every cell seen from `p` within `range`, by rays over the ground and the blocks. */
function viewshed(w: World, p: P, range: number, into: Uint8Array, near: Uint8Array) {
  const eye = sample(w.h, p.x, p.z) + EYE;
  const rays = 320;
  for (let r = 0; r < rays; r++) {
    const a = (r / rays) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
    let maxSlope = -Infinity;
    for (let d = 4; d <= range; d += 4) {
      const x = p.x + ca * d, z = p.z + sa * d;
      if (x < X0 || z < Z0 || x >= X1 || z >= Z1) break;
      // A thin wall crossed since the last step hides what lies past it below its top.
      for (const { b, t } of thinCut(w, x - ca * 4, z - sa * 4, x, z, cuts)) maxSlope = Math.max(maxSlope, (b[5] - eye) / Math.max(1, d - 4 + 4 * t));
      const k = cellAt(x, z);
      const top = w.h[k];
      near[k] = 1;
      if ((top + (w.kind[k] === BLOCK ? 0 : 1) - eye) / d >= maxSlope) into[k] = 1;
      maxSlope = Math.max(maxSlope, (top - eye) / d);
    }
  }
}

/** Each region's tallest works, and the plan's own landmarks, as the points seen from afar. */
function landmarkTops(w: World) {
  const ids = Object.keys(w.plan.nodes);
  const regionAt = (x: number, z: number) => REGION_OF[ids.reduce((b, id) => (Math.hypot(w.plan.nodes[id].x - x, w.plan.nodes[id].z - z) < Math.hypot(w.plan.nodes[b].x - x, w.plan.nodes[b].z - z) ? id : b))];
  const best = new Map<string, { x: number; z: number; y: number }>();
  for (const [x0, z0, x1, z1, , y1] of w.boxes) {
    const x = (x0 + x1) / 2, z = (z0 + z1) / 2;
    if ((w.plan.extras ?? []).some((e) => Math.hypot(e.to.x - x, e.to.z - z) < e.r)) continue;
    const r = regionAt(x, z);
    if (!best.has(r) || best.get(r)!.y < y1) best.set(r, { x, z, y: y1 });
  }
  const out = [...best.values()];
  for (const p of w.plan.landmarks ?? []) {
    let y = sample(w.ground, p.x, p.z) + 20;
    for (const [x0, z0, x1, z1, , y1] of w.boxes) if (Math.hypot((x0 + x1) / 2 - p.x, (z0 + z1) / 2 - p.z) < 25) y = Math.max(y, y1);
    out.push({ x: p.x, z: p.z, y });
  }
  // The middle's landmark, where a plan carries one: the tallest works off every region's POIs.
  for (const e of w.plan.extras ?? []) {
    let top = { x: e.to.x, z: e.to.z, y: -Infinity };
    for (const [x0, z0, x1, z1, , y1] of w.boxes) if (Math.hypot((x0 + x1) / 2 - e.to.x, (z0 + z1) / 2 - e.to.z) < e.r && y1 > top.y) top = { x: (x0 + x1) / 2, z: (z0 + z1) / 2, y: y1 };
    if (top.y > -Infinity && !out.some((o) => Math.hypot(o.x - top.x, o.z - top.z) < 30)) out.push(top);
  }
  return out;
}

/** Whether the top of a landmark shows over the ground and blocks from an eye at `p`. */
function sees(w: World, p: P, eye: number, t: { x: number; z: number; y: number }) {
  const d = Math.hypot(t.x - p.x, t.z - p.z);
  if (d > 1600) return false;
  const top = t.y - 2;
  // The ground is tested all the way to the target; the blocks stop 40 m short, so a landmark's
  // own walls do not hide its top.
  for (let s = 8; s < d - 4; s += 8) {
    const f = s / d;
    const k = cellAt(p.x + (t.x - p.x) * f, p.z + (t.z - p.z) * f);
    const y = eye + (top - eye) * f;
    if (w.ground[k] > y) return false;
    if (s >= d - 40) continue;
    if (w.h[k] > y) return false;
    const o = w.over.get(k);
    if (o) for (let m = 0; m < o.length; m += 2) if (o[m] <= y && y <= o[m + 1]) return false;
    // The thin walls between the last sample and this one, at the height the line of sight has where it meets each.
    const f0 = (s - 8) / d;
    for (const { b, t: u } of thinCut(w, p.x + (t.x - p.x) * f0, p.z + (t.z - p.z) * f0, p.x + (t.x - p.x) * f, p.z + (t.z - p.z) * f, cuts)) {
      const yw = eye + (top - eye) * (f0 + (f - f0) * u);
      if (b[4] <= yw && yw <= b[5]) return false;
    }
  }
  return true;
}

/**
 * What makes the land worth exploring, measured: how much of it is walked to from the camp, how
 * much of that no way between the POIs sees (the hidden places), how far any point is from the
 * next thing to find, where a landmark shows, the lookouts (high ground with a drop round it), and
 * how wide each border between two regions is open to walk across.
 */
function explore(w: World, paths: { path: P[] | null }[]) {
  const reach = reached(w);
  const seenFromWays = new Uint8Array(GW * GH);
  const nearWays = new Uint8Array(GW * GH);
  for (const { path } of paths) {
    if (!path) continue;
    let run = Infinity;
    for (let k = 0; k < path.length; k++) {
      run += k ? Math.hypot(path[k].x - path[k - 1].x, path[k].z - path[k - 1].z) : 0;
      if (run < 32) continue;
      run = 0;
      viewshed(w, path[k], 250, seenFromWays, nearWays);
    }
  }
  let land = 0, walked = 0, hidden = 0, nearCount = 0;
  for (let k = 0; k < GW * GH; k++) {
    if (w.kind[k] === SEA) continue;
    land++;
    if (!reach[k] || w.kind[k] === BLOCK) continue;
    walked++;
    if (!nearWays[k]) continue;
    nearCount++;
    if (!seenFromWays[k]) hidden++;
  }
  // The rest on a 20 m grid of the ground walked to.
  const things = [...Object.values(w.plan.nodes), ...w.plan.spots, w.plan.camp];
  const tops = landmarkTops(w);
  const nearest: number[] = [];
  const marks: number[] = [];
  let anyMark = 0, n = 0;
  const cands: { p: P; prom: number }[] = [];
  for (let z = Z0 + 10; z < Z1; z += 20)
    for (let x = X0 + 10; x < X1; x += 20) {
      const k = cellAt(x, z);
      if (!reach[k] || w.kind[k] === BLOCK) continue;
      const p = { x, z };
      nearest.push(Math.min(...things.map((t) => Math.hypot(t.x - x, t.z - z))));
      if (Math.round((x - X0 - 10) / 20) % 2 === 0 && Math.round((z - Z0 - 10) / 20) % 2 === 0) {
        const eye = w.h[k] + EYE;
        const c = tops.filter((t) => sees(w, p, eye, t)).length;
        marks.push(c);
        if (c) anyMark++;
        n++;
      }
      // A lookout: no ground higher within 60 m, and 18 m and more over the lowest within 250 m.
      // Measured on the ground between, not on roofs or in a POI's own yard.
      const hk = w.ground[k];
      let top = w.kind[k] === 0 && Object.values(w.plan.nodes).every((q) => Math.hypot(q.x - x, q.z - z) > 110), low = Infinity;
      for (let a = 0; a < 16 && top; a++) {
        const ca = Math.cos((a / 16) * Math.PI * 2), sa = Math.sin((a / 16) * Math.PI * 2);
        for (const d of [30, 60]) if (w.ground[cellAt(x + ca * d, z + sa * d)] > hk + 0.5) top = false;
        for (const d of [150, 250]) {
          const q = cellAt(x + ca * d, z + sa * d);
          if (w.kind[q] !== SEA) low = Math.min(low, w.ground[q]);
        }
      }
      if (top && hk - low >= 18) cands.push({ p, prom: hk - low });
    }
  cands.sort((a, b) => b.prom - a.prom);
  const lookouts: { p: P; prom: number }[] = [];
  for (const c of cands) if (lookouts.every((l) => Math.hypot(l.p.x - c.p.x, l.p.z - c.p.z) > 200)) lookouts.push(c);
  // The borders: cells walked to whose neighbour, also walked to, is nearest a POI of another region.
  const ids = Object.keys(w.plan.nodes);
  const reg = new Int8Array(GW * GH).fill(-1);
  const order: Region[] = ["reservoir", "harbor", "city", "launch"];
  for (let k = 0; k < GW * GH; k++) {
    if (!reach[k] || w.kind[k] === BLOCK) continue;
    const x = cx(k % GW), z = cz(Math.floor(k / GW));
    let best = ids[0], bd = Infinity;
    for (const id of ids) {
      const d = Math.hypot(w.plan.nodes[id].x - x, w.plan.nodes[id].z - z);
      if (d < bd) [best, bd] = [id, d];
    }
    reg[k] = order.indexOf(REGION_OF[best]);
  }
  const border = new Map<string, number>();
  for (let j = 0; j + 1 < GH; j++)
    for (let i = 0; i + 1 < GW; i++) {
      const k = idx(i, j);
      if (reg[k] < 0) continue;
      for (const n of [idx(i + 1, j), idx(i, j + 1)]) {
        if (reg[n] < 0 || reg[n] === reg[k]) continue;
        const key = [order[reg[k]], order[reg[n]]].sort().join("|");
        border.set(key, (border.get(key) ?? 0) + CELL);
      }
    }
  // Reveals: walking each way, the POIs and spots that come into sight for the first time.
  const reveals: number[] = [];
  let dry = 0;
  for (const { path } of paths) {
    if (!path || path.length < 2) continue;
    // What the walker sees before the first step is not a reveal: near at hand, or in sight already.
    const shown = new Set<number>();
    const eye0 = sample(w.h, path[0].x, path[0].z) + EYE;
    things.forEach((t, n) => {
      const d = Math.hypot(t.x - path[0].x, t.z - path[0].z);
      if (d < 120 || (d <= 450 && sees(w, path[0], eye0, { x: t.x, z: t.z, y: sample(w.ground, t.x, t.z) + 8 }))) shown.add(n);
    });
    let len = 0, run = Infinity, count = 0, since = 0;
    for (let k = 1; k < path.length; k++) {
      const step = Math.hypot(path[k].x - path[k - 1].x, path[k].z - path[k - 1].z);
      len += step;
      since += step;
      run += step;
      if (run < 16) continue;
      run = 0;
      const p = path[k], eye = sample(w.h, p.x, p.z) + EYE;
      things.forEach((t, n) => {
        if (shown.has(n) || Math.hypot(t.x - p.x, t.z - p.z) > 450) return;
        if (!sees(w, p, eye, { x: t.x, z: t.z, y: sample(w.ground, t.x, t.z) + 8 })) return;
        shown.add(n);
        count++;
        dry = Math.max(dry, since);
        since = 0;
      });
    }
    dry = Math.max(dry, since);
    if (len > 150) reveals.push((count / len) * 1000);
  }
  reveals.sort((a, b) => a - b);
  nearest.sort((a, b) => a - b);
  marks.sort((a, b) => a - b);
  const q = (a: number[], t: number) => a[Math.min(a.length - 1, Math.floor(a.length * t))];
  return {
    walked: walked / land,
    hidden: hidden / (nearCount || 1),
    hiddenMask: (k: number) => reach[k] && w.kind[k] !== BLOCK && nearWays[k] && !seenFromWays[k],
    spots: w.plan.spots.length,
    spotsPerKm2: w.plan.spots.length / ((land * CELL * CELL) / 1e6),
    nextMid: q(nearest, 0.5),
    nextFar: q(nearest, 0.9),
    tops,
    markShare: anyMark / (n || 1),
    marksMid: q(marks, 0.5),
    lookouts,
    revealsPerKm: q(reveals, 0.5),
    dry,
    border: [...border.entries()].map(([k, v]) => ({ pair: k.split("|") as Region[], m: v })).sort((a, b) => b.m - a.m),
  };
}

// ---- drawing -----------------------------------------------------------------------------------

const TIER_COLOUR = ["#3cb371", "#4aa3df", "#f0a030", "#e04848"];
const TOP_SCALE = 2;

/** The labels, ways and legend laid over the plan drawn from above. */
async function overlay(w: World, m: ReturnType<typeof measure>, base: Buffer) {
  const S = TOP_SCALE;
  const px = (p: P) => [((p.x - X0) / CELL) * S, ((p.z - Z0) / CELL) * S];
  const svg: string[] = [];
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  for (const p of m.paths) {
    if (!p.path) continue;
    const pts = p.path.filter((_, k) => k % 3 === 0 || k === p.path!.length - 1).map((q) => px(q).map((v) => v.toFixed(0)).join(",")).join(" ");
    svg.push(`<polyline points="${pts}" fill="none" stroke="#222" stroke-opacity="0.35" stroke-width="${p.cross ? 7 : 6}" stroke-linejoin="round"/>`);
    svg.push(`<polyline points="${pts}" fill="none" stroke="${p.cross ? "#ff7a1a" : "#ffd84a"}" stroke-width="${p.cross ? 4 : 3}" stroke-linejoin="round"/>`);
  }
  for (const l of m.ex.lookouts) {
    const [x, y] = px(l.p);
    svg.push(`<path d="M${x} ${y - 11} L${x + 10} ${y + 7} L${x - 10} ${y + 7} Z" fill="#fff" stroke="#222" stroke-width="2"/>`);
  }
  for (const sp of w.plan.spots) {
    const [x, y] = px(sp);
    svg.push(`<rect x="${x - 6}" y="${y - 6}" width="12" height="12" transform="rotate(45 ${x} ${y})" fill="#17c3b2" stroke="#fff" stroke-width="2"/>`);
  }
  for (const t of m.ex.tops) {
    const [x, y] = px(t);
    const star = Array.from({ length: 10 }, (_, k) => {
      const a = (k / 10) * Math.PI * 2 - Math.PI / 2, r = k % 2 ? 7 : 16;
      return `${(x + Math.cos(a) * r).toFixed(1)},${(y + Math.sin(a) * r).toFixed(1)}`;
    }).join(" ");
    svg.push(`<polygon points="${star}" fill="#ff5ab4" stroke="#fff" stroke-width="2"/>`);
  }
  for (const [region, at] of Object.entries(w.plan.regionLabel)) {
    const [x, y] = px(at);
    svg.push(`<text x="${x}" y="${y}" font-size="36" font-weight="700" fill="#fff" stroke="#2a2622" stroke-width="5" stroke-opacity="0.6" paint-order="stroke" text-anchor="middle">${REGION_NAME[region as Region]}</text>`);
  }
  for (const [id, p] of Object.entries(w.plan.nodes)) {
    const [x, y] = px(p);
    svg.push(`<circle cx="${x}" cy="${y}" r="9" fill="${TIER_COLOUR[TIER[id]]}" stroke="#fff" stroke-width="2.5"/>`);
    svg.push(`<text x="${x + 13}" y="${y + 6}" font-size="17" font-weight="700" fill="#111" stroke="#fff" stroke-width="4" paint-order="stroke">${esc(NAME[id])}</text>`);
  }
  const [cxp, cyp] = px(w.plan.camp);
  svg.push(`<circle cx="${cxp}" cy="${cyp}" r="11" fill="#fff" stroke="#1f6fd1" stroke-width="5"/>`);
  svg.push(`<text x="${cxp + 16}" y="${cyp + 6}" font-size="17" font-weight="700" fill="#111" stroke="#fff" stroke-width="4" paint-order="stroke">野営地</text>`);
  const Wp = GW * S, Hp = GH * S;
  svg.push(`<rect x="16" y="16" width="${36 + w.plan.title.length * 24}" height="44" rx="6" fill="#fff" fill-opacity="0.9"/><text x="30" y="47" font-size="24" font-weight="700" fill="#111">${esc(w.plan.title)}</text>`);
  const legend: [string, string][] = [["#3cb371", "段0"], ["#4aa3df", "段1"], ["#f0a030", "段2"], ["#e04848", "段3"], ["#ffd84a", "地域の中の道（歩ける道を探した線）"], ["#ff7a1a", "地域をまたぐ道"], ["#ff5ab4", "遠くから見える目印（地域でいちばん高い建物など）"], ["#17c3b2", "寄り道の見つけ物（小さな廃墟）"], ["#fff", "見晴らし（周りより18 m 以上高い）"], ["#b45cff", "道から250 m 以内なのに、どの道からも見えない地面"], ["#7a6e62", "越えられない崖（45°より急）"], ["#ececf0", "建物の箱（グレーボックス）"]];
  svg.push(`<rect x="16" y="${Hp - 24 - legend.length * 24}" width="420" height="${legend.length * 24 + 12}" rx="6" fill="#fff" fill-opacity="0.9"/>`);
  legend.forEach(([c, t], n) => {
    const y = Hp - 18 - (legend.length - n) * 24 + 12;
    svg.push(`<rect x="28" y="${y - 12}" width="16" height="14" fill="${c}" stroke="#333" stroke-width="1"/><text x="54" y="${y}" font-size="15" fill="#111">${t}</text>`);
  });
  const bar = (250 / CELL) * S;
  svg.push(`<rect x="${Wp - bar - 40}" y="${Hp - 52}" width="${bar + 24}" height="36" rx="6" fill="#fff" fill-opacity="0.9"/><line x1="${Wp - bar - 28}" y1="${Hp - 26}" x2="${Wp - 28}" y2="${Hp - 26}" stroke="#111" stroke-width="3"/><text x="${Wp - bar / 2 - 28}" y="${Hp - 32}" font-size="14" text-anchor="middle" fill="#111">250 m</text>`);
  svg.push(`<text x="${Wp - 40}" y="54" font-size="26" font-weight="700" text-anchor="middle" fill="#111" stroke="#fff" stroke-width="4" paint-order="stroke">北↑</text>`);
  const over = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${Wp}" height="${Hp}" font-family="Noto Sans CJK JP">${svg.join("")}</svg>`);
  // The ground no way sees, tinted over the ground before the marks.
  const tint = Buffer.alloc(GW * GH * 4);
  for (let k = 0; k < GW * GH; k++) if (m.ex.hiddenMask(k)) tint.set([180, 92, 255, 110], k * 4);
  const hid = await sharp(tint, { raw: { width: GW, height: GH, channels: 4 } }).resize(Wp, Hp, { kernel: "nearest" }).png().toBuffer();
  await sharp(base).resize(Wp, Hp).composite([{ input: hid }, { input: over }]).jpeg({ quality: 84 }).toFile(`${OUT}/${w.plan.id}-top.jpg`);
}

/**
 * The page that draws a plan with three.js: the ground as one mesh coloured as a greybox (flat
 * ground, rock too steep to climb, POI pads, sea), the blocks as plain boxes with a line every
 * storey, sun and shadow. From above it draws 10 m contours, in first person a 20 m grid.
 */
const PAGE = `<!doctype html><meta charset="utf-8"><body style="margin:0"><script type="module">
import * as THREE from "/three/build/three.module.js";
const meta = await (await fetch("/data/meta.json")).json();
const { GW, GH, X0, Z0, CELL } = meta;
const raw = await (await fetch("/data/field.bin")).arrayBuffer();
const ground = new Float32Array(raw, 0, GW * GH);
const kind = new Uint8Array(raw, GW * GH * 4, GW * GH);
const region = new Uint8Array(raw, GW * GH * 5, GW * GH);
// Each region's ground in a tint of its own, as its terrain will differ: the reservoir's ochre
// sand, the harbor's salt, the city's dark paving, the launch site's pale caliche.
const TINT = [[214, 196, 160], [196, 200, 198], [168, 166, 164], [222, 214, 192], [176, 168, 160]];
const bx = new Float32Array(await (await fetch("/data/boxes.bin")).arrayBuffer());
const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
const sky = new THREE.Color().setRGB(0.78, 0.84, 0.9, THREE.SRGBColorSpace);
scene.background = sky;
const lin = (r, g, b) => new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
const pos = new Float32Array(GW * GH * 3), col = new Float32Array(GW * GH * 3);
const ROCK = lin(122, 110, 98), PADC = lin(186, 188, 192), SEAC = lin(78, 108, 136);
for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) {
  const k = j * GW + i;
  const y = kind[k] === 1 ? -2 : ground[k];
  pos.set([X0 + (i + 0.5) * CELL, y, Z0 + (j + 0.5) * CELL], k * 3);
  const gy = (q) => (kind[q] === 1 ? -2 : ground[q]);
  const hx = gy(j * GW + Math.min(GW - 1, i + 1)) - gy(j * GW + Math.max(0, i - 1));
  const hz = gy(Math.min(GH - 1, j + 1) * GW + i) - gy(Math.max(0, j - 1) * GW + i);
  const slope = Math.hypot(hx, hz) / (2 * CELL);
  let c;
  if (kind[k] === 1) c = SEAC;
  else if (slope > 1) c = ROCK;
  else if (kind[k] === 3) c = PADC;
  else { const t = Math.min(1, Math.max(0, (ground[k] + 10) / 120)); const r = TINT[region[k]]; c = lin(r[0] * (1 - 0.18 * t), r[1] * (1 - 0.14 * t), r[2] * (1 - 0.04 * t)); }
  col.set([c.r, c.g, c.b], k * 3);
}
const idx = new Uint32Array((GW - 1) * (GH - 1) * 6);
let n = 0;
for (let j = 0; j + 1 < GH; j++) for (let i = 0; i + 1 < GW; i++) {
  const a = j * GW + i, b = a + 1, c = a + GW, d = c + 1;
  idx.set([a, c, b, b, c, d], n); n += 6;
}
const geo = new THREE.BufferGeometry();
geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
geo.setIndex(new THREE.BufferAttribute(idx, 1));
geo.computeVertexNormals();
const lines = { mode: { value: 0 } };
const gridded = (mat, boxes) => {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.mode = lines.mode;
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\\nvarying vec3 vW;").replace("#include <begin_vertex>", "#include <begin_vertex>\\n#ifdef USE_INSTANCING\\nvW = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;\\n#else\\nvW = (modelMatrix * vec4(transformed, 1.0)).xyz;\\n#endif");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\\nvarying vec3 vW;\\nuniform int mode;").replace("#include <color_fragment>", "#include <color_fragment>\\n" + (boxes
      ? "{ float s = abs(fract(vW.y / 4.5) - 0.5); float fw = fwidth(vW.y / 4.5); diffuseColor.rgb *= 1.0 - 0.14 * smoothstep(0.5 - fw * 1.5, 0.5, s); }"
      : "if (mode == 1) { float s = abs(fract(vW.y / 10.0) - 0.5); float fw = fwidth(vW.y / 10.0); diffuseColor.rgb *= 1.0 - 0.16 * smoothstep(0.5 - fw * 1.3, 0.5, s); } else { vec2 g = abs(fract(vW.xz / 20.0) - 0.5); float e = max(g.x, g.y); float fw = fwidth(vW.x / 20.0) + fwidth(vW.z / 20.0); diffuseColor.rgb *= 1.0 - 0.16 * smoothstep(0.5 - fw * 1.2, 0.5, e); }"));
  };
  return mat;
};
const land = new THREE.Mesh(geo, gridded(new THREE.MeshLambertMaterial({ vertexColors: true }), false));
land.castShadow = land.receiveShadow = true;
scene.add(land);
const nb = bx.length / 6;
const cube = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
const blocks = new THREE.InstancedMesh(cube, gridded(new THREE.MeshLambertMaterial({ color: lin(228, 228, 232) }), true), nb);
const m4 = new THREE.Matrix4();
for (let b = 0; b < nb; b++) {
  const [x0, z0, x1, z1, y0, h] = bx.subarray(b * 6, b * 6 + 6);
  m4.makeScale(Math.max(0.2, x1 - x0), Math.max(0.2, h - y0), Math.max(0.2, z1 - z0)).setPosition((x0 + x1) / 2, y0, (z0 + z1) / 2);
  blocks.setMatrixAt(b, m4);
}
blocks.castShadow = blocks.receiveShadow = true;
scene.add(blocks);
scene.add(new THREE.HemisphereLight(lin(214, 226, 240), lin(120, 108, 92), 0.95));
const sun = new THREE.DirectionalLight(lin(255, 246, 232), 3.1);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.6;
scene.add(sun, sun.target);
window.shot = (v) => {
  renderer.setPixelRatio(1);
  renderer.setSize(v.w, v.h);
  let cam;
  if (v.top) {
    lines.mode.value = 1;
    scene.fog = null;
    cam = new THREE.OrthographicCamera(X0, X0 + GW * CELL, 0, -GH * CELL, 1, 2000);
    cam.position.set(0, 900, Z0);
    cam.up.set(0, 0, -1);
    cam.lookAt(0, 0, Z0);
    cam.position.set(0, 900, 0); cam.left = X0; cam.right = X0 + GW * CELL; cam.top = -Z0; cam.bottom = -(Z0 + GH * CELL);
    cam.up.set(0, 0, -1); cam.lookAt(0, 0, 0); cam.updateProjectionMatrix();
    const c = new THREE.Vector3((X0 * 2 + GW * CELL) / 2, 0, (Z0 * 2 + GH * CELL) / 2);
    sun.target.position.copy(c);
    sun.position.copy(c).add(new THREE.Vector3(-0.55, 0.62, -0.55).normalize().multiplyScalar(1600));
    Object.assign(sun.shadow.camera, { left: -1500, right: 1500, top: 1500, bottom: -1500, near: 1, far: 3600 });
  } else {
    lines.mode.value = 0;
    scene.fog = new THREE.Fog(sky, 250, 1700);
    cam = new THREE.PerspectiveCamera(2 * Math.atan(Math.tan(Math.PI / 4) * v.h / v.w) * 180 / Math.PI, v.w / v.h, 0.3, 3000);
    cam.position.set(v.x, v.y, v.z);
    cam.lookAt(v.tx, v.ty, v.tz);
    const f = new THREE.Vector3(v.tx - v.x, 0, v.tz - v.z).normalize();
    const ahead = new THREE.Vector3(v.x, v.y, v.z).addScaledVector(f, 320);
    const back = f.clone().negate().applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.7);
    sun.target.position.copy(ahead);
    sun.position.copy(ahead).add(new THREE.Vector3(back.x, 0.9, back.z).normalize().multiplyScalar(900));
    Object.assign(sun.shadow.camera, { left: -520, right: 520, top: 520, bottom: -520, near: 1, far: 2000 });
  }
  sun.shadow.camera.updateProjectionMatrix();
  renderer.render(scene, cam);
  return renderer.domElement.toDataURL("image/png");
};
window.ready = true;
</script>`;

/** A headless Chromium serving the page, the plan's data and three.js out of node_modules. */
async function renderer() {
  const { chromium } = await import("playwright-core");
  const { createServer } = await import("node:http");
  const { readFile, writeFile, mkdtemp } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const dir = await mkdtemp(join(tmpdir(), "ringfall-greybox-"));
  const server = createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url!, "http://x").pathname);
    try {
      if (path === "/") res.writeHead(200, { "content-type": "text/html" }).end(PAGE);
      else if (path.startsWith("/three/")) res.writeHead(200, { "content-type": "text/javascript" }).end(await readFile(join("node_modules/three", path.slice(7))));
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
  page.on("console", (m) => m.type() === "error" && !m.text().includes("Failed to load resource") && console.log("console", m.text()));
  return {
    async load(w: World) {
      const field = Buffer.alloc(GW * GH * 6);
      const ids = Object.keys(w.plan.nodes);
      const order: Region[] = ["reservoir", "harbor", "city", "launch"];
      for (let j = 0; j < GH; j += 1)
        for (let i = 0; i < GW; i++) {
          let best = 0, bd = Infinity;
          let reg = 4;
          for (let n = 0; n < ids.length; n++) {
            const d = Math.hypot(w.plan.nodes[ids[n]].x - cx(i), w.plan.nodes[ids[n]].z - cz(j));
            if (d < bd) [best, bd, reg] = [n, d, order.indexOf(REGION_OF[ids[n]])];
          }
          field[GW * GH * 5 + idx(i, j)] = reg;
        }
      Buffer.from(w.ground.buffer, w.ground.byteOffset, w.ground.byteLength).copy(field, 0);
      Buffer.from(w.kind.buffer, w.kind.byteOffset, w.kind.byteLength).copy(field, GW * GH * 4);
      await writeFile(join(dir, "field.bin"), field);
      await writeFile(join(dir, "boxes.bin"), Buffer.from(new Float32Array(w.boxes.flat()).buffer));
      await writeFile(join(dir, "meta.json"), JSON.stringify({ GW, GH, X0, Z0, CELL }));
      await page.goto(`http://localhost:${port}/`);
      await page.waitForFunction(() => (window as unknown as { ready?: boolean }).ready, null, { timeout: 120000 });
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

/**
 * The same three shots in every plan: by the camp's gate toward the supply depot, on the first way
 * out of the home region 120 m short of its pass (or halfway, with no pass), and from 180 m over
 * the home region looking toward the middle of the island.
 */
function views(w: World, m: ReturnType<typeof measure>) {
  const n = w.plan.nodes;
  const toward = (a: P, b: P, d: number) => {
    const l = Math.hypot(b.x - a.x, b.z - a.z);
    return { x: a.x + ((b.x - a.x) / l) * d, z: a.z + ((b.z - a.z) / l) * d };
  };
  const out: { name: string; at: P; to: P; label: string; up?: number; pitch: number }[] = [];
  out.push({ name: "camp", at: toward(w.plan.camp, n.supply, 40), to: n.supply, label: "野営地の門から補給所へ", pitch: 1 });
  // On the way out of the reservoir toward the harbor (or the first way out of it), at the border
  // between the two regions, looking along the way.
  const first = m.paths.find((p) => p.cross && REGION_OF[p.a] === "reservoir" && REGION_OF[p.b] === "harbor" && p.path) ?? m.paths.find((p) => p.cross && REGION_OF[p.a] === "reservoir" && p.path) ?? m.paths.find((p) => p.cross && p.path);
  if (first?.path) {
    const path = first.path;
    const a = n[first.a], b = n[first.b];
    let k = 0;
    for (let q = 0; q < path.length; q++) {
      const da = Math.hypot(path[q].x - a.x, path[q].z - a.z), db = Math.hypot(path[q].x - b.x, path[q].z - b.z);
      const dk = Math.abs(Math.hypot(path[k].x - a.x, path[k].z - a.z) - Math.hypot(path[k].x - b.x, path[k].z - b.z));
      if (Math.abs(da - db) < dk) k = q;
    }
    let ahead = k;
    while (ahead < path.length - 1 && pathLen(path.slice(k, ahead + 1)) < 160) ahead++;
    out.push({ name: "cross", at: path[k], to: path[ahead], label: `${NAME[first.a]}から${NAME[first.b]}へ、地域の境で`, pitch: 0 });
  }
  // From above the reservoir, toward the middle of the island.
  const home = ["supply", "quarry", "relay", "station", "waterworks"].map((id) => n[id]);
  const mid = { x: home.reduce((s, p) => s + p.x, 0) / 5, z: home.reduce((s, p) => s + p.z, 0) / 5 };
  const centre = { x: Object.values(n).reduce((s, p) => s + p.x, 0) / 21, z: Object.values(n).reduce((s, p) => s + p.z, 0) / 21 };
  const from = toward(mid, centre, -330);
  out.push({ name: "air", at: from, to: centre, label: "ダム湖の上空 180 m から島の真ん中へ", up: 180, pitch: -16 });
  // From a lookout, over the drop: of the five highest, the way whose ground 70 to 110 m off lies lowest,
  // with nothing built in the first 90 m of it.
  const clear = (p: P, to: P) => {
    const near = w.boxes.filter(([x0, z0, x1, z1]) => x1 > p.x - 100 && x0 < p.x + 100 && z1 > p.z - 100 && z0 < p.z + 100);
    for (let d = 0; d <= 90; d += 2) {
      const q = toward(p, to, d);
      const y = sample(w.ground, q.x, q.z) + EYE;
      if (near.some(([x0, z0, x1, z1, y0, y1]) => q.x > x0 && q.x < x1 && q.z > z0 && q.z < z1 && y1 > y && y0 < y + 40)) return false;
    }
    return true;
  };
  let best: { at: P; to: P; prom: number; drop: number } | null = null;
  for (const l of m.ex.lookouts.slice(0, 5))
    for (let a = 0; a < 16; a++) {
      const dir = { x: Math.cos((a / 16) * Math.PI * 2), z: Math.sin((a / 16) * Math.PI * 2) };
      // Stand at the brink: the last spot before the ground falls away.
      const top = sample(w.ground, l.p.x, l.p.z);
      let edge = 16;
      while (edge < 100 && sample(w.ground, l.p.x + dir.x * (edge + 8), l.p.z + dir.z * (edge + 8)) > top - 4) edge += 4;
      const at = { x: l.p.x + dir.x * edge, z: l.p.z + dir.z * edge };
      const to = { x: l.p.x + dir.x * 400, z: l.p.z + dir.z * 400 };
      const far = [70, 110].map((d) => cellAt(l.p.x + dir.x * d, l.p.z + dir.z * d));
      // Over the land, not out to sea.
      const inland = [200, 300, 400].every((d) => w.kind[cellAt(l.p.x + dir.x * d, l.p.z + dir.z * d)] !== SEA);
      if (!inland || far.some((c) => w.kind[c] === SEA) || !clear(at, to)) continue;
      const drop = sample(w.ground, l.p.x, l.p.z) - Math.min(...far.map((c) => w.ground[c]));
      if (!best || drop > best.drop) best = { at, to, prom: l.prom, drop };
    }
  if (best) out.push({ name: "look", at: best.at, to: best.to, label: `見晴らし（周りより${Math.round(best.prom)} m 高い）から`, pitch: -5 });
  return out;
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const want = process.argv.slice(2);
  const now = await nowWorld();
  const plans: (() => Promise<World>)[] = [];
  if (!want.length || want.includes("now")) plans.push(async () => now);
  for (const p of PLANS) if (!want.length || want.includes(p.id)) plans.push(async () => build(p, now));
  // MEASURE_ONLY=1 prints the numbers without drawing (seconds instead of a minute).
  const draw = !process.env.MEASURE_ONLY;
  const r = draw ? await renderer() : null;
  for (const make of plans) {
    const w = await make();
    const m = measure(w);
    if (r) await r.load(w);
    if (r) await overlay(w, m, await r.shot({ top: true, w: GW * TOP_SCALE * 2, h: GH * TOP_SCALE * 2 }));
    for (const { name, at, to, label, up, pitch } of r ? views(w, m) : []) {
      const eye = up ? Math.max(0, sample(w.ground, at.x, at.z)) + up : sample(w.ground, at.x, at.z) + EYE;
      const d = Math.hypot(to.x - at.x, to.z - at.z);
      const png = await r!.shot({ w: 1920, h: 1080, x: at.x, y: eye, z: at.z, tx: to.x, ty: eye + Math.tan((pitch * Math.PI) / 180) * d, tz: to.z });
      const tag = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540" font-family="Noto Sans CJK JP"><rect x="12" y="12" width="${16 + label.length * 19}" height="36" rx="5" fill="#000" fill-opacity="0.55"/><text x="22" y="37" font-size="19" fill="#fff">${label}</text><line x1="474" y1="270" x2="486" y2="270" stroke="#fff" stroke-width="2"/><line x1="480" y1="264" x2="480" y2="276" stroke="#fff" stroke-width="2"/></svg>`);
      await sharp(png).resize(960, 540).composite([{ input: tag }]).jpeg({ quality: 86 }).toFile(`${OUT}/${w.plan.id}-${name}.jpg`);
    }
    console.log(`\n== ${w.plan.title}`);
    console.log(`陸 ${m.area.toFixed(2)} km² / 高さ ${m.range[0].toFixed(0)}〜${m.range[1].toFixed(0)} m / 拠点の間の地面の起伏（120 m 四方、真ん中）${m.relief.toFixed(1)} m`);
    console.log(`見通し（拠点の間の地面に立って、250 m 以内で見える地面の割合、真ん中）${(m.sight * 100).toFixed(0)}%`);
    console.log(`拠点 ${Object.keys(w.plan.nodes).length}（${(Object.keys(w.plan.nodes).length / m.area).toFixed(1)} / km²）、いちばん近い拠点まで 真ん中 ${m.nearMid.toFixed(0)} m`);
    console.log(`拠点の間（直線、真ん中）${m.linkMid.toFixed(0)} m / 歩いて 400 m を超える道 ${m.long} 本 / ${m.links} / 歩く道÷直線 真ん中 ${m.ratioMid.toFixed(2)}・最大 ${m.ratioMax.toFixed(2)} / 歩けない道 ${m.unreached}${m.unreached ? `（${m.unreachedNames.join("、")}）` : ""}`);
    console.log(`地域をまたぐ道 ${m.cross.length} 本（真ん中 ${m.crossMid.toFixed(0)} m）: ${m.cross.join("、")}`);
    const ex = m.ex;
    console.log(`歩いて行ける陸 ${(ex.walked * 100).toFixed(0)}% / 道から250 m 以内で、どの道からも見えない地面 ${(ex.hidden * 100).toFixed(0)}%`);
    console.log(`寄り道の見つけ物 ${ex.spots} か所（${ex.spotsPerKm2.toFixed(1)} / km²）/ 次の見つけ物まで 真ん中 ${ex.nextMid.toFixed(0)} m・遠い1割 ${ex.nextFar.toFixed(0)} m`);
    console.log(`道を歩いて新しく見えてくる物 1 km あたり ${ex.revealsPerKm.toFixed(1)} / 何も見えてこない最長 ${ex.dry.toFixed(0)} m`);
    console.log(`目印 ${ex.tops.length} / 目印が1つ以上見える地面 ${(ex.markShare * 100).toFixed(0)}%（見える数 真ん中 ${ex.marksMid}）/ 見晴らし ${ex.lookouts.length} か所`);
    console.log(`地域の境の歩いて渡れる幅: ${ex.border.map((b) => `${REGION_NAME[b.pair[0]]}↔${REGION_NAME[b.pair[1]]} ${Math.round(b.m)} m`).join("、")}`);
    console.log(`開く順: ${w.plan.order}`);
  }
  await r?.close();
  // The four side by side for each shot, as the doc shows them.
  if (want.length || !draw) return;
  for (const v of ["top", "camp", "cross", "air", "look"]) {
    const [w, hgt] = v === "top" ? [GW, GH] : [960, 540];
    const tiles = await Promise.all(["now", ...PLANS.map((p) => p.id)].map((id) => sharp(`${OUT}/${id}-${v}.jpg`).resize(w, hgt).toBuffer()));
    await sharp({ create: { width: w * 2, height: hgt * 2, channels: 3, background: "#000" } })
      .composite(tiles.map((input, n) => ({ input, left: (n % 2) * w, top: Math.floor(n / 2) * hgt })))
      .jpeg({ quality: 82 })
      .toFile(`${OUT}/sheet-${v}.jpg`);
  }
}
// Run as a script, not when another script imports its worlds (scripts/ringfall-greybox-compare.ts).
if (process.argv[1]?.endsWith("ringfall-greybox.ts")) main();
