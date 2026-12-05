/**
 * Greybox layouts of the whole RINGFALL world (docs/ringfall/greybox.md): the land as one height
 * field, the POIs as flat pads with plain blocks on them, the regions' borders as ridges that only
 * the passes cross. Each plan is drawn from above and seen in first person at the same spots, next
 * to today's world drawn the same way, and measured with the same numbers, so the plans compare
 * at the level of terrain and layout before anything is built. No browser, under a minute.
 *
 *   npx tsx scripts/ringfall-greybox.ts            every plan and today's world
 *   npx tsx scripts/ringfall-greybox.ts a now      only those named
 *
 * Writes docs/ringfall/img/greybox/<plan>-top.jpg and <plan>-<view>.jpg, and prints the numbers.
 * It changes nothing in the game: the plans are sketches to choose between.
 */
import { mkdirSync } from "node:fs";
import sharp from "sharp";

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

type P = { x: number; z: number };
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
/** Where segment ab crosses the polyline, if it does. */
function crossing(a: P, b: P, pts: P[]): P | null {
  for (let k = 0; k + 1 < pts.length; k++) {
    const c = pts[k], d = pts[k + 1];
    const den = (b.x - a.x) * (d.z - c.z) - (b.z - a.z) * (d.x - c.x);
    if (Math.abs(den) < 1e-9) continue;
    const t = ((c.x - a.x) * (d.z - c.z) - (c.z - a.z) * (d.x - c.x)) / den;
    const u = ((c.x - a.x) * (b.z - a.z) - (c.z - a.z) * (b.x - a.x)) / den;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
  }
  return null;
}
const bearing = (deg: number) => ({ x: Math.sin((deg * Math.PI) / 180), z: -Math.cos((deg * Math.PI) / 180) });

// ---- a plan ------------------------------------------------------------------------------------

interface Ridge {
  pts: P[];
  /** Metres over the ground beside it. */
  top: number;
  /** Half its width at the foot. */
  hw: number;
}
interface Plan {
  id: string;
  title: string;
  nodes: Record<string, P>;
  camp: P;
  boss: P;
  /** The macro terrain: sea below 0. */
  base: (x: number, z: number) => number;
  ridges: Ridge[];
  /** Region pairs and how many ways cross between them. */
  joins: [Region, Region, number][];
  /** Extra carving after the ridges (the boss's arena, ramps). */
  carve?: (x: number, z: number, h: number, pre: number) => number;
  /** Ramps down a cliff, as segments from top to foot. */
  ramps?: { a: P; b: P; w: number }[];
  regionLabel: Record<Region, P>;
  order: string;
}
type Bx = [number, number, number, number, number, number];
interface World {
  plan: Plan;
  /** Today's world: its cliffs exactly as the game's own `steepAt()` has them. */
  steep?: Uint8Array;
  /** The ground with the blocks on it (walking and seeing), the ground alone (drawing), and the blocks. */
  h: Float32Array;
  ground: Float32Array;
  boxes: Bx[];
  kind: Uint8Array;
  links: { a: string; b: string; cross: boolean }[];
  passes: P[];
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

// Plan A: a mountain in the middle of one island, the boss in its crater, four regions round its
// foot parted by the spurs that run from it to the sea.
const A_C = { x: 0, z: -120 };
const planA: Plan = (() => {
  const nodes = place({
    reservoir: frame({ x: 0, z: 470 }, 0, 0.95),
    launch: frame({ x: -480, z: -110 }, 270, 0.85),
    city: frame({ x: 480, z: -130 }, 90, 0.85),
    harbor: frame({ x: 0, z: -470 }, 0, 0.82),
  });
  const spur = (deg: number): Ridge => ({ pts: [ellipse(A_C, 1, 1, deg, 150), ellipse(A_C, 1020, 840, deg, 1.05)], top: 40, hw: 44 });
  return {
    id: "a",
    title: "案A 山の島（真ん中の山にボス、すそに4地域）",
    nodes,
    camp: { x: 0, z: 640 },
    boss: A_C,
    base: (x, z) => {
      const rn = ellipseR(x, z, A_C, 1000, 820, 3);
      const d = Math.hypot(x - A_C.x, z - A_C.z);
      const coast = 6 + 22 * (1 - sstep(0.55, 1, rn));
      const mount = 92 * Math.exp(-((d / 360) ** 2));
      const lake = -9 * Math.exp(-(((x - 0) / 170) ** 2 + ((z - 280) / 110) ** 2));
      const plateau = 14 * sstep(380, 520, -x) * (1 - sstep(0.86, 0.95, rn));
      return rn > 1 ? SEA_Y : coast + mount + lake + plateau + 7 * fbm(x, z, 230, 5) + 2.5 * fbm(x, z, 70, 6);
    },
    ridges: [spur(225), spur(135), spur(315), spur(45)],
    joins: [["reservoir", "launch", 2], ["reservoir", "city", 2], ["launch", "harbor", 1], ["city", "harbor", 1]],
    carve: (x, z, h) => {
      // The crater: a rim 120 m out, its floor the boss's arena, four gorges through the rim.
      const d = Math.hypot(x - A_C.x, z - A_C.z);
      const floor = 78;
      const rim = floor + 22 * sstep(70, 105, d) * (1 - sstep(125, 160, d));
      let out = d < 160 ? Math.max(h * sstep(105, 160, d), rim) : h;
      if (d < 105) out = floor;
      for (const deg of [180, 270, 90, 0]) {
        const b = bearing(deg);
        const across = Math.abs(-(x - A_C.x) * b.z + (z - A_C.z) * b.x);
        const along = (x - A_C.x) * b.x + (z - A_C.z) * b.z;
        if (along > 60 && along < 260 && across < 14) out = Math.min(out, Math.max(floor, h - (1 - sstep(8, 14, across)) * 40));
      }
      return out;
    },
    regionLabel: { reservoir: { x: 0, z: 300 }, launch: { x: -660, z: 200 }, city: { x: 780, z: 240 }, harbor: { x: 0, z: -585 } },
    order: "ダム湖 → 発射場・機械都市 → 港湾（山の向こう、最後）",
  };
})();

// Plan B: one long valley climbed from the sea, region after region, each parted from the next by
// a ridge with a pass and a narrow way round; the boss holds the high saddle in the middle.
const planB: Plan = (() => {
  const nodes = place({
    reservoir: frame({ x: -1080, z: -110 }, 90, 0.95),
    launch: frame({ x: -560, z: -110 }, 90, 0.95),
    city: frame({ x: 90, z: -110 }, 90, 0.95),
    harbor: frame({ x: 660, z: -110 }, 90, 0.95),
  });
  const cross = (x: number, top: number): Ridge => ({ pts: [{ x: x - 30, z: -760 }, { x: x + 25, z: -110 }, { x: x - 20, z: 560 }], top, hw: 36 });
  return {
    id: "b",
    title: "案B 谷をのぼる（地域が一列、峠を越えて順に）",
    nodes,
    camp: { x: -1230, z: -110 },
    boss: { x: -60, z: 280 },
    base: (x, z) => {
      const c = { x: 0, z: -110 };
      const rn = Math.max(Math.abs((x - c.x) / 1260), 0) ** 4 + ((z - c.z) / 560) ** 2;
      const edge = rn * (1 + 0.08 * fbm(x, z, 240, 7));
      // The floor climbs from the west coast to the high basin, then falls to the east bay.
      const floor = x < 300 ? 4 + 46 * sstep(-1250, 300, x) : 50 - 48 * sstep(300, 1200, x);
      const walls = 70 * sstep(0.55, 0.85, edge);
      return edge > 1 ? SEA_Y : floor + walls * (1 - sstep(0.9, 1, edge)) + 7 * fbm(x, z, 220, 8) + 2.5 * fbm(x, z, 70, 9);
    },
    ridges: [cross(-700, 32), cross(-30, 40), cross(560, 34)],
    joins: [["reservoir", "launch", 2], ["launch", "city", 2], ["city", "harbor", 2]],
    regionLabel: { reservoir: { x: -980, z: 260 }, launch: { x: -380, z: 300 }, city: { x: 280, z: 300 }, harbor: { x: 900, z: 280 } },
    order: "ダム湖 → 発射場 → 機械都市 → 港湾（一本道）",
  };
})();

// Plan C: a ring of high ground round a dry bowl; the regions on the ring, the boss on a mesa in
// the bowl. Round the ring is high and covered; across the bowl is short and in the open.
const C_C = { x: 0, z: -110 };
const C_RX = 1040;
const C_RZ = 830;
const planC: Plan = (() => {
  const at = (deg: number, rn: number) => ellipse(C_C, C_RX, C_RZ, deg, rn);
  const nodes: Record<string, P> = {
    supply: at(180, 0.84), station: at(204, 0.74), waterworks: at(156, 0.74), quarry: at(198, 0.6), relay: at(162, 0.6),
    fuel: at(237, 0.8), control: at(246, 0.6), assembly: at(266, 0.74), launchpad: at(284, 0.88), radar: at(302, 0.64),
    lodge: at(326, 0.62), yard: at(334, 0.82), cannery: at(356, 0.86), wreck: at(12, 0.93), smelter: at(18, 0.62), coldstore: at(34, 0.8),
    robotworks: at(60, 0.7), terminal: at(88, 0.66), powerplant: at(96, 0.86), highrise: at(116, 0.8), carpark: at(126, 0.62),
  };
  const spur = (deg: number): Ridge => ({ pts: [at(deg, 0.5), at(deg, 1.02)], top: 30, hw: 34 });
  const ramps: { a: P; b: P; w: number }[] = [];
  for (const deg of [170, 192, 250, 280, 330, 6, 70, 110]) ramps.push({ a: at(deg, 0.56), b: at(deg + 4, 0.4), w: 12 });
  return {
    id: "c",
    title: "案C すり鉢（縁に4地域、底の台地にボス）",
    nodes,
    camp: at(180, 0.97),
    boss: C_C,
    base: (x, z) => {
      const rn = ellipseR(x, z, C_C, C_RX, C_RZ, 11);
      if (rn > 1) return SEA_Y;
      const rim = 44 * sstep(0.47, 0.5, rn) * (1 - sstep(0.7, 1.0, rn)) + 6 * (1 - sstep(0.9, 1, rn));
      const bowl = -10 * (1 - sstep(0.4, 0.5, rn));
      return rim + bowl + 6 * fbm(x, z, 210, 12) + 2.5 * fbm(x, z, 70, 13);
    },
    ridges: [spur(225), spur(315), spur(45), spur(135)],
    joins: [["reservoir", "launch", 2], ["reservoir", "city", 2], ["launch", "harbor", 1], ["city", "harbor", 1]],
    ramps,
    carve: (x, z, h) => {
      const d = Math.hypot(x - C_C.x, (z - C_C.z) * 1.2);
      if (d < 120) return 20;
      if (d < 126) return 20 - (d - 120) * 5;
      for (const deg of [180, 0]) {
        const b = bearing(deg);
        const across = Math.abs(-(x - C_C.x) * b.z + (z - C_C.z) * b.x);
        const along = (x - C_C.x) * b.x + (z - C_C.z) * b.z;
        if (across < 8 && along > 100 && along < 190) return Math.min(h + 30, Math.max(h, 20 - (along - 120) * 0.42));
      }
      return h;
    },
    regionLabel: { reservoir: { x: 0, z: 560 }, launch: { x: -890, z: 120 }, city: { x: 900, z: 40 }, harbor: { x: -120, z: -560 } },
    order: "ダム湖 → 発射場・機械都市 → 港湾（縁を回る）。底を突っ切れば港湾へ早いが、開けている",
  };
})();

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

function build(plan: Plan, src: World): World {
  const h = new Float32Array(GW * GH);
  const pre = new Float32Array(GW * GH);
  const kind = new Uint8Array(GW * GH);
  const cross = crossLinks(plan);
  const links = [...INNER.map(([a, b]) => ({ a, b, cross: false })), { a: "camp", b: "supply", cross: false }, ...cross.map(([a, b]) => ({ a, b, cross: true }))];
  const passes: { at: P; along: P }[] = [];
  for (const [a, b] of cross)
    for (const r of plan.ridges) {
      const at = crossing(plan.nodes[a], plan.nodes[b], r.pts);
      if (!at) continue;
      // The ridge's direction at the crossing.
      let best = 0;
      for (let k = 0; k + 1 < r.pts.length; k++) if (segDist(at, r.pts[k], r.pts[k + 1]).d < segDist(at, r.pts[best], r.pts[best + 1]).d) best = k;
      const dx = r.pts[best + 1].x - r.pts[best].x, dz = r.pts[best + 1].z - r.pts[best].z, l = Math.hypot(dx, dz);
      passes.push({ at, along: { x: dx / l, z: dz / l } });
    }
  for (let j = 0; j < GH; j++)
    for (let i = 0; i < GW; i++) {
      const x = cx(i), z = cz(j);
      const b = plan.base(x, z);
      pre[idx(i, j)] = b;
      let v = b;
      if (b > SEA_Y)
        for (const r of plan.ridges) {
          const d = lineDist({ x: x + 34 * fbm(x, z, 200, 41), z: z + 34 * fbm(x, z, 200, 42) }, r.pts);
          if (d < r.hw) v = Math.max(v, b + r.top * (1 - (d / r.hw) ** 2) * (0.8 + 0.35 * fbm(x, z, 110, 21)) + 6 * noise(x / 22, z / 22, 23) * (1 - d / r.hw));
        }
      for (const p of passes) {
        const rx = x - p.at.x, rz = z - p.at.z;
        const along = Math.abs(rx * p.along.x + rz * p.along.z);
        if (along > 80 || Math.abs(-rx * p.along.z + rz * p.along.x) > 60) continue;
        v = Math.min(v, Math.max(b, b + 1 + Math.max(0, along - 16) * 1.8));
      }
      if (plan.carve) v = plan.carve(x, z, v, b);
      for (const r of plan.ramps ?? []) {
        const { d, t } = segDist({ x, z }, r.a, r.b);
        if (d < r.w && t > 0 && t < 1) v = Math.min(v, Math.max(plan.base(r.b.x, r.b.z), plan.base(r.a.x, r.a.z) + (plan.base(r.b.x, r.b.z) - plan.base(r.a.x, r.a.z)) * t) + 1);
      }
      h[idx(i, j)] = v;
      kind[idx(i, j)] = b <= SEA_Y ? SEA : 0;
    }
  // The ways inside a region bend round the ground: a rock band across the middle of each long
  // link with a way round one end, and a cliff-sided mesa beside it a third of the way along,
  // climbed by one ramp from the way (high ground over the way, as field-design.md asks).
  let side = 1;
  for (const l of links) {
    if (l.cross || l.a === "camp") continue;
    const a = plan.nodes[l.a], b = plan.nodes[l.b];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    if (len < 180) continue;
    const ux = (b.x - a.x) / len, uz = (b.z - a.z) / len;
    const nx = -uz, nz = ux;
    side = -side;
    const mid = { x: (a.x + b.x) / 2 + nx * 50 * side, z: (a.z + b.z) / 2 + nz * 50 * side };
    band(h, kind, { x: mid.x - nx * 90, z: mid.z - nz * 90 }, { x: mid.x + nx * 90, z: mid.z + nz * 90 }, 12);
    const m = { x: a.x + ux * len * 0.3 - nx * 75 * side, z: a.z + uz * len * 0.3 - nz * 75 * side };
    stamp(h, kind, m, 30, 11, { x: nx * side, z: nz * side });
  }
  // Today's POIs carried over whole, ground and buildings, each moved to its place in the plan and
  // lifted to the plan's ground there (as an area's frame is moved in areas.ts), the boss's pad too.
  const boxes: Bx[] = [];
  flatten(h, kind, plan.camp, 30);
  for (const id of Object.keys(plan.nodes)) transplant(h, kind, boxes, src, src.plan.nodes[id], plan.nodes[id], id === "supply" ? 130 : 105);
  transplant(h, kind, boxes, src, src.plan.boss, plan.boss, 120);
  const ground = h.slice();
  mark(h, kind, boxes);
  return { plan, h, ground, boxes, kind, links, passes: passes.map((p) => p.at) };
}

/** A mesa: cliffs `rise` metres high round a disc, one ramp down toward `dir`. */
function stamp(h: Float32Array, kind: Uint8Array, c: P, r: number, rise: number, dir: P) {
  const ci = Math.round((c.x - X0) / CELL), cj = Math.round((c.z - Z0) / CELL);
  const g = sample(h, c.x, c.z);
  if (g < 1) return;
  const span = Math.ceil((r + rise / 0.35 + 10) / CELL);
  for (let j = cj - span; j <= cj + span; j++)
    for (let i = ci - span; i <= ci + span; i++) {
      if (i < 0 || j < 0 || i >= GW || j >= GH || kind[idx(i, j)] === SEA) continue;
      const x = cx(i) - c.x, z = cz(j) - c.z;
      const d = Math.hypot(x, z) * (1 + 0.12 * noise(cx(i) / 25, cz(j) / 25, 31));
      let top = d < r ? g + rise : -Infinity;
      const along = x * dir.x + z * dir.z;
      const across = Math.abs(-x * dir.z + z * dir.x);
      if (across < 5 && along > 0) top = Math.max(top, g + rise - Math.max(0, along - r * 0.7) * 0.35);
      if (top > h[idx(i, j)]) h[idx(i, j)] = top;
    }
}

/** A rock band: a wall of rock `rise` metres high from a to b, too steep to climb. */
function band(h: Float32Array, kind: Uint8Array, a: P, b: P, rise: number) {
  for (let j = 0; j < GH; j++) {
    const z = cz(j);
    if (z < Math.min(a.z, b.z) - 30 || z > Math.max(a.z, b.z) + 30) continue;
    for (let i = 0; i < GW; i++) {
      const x = cx(i);
      if (x < Math.min(a.x, b.x) - 30 || x > Math.max(a.x, b.x) + 30 || kind[idx(i, j)] === SEA) continue;
      const { d, t } = segDist({ x, z }, a, b);
      const taper = Math.min(1, t * 6, (1 - t) * 6);
      const top = rise * taper * (1 - sstep(5, 8, d)) * (0.8 + 0.2 * noise(x / 18, z / 18, 51));
      if (top > 0) h[idx(i, j)] += top;
    }
  }
}

/** Carries the ground within `r` of `from` in today's world, and the boxes standing on it, to `to`. */
function transplant(h: Float32Array, kind: Uint8Array, boxes: Bx[], src: World, from: P, to: P, r: number) {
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
  for (const [x0, z0, x1, z1, y0, y1] of src.boxes)
    if (Math.hypot((x0 + x1) / 2 - from.x, (z0 + z1) / 2 - from.z) < r) boxes.push([x0 + ox, z0 + oz, x1 + ox, z1 + oz, y0 + dy, y1 + dy]);
}

/** Closes the cells a box stands on, as a wall to walk round and a top to see over. */
function mark(h: Float32Array, kind: Uint8Array, boxes: Bx[]) {
  for (const [x0, z0, x1, z1, y0, y1] of boxes) {
    if (x1 - x0 < 1.5 || z1 - z0 < 1.5) continue;
    for (let j = Math.floor((z0 - Z0) / CELL); j <= Math.floor((z1 - Z0) / CELL); j++)
      for (let i = Math.floor((x0 - X0) / CELL); i <= Math.floor((x1 - X0) / CELL); i++) {
        if (i < 0 || j < 0 || i >= GW || j >= GH) continue;
        const k = idx(i, j);
        if (kind[k] === SEA || y0 > h[k] + 2.5 || y1 < h[k] + 2) continue;
        h[k] = Math.max(h[k], y1);
        kind[k] = BLOCK;
      }
  }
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

function sample(h: Float32Array, x: number, z: number) {
  const fx = (x - X0) / CELL - 0.5, fz = (z - Z0) / CELL - 0.5;
  const i = clamp(Math.floor(fx), 0, GW - 2), j = clamp(Math.floor(fz), 0, GH - 2);
  const tx = clamp(fx - i, 0, 1), tz = clamp(fz - j, 0, 1);
  const a = h[idx(i, j)], b = h[idx(i + 1, j)], c = h[idx(i, j + 1)], d = h[idx(i + 1, j + 1)];
  return a + (b - a) * tx + (c - a) * tz + (a - b - c + d) * tx * tz;
}

// ---- today's world, drawn the same way ----------------------------------------------------------

async function nowWorld(): Promise<World> {
  const { terrainHeight, offshore, steepAt } = await import("../src/ringfall/sim/terrain");
  const { POIS, BOXES, CAMP, FRONT_LINKS, DECKS } = await import("../src/ringfall/sim/map");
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
  mark(h, kind, boxes);
  const nodes: Record<string, P> = {};
  for (const p of POIS) if (p.id in NAME) nodes[p.id] = { x: p.x, z: p.z };
  const pad = POIS.find((p) => p.id === "pad")!;
  const regions: Record<Region, P> = { reservoir: { x: -60, z: 260 }, harbor: { x: 0, z: -620 }, city: { x: 880, z: -40 }, launch: { x: -980, z: -40 } };
  const plan: Plan = {
    id: "now",
    title: "今のマップ",
    nodes,
    camp: { x: (CAMP.gate.x0 + CAMP.gate.x1) / 2, z: CAMP.gate.z - 10 },
    boss: { x: pad.x, z: pad.z },
    base: () => 0,
    ridges: [],
    joins: [],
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
  return { plan, h, ground, boxes, kind, links, passes: [], steep };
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
    const a = (r / 48) * Math.PI * 2;
    let maxSlope = -Infinity;
    for (let d = 6; d <= 250; d += 4) {
      const x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
      if (x < X0 || z < Z0 || x >= X1 || z >= Z1) break;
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
          const v = sample(w.h, x + dx, z + dz);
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
    const path = walk(w, a, b);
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
    // Walked, not straight: a long way round is what the player feels.
    long: paths.filter((p) => p.a !== "camp" && p.walk > 400).length,
    links: straights.length,
    ratioMid: q(ratios, 0.5),
    ratioMax: ratios[ratios.length - 1],
    unreached: paths.filter((p) => !p.path).length,
    cross: cross.map((p) => `${NAME[p.a]}→${NAME[p.b]} ${Math.round(p.straight)} m`),
    crossMid: q(cross.map((p) => p.straight).sort((a, b) => a - b), 0.5),
    paths,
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
  for (const p of w.passes) {
    const [x, y] = px(p);
    svg.push(`<circle cx="${x}" cy="${y}" r="9" fill="#fff" stroke="#222" stroke-width="2.5"/>`);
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
  const [bx, by] = px(w.plan.boss);
  svg.push(`<circle cx="${bx}" cy="${by}" r="13" fill="#9b3fc0" stroke="#fff" stroke-width="3"/>`);
  svg.push(`<text x="${bx + 17}" y="${by + 6}" font-size="17" font-weight="700" fill="#111" stroke="#fff" stroke-width="4" paint-order="stroke">ボス</text>`);
  const [cxp, cyp] = px(w.plan.camp);
  svg.push(`<circle cx="${cxp}" cy="${cyp}" r="11" fill="#fff" stroke="#1f6fd1" stroke-width="5"/>`);
  svg.push(`<text x="${cxp + 16}" y="${cyp + 6}" font-size="17" font-weight="700" fill="#111" stroke="#fff" stroke-width="4" paint-order="stroke">野営地</text>`);
  const Wp = GW * S, Hp = GH * S;
  svg.push(`<rect x="16" y="16" width="${36 + w.plan.title.length * 24}" height="44" rx="6" fill="#fff" fill-opacity="0.9"/><text x="30" y="47" font-size="24" font-weight="700" fill="#111">${esc(w.plan.title)}</text>`);
  const legend: [string, string][] = [["#3cb371", "段0"], ["#4aa3df", "段1"], ["#f0a030", "段2"], ["#e04848", "段3"], ["#ffd84a", "地域の中の道（歩ける道を探した線）"], ["#ff7a1a", "地域をまたぐ道"], ["#fff", "峠"], ["#7a6e62", "越えられない崖（45°より急）"], ["#ececf0", "建物の箱（グレーボックス）"]];
  svg.push(`<rect x="16" y="${Hp - 24 - legend.length * 24}" width="330" height="${legend.length * 24 + 12}" rx="6" fill="#fff" fill-opacity="0.9"/>`);
  legend.forEach(([c, t], n) => {
    const y = Hp - 18 - (legend.length - n) * 24 + 12;
    svg.push(`<rect x="28" y="${y - 12}" width="16" height="14" fill="${c}" stroke="#333" stroke-width="1"/><text x="54" y="${y}" font-size="15" fill="#111">${t}</text>`);
  });
  const bar = (250 / CELL) * S;
  svg.push(`<rect x="${Wp - bar - 40}" y="${Hp - 52}" width="${bar + 24}" height="36" rx="6" fill="#fff" fill-opacity="0.9"/><line x1="${Wp - bar - 28}" y1="${Hp - 26}" x2="${Wp - 28}" y2="${Hp - 26}" stroke="#111" stroke-width="3"/><text x="${Wp - bar / 2 - 28}" y="${Hp - 32}" font-size="14" text-anchor="middle" fill="#111">250 m</text>`);
  svg.push(`<text x="${Wp - 40}" y="54" font-size="26" font-weight="700" text-anchor="middle" fill="#111" stroke="#fff" stroke-width="4" paint-order="stroke">北↑</text>`);
  const over = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${Wp}" height="${Hp}" font-family="Noto Sans CJK JP">${svg.join("")}</svg>`);
  await sharp(base).resize(Wp, Hp).composite([{ input: over }]).jpeg({ quality: 84 }).toFile(`${OUT}/${w.plan.id}-top.jpg`);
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
          let best = 0, bd = Math.hypot(w.plan.boss.x - cx(i), w.plan.boss.z - cz(j)) - 60;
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
  const first = m.paths.find((p) => p.cross && REGION_OF[p.a] === "reservoir" && p.path) ?? m.paths.find((p) => p.cross && p.path);
  if (first?.path) {
    const path = first.path;
    let k = Math.floor(path.length * 0.5);
    if (w.passes.length) {
      const pass = w.passes.reduce((b, p) => (lineDist(p, path) < lineDist(b, path) ? p : b));
      for (let q = 0; q < path.length; q++) if (Math.hypot(path[q].x - pass.x, path[q].z - pass.z) < Math.hypot(path[k].x - pass.x, path[k].z - pass.z)) k = q;
    }
    let back = k;
    while (back > 0 && pathLen(path.slice(back, k + 1)) < 120) back--;
    out.push({ name: "pass", at: path[back], to: path[Math.min(path.length - 1, k + 4)], label: `${NAME[first.a]}から${NAME[first.b]}へ、${w.passes.length ? "峠" : "地域の境"}の手前`, pitch: 2 });
  }
  const home = ["supply", "quarry", "relay", "station", "waterworks"].map((id) => n[id]);
  const mid = { x: home.reduce((s, p) => s + p.x, 0) / 5, z: home.reduce((s, p) => s + p.z, 0) / 5 };
  const centre = { x: Object.values(n).reduce((s, p) => s + p.x, 0) / 21, z: Object.values(n).reduce((s, p) => s + p.z, 0) / 21 };
  const from = toward(mid, centre, -330);
  out.push({ name: "air", at: from, to: centre, label: "ダム湖の上空 180 m から島の真ん中へ", up: 180, pitch: -16 });
  return out;
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const want = process.argv.slice(2);
  const now = await nowWorld();
  const plans: (() => Promise<World>)[] = [];
  if (!want.length || want.includes("now")) plans.push(async () => now);
  for (const p of [planA, planB, planC]) if (!want.length || want.includes(p.id)) plans.push(async () => build(p, now));
  const r = await renderer();
  for (const make of plans) {
    const w = await make();
    const m = measure(w);
    await r.load(w);
    await overlay(w, m, await r.shot({ top: true, w: GW * TOP_SCALE * 2, h: GH * TOP_SCALE * 2 }));
    for (const { name, at, to, label, up, pitch } of views(w, m)) {
      const eye = up ? Math.max(0, sample(w.ground, at.x, at.z)) + up : sample(w.ground, at.x, at.z) + EYE;
      const d = Math.hypot(to.x - at.x, to.z - at.z);
      const png = await r.shot({ w: 1920, h: 1080, x: at.x, y: eye, z: at.z, tx: to.x, ty: eye + Math.tan((pitch * Math.PI) / 180) * d, tz: to.z });
      const tag = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540" font-family="Noto Sans CJK JP"><rect x="12" y="12" width="${16 + label.length * 19}" height="36" rx="5" fill="#000" fill-opacity="0.55"/><text x="22" y="37" font-size="19" fill="#fff">${label}</text><line x1="474" y1="270" x2="486" y2="270" stroke="#fff" stroke-width="2"/><line x1="480" y1="264" x2="480" y2="276" stroke="#fff" stroke-width="2"/></svg>`);
      await sharp(png).resize(960, 540).composite([{ input: tag }]).jpeg({ quality: 86 }).toFile(`${OUT}/${w.plan.id}-${name}.jpg`);
    }
    console.log(`\n== ${w.plan.title}`);
    console.log(`陸 ${m.area.toFixed(2)} km² / 高さ ${m.range[0].toFixed(0)}〜${m.range[1].toFixed(0)} m / 拠点の間の地面の起伏（120 m 四方、真ん中）${m.relief.toFixed(1)} m`);
    console.log(`見通し（拠点の間の地面に立って、250 m 以内で見える地面の割合、真ん中）${(m.sight * 100).toFixed(0)}%`);
    console.log(`拠点の間（直線、真ん中）${m.linkMid.toFixed(0)} m / 歩いて 400 m を超える道 ${m.long} 本 / ${m.links} / 歩く道÷直線 真ん中 ${m.ratioMid.toFixed(2)}・最大 ${m.ratioMax.toFixed(2)} / 歩けない道 ${m.unreached}`);
    console.log(`地域をまたぐ道 ${m.cross.length} 本（真ん中 ${m.crossMid.toFixed(0)} m）: ${m.cross.join("、")}`);
    console.log(`開く順: ${w.plan.order}`);
  }
  await r.close();
  // The four side by side for each shot, as the doc shows them.
  if (want.length) return;
  for (const v of ["top", "camp", "pass", "air"]) {
    const [w, hgt] = v === "top" ? [GW, GH] : [960, 540];
    const tiles = await Promise.all(["now", "a", "b", "c"].map((id) => sharp(`${OUT}/${id}-${v}.jpg`).resize(w, hgt).toBuffer()));
    await sharp({ create: { width: w * 2, height: hgt * 2, channels: 3, background: "#000" } })
      .composite(tiles.map((input, n) => ({ input, left: (n % 2) * w, top: Math.floor(n / 2) * hgt })))
      .jpeg({ quality: 82 })
      .toFile(`${OUT}/sheet-${v}.jpg`);
  }
}
main();
