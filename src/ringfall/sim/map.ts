import { FRONT, VAULT, WORLD, ZIP, type EnemyKind, type HealKind, type Rarity, type WeaponKind } from "./config";
import { AREA, inArea, POI_AT, type AreaId } from "./areas";
import { LENGTHS, offStreet, STREETS } from "./streets";
import { layZips, type ZipLine } from "./ziplayout";
import { buildTerrain, CONTROL_RING, CRATERS, type FlatShape, floorLevel, highGround, LEVEL, offshore, roadLine, steepAt, surfaceAt, terrainHeight } from "./terrain";
import { hypot2 } from "./hypot";

/**
 * The world: four regions, a dried-up reservoir in the south and a dry harbor in the
 * north, joined by a pass road and a railway, the machine city east of a dried strait,
 * reached by a road and a rail bridge, and the launch site's plateau west of a dry canyon,
 * reached by a rail bridge and a road cut (see terrain.ts for their levels).
 * Everything solid is an axis-aligned box, so collision, line of sight and standing on
 * top are all the same cheap test (a fence stops only bodies). North is -z. The player chooses the region to start
 * in; every POI, district and way off in every region is open from the start.
 *
 * Boxes and points are written relative to the ground of their area and lifted to
 * its level here, so a building reads the same on the lakebed as on the mesa.
 */

/**
 * `steel` is painted plate: ship hulls, cranes, girders, carriages (its tint picks the paint).
 * `fence` is a fence or gate of steel bars: it stops a body but not a look or a shot (`rayWorld()`).
 * `prop` is a piece of the cover scattered over the open ground, or of the camp's furniture; its tint is what it is (`PROP`).
 */
export type BoxKind = "crate" | "container" | "wall" | "rock" | "pad" | "tower" | "slab" | "step" | "steel" | "fence" | "prop";

/** What a `prop` box is, by its tint: the renderer draws each as that thing. */
export const PROP = { pallets: 0, sandbags: 1, barrier: 2, cab: 3, bed: 4, car: 5, rubble: 6, tarp: 7, board: 8, shelf: 9, counter: 10, bench: 11, bedroll: 12 } as const;

/** A solid spanning y0..h. Floors, roofs and bridges have y0 > 0 and leave open space below. */
export interface Box {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  y0: number;
  h: number;
  kind: BoxKind;
  tint: number; // index into the renderer's palette for this kind
}

const box = (cx: number, cz: number, w: number, d: number, h: number, kind: BoxKind, tint = 0, y0 = 0): Box => ({
  x0: cx - w / 2,
  z0: cz - d / 2,
  x1: cx + w / 2,
  z1: cz + d / 2,
  y0,
  h,
  kind,
  tint,
});

const rect = (x0: number, z0: number, x1: number, z1: number, y0: number, h: number, kind: BoxKind, tint = 0): Box => ({ x0, z0, x1, z1, y0, h, kind, tint });

/** n = -z, s = +z, e = +x, w = -x. */
type Side = "n" | "s" | "e" | "w";
const DIR: Record<Side, [number, number]> = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] };
const SIDES: Side[] = ["n", "s", "e", "w"];

/** Height of one storey; floors and roofs sit at multiples of it. */
const STOREY = 3.4;
const WALL = 0.35;
const STEP_DEPTH = 0.55;

/**
 * The sizes a building is built to: storey height, wall thickness, doors (width and head),
 * windows (width, sill, head), the height of roller doors and the width of stair flights.
 * Most of the world is built to `HOUSE`; a POI built at the scale of real industry (`WORKS`)
 * passes its own to the helpers below.
 */
interface Scale {
  storey: number;
  wall: number;
  door: number;
  doorHead: number;
  window: number;
  sill: number;
  windowHead: number;
  roller: number;
  stair: number;
}
const HOUSE: Scale = { storey: STOREY, wall: WALL, door: 2.2, doorHead: 2.5, window: 1.4, sill: 1.1, windowHead: 2.1, roller: 4.4, stair: 1.4 };
/** Industrial scale: storeys of 4.5 m, half-metre walls, doors 2.4 by 3 m (a heavy, 2.2 m across and 2.9 m tall, walks through), roller doors 6 m high. */
const WORKS: Scale = { storey: 4.5, wall: 0.5, door: 2.4, doorHead: 3.0, window: 2.0, sill: 1.2, windowHead: 2.8, roller: 6, stair: 1.8 };
/** Homes and farms built to the scale of real ones: storeys of 3.2 m, doors 2.2 by 2.4 m, larger windows. */
const HOME: Scale = { storey: 3.2, wall: 0.3, door: 2.2, doorHead: 2.4, window: 1.6, sill: 1.0, windowHead: 2.3, roller: 4.5, stair: 1.4 };
/** The dam's intake tower: storeys of 5 m, six of them from the lakebed to the crest. */
const INTAKE: Scale = { ...WORKS, storey: 5 };
/** Steps a flight needs to climb `rise` with every riser under the step-up height. */
const stepsFor = (rise: number) => Math.ceil(rise / 0.42) - 1;

/**
 * Steps from a lower level (`base`, 0 = the ground) up to a platform edge at height
 * `top`. (ex, ez) is the centre of the edge; the stairs run away from it toward
 * `away`. Each riser is at most 0.42 m, under the step-up height, so they are
 * walked, not jumped.
 */
function stairs(ex: number, ez: number, away: Side, width: number, top: number, tint = 0, base = 0): Box[] {
  const rise = top - base;
  const n = stepsFor(rise);
  const [dx, dz] = DIR[away];
  const out: Box[] = [];
  for (let k = 0; k < n; k++) {
    const h = base + (rise * (n - k)) / (n + 1);
    const c = (k + 0.5) * STEP_DEPTH;
    if (dz !== 0) out.push(box(ex, ez + dz * c, width, STEP_DEPTH, h, "step", tint));
    else out.push(box(ex + dx * c, ez, STEP_DEPTH, width, h, "step", tint));
  }
  return out;
}

/**
 * The four walls of one storey between heights y0 and y1, with doors and pairs of windows cut
 * into the named sides, sized by `sc` (`HOUSE`: 2.2 m doors 2.5 m tall, windows from 1.1 m to 2.1 m).
 */
function walls(cx: number, cz: number, w: number, d: number, y0: number, y1: number, doors: Side[] = [], windows: Side[] = [], sc: Scale = HOUSE): Box[] {
  const WALL = sc.wall;
  const out: Box[] = [];
  for (const side of SIDES) {
    const alongX = side === "n" || side === "s";
    const len = alongX ? w : d;
    const holes: { a: number; b: number; door: boolean }[] = [];
    if (doors.includes(side)) holes.push({ a: -sc.door / 2, b: sc.door / 2, door: true });
    if (windows.includes(side)) {
      const off = doors.includes(side) ? len * 0.32 : len * 0.25;
      for (const sg of [-1, 1]) holes.push({ a: sg * off - sc.window / 2, b: sg * off + sc.window / 2, door: false });
    }
    holes.sort((p, q) => p.a - q.a);
    // Wall piece spanning [a, b] along the side, from height lo to hi.
    const piece = (a: number, b: number, lo: number, hi: number) => {
      const mid = (a + b) / 2;
      const span = b - a;
      if (span <= 0.01 || hi - lo <= 0.01) return;
      const [x, z] = alongX ? [cx + mid, side === "n" ? cz - d / 2 + WALL / 2 : cz + d / 2 - WALL / 2] : [side === "w" ? cx - w / 2 + WALL / 2 : cx + w / 2 - WALL / 2, cz + mid];
      out.push(alongX ? box(x, z, span, WALL, hi, "wall", 0, lo) : box(x, z, WALL, span, hi, "wall", 0, lo));
    };
    let cur = -len / 2;
    for (const hole of holes) {
      piece(cur, hole.a, y0, y1);
      if (hole.door) piece(hole.a, hole.b, y0 + sc.doorHead, y1);
      else {
        piece(hole.a, hole.b, y0, y0 + sc.sill);
        piece(hole.a, hole.b, y0 + sc.windowHead, y1);
      }
      cur = hole.b;
    }
    piece(cur, len / 2, y0, y1);
  }
  return out;
}

/** A 0.7 m wall around a roof at height H, leaving `open` sides free (stairs, bridges). */
function parapet(cx: number, cz: number, w: number, d: number, H: number, open: Side[] = []): Box[] {
  const out: Box[] = [];
  for (const side of SIDES) {
    if (open.includes(side)) continue;
    if (side === "n") out.push(box(cx, cz - d / 2 + 0.12, w, 0.25, H + 0.7, "wall", 1, H));
    if (side === "s") out.push(box(cx, cz + d / 2 - 0.12, w, 0.25, H + 0.7, "wall", 1, H));
    if (side === "e") out.push(box(cx + w / 2 - 0.12, cz, 0.25, d, H + 0.7, "wall", 1, H));
    if (side === "w") out.push(box(cx - w / 2 + 0.12, cz, 0.25, d, H + 0.7, "wall", 1, H));
  }
  return out;
}

/** A floor slab from y0 to h over [x0, x1] x [z0, z1] with a rectangular hole (a stairwell). */
function slabWithHole(x0: number, z0: number, x1: number, z1: number, y0: number, h: number, hx0: number, hz0: number, hx1: number, hz1: number): Box[] {
  const pieces = [rect(x0, z0, hx0, z1, y0, h, "slab"), rect(hx1, z0, x1, z1, y0, h, "slab"), rect(hx0, z0, hx1, hz0, y0, h, "slab"), rect(hx0, hz1, hx1, z1, y0, h, "slab")];
  return pieces.filter((p) => p.x1 - p.x0 > 0.01 && p.z1 - p.z0 > 0.01);
}

interface BuildingOpts {
  doors?: Side[];
  windows?: Side[];
  /** Outside stairs to the roof, at the corner of this side. */
  roof?: Side;
  /** Roof parapet sides left open besides the stairs', where a bridge lands. */
  open?: Side[];
  scale?: Scale;
}

/**
 * A one-room building of height H: walls with door and window openings, a flat roof
 * slab, a low parapet around the roof, and optional outside stairs up to it.
 */
function building(cx: number, cz: number, w: number, d: number, H: number, o: BuildingOpts = {}): Box[] {
  const sc = o.scale ?? HOUSE;
  const out = walls(cx, cz, w, d, 0, H - 0.3, o.doors, o.windows, sc);
  out.push(box(cx, cz, w, d, H, "slab", 0, H - 0.3));
  out.push(...parapet(cx, cz, w, d, H, [...(o.roof ? [o.roof] : []), ...(o.open ?? [])]));
  if (o.roof) out.push(...roofStairs(cx, cz, w, d, H, o.roof, sc.stair));
  return out;
}

/** Outside stairs up to a roof at height H, against the corner of side `r`, running away from the wall. */
function roofStairs(cx: number, cz: number, w: number, d: number, H: number, r: Side, width: number): Box[] {
  const inset = width / 2 + 0.3;
  if (r === "n" || r === "s") return stairs(cx + w / 2 - inset, r === "n" ? cz - d / 2 : cz + d / 2, r, width, H);
  return stairs(r === "e" ? cx + w / 2 : cx - w / 2, cz + d / 2 - inset, r, width, H);
}

interface TowerOpts {
  /** Doors per storey, from the ground floor up. */
  doors?: Side[][];
  windows?: Side[][];
  /** Roof parapet sides left open, where a bridge lands. */
  open?: Side[];
  /** A second stair core at the west end, its flights climbing east: a long building climbed from either end. */
  twin?: true;
  scale?: Scale;
}

/** A floor slab with rectangular holes ([x0, z0, x1, z1] each, apart along x, in order). */
function slabWithHoles(x0: number, z0: number, x1: number, z1: number, y0: number, h: number, holes: [number, number, number, number][]): Box[] {
  const out: Box[] = [];
  let cur = x0;
  for (const [hx0, hz0, hx1, hz1] of holes) {
    out.push(rect(cur, z0, hx0, z1, y0, h, "slab"), rect(hx0, z0, hx1, hz0, y0, h, "slab"), rect(hx0, hz1, hx1, z1, y0, h, "slab"));
    cur = hx1;
  }
  out.push(rect(cur, z0, x1, z1, y0, h, "slab"));
  return out.filter((p) => p.x1 - p.x0 > 0.01 && p.z1 - p.z0 > 0.01);
}

/**
 * A building of several storeys with stairs inside up to every floor and the roof.
 * Each flight climbs westward along the north wall on even storeys and along the
 * south wall on odd ones, under a stairwell in the slab above; enter it at its
 * east end. A door on the north wall of an even storey (south wall of an odd one)
 * would open onto the flight, so doors go on the other sides. Needs w >= 8, d >= 7.
 */
function tower(cx: number, cz: number, w: number, d: number, floors: number, o: TowerOpts = {}): Box[] {
  const sc = o.scale ?? HOUSE;
  const { storey: STOREY, wall: WALL, stair } = sc;
  const x0 = cx - w / 2;
  const x1 = cx + w / 2;
  const z0 = cz - d / 2;
  const z1 = cz + d / 2;
  const n = stepsFor(STOREY);
  const sx1 = x1 - WALL - 0.4;
  const sx0 = sx1 - n * STEP_DEPTH;
  const out: Box[] = [];
  for (let k = 0; k < floors; k++) {
    const base = k * STOREY;
    const top = base + STOREY;
    out.push(...walls(cx, cz, w, d, base, top - 0.3, o.doors?.[k], o.windows?.[k], sc));
    const [za, zb] = k % 2 === 0 ? [z0 + WALL, z0 + WALL + stair] : [z1 - WALL - stair, z1 - WALL];
    for (let j = 0; j < n; j++) {
      const x = sx1 - (j + 0.5) * STEP_DEPTH;
      out.push(rect(x - STEP_DEPTH / 2, za, x + STEP_DEPTH / 2, zb, base, base + (STOREY * (j + 1)) / (n + 1), "step"));
    }
    if (o.twin) {
      const tx0 = x0 + WALL + 0.4;
      for (let j = 0; j < n; j++) {
        const x = tx0 + (j + 0.5) * STEP_DEPTH;
        out.push(rect(x - STEP_DEPTH / 2, za, x + STEP_DEPTH / 2, zb, base, base + (STOREY * (j + 1)) / (n + 1), "step"));
      }
      out.push(...slabWithHoles(x0, z0, x1, z1, top - 0.3, top, [[tx0, za, tx0 + n * STEP_DEPTH, zb], [sx0, za, sx1, zb]]));
    } else out.push(...slabWithHole(x0, z0, x1, z1, top - 0.3, top, sx0, za, sx1, zb));
  }
  out.push(...parapet(cx, cz, w, d, floors * STOREY, o.open));
  return out;
}

/**
 * A tall landmark: `floors` storeys with doors on the south and east of the ground
 * floor and windows all round above, a supply bin on the top floor.
 */
function highRise(cx: number, cz: number, w: number, d: number, floors: number, scale: Scale = HOUSE): Box[] {
  const windows: Side[][] = [["w"]];
  for (let k = 1; k < floors; k++) windows.push(["n", "s", "e", "w"]);
  return tower(cx, cz, w, d, floors, { doors: [["s", "e"]], windows, scale });
}

/** The harbor's lighthouse on its headland, in the bay's frame: the highest view over the harbor. */
const LIGHTHOUSE = { x: -116, z: -553, floors: 7 } as const;

/** The landing pad's control tower, in the pad's frame (190 m north of the heart's). */
const PAD_TOWER = { x: -100, z: 40, floors: 5 } as const;

/**
 * The tether's anchor, in the anchor's frame (areas.ts), its heights over the landing pad's
 * (LEVEL.dam). The plinth is a stepped round of radius `r`, its top a little over the pad's
 * so the pad's ground never shows through it, walked onto from the pad's north edge; its sides go
 * down to `foot`, under the lowest ground round it. On it the clamp ring, of radius `ring`
 * and a storey high, and in that the shaft: `shaft` metres either side of the middle, walls `wall`
 * thick, a scaffold of `floors` storeys inside up to the gallery, and broken off far above.
 */
const ANCHOR = { r: 42, top: 0.3, foot: -12, ring: 22, ringTop: 3.7, shaft: 11, wall: 1.5, floors: 9 } as const;
/** The floor of the shaft's gallery, where its scaffold ends: windows all round, the highest view over the pad. */
const ANCHOR_GALLERY = ANCHOR.ringTop + ANCHOR.floors * STOREY;
/** A bin in the anchor's frame at height `y` over the pad, as EXTRA_BINS writes it (over the floor under it). */
const anchorBin = (fx: number, fz: number, y: number) => {
  const [x, z] = inArea("anchor", fx, fz);
  return { x, z, y: LEVEL.dam + y - floorLevel(x, z) };
};

/**
 * Tall buildings: where they stand in their area's frame, their size, storeys and scale. Their
 * top-floor bins (in EXTRA_BINS) hold a POI's best (`top`).
 */
const HIGH_RISES = (
  [
    { x: -25, z: -14, w: 8, d: 8, floors: 6, level: LEVEL.lakebed, area: "heart", sc: HOUSE }, // the drowned town's church spire (heartTown() puts its steeple on top)
    { x: PAD_TOWER.x, z: PAD_TOWER.z - 190, w: 10, d: 10, floors: PAD_TOWER.floors, level: LEVEL.dam, area: "heart", sc: WORKS }, // the pad's control tower (pad() puts its cab on top)
    { x: -30, z: -55, w: 10, d: 10, floors: 4, level: LEVEL.quarryTop, area: "quarry", sc: WORKS }, // the quarry office on its top terrace
    { x: -25, z: -20, w: 14, d: 12, floors: 4, level: LEVEL.mesa, area: "relay", sc: WORKS }, // the relay's equipment block
    { x: -15, z: 45, w: 30, d: 12, floors: 5, level: LEVEL.shore, area: "factory", sc: HOME }, // a block of flats by the works
  ] as const
).map((h) => {
  const [x, z] = inArea(h.area, h.x, h.z);
  return { ...h, x, z };
});

/** A walkway slab whose top is at height y. */
const bridge = (x0: number, z0: number, x1: number, z1: number, y: number): Box => rect(x0, z0, x1, z1, y - 0.3, y, "slab", 1);

/** Moves boxes authored in a district's own frame into place. */
const place = (dx: number, dz: number, boxes: Box[]): Box[] => boxes.map((b) => ({ ...b, x0: b.x0 + dx, x1: b.x1 + dx, z0: b.z0 + dz, z1: b.z1 + dz }));

/** Moves boxes written in an area's frame (areas.ts) into place. */
const placeIn = (a: AreaId, boxes: Box[]): Box[] => place(AREA[a][0], AREA[a][1], boxes);

/** A point written in an area's frame, moved into place. */
const at = <T extends { x: number; z: number }>(a: AreaId, q: T): T => ({ ...q, x: q.x + AREA[a][0], z: q.z + AREA[a][1] });

/** Raises boxes by `dy`: a building stood on a deck or a roof. */
const lift = (dy: number, boxes: Box[]): Box[] => boxes.map((b) => ({ ...b, y0: b.y0 + dy, h: b.h + dy }));

/** Repaints the boxes of one kind that `which` picks (a ship's walls as steel plate, a lighthouse's bands). */
const paint = (boxes: Box[], from: BoxKind, kind: BoxKind, tint: (b: Box) => number, which: (b: Box) => boolean = () => true): Box[] =>
  boxes.map((b) => (b.kind === from && which(b) ? { ...b, kind, tint: tint(b) } : b));

/** A hole in a wall: `at` metres along its side from the side's middle, `w` wide, from `sill` up to `head` over the wall's foot. */
interface Hole {
  side: Side;
  at?: number;
  w: number;
  head: number;
  sill?: number;
}

/**
 * Four walls between heights y0 and y1 round (cx, cz) with any holes cut into them: the
 * general form of `walls()`, for roller doors and long bands of windows.
 */
function shell(cx: number, cz: number, w: number, d: number, y0: number, y1: number, holes: Hole[], kind: BoxKind = "wall", tint = 0, WALL = HOUSE.wall): Box[] {
  const out: Box[] = [];
  for (const side of SIDES) {
    const alongX = side === "n" || side === "s";
    const len = alongX ? w : d;
    const piece = (a: number, b: number, lo: number, hi: number) => {
      const span = b - a;
      if (span <= 0.01 || hi - lo <= 0.01) return;
      const mid = (a + b) / 2;
      const [x, z] = alongX ? [cx + mid, side === "n" ? cz - d / 2 + WALL / 2 : cz + d / 2 - WALL / 2] : [side === "w" ? cx - w / 2 + WALL / 2 : cx + w / 2 - WALL / 2, cz + mid];
      out.push(alongX ? box(x, z, span, WALL, hi, kind, tint, lo) : box(x, z, WALL, span, hi, kind, tint, lo));
    };
    let cur = -len / 2;
    for (const h of holes.filter((q) => q.side === side).sort((p, q) => (p.at ?? 0) - (q.at ?? 0))) {
      const a = Math.max(-len / 2, (h.at ?? 0) - h.w / 2);
      const b = Math.min(len / 2, (h.at ?? 0) + h.w / 2);
      piece(cur, a, y0, y1);
      piece(a, b, y0, y0 + (h.sill ?? 0));
      piece(a, b, Math.min(y1, y0 + h.head), y1);
      cur = b;
    }
    piece(cur, len / 2, y0, y1);
  }
  return out;
}

interface HallOpts {
  /** Roller doors, as high as the scale's `roller` (tall enough for a truck, and for anything tall to see in), `w` wide (default 0.6 m more than high), at `at` metres along their side from its middle. */
  doors?: { side: Side; at?: number; w?: number }[];
  /** Plain doors, as the scale's. */
  hatches?: { side: Side; at?: number }[];
  /** Sides with a band of high windows, out of reach from the floor: light in, a view out from the mezzanines. */
  windows?: Side[];
  /**
   * Mezzanines: a slab `depth` metres deep along the inside of `side`, its top at `y`, railed
   * along its open edge, with a flight up from the floor at `stair` metres along it from its middle.
   */
  mezz?: { side: Side; depth: number; y: number; stair?: number; from?: number; to?: number }[];
  /** Two rows of columns along the hall's length, this far apart along it. */
  columns?: number;
  /** Roof parapet sides left open (a bridge, a stair tower beside it). */
  open?: Side[];
  /** Walls as painted plate (a shed of corrugated steel) of this tint, rather than concrete. */
  steel?: number;
  /** Outside stairs up to the roof, at the corner of this side (as `building()`'s). */
  roof?: Side;
  scale?: Scale;
}

/** A mezzanine along the inside of one wall of a shed `w` by `d` round (cx, cz), as `HallOpts.mezz` writes it, with its flight `stair` wide. */
type Mezz = NonNullable<HallOpts["mezz"]>[number];
function mezzanine(cx: number, cz: number, w: number, d: number, WALL: number, m: Mezz, sw: number): Box[] {
  const out: Box[] = [];
  const x0 = cx - w / 2 + WALL;
  const x1 = cx + w / 2 - WALL;
  const z0 = cz - d / 2 + WALL;
  const z1 = cz + d / 2 - WALL;
  const alongX = m.side === "n" || m.side === "s";
  const half = (alongX ? x1 - x0 : z1 - z0) / 2;
  const from = m.from ?? -half;
  const to = m.to ?? half;
  // The slab, its edge rail (open over the stairs' landing), and the flight up into the hall.
  const [a0, a1] = alongX ? [cx + from, cx + to] : [cz + from, cz + to];
  const edge = m.side === "n" ? z0 + m.depth : m.side === "s" ? z1 - m.depth : m.side === "w" ? x0 + m.depth : x1 - m.depth;
  const inner = m.side === "n" || m.side === "w" ? 1 : -1;
  if (alongX) out.push(rect(a0, Math.min(edge, m.side === "n" ? z0 : z1), a1, Math.max(edge, m.side === "n" ? z0 : z1), m.y - 0.3, m.y, "slab"));
  else out.push(rect(Math.min(edge, m.side === "w" ? x0 : x1), a0, Math.max(edge, m.side === "w" ? x0 : x1), a1, m.y - 0.3, m.y, "slab"));
  const s = m.stair ?? 0;
  const railTo = (p: number, q: number) =>
    alongX ? rect(p, edge - (inner > 0 ? 0.15 : 0), q, edge + (inner > 0 ? 0 : 0.15), m.y, m.y + 1.0, "steel", 2) : rect(edge - (inner > 0 ? 0.15 : 0), p, edge + (inner > 0 ? 0 : 0.15), q, m.y, m.y + 1.0, "steel", 2);
  const sc = (alongX ? cx : cz) + s;
  out.push(railTo(a0, sc - sw / 2), railTo(sc + sw / 2, a1));
  const away: Side = m.side === "n" ? "s" : m.side === "s" ? "n" : m.side === "w" ? "e" : "w";
  out.push(...(alongX ? stairs(sc, edge, away, sw, m.y) : stairs(edge, sc, away, sw, m.y)));
  return out;
}

/**
 * A large single-volume shed (a warehouse, a hangar, a works hall) of height H: thin walls with
 * wide roller doors, a flat roof, mezzanines inside along its walls with stairs up to them, and
 * columns holding the roof. The roof is reached from outside (a stair tower set against it).
 */
function hall(cx: number, cz: number, w: number, d: number, H: number, o: HallOpts = {}): Box[] {
  const size = o.scale ?? HOUSE;
  const WALL = size.wall;
  const holes: Hole[] = [
    ...(o.doors ?? []).map((q) => ({ side: q.side, at: q.at, w: q.w ?? size.roller + 0.6, head: size.roller })),
    ...(o.hatches ?? []).map((q) => ({ side: q.side, at: q.at, w: size.door, head: size.doorHead })),
  ];
  // A band of windows round the top, broken by piers so it reads as a row of panes.
  for (const side of o.windows ?? []) {
    const len = side === "n" || side === "s" ? w : d;
    // Panes stop short of a door on the same side: a pane's sill is wall from the floor up.
    const doors = holes.filter((q) => q.side === side);
    const clear = (t: number) => doors.every((q) => Math.abs(t - (q.at ?? 0)) >= q.w / 2 + 1.2 + 0.3);
    for (let t = -len / 2 + 3; t <= len / 2 - 3; t += 4) if (clear(t)) holes.push({ side, at: t, w: 2.4, sill: H - 2.6, head: H - 1.2 });
  }
  const kind: BoxKind = o.steel === undefined ? "wall" : "steel";
  const out = shell(cx, cz, w, d, 0, H - 0.3, holes, kind, o.steel ?? 0, WALL);
  out.push(box(cx, cz, w, d, H, "slab", 0, H - 0.3));
  out.push(...parapet(cx, cz, w, d, H, [...(o.open ?? []), ...(o.roof ? [o.roof] : [])]));
  if (o.roof) out.push(...roofStairs(cx, cz, w, d, H, o.roof, size.stair));
  out.push(...(o.mezz ?? []).flatMap((m) => mezzanine(cx, cz, w, d, WALL, m, size.stair)));
  if (o.columns) {
    const long = w >= d;
    const len = long ? w : d;
    for (let t = -len / 2 + o.columns; t <= len / 2 - o.columns + 0.01; t += o.columns)
      for (const k of [-1, 1]) {
        const off = (k * (long ? d : w)) / 6;
        out.push(long ? box(cx + t, cz + off, 0.5, 0.5, H - 0.3, "steel", 2) : box(cx + off, cz + t, 0.5, 0.5, H - 0.3, "steel", 2));
      }
  }
  return out;
}

/**
 * A walkway at height y between two points on a line along x or along z, `width` wide, with a
 * knee-high rail along both sides: low enough that whoever stands on it is seen from below.
 */
function catwalk(ax: number, az: number, bx: number, bz: number, y: number, width = 1.6, tint = 0): Box[] {
  const alongX = Math.abs(bx - ax) >= Math.abs(bz - az);
  const [a, b] = alongX ? [Math.min(ax, bx), Math.max(ax, bx)] : [Math.min(az, bz), Math.max(az, bz)];
  const c = alongX ? az : ax;
  const h = width / 2;
  if (alongX)
    return [rect(a, c - h, b, c + h, y - 0.3, y, "slab", 1), rect(a, c - h - 0.05, b, c - h + 0.2, y, y + 0.5, "steel", tint), rect(a, c + h - 0.2, b, c + h + 0.05, y, y + 0.5, "steel", tint)];
  return [rect(c - h, a, c + h, b, y - 0.3, y, "slab", 1), rect(c - h - 0.05, a, c - h + 0.2, b, y, y + 0.5, "steel", tint), rect(c + h - 0.2, a, c + h + 0.05, b, y, y + 0.5, "steel", tint)];
}

/**
 * A length of railway along x or along z on ground at 0: a dark ballast bed 3 m wide and two
 * rails on it, both under the step-up height, so it is walked over and seen, never climbed.
 */
function track(ax: number, az: number, bx: number, bz: number, y = 0): Box[] {
  const alongX = Math.abs(bx - ax) >= Math.abs(bz - az);
  const [a, b] = alongX ? [Math.min(ax, bx), Math.max(ax, bx)] : [Math.min(az, bz), Math.max(az, bz)];
  const c = alongX ? az : ax;
  const run = (lo: number, hi: number, y0: number, h: number, kind: BoxKind, tint: number) => (alongX ? rect(a, c + lo, b, c + hi, y0, h, kind, tint) : rect(c + lo, a, c + hi, b, y0, h, kind, tint));
  return [run(-1.5, 1.5, y - 0.2, y + 0.12, "step", 1), run(-0.8, -0.66, y + 0.12, y + 0.26, "steel", 2), run(0.66, 0.8, y + 0.12, y + 0.26, "steel", 2)];
}

/**
 * A goods wagon 13 m long left on a track along x (`alongX`) or z, on ground at 0: its dark
 * underframe, and on it a container (`box`), an open hopper (`hopper`) or a low load of pipe
 * (`flat`). A box wagon is cover a heavy hides behind; a flat one, cover to crouch at.
 */
function wagon(cx: number, cz: number, alongX: boolean, load: "box" | "hopper" | "flat", tint: number, y = 0): Box[] {
  const at = (l: number, w: number, y0: number, h: number, kind: BoxKind, t: number) => (alongX ? box(cx, cz, l, w, h, kind, t, y0) : box(cx, cz, w, l, h, kind, t, y0));
  const out = [at(12.4, 2.4, y, y + 1.2, "steel", 1)];
  if (load === "box") out.push(at(12.2, 2.6, y + 1.2, y + 3.8, "container", tint));
  else if (load === "hopper") out.push(at(11.6, 2.8, y + 1.2, y + 3.4, "steel", 3));
  else out.push(at(11, 2.2, y + 1.2, y + 2.0, "steel", 2));
  return out;
}

/**
 * A gantry crane straddling a lane along z at x = cx: a stair tower for one leg (its foot on
 * the north, z0 - 8 .. z0), a railed catwalk at height H from it to the far leg at z1, the
 * driver's cab on the catwalk round `cab`, and the boom running out over all of it.
 */
function gantry(cx: number, z0: number, z1: number, H: number, cab: number): Box[] {
  const floors = Math.round(H / STOREY);
  const out = paint(tower(cx, z0 - 4, 8, 8, floors, { doors: [["e", "w"]], windows: [[], ["e"], ["w"], ["e", "w"]], open: ["s"] }), "wall", "steel", () => 0, (b) => b.tint === 0);
  out.push(rect(cx - 1.2, z0, cx + 1.2, z1, H - 0.3, H, "slab", 1));
  // Railings knee-high, so the catwalk's guard is seen from below; open round the cab.
  for (const [a, b] of [[z0, cab - 2.5], [cab + 2.5, z1]] as const) out.push(rect(cx - 1.25, a, cx - 1.0, b, H, H + 0.5, "steel", 0), rect(cx + 1.0, a, cx + 1.25, b, H, H + 0.5, "steel", 0));
  out.push(rect(cx - 2.5, cab - 2.5, cx + 2.5, cab + 2.5, H - 0.3, H, "slab", 1));
  out.push(...walls(cx, cab, 5, 5, H, H + 2.5, ["n", "s"], ["e", "w"]).map((b) => ({ ...b, kind: "steel" as const, tint: 3 })));
  out.push(rect(cx - 2.5, cab - 2.5, cx + 2.5, cab + 2.5, H + 2.5, H + 2.8, "slab", 1));
  out.push(box(cx, z1 + 1.5, 3, 3, H, "steel", 0));
  const len = z1 - z0 + 30;
  out.push(box(cx, (z0 + z1) / 2, 1.4, len, H + 4.4, "steel", 0, H + 3.6));
  return out;
}

/**
 * A terrace of `n` houses of `floors` storeys in a row along x from x0, each `w` by `d`, their
 * party walls side by side. Every other house has its front door (south); the others are
 * entered through a door in the party wall from the house beside, so the row is one way
 * through. Their roofs join into one long roof, open between the houses.
 */
function rowHouses(x0: number, cz: number, n: number, w: number, d: number, floors: number): Box[] {
  const out: Box[] = [];
  for (let i = 0; i < n; i++) {
    const ground: Side[] = [];
    if (i % 2 === 0) ground.push("s");
    // The party wall between this house and the next has a door when this one has the front door.
    if (i % 2 === 0 && i + 1 < n) ground.push("e");
    if (i % 2 === 1) ground.push("w");
    const windows: Side[][] = [i % 2 === 0 ? [] : ["s"]];
    for (let k = 1; k < floors; k++) windows.push(["s", "n"]);
    const open: Side[] = [...(i > 0 ? ["w" as const] : []), ...(i + 1 < n ? ["e" as const] : [])];
    out.push(...tower(x0 + w / 2 + i * w, cz, w, d, floors, { doors: [ground], windows, open }));
  }
  return out;
}

/**
 * A perimeter wall `h` high round a yard `w` by `d`, with a gap for each gate (`w` wide, at
 * `at` metres along its side from the middle).
 */
function compound(cx: number, cz: number, w: number, d: number, h: number, gates: { side: Side; at?: number; w: number }[]): Box[] {
  return shell(cx, cz, w, d, 0, h, gates.map((g) => ({ side: g.side, at: g.at, w: g.w, head: h + 1 })), "wall", 0).map((b) => ({ ...b, tint: 1 }));
}

/**
 * A round tank `r` metres in radius and `h` high, from crossing boxes (an octagon in steps),
 * painted plate of `tint`, with a thin ladder up the `ladder` side: a landmark, not a climb.
 */
function tank(cx: number, cz: number, r: number, h: number, ladder: Side, tint = 2, y0 = 0): Box[] {
  const s = r * 0.83;
  const q = r * 1.42;
  const out = [box(cx, cz, 2 * r, s, h, "steel", tint, y0), box(cx, cz, s, 2 * r, h, "steel", tint, y0), box(cx, cz, q, q, h, "steel", tint, y0)];
  // A darker cap.
  out.push(box(cx, cz, q * 0.8, q * 0.8, h + 0.6, "steel", 1, h));
  const [dx, dz] = DIR[ladder];
  const lx = cx + dx * (r + 0.1);
  const lz = cz + dz * (r + 0.1);
  out.push(dx !== 0 ? box(lx, lz, 0.2, 0.7, h + 1, "steel", 2, y0 + 1.2) : box(lx, lz, 0.7, 0.2, h + 1, "steel", 2, y0 + 1.2));
  return out;
}

/**
 * An open steel lattice tower `w` by `d`: four corner posts to `top`, a platform with a
 * stairwell at each of its `floors` storeys reached by flights inside (as `tower()`'s), knee
 * rails round each platform (the top one's open on the `open` sides), and girders across above.
 */
function lattice(cx: number, cz: number, w: number, d: number, floors: number, top: number, open: Side[] = []): Box[] {
  const out: Box[] = [];
  const x0 = cx - w / 2;
  const x1 = cx + w / 2;
  const z0 = cz - d / 2;
  const z1 = cz + d / 2;
  for (const [x, z] of [[x0 + 0.2, z0 + 0.2], [x1 - 0.2, z0 + 0.2], [x0 + 0.2, z1 - 0.2], [x1 - 0.2, z1 - 0.2]]) out.push(box(x, z, 0.4, 0.4, top, "steel", 2));
  const n = stepsFor(STOREY);
  const sx1 = x1 - 0.6;
  const sx0 = sx1 - n * STEP_DEPTH;
  for (let k = 0; k < floors; k++) {
    const base = k * STOREY;
    const lvl = base + STOREY;
    const [za, zb] = k % 2 === 0 ? [z0 + 0.4, z0 + 1.8] : [z1 - 1.8, z1 - 0.4];
    for (let j = 0; j < n; j++) {
      const x = sx1 - (j + 0.5) * STEP_DEPTH;
      out.push(rect(x - STEP_DEPTH / 2, za, x + STEP_DEPTH / 2, zb, base, base + (STOREY * (j + 1)) / (n + 1), "step", 0));
    }
    out.push(...slabWithHole(x0, z0, x1, z1, lvl - 0.3, lvl, sx0, za, sx1, zb).map((b) => ({ ...b, tint: 1 })));
    // Knee rails round the platform; the top one's are left off the `open` sides (a roof beside it).
    const rails: [Side, Box][] = [
      ["n", rect(x0, z0, x1, z0 + 0.15, lvl, lvl + 0.5, "steel", 2)],
      ["s", rect(x0, z1 - 0.15, x1, z1, lvl, lvl + 0.5, "steel", 2)],
      ["w", rect(x0, z0, x0 + 0.15, z1, lvl, lvl + 0.5, "steel", 2)],
      ["e", rect(x1 - 0.15, z0, x1, z1, lvl, lvl + 0.5, "steel", 2)],
    ];
    for (const [side, rail] of rails) if (k < floors - 1 || !open.includes(side)) out.push(rail);
  }
  // The mast above the top platform, its girders every few metres.
  for (let y = floors * STOREY + 4; y < top; y += 4) out.push(rect(x0, z0, x1, z0 + 0.25, y - 0.25, y, "steel", 2), rect(x0, z1 - 0.25, x1, z1, y - 0.25, y, "steel", 2));
  return out;
}

/**
 * Boxes written on ground at 0, grouped by the level of the floor each group stands on. A group
 * marked `loose` is lifted without pressing the ground flat under it (a catwalk out over a cliff).
 */
type Floors = ([number, Box[]] | [number, Box[], "loose"])[];

/** Ground the hand-built boxes stand on, pressed flat to their level (buildTerrain). */
const FLAT: FlatShape[] = [];

/**
 * Lifts boxes written on ground at 0 onto ground at `level`. Those standing on the
 * ground (not hanging below it, like the bridge's pillars) keep it flat at that level.
 */
function onLevel(level: number, boxes: Box[]): Box[] {
  const out = boxes.map((b) => ({ ...b, y0: b.y0 + level, h: b.h + level }));
  for (const b of out) if (b.y0 >= level) FLAT.push({ x0: b.x0, z0: b.z0, x1: b.x1, z1: b.z1, y: level });
  return out;
}

/** A point written relative to the ground of its area, at its absolute height. */
const onFloor = <T extends { x: number; z: number; y?: number }>(q: T): T & { y: number } => ({ ...q, y: (q.y ?? 0) + floorLevel(q.x, q.z) });

/** One robot of a squad, placed on the island from the start. */
export interface Member {
  kind: EnemyKind;
  x: number;
  z: number;
  /** Floor height it stands on (a roof, a platform). Authored relative to its area's ground, absolute once placed. */
  y?: number;
  /** Direction it watches while idle (yaw, 0 = north / -z). */
  face?: number;
  /** Its armour plate's tier (see PLATE): each POI's vault guard wears one. */
  plate?: Rarity;
  /** A turret of a holding's defence: it never leaves where it stands (`Enemy.post`). */
  post?: true;
}

/**
 * A squad notices and fights together: when one member engages, all do. Other
 * squads come only if they hear the shooting.
 */
export interface Squad {
  name: string;
  members: Member[];
  /** Waypoints walked in a loop while nothing is wrong. Without it the squad holds its posts. */
  patrol?: { x: number; z: number }[];
  /** Roams the roads between districts: hears gunfire from further away (NOISE.roamMult). */
  roam?: true;
}

/** `valuable` lists the kinds a bin may hold, each with its weight. */
export type LootTable = { weapon: [WeaponKind, Rarity][]; armor: Rarity[]; heals: number };

/** Stable names for the POIs: saves and other data refer to a POI by these, never by its place in `POIS`. */
export type PoiId = "supply" | "quarry" | "relay" | "pad" | "wreck" | "yard" | "smelter" | "station" | "waterworks" | "lodge" | "cannery" | "coldstore" | "terminal" | "carpark" | "robotworks" | "highrise" | "powerplant" | "control" | "assembly" | "launchpad" | "fuel" | "radar";
/** The boss's POI (the titan's pad): written as the boss in `POI_DEFS`, and no node of the front. */
export type BossId = "pad";

export interface Poi {
  id: PoiId;
  name: string;
  x: number;
  z: number;
  /** The objective banner shows when the player comes this close. */
  trigger: number;
  /** The way in from the main road: kept open and flat (the bot's default approach).*/
  entry: { x: number; z: number; yaw: number };
  /** Clearing the POI means beating every one of these squads. */
  squads: Squad[];
  /** The one with `vault` is its vault (`VAULT`). */
  bins: { x: number; z: number; y?: number; vault?: true }[];
  loot: LootTable;
  /**
   * What its plain bins hold for sure, each by the bin's place in `bins` (never the vault): nothing lies
   * loose on the floor, a thing is found in a bin or on a robot (the things that lay loose went into the
   * bin nearest where they lay, 2026-11-30). `at` is where it lay, in the POI's frame: the scattered
   * cover still keeps clear of it, so the ground is as it was built.
   */
  stock: { bin: number; at: [number, number]; weapon?: [WeaponKind, Rarity]; armor?: Rarity; heal?: HealKind }[];
  carePackage?: { x: number; z: number; weapon: [WeaponKind, Rarity] };
  boss?: true;
}

/** Facing directions for idle robots (yaw). */
const N = 0;
const E = Math.PI / 2;
const S = Math.PI;
const W = -Math.PI / 2;
const SW = (-3 * Math.PI) / 4;


/**
 * The wreck's hull in its frame: its middle along x, length, beam, the middle line it lies on,
 * and the accommodation block's middle along it (that and `DECK_BAYS` from the hull's middle).
 */
const SHIP = { x: 6, length: 140, beam: 26, z: -8, block: 52 } as const;
/** The wreck's main deck, over its three storeys of hull. */
const SHIP_DECK = WORKS.storey * 3;
/** The middles of the deck cargo's bays, forward of the accommodation block. */
const DECK_BAYS = [-52, -36, -20, -4, 12, 28] as const;
/** The gantry crane's catwalk, over its ground. */
const CRANE = STOREY * 4;

/** Moves a squad authored in a district's own frame into place. */
function placeSquad(sq: Squad, dx: number, dz: number): Squad {
  return { ...sq, members: sq.members.map((m) => onFloor({ ...m, x: m.x + dx, z: m.z + dz })), patrol: sq.patrol?.map((p) => ({ x: p.x + dx, z: p.z + dz })) };
}

function placePoi(p: Poi, [dx, dz]: readonly [number, number]): Poi {
  const at = <T extends { x: number; z: number }>(q: T): T => ({ ...q, x: q.x + dx, z: q.z + dz });
  const up = <T extends { x: number; z: number; y?: number }>(q: T) => onFloor(at(q));
  return {
    ...p,
    x: p.x + dx,
    z: p.z + dz,
    entry: at(p.entry),
    squads: p.squads.map((sq) => placeSquad(sq, dx, dz)),
    bins: p.bins.map(up),
    stock: p.stock.map((k) => ({ ...k, at: [k.at[0] + dx, k.at[1] + dz] as [number, number] })),
    carePackage: p.carePackage && at(p.carePackage),
  };
}

/**
 * The supply depot's watchtower, in the depot's frame: four storeys on the crest of the east dune,
 * sunk two storeys into its sand, so that the sand comes up under its third floor's windows. It is
 * not pressed flat (the dune runs up to it), so its storeys are reckoned from the sand at its foot.
 */
const WATCH = (() => {
  const x = 88;
  const z = -12;
  const sand = floorLevel(x + POI_AT.supply[0], z + POI_AT.supply[1]);
  return { x, z, floors: 4, w: 9, sand, base: sand + 0.1 - 2 * WORKS.storey };
})();
/** The height of the watchtower's storey `k` (0 = its buried ground floor) over the depot's floor at (x, z), in its frame. */
const watchFloor = (x: number, z: number, k: number) => WATCH.base + k * WORKS.storey - floorLevel(x + POI_AT.supply[0], z + POI_AT.supply[1]);

/**
 * The tanker beached on the dune coast, in the supply depot's frame: its bow run up the sand to
 * the north, 22 m across, the stem 38 m over the beach and the deck stepping down south (each step
 * too tall to climb) into the dune that buries its stern. Its hold is open from the east and the
 * west through holes torn in its side, with a tween deck along its west side.
 */
const TANKER = { x0: 40, x1: 62, z0: 72, z1: 112, deck: 9 } as const;

/**
 * The ring-segment assembly hall, in the supply depot's frame: 150 m along x, 40 m deep and 40 m
 * high, its concrete plinth `plinth` high under teal steel cladding. The gantry cranes run along
 * its length on girders at `crane`, the height of the open steel stair tower (`lattice()`) in its
 * north-west corner, so the walk from the tower's top out along the north runway to a crane's
 * bridge stays level.
 */
const ASSEMBLY = { x0: -102, x1: 48, z0: -60, z1: -20, H: 40, plinth: 9, crane: 8 * STOREY } as const;
/** The gash torn in the hall's south cladding over the segment, where the debris of the ring's fall came through: x and heights. */
const GASH = { x0: -12, x1: 18, y0: 14, y1: 32 } as const;
/** Where the cranes' bridges stand along the hall: the one with its walkway and cab, the one over the segment, and the one that fell. */
const BRIDGES = { cab: -45, over: 27, fallen: -72 } as const;

/**
 * The bucket-wheel excavator that dug the ring's material, on the quarry's top terrace, in the
 * quarry's frame, its heights over the top terrace: crawlers, a turntable, the machine house (its
 * roof `roof` high, reached by an open stair tower south of it), an A-frame mast `mast` high
 * with stays to both booms, the counterweight boom east, and the wheel boom running west out over
 * the middle terrace down to the wheel (`wheel`, beside the boom's tip) cutting into the pit's edge.
 * A walkway steps down the wheel boom from the roof in `steps` steps a body walks, flat for a
 * landing at the operator's cab (`cab`, the steps it spans) near the wheel.
 */
const BWE = { root: 92, tip: 40, roof: 17, end: 2, mast: 48, steps: 40, cab: [31, 33], wheel: { x: 40, y: 0, r: 9, z0: 7, z1: 10 } } as const;
/** The wheel boom's walkway steps, from the roof out: x from, x to, and the top of each. */
const BOOM_STEPS = (() => {
  const { root, tip, roof, end, steps, cab } = BWE;
  const L = (root - tip) / steps;
  const flat = cab[1] - cab[0];
  const rise = (roof - end) / (steps - flat);
  let y = roof;
  return Array.from({ length: steps }, (_, k) => {
    if (k <= cab[0] || k > cab[1]) y -= rise;
    return { x0: root - (k + 1) * L, x1: root - k * L, y };
  });
})();
/** The cab's floor over the top terrace, and its walls round it. */
const BWE_CAB = (() => {
  const a = BOOM_STEPS[BWE.cab[1]].x0;
  const b = BOOM_STEPS[BWE.cab[0]].x1;
  return { x0: a - 0.5, x1: b + 1.1, z0: 13.5, z1: 17.6, y: BOOM_STEPS[BWE.cab[0]].y, door: (a + b) / 2 };
})();

/** The big dish on the mesa, in the relay's frame (`dish()`), its heights over the mesa's top. */
const BIG_DISH = { x: 45, z: -5, y: 23, r: 28, f: 22.4, tilt: Math.PI / 4, cell: 2.5 } as const;
/** The big dish's bowl, and the stair tower west of its lowest rim, its top the gallery's floor. */
const BIG_BOWL = dish(BIG_DISH.x, BIG_DISH.y, BIG_DISH.z, { r: BIG_DISH.r, f: BIG_DISH.f, tilt: BIG_DISH.tilt, face: "w", cell: BIG_DISH.cell, thick: 0.6, rim: 2.5, feed: 2 });
const DISH_RIM_X = Math.min(...BIG_BOWL.filter((b) => b.z0 < BIG_DISH.z && b.z1 > BIG_DISH.z).map((b) => b.x0));
const DISH_STAIRS = { x: DISH_RIM_X - 4, z: BIG_DISH.z, floors: 3 } as const;


/*
 * The nodes built on the open ground between the areas (docs/ringfall/island-v2.md, 拠点を増やす):
 * each a small works inside a waist-high wall (cover to crouch behind, seen over standing), written in its own frame round its middle on ground at 0,
 * its yard open in the middle, where its core stands. A garrison of two squads holds each.
 */

/** The weather station on the west coast: a lattice mast to climb, the office, the instrument shed and a store. */
function station(): Box[] {
  return [
    ...compound(0, 0, 74, 66, 1.1, [{ side: "e", w: 8 }, { side: "w", w: 6 }, { side: "n", at: -10, w: 6 }, { side: "s", at: 12, w: 6 }]),
    ...lattice(-20, -16, 6, 6, 4, 30),
    ...tower(12, -20, 10, 8, 2, { doors: [["s", "w"]], windows: [["e"], ["n", "e", "s"]] }),
    ...building(-20, 18, 12, 8, 3.4, { doors: ["e", "n"], windows: ["s"], roof: "w" }),
    ...building(16, 18, 8, 6, 3.0, { doors: ["w", "n"] }),
    // The instruments' stands and crates out in the yard.
    box(-4, -24, 1.2, 1.2, 1.6, "steel", 2),
    box(4, -26, 1.2, 1.2, 1.6, "steel", 2),
    box(26, 4, 1.2, 1.2, 0.9, "crate"),
    box(27.2, 4, 1.2, 1.2, 1.8, "crate"),
    box(-28, 2, 6, 2.5, 2.6, "container", 2),
  ];
}

/** The waterworks on the south coast east of the supply depot: two tanks, open filter beds behind knee walls, the pump hall and the control house. */
function waterworks(): Box[] {
  return [
    ...compound(0, 0, 70, 64, 1.1, [{ side: "w", w: 8 }, { side: "n", at: 8, w: 6 }, { side: "e", w: 6 }, { side: "s", at: -6, w: 6 }]),
    ...tank(-20, -16, 7, 8, "e", 2),
    ...tank(-20, 12, 7, 8, "e", 2),
    ...hall(14, -16, 24, 14, 6.5, { doors: [{ side: "s", at: -6 }], hatches: [{ side: "w" }, { side: "e" }], windows: ["n"], mezz: [{ side: "n", depth: 3, y: 3.2, stair: 4 }], steel: 1 }),
    // The filter beds: two pools sunk behind knee-high walls, broken where the walks cross.
    rect(4, 6, 14, 6.4, 0, 1.1, "wall", 1),
    rect(18, 6, 28, 6.4, 0, 1.1, "wall", 1),
    rect(4, 16.6, 28, 17, 0, 1.1, "wall", 1),
    rect(4, 6, 4.4, 17, 0, 1.1, "wall", 1),
    rect(27.6, 6, 28, 17, 0, 1.1, "wall", 1),
    ...tower(-2, 24, 8, 8, 2, { doors: [["e", "n"]], windows: [["w"], ["n", "e", "w"]] }),
  ];
}

/**
 * The workers' lodge at the harbor's foot of the pass: a terrace of bunkhouses, the canteen hall, the
 * lodge's office and the pass's maintenance yard; in its south-east the valley station of the
 * ropeway that carried the crews up the mountain (`LODGE`), its bull wheel on the roof, the cable
 * over a pylon taller than anything round it (the place's landmark) to the upper station on the crag,
 * a cabin stopped on the way. The cable, the pylon's crossarm and the upper station stand off the
 * ground (`loose`), so the mountain keeps its shape under them.
 */
const LODGE = { station: [20, 18], pylon: [18, 62, 34], upper: [20, 115, 22.6] } as const;
function lodge(): Floors {
  const [sx, sz] = LODGE.station;
  const [px, pz, ph] = LODGE.pylon;
  const [ux, uz, uy] = LODGE.upper;
  const ground: Box[] = [
    ...compound(0, 0, 76, 64, 1.1, [{ side: "n", w: 8 }, { side: "s", at: 10, w: 6 }, { side: "e", w: 6 }, { side: "w", w: 6 }]),
    ...rowHouses(-34, -18, 4, 7, 8, 2),
    ...hall(20, -14, 22, 14, 6, { doors: [{ side: "s" }], hatches: [{ side: "w" }, { side: "n" }], windows: ["n"], columns: 6 }),
    ...tower(-20, 18, 9, 8, 3, { doors: [["e", "s"]], windows: [["w"], ["n", "e", "s", "w"], ["n", "s"]] }),
    // The valley station, two storeys, its bull wheel on a column over the roof.
    ...tower(sx, sz, 12, 9, 2, { doors: [["w", "n"]], windows: [["e"], ["e", "s"]] }),
    box(sx, sz + 3, 1.2, 1.2, 8.2, "steel", 2, 2 * STOREY),
    box(sx, sz + 3, 6.4, 6.4, 8.8, "steel", 0, 8.2),
    // The pylon outside the south wall: an open tower with stairs to its first platforms.
    ...lattice(px, pz, 5, 5, 3, ph),
    // The pass's maintenance yard: a snowplough with its blade down, a grader, the grit heap and the
    // woodpile for the bunkhouses' stoves.
    box(6, 22, 2.5, 5, 2.2, "steel", 3), box(6, 25.3, 2.4, 1.6, 3, "steel", 3), box(6, 26.6, 3.6, 0.5, 1.2, "steel", 0),
    box(-4, 16, 2.4, 8, 1.6, "steel", 0), box(-4, 13, 2.2, 2, 3, "steel", 0, 1.6), box(-4, 17, 3.4, 0.4, 0.6, "steel", 2, 0.1),
    rect(28, 0, 35, 8, 0, 1, "rock", 1), rect(29, 1, 34, 7, 0, 2, "rock", 1), rect(30.5, 2, 32.5, 6, 0, 2.8, "rock", 1),
    box(-30, 2, 6, 1.4, 1.1, "prop", PROP.pallets), box(-30, 2, 6, 1, 1.9, "prop", PROP.pallets, 1.1),
  ];
  // The cable from the bull wheel over the pylon's crossarm to the upper station, the cabin hung on it.
  const off: Box[] = [
    box(px, pz, 9, 5, ph + 1, "steel", 0, ph),
    ...strand([sx, 8.5, sz + 6.2], [px, ph + 1.1, pz], 0.12, 2),
    ...strand([px, ph + 1.1, pz], [ux, uy + 4, uz - 4], 0.12, 2),
    box((px + ux) / 2, (pz + uz - 4) / 2, 2.4, 2.4, (ph + uy + 5) / 2 - 1, "steel", 0, (ph + uy + 5) / 2 - 3.6),
    box(ux, uz, 9, 8, uy + 4, "wall", 1, uy), box(ux, uz, 10, 9, uy + 4.4, "slab", 1, uy + 4),
  ];
  return [
    [LEVEL.lodge, ground],
    [LEVEL.lodge, off, "loose"],
  ];
}

/** The cannery between the yard and the wreck: the packing hall with its gallery, the office and the cold room, crates of tins on the quay apron. */
function cannery(): Box[] {
  return [
    ...compound(0, 0, 80, 68, 1.1, [{ side: "s", w: 8 }, { side: "n", w: 8 }, { side: "e", at: 8, w: 6 }, { side: "w", at: 8, w: 6 }]),
    ...hall(0, -16, 36, 18, 8, { doors: [{ side: "s", at: -9 }, { side: "s", at: 9 }], hatches: [{ side: "e" }, { side: "w" }], windows: ["n"], columns: 6, mezz: [{ side: "n", depth: 3.4, y: 3.8, stair: 10 }], steel: 4 }),
    ...tower(-24, 18, 9, 8, 2, { doors: [["e", "s"]], windows: [["w"], ["n", "e", "w"]] }),
    ...building(18, 18, 10, 7, 3.6, { doors: ["w", "n"], roof: "e" }),
    box(-32, -2, 6, 2.5, 2.6, "container", 3),
    box(30, -2, 6, 2.5, 2.6, "container", 1),
    box(-8, 26, 1.2, 1.2, 0.9, "crate"),
    box(-6.8, 26, 1.2, 1.2, 1.8, "crate"),
  ];
}

/** The cold store between the smelter and the wreck: the insulated store with a gallery, the engine house and the loading office, a trailer at the dock. */
function coldstore(): Box[] {
  return [
    ...compound(0, 0, 74, 68, 1.1, [{ side: "s", w: 8 }, { side: "n", at: -8, w: 6 }, { side: "e", w: 6 }]),
    ...hall(0, -14, 30, 20, 9, { doors: [{ side: "s", at: -6 }], hatches: [{ side: "e" }, { side: "w" }], mezz: [{ side: "w", depth: 3.2, y: 4.5, stair: 2 }], steel: 0 }),
    ...tower(22, 18, 8, 8, 3, { doors: [["w", "s"]], windows: [["e"], ["n", "e", "s", "w"], ["n", "s"]] }),
    ...building(-20, 18, 10, 7, 3.4, { doors: ["e", "n"], roof: "w" }),
    ...trailer(26, -4, 1),
    box(-30, -2, 6, 2.5, 2.6, "container", 2),
  ];
}

/**
 * The central station of the machine city, round (0, 0) on ground at 0, its tracks along x. The train
 * shed (`TERMINAL.shed`): glass-roofed and open at both ends where the two tracks run through, an
 * island platform between them and a side platform along the south, both low enough to step onto,
 * a mezzanine over the concourse strip inside the south wall, carriages left on the tracks as cover.
 * South of it the three-storey concourse, and the station square with its planters, kiosk and bus
 * stops, which the way in from the west reaches first.
 */
const TERMINAL = {
  shed: { z: -14, w: 110, d: 34, h: 14 },
  /** The tracks' middle lines, through the shed's end doors. */
  tracks: [-26, -13],
  /** The platforms' tops: under the step-up height, walked onto from the track beds. */
  platform: 0.4,
  /** The mezzanine over the concourse strip, along the shed's south wall. */
  mezz: 5,
} as const;
function terminal(): Box[] {
  const { shed, tracks, platform } = TERMINAL;
  const ends = tracks.map((z) => z - shed.z);
  return [
    ...hall(0, shed.z, shed.w, shed.d, shed.h, {
      doors: [...ends.map((at) => ({ side: "w" as const, at })), ...ends.map((at) => ({ side: "e" as const, at })), { side: "s", at: -30 }, { side: "s", at: 0, w: 10 }, { side: "s", at: 30 }],
      windows: ["n", "s"],
      columns: 10,
      mezz: [{ side: "s", depth: 4, y: TERMINAL.mezz, stair: 30 }],
      steel: 6,
      scale: WORKS,
    }),
    // The island platform between the tracks and the side platform along the south.
    rect(-50, -22, 50, -16, 0, platform, "slab", 1),
    rect(-50, -10, 50, -5, 0, platform, "slab", 1),
    // Each track's two rails, out through the end doors onto the ground beyond.
    ...tracks.flatMap((z) => [-0.75, 0.75].map((dz) => rect(-66, z + dz - 0.08, 66, z + dz + 0.08, 0, 0.15, "steel", 2))),
    // Carriages left standing: two on the north track, one on the south.
    box(-28, tracks[0], 22, 3, 3.8, "steel", 3),
    box(8, tracks[0], 22, 3, 3.8, "steel", 3),
    box(30, tracks[1], 22, 3, 3.8, "steel", 1),
    // The concourse, its stairs climbed from its east end.
    ...tower(0, 20, 30, 12, 3, { doors: [["s", "e", "w"]], windows: [["e"], ["s", "e", "w"], ["s", "e", "w", "n"]], scale: WORKS }),
    // The station square: planters, a kiosk, two bus stops and a bus, the clock pillar.
    box(-10, 32, 5, 1.6, 0.9, "wall", 1),
    box(10, 32, 5, 1.6, 0.9, "wall", 1),
    box(-34, 28, 5, 1.6, 0.9, "wall", 1),
    box(40, 28, 1.6, 5, 0.9, "wall", 1),
    ...building(-40, 36, 6, 5, 3.2, { doors: ["e"], windows: ["s"], scale: HOME }),
    ...[-14, 4].flatMap((x) => [box(x, 44, 8, 0.3, 2.4, "wall", 1), box(x, 43, 8, 2.2, 2.8, "slab", 0, 2.6)]),
    box(28, 46, 11, 2.6, 3.2, "steel", 1),
    box(42, 18, 3, 3, 22, "tower", 0),
  ];
}

/**
 * The multi-storey car park on the city's west street, round (0, 0) on ground at 0: four decks
 * over an open ground floor, climbed by the ramps along its east and west lanes (`carPark()`),
 * cars left on every floor as cover, the lift house on the top deck and the attendant's booth by
 * the street. The way in is from the north, off the street the station's depot stands by.
 */
const CARPARK = { x0: -16, z0: -24, x1: 16, z1: 24, decks: 4 } as const;
/** A car park deck's top, the `k`-th over the ground floor. */
const carDeck = (k: number) => k * HOME.storey;
function carpark(): Box[] {
  const { x0, z0, x1, z1, decks } = CARPARK;
  const car = (x: number, z: number, alongX: boolean, y = 0) => (alongX ? box(x, z, 4.5, 1.9, y + 1.5, "prop", PROP.car, y) : box(x, z, 1.9, 4.5, y + 1.5, "prop", PROP.car, y));
  return [
    ...carPark(x0, z0, x1, z1, decks).map((b): Box => (b.kind === "slab" ? { ...b, tint: 2 } : b.kind === "wall" && b.tint === 0 ? { ...b, tint: 4 } : b)),
    // Cars left in their bays: the ground floor's along its west side and by its north end, then a
    // few on each deck, clear of the ramps' landings.
    car(-12, -17, false),
    car(-4, -17, false),
    car(4, 17, false),
    car(-12, 2, true),
    car(-12, -6, false, carDeck(1)),
    car(2, 12, true, carDeck(1)),
    car(6, -6, false, carDeck(2)),
    car(-4, 16, true, carDeck(3)),
    car(10, -4, false, carDeck(4)),
    car(4, 16, true, carDeck(4)),
    // The lift house on the top deck, its door to the south.
    ...lift(carDeck(decks), building(-4, -18, 6, 5, 3, { doors: ["s"], windows: ["e"], scale: HOME })),
    // The attendant's booth by the street and the pay machine beside it.
    ...building(-11, 27, 4, 3, 2.6, { doors: ["e"], windows: ["s", "w"], scale: HOME }).map((b): Box => (b.kind === "wall" && b.tint === 0 ? { ...b, tint: 4 } : b)),
    box(-6, 27, 0.8, 0.6, 1.6, "steel", 3),
  ];
}

/**
 * The automated robot works at the city's north end, round (0, 0) on ground at 0 (`ROBOTWORKS`):
 * a walled yard 130 by 80 m. Inside it, the assembly hall (white plate, a teal band) with two
 * lines down its length: conveyors at waist height broken for crossings, robot-arm portals over
 * them, half-built robots on the belts and standing between the lines as cover, a mezzanine along
 * its north wall. North of the hall the charging bays under a canopy, robots docked at their posts;
 * east of it the parts warehouse, its racks in aisles and a loading dock with two trailers backed
 * up. In the yard the control tower (six storeys, glass above its ground floor), a giant robot
 * half assembled under a gantry crane, and the white stack with teal bands seen across the city.
 * The main gate faces the avenue from the station.
 */
const ROBOTWORKS = {
  /** The yard inside its walls. */
  w: 130,
  d: 80,
  wall: 2.6,
  hall: { cx: -13, cz: -12, w: 90, d: 30, h: 14 },
  /** The assembly lines' middles, and the conveyors' runs along x and their top. */
  lines: [-18, -6],
  belts: [[-50, -28], [-25, -3], [0, 22]],
  belt: 1.0,
  mezz: 6,
  store: { cx: 50, cz: -20, w: 24, d: 32, h: 9 },
  control: { cx: -48, cz: 20, w: 12, d: 10, floors: 6 },
  stack: { x: 56, z: 30, r: 2.4, h: 48 },
  /** The giant robot under the gantry crane, its middle. */
  giant: { x: -20, z: 22 },
} as const;
function robotworks(): Box[] {
  const { hall: H, lines, belts, belt, store: S, control: C, stack, giant: G } = ROBOTWORKS;
  const out: Box[] = [
    ...compound(0, 0, ROBOTWORKS.w, ROBOTWORKS.d, ROBOTWORKS.wall, [{ side: "s", at: 25, w: 10 }, { side: "w", at: -15, w: 8 }, { side: "e", at: 20, w: 8 }, { side: "n", at: -21, w: 6 }]).map((b): Box => ({ ...b, tint: 4 })),
    // The assembly hall: the lines run in and out through roller doors at both ends.
    ...hall(H.cx, H.cz, H.w, H.d, H.h, {
      doors: [...lines.map((z) => ({ side: "w" as const, at: z - H.cz })), ...lines.map((z) => ({ side: "e" as const, at: z - H.cz })), { side: "s", at: -25 }, { side: "s", at: 15 }],
      hatches: [{ side: "n", at: -30 }, { side: "n", at: 10 }, { side: "s", at: 35 }],
      windows: ["n", "s"],
      columns: 15,
      mezz: [{ side: "n", depth: 4, y: ROBOTWORKS.mezz, stair: -40 }],
      steel: 9,
      scale: WORKS,
    }),
    // The teal band round the hall under its windows.
    rect(H.cx - H.w / 2, H.cz + H.d / 2, H.cx + H.w / 2, H.cz + H.d / 2 + 0.12, 9.6, 10.6, "steel", 3),
    rect(H.cx - H.w / 2, H.cz - H.d / 2 - 0.12, H.cx + H.w / 2, H.cz - H.d / 2, 9.6, 10.6, "steel", 3),
    // On its roof a glass ridge over the lines and a row of extract units along its south edge.
    rect(H.cx - 38, H.cz - 4, H.cx + 38, H.cz + 4, H.h, H.h + 1.4, "steel", 8),
    rect(H.cx - 38, H.cz - 0.3, H.cx + 38, H.cz + 0.3, H.h + 1.4, H.h + 1.8, "steel", 9),
    ...[-36, -24, -12, 0, 12, 24, 36].map((dx) => box(H.cx + dx, H.cz + 10, 4, 4, H.h + 2.4, "steel", 2, H.h)),
  ];
  // The lines: conveyors broken for crossings, a robot-arm portal over each belt every 11 m, and
  // half-built robots riding the belts.
  for (const z of lines)
    for (const [a, b] of belts) {
      out.push(rect(a, z - 1.1, b, z + 1.1, 0, belt, "steel", 2), rect(a, z - 1.2, b, z - 1.05, belt, belt + 0.15, "steel", 3), rect(a, z + 1.05, b, z + 1.2, belt, belt + 0.15, "steel", 3));
      for (let x = a + 5.5; x < b; x += 11) {
        out.push(box(x, z - 2.6, 0.4, 0.4, 5.6, "steel", 2), box(x, z + 2.6, 0.4, 0.4, 5.6, "steel", 2), rect(x - 0.3, z - 2.8, x + 0.3, z + 2.8, 5.2, 5.6, "steel", 3));
        // The arm hanging from the portal over the belt, its head down at a robot.
        out.push(box(x, z - 1.2, 0.5, 0.5, 5.2, "steel", 9, 3.1), box(x + 0.6, z - 0.6, 1.4, 0.4, 3.1, "steel", 9, 2.7), box(x + 1.1, z - 0.3, 0.6, 0.6, 2.7, "steel", 3, 2.3));
        out.push(box(x + 3.5, z, 1.3, 0.9, belt + 1.5, "steel", 1, belt), box(x + 3.5, z, 0.8, 0.7, belt + 2.0, "steel", 9, belt + 1.5));
      }
    }
  // Robots standing between the lines and by the walls, finished but not yet woken: cover.
  for (const [x, z] of [[-44, -12], [-20, -10], [6, -14], [-36, 0], [18, 0]] as const) out.push(box(x, z, 1.2, 1.0, 2.2, "steel", 1), box(x, z, 0.9, 0.8, 2.8, "steel", 9, 2.2));
  // The charging bays along the hall's north side: a canopy on posts, and at each bay a post and a docked robot.
  out.push(rect(-60, -38.7, 30, -31, 4.2, 4.5, "slab", 2));
  for (let x = -60; x <= 30; x += 10) out.push(box(x === 30 ? 29.8 : x === -60 ? -59.8 : x, -31.3, 0.4, 0.4, 4.2, "steel", 2));
  for (let x = -55; x <= 25; x += 10) {
    out.push(box(x - 1.6, -37.6, 1.0, 1.0, 2.0, "steel", 3), box(x - 1.6, -37.6, 1.1, 1.1, 2.3, "steel", 9, 2.0));
    if ((x + 55) % 20 === 0) out.push(box(x + 1, -37, 1.2, 1.0, 2.2, "steel", 1), box(x + 1, -37, 0.9, 0.8, 2.8, "steel", 9, 2.2));
  }
  // The parts warehouse: racks in aisles, a loading dock off its south face with its steps, two trailers backed up to it.
  out.push(
    ...hall(S.cx, S.cz, S.w, S.d, S.h, { doors: [{ side: "s", at: -5 }, { side: "w", at: 5 }], windows: ["e"], steel: 2, scale: WORKS }),
    ...[43, 49, 55].flatMap((x) => [rect(x - 0.6, -33, x + 0.6, -14, 0, 4.2, "steel", 0), rect(x - 0.7, -33, x + 0.7, -14, 4.2, 4.4, "steel", 2)]),
    rect(50, S.cz + S.d / 2, 62, S.cz + S.d / 2 + 4, 0, 1.2, "slab", 1),
    ...stairs(50, S.cz + S.d / 2 + 2, "w", 3, 1.2),
    ...[53, 59].flatMap((x) => [box(x, 8.2, 2.5, 12.4, 1.4, "steel", 1), box(x, 8.2, 2.5, 12.2, 5.4, "container", x === 53 ? 1 : 0, 1.4)]),
  );
  // The control tower: white below, glass above, plant and masts on its roof.
  out.push(
    ...tower(C.cx, C.cz, C.w, C.d, C.floors, { doors: [["e", "s"]], windows: [["w"], ...Array.from({ length: C.floors - 1 }, (): Side[] => ["n", "s", "e", "w"])], scale: WORKS }).map((b): Box => {
      if (b.kind === "slab") return { ...b, tint: 2 };
      if (b.kind !== "wall" || b.tint !== 0) return b;
      return b.y0 >= WORKS.storey - 0.5 ? { ...b, kind: "steel", tint: 8 } : { ...b, tint: 4 };
    }),
    box(C.cx - 3, C.cz, 3, 3, C.floors * WORKS.storey + 2.4, "steel", 9, C.floors * WORKS.storey),
    box(C.cx - 3, C.cz, 0.4, 0.4, C.floors * WORKS.storey + 14, "steel", 2, C.floors * WORKS.storey + 2.4),
  );
  // The giant robot half assembled: its legs, hips, chest and head, arms hanging, under the gantry crane.
  out.push(
    box(G.x - 4, G.z, 1.8, 2.2, 7, "steel", 1),
    box(G.x + 4, G.z, 1.8, 2.2, 7, "steel", 1),
    box(G.x, G.z, 11, 3, 9, "steel", 2, 7),
    box(G.x, G.z, 8, 5, 14.5, "steel", 0, 9),
    box(G.x, G.z, 12, 2.4, 15.2, "steel", 3, 13.6),
    box(G.x, G.z, 2.4, 2.2, 17, "steel", 9, 15.2),
    box(G.x - 6.6, G.z, 1.4, 1.4, 14, "steel", 2, 6),
    box(G.x + 6.6, G.z, 1.4, 1.4, 14, "steel", 2, 6),
  );
  for (const x of [G.x - 12, G.x + 12]) for (const z of [G.z - 8, G.z + 8]) out.push(box(x, z, 0.8, 0.8, 21, "steel", 3));
  for (const z of [G.z - 8, G.z + 8]) out.push(rect(G.x - 12.4, z - 0.6, G.x + 12.4, z + 0.6, 21, 22.4, "steel", 3));
  out.push(rect(G.x - 1.5, G.z - 8.6, G.x + 1.5, G.z + 8.6, 22.4, 23.4, "steel", 9), box(G.x, G.z, 0.2, 0.2, 22.4, "steel", 2, 17));
  // The stack: white, banded teal near its top.
  out.push(...tank(stack.x, stack.z, stack.r, stack.h, "w", 9));
  for (const y of [stack.h - 8, stack.h - 3]) out.push(box(stack.x, stack.z, 2 * stack.r + 0.3, 2 * stack.r + 0.3, y + 1.2, "steel", 3, y));
  // Pallets of parts in the yard, and the gate house by the main gate.
  out.push(box(34, 22, 2.4, 2.4, 1.3, "crate", 0), box(37, 22, 2.4, 2.4, 1.3, "crate", 0), box(-2, 10, 2.4, 2.4, 1.3, "crate", 0), box(-34, 34, 2.4, 2.4, 1.3, "crate", 0));
  out.push(...building(36, 35, 5, 4, 3, { doors: ["w"], windows: ["s", "e"], scale: HOME }).map((b): Box => (b.kind === "wall" && b.tint === 0 ? { ...b, tint: 4 } : b)));
  return out;
}

/**
 * The machine city round the station, in the city's frame (areas.ts) on ground at 0: a grid of
 * streets `street` metres wide, their middles along z at `ns` and along x at `ew`, and an avenue
 * down x = 0 broken by the station's row and ending at the robot works' gate. Blocks of glass
 * towers, offices and a power hall stand between them; an elevated line runs over the east street
 * and turns west over the north one toward the rail bridge. The west side of the station stays low: the ziplines to the
 * relay and the smelter leave over it, and the ways in come from there.
 */
const CITY = {
  street: 22,
  ns: [-66, 66],
  ew: [-240, -170, -62, 18, 98, 178],
  /** The avenue's runs either side of the station's row. */
  avenue: [
    [-268, -170],
    [-62, 250],
  ],
  /** The grid's reach: the basin's straight sides and its rounded ends (terrain.ts). */
  x: [-118, 118],
  z: [-330, 250],
  /** The elevated line: its deck's underside and top, half its width, and the gap between its pillars. */
  viaduct: { under: 7.3, top: 8.5, half: 4, every: 24 },
} as const;
/** Office storeys: 4 m floor to floor, otherwise built to `WORKS`. */
const OFFICE: Scale = { ...WORKS, storey: 4 };

/** The middles of the city's streets as lengths in the world, for the view's lane paint. */
export const CITY_LANES: { ax: number; az: number; bx: number; bz: number }[] = [
  ...CITY.ns.map((x) => [x, CITY.z[0], x, CITY.z[1]]),
  ...CITY.ew.map((z) => [CITY.x[0], z, CITY.x[1], z]),
  ...CITY.avenue.map(([z0, z1]) => [0, z0, 0, z1]),
].map(([ax, az, bx, bz]) => {
  const [x0, z0] = inArea("city", ax, az);
  const [x1, z1] = inArea("city", bx, bz);
  return { ax: x0, az: z0, bx: x1, bz: z1 };
});

/**
 * A glass tower too tall to climb inside: a glass lobby under a white podium canopy, the shaft in
 * glass three storeys at a time between white bands (the top one a teal rim round the white roof), and on the roof a white
 * plant room, cooling units and a mast. A dozen boxes however tall.
 */
function glassTower(cx: number, cz: number, w: number, d: number, floors: number): Box[] {
  const S = OFFICE.storey;
  const top = floors * S;
  const out: Box[] = [box(cx, cz, w, d, 5, "steel", 8), box(cx, cz, w + 4, d + 4, 9, "steel", 9, 5)];
  for (let y = 9; y < top - 0.1; y += 3 * S) {
    const y1 = Math.min(top, y + 3 * S);
    out.push(box(cx, cz, w, d, y1 - 0.7, "steel", 8, y), box(cx, cz, w + 0.6, d + 0.6, y1, "steel", y1 >= top - 0.1 ? 3 : 9, y1 - 0.7));
  }
  out.push(
    box(cx, cz, w - 0.6, d - 0.6, top + 0.3, "steel", 9, top),
    box(cx - w * 0.12, cz, w * 0.5, d * 0.55, top + 5, "steel", 9, top),
    box(cx + w * 0.3, cz - d * 0.25, 3, 3, top + 2.2, "steel", 2, top),
    box(cx + w * 0.3, cz + d * 0.25, 3, 3, top + 2.2, "steel", 2, top),
    box(cx - w * 0.12, cz, 0.5, 0.5, top + 19, "steel", 4, top + 5),
  );
  return out;
}

/**
 * An office block climbed inside (`tower()` at office storeys): a white ground storey with doors
 * on three sides, and above it, in `glass`, curtain walls of glass, else white concrete; pale floor
 * plates; cooling units on the roof's west half, clear of the stairs up at its east end.
 */
function office(cx: number, cz: number, w: number, d: number, floors: number, glass: boolean): Box[] {
  const S = OFFICE.storey;
  const windows: Side[][] = [["s", "e", "w"]];
  for (let k = 1; k < floors; k++) windows.push(["n", "s", "e", "w"]);
  const out = tower(cx, cz, w, d, floors, { doors: [["s", "e", "w"]], windows, scale: OFFICE }).map((b): Box => {
    if (b.kind === "slab") return { ...b, tint: 2 };
    if (b.kind !== "wall" || b.tint !== 0) return b;
    return glass && b.y0 >= S - 0.5 ? { ...b, kind: "steel", tint: 8 } : { ...b, tint: 4 };
  });
  const top = floors * S;
  for (const dz of [-0.22, 0.22]) out.push(box(cx - w * 0.25, cz + d * dz, 3, 3, top + 2.2, "steel", 2, top));
  return out;
}

/** A rack of pipes over a street at height y, from (x0, z) to (x1, z): a grey truss and three pipes along its top. */
function pipeRack(x0: number, x1: number, z: number, y: number): Box[] {
  return [
    rect(x0, z - 1.5, x1, z + 1.5, y, y + 1.2, "steel", 2),
    rect(x0, z - 1.2, x1, z - 0.5, y + 1.2, y + 1.9, "steel", 3),
    rect(x0, z - 0.35, x1, z + 0.35, y + 1.2, y + 1.9, "steel", 9),
    rect(x0, z + 0.5, x1, z + 1.2, y + 1.2, y + 1.9, "steel", 0),
  ];
}

/**
 * The elevated line along x (`alongX`) at `at`, from a to b: its pillars in pairs either side of the
 * street's middle, kept off every crossing street so the walks down the middles pass, its deck, low
 * white parapets and two rails.
 */
function viaductRun(alongX: boolean, at: number, a: number, b: number, crossings: readonly number[]): Box[] {
  const { under, top, half, every } = CITY.viaduct;
  const r = (u0: number, u1: number, v0: number, v1: number, y0: number, h: number, kind: BoxKind, tint: number) =>
    alongX ? rect(u0, v0, u1, v1, y0, h, kind, tint) : rect(v0, u0, v1, u1, y0, h, kind, tint);
  const out: Box[] = [r(a, b, at - half, at + half, under, top, "slab", 2)];
  for (const s of [-1, 1]) out.push(r(a, b, at + s * half - (s > 0 ? 0.3 : 0), at + s * half + (s < 0 ? 0.3 : 0), top, top + 1.1, "steel", 9));
  for (const s of [-1, 1]) out.push(r(a, b, at + s * 0.75 - 0.08, at + s * 0.75 + 0.08, top, top + 0.15, "steel", 2));
  for (let u = a + 6; u <= b - 6; u += every) {
    if (crossings.some((c) => Math.abs(u - c) < 9)) continue;
    for (const s of [-1, 1]) out.push(r(u - 0.6, u + 0.6, at + s * 3.4 - 0.6, at + s * 3.4 + 0.6, 0, under, "wall", 4));
  }
  return out;
}

/** A train of `cars` standing on the elevated line along z at x, from z0 south: white, a teal band and its windows' glass. */
function train(x: number, z0: number, cars: number): Box[] {
  const y = CITY.viaduct.top;
  const out: Box[] = [];
  for (let k = 0; k < cars; k++) {
    const a = z0 + k * 20.8;
    out.push(rect(x - 1.5, a, x + 1.5, a + 20, y + 0.4, y + 4, "steel", 4), rect(x - 1.55, a + 0.4, x + 1.55, a + 19.6, y + 2, y + 3, "steel", 8), rect(x - 1.55, a + 0.4, x + 1.55, a + 19.6, y + 1.2, y + 1.5, "steel", 3));
  }
  return out;
}

/** The pale pavement over a block, a kerb's height over the street. */
const pavement = (x0: number, z0: number, x1: number, z1: number) => rect(x0, z0, x1, z1, 0, 0.15, "slab", 2);

/** The city's buildings tall enough to climb to their top, whose top floors hold a bin (`EXTRA_BINS`). */
const CITY_OFFICES = [
  { x: 94, z: -205, w: 24, d: 20, floors: 10 },
  { x: 33, z: 58, w: 22, d: 20, floors: 12 },
] as const;

/** The cable terminal in the city's south-east corner where the power plant's line ends, in the city's frame, and its sealing-end frame's top. */
const CABLE_END = { x: 80, z: 290, top: 9 } as const;

function city(): Box[] {
  const { ns, ew, viaduct } = CITY;
  const out: Box[] = [
    // The east column: glass towers to the north and south of the station; offices between,
    // the tallest two (`CITY_OFFICES`) climbed to a bin on their top floor.
    pavement(77, -330, 112, -251),
    ...glassTower(94, -292, 26, 30, 14),
    pavement(77, -229, 112, -181),
    pavement(11, 29, 55, 87),
    ...CITY_OFFICES.flatMap((o) => office(o.x, o.z, o.w, o.d, o.floors, true)),
    pavement(77, -159, 112, -73),
    ...office(94, -116, 30, 24, 4, false),
    pavement(77, -51, 112, 7),
    ...glassTower(94, -22, 28, 28, 12),
    pavement(77, 29, 112, 87),
    ...office(94, 58, 30, 22, 4, true),
    // The column's two south blocks hold the high-rise district's towers (`highrise()`).
    pavement(77, 109, 112, 167),
    pavement(77, 189, 112, 245),
    // East of the avenue: an office north of the station and a glass tower facing the station square;
    // the blocks south of the tall office are the high-rise district's plaza and one of its towers.
    pavement(11, -229, 55, -181),
    ...office(33, -205, 34, 24, 4, true),
    pavement(11, -51, 55, 7),
    ...glassTower(33, -22, 30, 26, 11),
    // West of the avenue: offices, low on the side the ziplines leave by.
    pavement(-55, -229, -11, -181),
    ...office(-33, -205, 34, 24, 5, false),
    pavement(-55, -51, -11, 7),
    ...office(-33, -22, 34, 24, 2, false),
    pavement(-55, 29, -11, 87),
    ...office(-33, 58, 34, 24, 5, true),
    pavement(-55, 109, -11, 167),
    ...office(-33, 138, 34, 24, 4, false),
    // The west column: an office north and an office south, the car park between them its own POI
    // (`carpark()`); the lots by the station's depot and under the ziplines stay open.
    pavement(-112, -229, -77, -181),
    ...office(-94, -205, 30, 24, 3, false),
    pavement(-112, 109, -77, 167),
    ...office(-94, 138, 30, 24, 4, true),
    // The freight tracks running on from the station's west end to the edge of the city.
    ...TERMINAL.tracks.flatMap((z) => [-0.75, 0.75].map((dz) => rect(CITY.x[0], z - 120 + dz - 0.08, -66, z - 120 + dz + 0.08, 0, 0.15, "steel", 2))),
    // The elevated line over the east street, turning west over the north one, a train on it.
    ...viaductRun(false, ns[1], -300, 240, ew),
    ...viaductRun(true, ew[0], CITY.x[0], ns[1] - viaduct.half, [...ns, 0]),
    ...train(ns[1], -60, 3),
    // Pipes over the east street from the glass tower facing the station square.
    ...pipeRack(46, 82, -22, 18),
    // The cable terminal where the power plant's line (`POWER_LINES`) comes down off its last pylon
    // and goes under the streets: a walled yard, the sealing-end frame and the cable house.
    ...compound(CABLE_END.x, CABLE_END.z, 16, 12, 2.4, [{ side: "w", w: 4 }]).map((b): Box => ({ ...b, tint: 4 })),
    ...[-5, 0, 5].map((dx) => box(CABLE_END.x + dx, CABLE_END.z - 2, 0.5, 0.5, CABLE_END.top, "steel", 2)),
    rect(CABLE_END.x - 5.4, CABLE_END.z - 2.3, CABLE_END.x + 5.4, CABLE_END.z - 1.7, CABLE_END.top - 0.6, CABLE_END.top, "steel", 2),
    ...[-5, 0, 5].map((dx) => box(CABLE_END.x + dx, CABLE_END.z - 2, 0.8, 0.8, 4.2, "steel", 4, 2.6)),
    ...building(CABLE_END.x + 3, CABLE_END.z + 3, 6, 4, 3, { doors: ["w"], scale: HOME }).map((b): Box => (b.kind === "wall" && b.tint === 0 ? { ...b, tint: 4 } : b)),
  ];
  return out;
}

/**
 * The high-rise district east of the avenue, in its own frame round the crossing of the east
 * street and the south street, on ground at 0 (`HIGHRISE`): the city's tallest buildings. Three
 * glass towers stand on three of the four blocks round the crossing, climbed by the stairs inside
 * (`skyTower()`): tower A (25 storeys, 100 m) on the south-east block, tower B (21 storeys) on the
 * south-west one and tower C on the north-east one, left unfinished, glass up to its fourteenth
 * storey and bare steel frame above, a tower crane on its top. At the bridge storey covered sky
 * bridges join A to B over the east street and its elevated line, and A to C over the south street.
 * The fourth block is the plaza: low shops along the avenue (two storeys, climbed inside to the roof)
 * and its north edge (one storey, stairs up its east end), and in its middle the ramp down to the
 * underground car park's shutter
 * (`地下駐車場の斜路` in terrain.ts). Nothing stands on the plaza within reach of the ramp but
 * what hangs below the ground, so the ramp keeps its walls.
 */
const HIGHRISE = {
  a: { x: 30, z: 39, w: 24, d: 24, floors: 25 },
  b: { x: -31, z: 39, w: 22, d: 22, floors: 21 },
  /** The unfinished tower: glass up to `clad` storeys, frame above. */
  c: { x: 30, z: -40, w: 24, d: 24, floors: 23, clad: 14 },
  /** The storey the sky bridges join, and their floor's height. */
  bridge: 9,
  /** The ramp's middle line along z, its top and bottom ends and half its width (as terrain.ts lays it). */
  ramp: { x: -24, top: -44, foot: -18, half: 3.5 },
} as const;
/** The sky bridges' floor, the floor of the bridge storey. */
const SKY = HIGHRISE.bridge * OFFICE.storey;
type SkyTower = { x: number; z: number; w: number; d: number; floors: number; clad?: number };

/**
 * A glass tower climbed inside (`tower()` at office storeys), its doors at the bridge storey on
 * `bridges`: a white lobby with doors on three sides, glass above, closed glass on the storeys
 * between the lobby and the top but for the bridge storey and the top two, which have windows all
 * round; white bands outside every third storey. Over `clad` storeys the walls give way to steel
 * columns round a bare frame, the stairs inside it going on to the top.
 */
function skyTower(t: SkyTower, bridges: Side[]): Box[] {
  const S = OFFICE.storey;
  const clad = Math.min(t.clad ?? t.floors, t.floors);
  const doors: Side[][] = [];
  const windows: Side[][] = [];
  for (let k = 0; k < t.floors; k++) {
    doors.push(k === 0 ? ["s", "e", "w"] : k === HIGHRISE.bridge ? bridges : []);
    windows.push(k === 0 || k === HIGHRISE.bridge || (k >= clad - 2 && k < clad) ? ["n", "s", "e", "w"] : []);
  }
  const top = t.floors * S;
  const out = tower(t.x, t.z, t.w, t.d, t.floors, { doors, windows, scale: OFFICE })
    .filter((b) => !(b.kind === "wall" && b.tint === 0 && b.y0 >= clad * S - 0.1))
    .map((b): Box => {
      if (b.kind === "slab") return { ...b, tint: 2 };
      if (b.kind !== "wall" || b.tint !== 0) return b;
      return b.y0 >= S - 0.5 ? { ...b, kind: "steel", tint: 8 } : { ...b, tint: 4 };
    });
  const [x0, x1, z0, z1] = [t.x - t.w / 2, t.x + t.w / 2, t.z - t.d / 2, t.z + t.d / 2];
  for (let k = 1; k < clad; k++) {
    if (k % 3 !== 1) continue;
    const y = k * S;
    out.push(rect(x0 - 0.3, z0 - 0.3, x1 + 0.3, z0, y - 0.4, y + 0.3, "steel", 9), rect(x0 - 0.3, z1, x1 + 0.3, z1 + 0.3, y - 0.4, y + 0.3, "steel", 9));
    out.push(rect(x0 - 0.3, z0, x0, z1, y - 0.4, y + 0.3, "steel", 9), rect(x1, z0, x1 + 0.3, z1, y - 0.4, y + 0.3, "steel", 9));
  }
  if (clad < t.floors) {
    // The bare frame: columns round its edge from the last glass storey to the top.
    // The columns along the north and south edges stand clear of the stair flights at the east end.
    const xs = [x0 + 0.3, x0 + t.w * 0.22, t.x, x1 - t.w * 0.3, x1 - 0.3];
    const zs = [t.z - t.d * 0.25, t.z, t.z + t.d * 0.25];
    for (const x of xs) for (const z of [z0 + 0.3, z1 - 0.3]) out.push(box(x, z, 0.6, 0.6, top, "steel", 0, clad * S));
    for (const z of zs) for (const x of [x0 + 0.3, x1 - 0.3]) out.push(box(x, z, 0.6, 0.6, top, "steel", 0, clad * S));
  } else {
    // On the roof, west of the stairs up to it: the plant room and its mast.
    out.push(box(t.x - t.w * 0.22, t.z, t.w * 0.3, t.d * 0.4, top + 4, "steel", 9, top), box(t.x - t.w * 0.22, t.z, 0.5, 0.5, top + 16, "steel", 4, top + 4));
  }
  return out;
}

/** A covered sky bridge at floor `y` along x (`alongX`) or z, at `at` across, from a to b: a glass parapet each side, posts and a roof. */
function skyBridge(alongX: boolean, at: number, a: number, b: number, y: number): Box[] {
  const r = (u0: number, u1: number, v0: number, v1: number, y0: number, h: number, kind: BoxKind, tint: number) =>
    alongX ? rect(u0, v0, u1, v1, y0, h, kind, tint) : rect(v0, u0, v1, u1, y0, h, kind, tint);
  const half = 2;
  const out: Box[] = [
    r(a, b, at - half, at + half, y - 0.9, y, "slab", 2),
    r(a, b, at - half, at - half + 0.2, y, y + 1.1, "steel", 8),
    r(a, b, at + half - 0.2, at + half, y, y + 1.1, "steel", 8),
    r(a, b, at - half - 0.2, at + half + 0.2, y + 3.3, y + 3.7, "steel", 9),
  ];
  for (let u = a + 3; u < b - 1; u += 6) for (const s of [-1, 1]) out.push(r(u - 0.15, u + 0.15, at + s * (half - 0.1) - 0.15, at + s * (half - 0.1) + 0.15, y + 1.1, y + 3.3, "steel", 9));
  return out;
}

/** The tower crane on a roof at height `y`, its mast at (mx, mz): the lattice mast, the cab, the jib east and the counter-jib west with its weights, the hook down over the street. */
function towerCrane(mx: number, mz: number, y: number): Box[] {
  const out: Box[] = [];
  const top = y + 22;
  for (const [dx, dz] of [[-1.1, -1.1], [1.1, -1.1], [-1.1, 1.1], [1.1, 1.1]]) out.push(box(mx + dx, mz + dz, 0.35, 0.35, top, "steel", 0, y));
  for (let h = y + 3; h < top; h += 3) out.push(rect(mx - 1.3, mz - 1.3, mx + 1.3, mz - 1.05, h - 0.2, h, "steel", 0), rect(mx - 1.3, mz + 1.05, mx + 1.3, mz + 1.3, h - 0.2, h, "steel", 0));
  out.push(
    box(mx + 2.4, mz, 2.4, 2.4, top - 0.5, "steel", 4, top - 3),
    rect(mx - 1.3, mz - 0.8, mx + 40, mz + 0.8, top, top + 1.4, "steel", 0),
    rect(mx - 16, mz - 0.8, mx - 1.3, mz + 0.8, top, top + 1.0, "steel", 0),
    box(mx - 14, mz, 2.6, 2.4, top, "wall", 1, top - 2.6),
    box(mx, mz, 1.0, 1.0, top + 8, "steel", 0, top + 1.4),
    ...strand([mx, top + 8, mz], [mx + 26, top + 1.4, mz], 0.15, 2),
    ...strand([mx, top + 8, mz], [mx - 15, top + 1.0, mz], 0.15, 2),
    box(mx + 30, mz, 1.4, 1.6, top, "steel", 2, top - 0.5),
    box(mx + 30, mz, 0.1, 0.1, top - 0.5, "steel", 2, y - 30),
    box(mx + 30, mz, 0.8, 0.8, y - 30, "steel", 0, y - 31),
  );
  return out;
}

function highrise(): Box[] {
  const { a: A, b: B, c: C, ramp } = HIGHRISE;
  const S = OFFICE.storey;
  const out: Box[] = [
    // The south-west block's pavement and the plaza's paving under its shops, clear of the ramp.
    pavement(-53, 11, -9, 67),
    pavement(-53, -69, -38, -11),
    pavement(-38, -69, -9, -55),
    ...skyTower(A, ["w", "n"]),
    ...skyTower(B, ["e"]),
    ...skyTower(C, ["s"]),
    ...towerCrane(C.x - 6, C.z + 2, C.floors * S),
    ...skyBridge(true, A.z, B.x + B.w / 2, A.x - A.w / 2, SKY),
    ...skyBridge(false, A.x, C.z + C.d / 2, A.z - A.d / 2, SKY),
    // The shops: a two-storey row along the avenue, its roof reached by its stairs, and a one-storey
    // row along the plaza's north edge with stairs up its east end.
    ...tower(-47, -40, 12, 56, 2, { doors: [["e", "s"]], windows: [["e", "w"], ["n", "s", "e", "w"]], scale: OFFICE }).map((b): Box => (b.kind === "slab" ? { ...b, tint: 2 } : b.kind === "wall" && b.tint === 0 ? (b.y0 >= S - 0.5 ? { ...b, kind: "steel", tint: 8 } : { ...b, tint: 4 }) : b)),
    ...building(-25, -62, 24, 12, 4.5, { doors: ["s", "w"], windows: ["s", "n"], roof: "e", scale: OFFICE }).map((b): Box => (b.kind === "wall" && b.tint === 0 ? { ...b, tint: 4 } : b.kind === "slab" ? { ...b, tint: 2 } : b)),
    // Shop awnings over the row's plaza front, and a planter at the plaza's north-east corner.
    rect(-41, -66, -39.5, -14, 3.0, 3.25, "steel", 3),
    box(-12, -64, 2, 5, 0.9, "wall", 4),
    // The ramp: concrete walls down both its sides from a rail's height over the plaza to below its
    // floor, and paving flush with the plaza behind them and past its foot, over the ground the cut
    // falls away to between the terrain's samples, so no slot is left beside it; at its foot a lid
    // flush with the plaza over the last metres and the car park's closed shutter. All of it hangs
    // below the ground.
    rect(ramp.x - ramp.half - 0.5, ramp.top, ramp.x - ramp.half, ramp.foot + ramp.half, -5.5, 1.0, "wall", 4),
    rect(ramp.x + ramp.half, ramp.top, ramp.x + ramp.half + 0.5, ramp.foot + ramp.half, -5.5, 1.0, "wall", 4),
    rect(ramp.x - ramp.half - 3, ramp.top, ramp.x - ramp.half - 0.5, -11.5, -5.5, 0, "slab", 2),
    rect(ramp.x + ramp.half + 0.5, ramp.top, ramp.x + ramp.half + 3, -11.5, -5.5, 0, "slab", 2),
    rect(ramp.x - ramp.half - 0.5, ramp.foot + ramp.half - 0.2, ramp.x + ramp.half + 0.5, -11.5, -5.5, 0, "slab", 2),
    rect(ramp.x - ramp.half, ramp.foot - 4, ramp.x + ramp.half, ramp.foot + ramp.half + 0.4, -0.35, -0.02, "slab", 2),
    rect(ramp.x - ramp.half, ramp.foot + ramp.half - 0.6, ramp.x + ramp.half, ramp.foot + ramp.half - 0.2, -5, -0.35, "steel", 2),
  ];
  return out;
}

/**
 * The coal-fired power plant that fed the city, in its own frame round (0, 0) on ground at 0
 * (`POWERPLANT`): a walled yard 74 by 212 m along the coast, east of the city's paved basin, open to the
 * cliffs on its east side. At its north end two hyperbolic cooling towers 60 m high in a row
 * (`coolingTower()`), hollow, each entered through a gap torn in its west foot: a yard inside walls
 * no one outside sees into. South of them the boiler house, clad dark steel, its roof reached by an
 * open steel stair tower against its west side; the 80 m chimney beside it, the flue running to it;
 * the turbine hall (`hall()`), three turbine-generator sets down its middle under the travelling
 * crane, a mezzanine along each long wall. East of the hall the two fuel tanks inside their bund,
 * and at the south end the switchyard: transformers in a row under the busbar frame, from whose
 * west end the line to the city leaves (`POWER_LINES`). The yard's gate faces the city across the ground between.
 */
const POWERPLANT = {
  /** The cooling towers' middles. */
  towers: [{ x: 10, z: -80 }, { x: 10, z: -36 }],
  boiler: { x: 8, z: 8, w: 20, d: 24 },
  /** The boiler house's roof, level with its stair tower's top platform (eight lattice storeys). */
  boilerTop: 8 * STOREY,
  chimney: { x: 28, z: 8, r: 3.5, h: 80 },
  turbine: { x: -14, z: 52, w: 24, d: 52, h: 20 },
  mezz: 7,
  tanks: [{ x: 24, z: 50 }, { x: 24, z: 70 }],
  /** The busbar frame's beam over the switchyard, along x at `z`, its top and ends. */
  busbar: { z: 86, top: 12, x0: -30, x1: 6 },
} as const;
/** The cooling towers' shape: radius `base` at the foot, narrowest (`throat`) at `waist`, `h` high, walls `wall` thick, laid in bands `band` high and rows `row` deep. */
const COOLING = { base: 19, throat: 12.5, waist: 44, h: 60, wall: 0.8, band: 6, row: 2.5 } as const;
/** A cooling tower's outer radius at height y: a hyperboloid through the foot and the waist. */
const coolingRadius = (y: number) => {
  const { base, throat, waist } = COOLING;
  const c = waist / Math.sqrt((base / throat) ** 2 - 1);
  return throat * Math.sqrt(1 + ((y - waist) / c) ** 2);
};

/**
 * A hyperbolic cooling tower round (cx, cz): its shell in round bands laid as rows along x, each
 * band's radius the hyperboloid's at its middle, so the shell steps in to its waist and out to its
 * rim. A gap torn in its west foot, ragged at the top, is the way in; the broken shell lies heaped
 * outside it and a few blocks of the old cooling fill stand on the floor inside.
 */
function coolingTower(cx: number, cz: number): Box[] {
  const { h, wall, band, row } = COOLING;
  const out: Box[] = [];
  const chord = (r: number, z: number) => (z < r ? Math.sqrt(r * r - z * z) : 0);
  // The gap: rows within `half` of the middle open up to `top` (the rows at its edges less high).
  const gapTop = (za: number, zb: number) => {
    const mid = Math.abs((za + zb) / 2);
    return mid < 2.5 ? 9 : mid < 5 ? 5.5 : 0;
  };
  for (let y = 0; y < h - 0.01; y += band) {
    const y1 = Math.min(h, y + band);
    const r1 = coolingRadius((y + y1) / 2);
    const r0 = r1 - wall;
    const n = Math.ceil((2 * r1) / row);
    for (let i = 0; i < n; i++) {
      const za = -r1 + (i * 2 * r1) / n;
      const zb = -r1 + ((i + 1) * 2 * r1) / n;
      const near = za <= 0 && zb >= 0 ? 0 : Math.min(Math.abs(za), Math.abs(zb));
      const far = Math.max(Math.abs(za), Math.abs(zb));
      const xo = chord(r1, near);
      if (xo <= 0) continue;
      const xi = chord(r0, far);
      const top = y1 >= h - 0.01;
      const tint = top ? 1 : 0;
      const pieces = xi > 0 ? [[-xo, -xi], [xi, xo]] : [[-xo, xo]];
      for (const [p, q] of pieces) {
        const west = p < 0 && xi > 0;
        const g = west ? gapTop(za, zb) : 0;
        if (g >= y1) continue;
        out.push(rect(cx + p, cz + za, cx + q, cz + zb, Math.max(y, g), y1, "wall", tint));
      }
    }
  }
  // Broken shell heaped outside the gap, and blocks of fill on the floor inside.
  const r = coolingRadius(0);
  out.push(box(cx - r - 2, cz - 4, 3, 2.4, 1.2, "prop", PROP.rubble), box(cx - r - 3.5, cz + 3, 2.4, 3, 0.9, "prop", PROP.rubble));
  for (const [dx, dz] of [[-6, -7], [4, 6], [6, -8], [-3, 9]]) out.push(box(cx + dx, cz + dz, 3, 3, 1.6, "wall", 1));
  return out;
}

function powerplant(): Box[] {
  const { boiler: Bo, boilerTop: BT, chimney: Ch, turbine: T, tanks, busbar: Bb } = POWERPLANT;
  const out: Box[] = [
    // The yard's wall, left off along the coast's cliffs; its gate west toward the city, and the
    // ways out north past the towers and south past the switchyard.
    ...compound(0, 0, 74, 212, 2.4, [{ side: "w", w: 10 }, { side: "n", at: -24, w: 8 }, { side: "s", at: 16, w: 8 }]).filter((b) => b.x0 < 30),
    ...POWERPLANT.towers.flatMap((t) => coolingTower(t.x, t.z)),
    // The boiler house: dark plate, the boiler inside, the drum and its pipes on the roof.
    ...hall(Bo.x, Bo.z, Bo.w, Bo.d, BT, { doors: [{ side: "s", at: 4 }], hatches: [{ side: "w", at: -6 }], windows: ["e"], open: ["w"], steel: 1, scale: WORKS }),
    box(Bo.x + 2, Bo.z - 1, 10, 12, BT - 4, "steel", 0),
    rect(Bo.x - 4, Bo.z - 6, Bo.x + 6, Bo.z - 4.4, BT, BT + 1.6, "steel", 2),
    rect(Bo.x + 4, Bo.z + 2, Bo.x + 8, Bo.z + 9, BT, BT + 2.2, "steel", 3),
    // Its open stair tower: platforms every storey, its top one bridged onto the roof.
    ...lattice(Bo.x - Bo.w / 2 - 4, Bo.z, 6, 6, 8, BT + 4, ["e"]),
    rect(Bo.x - Bo.w / 2 - 1.2, Bo.z - 2, Bo.x - Bo.w / 2 + 0.3, Bo.z + 2, BT - 0.3, BT, "slab", 1),
    // The flue from the boiler house to the chimney, and the chimney, banded red and white at its top.
    rect(Bo.x + Bo.w / 2, Ch.z - 1.6, Ch.x - Ch.r + 0.4, Ch.z + 1.6, 17, 20.2, "steel", 2),
    box(Ch.x, Ch.z, 2 * Ch.r, 1.66 * Ch.r, Ch.h, "wall", 0),
    box(Ch.x, Ch.z, 1.66 * Ch.r, 2 * Ch.r, Ch.h, "wall", 0),
    box(Ch.x, Ch.z, 1.42 * Ch.r, 1.42 * Ch.r, Ch.h, "wall", 0),
    ...[Ch.h - 14, Ch.h - 6].flatMap((y) => [box(Ch.x, Ch.z, 2 * Ch.r + 0.3, 2 * Ch.r + 0.3, y + 4, "steel", 0, y)]),
    box(Ch.x, Ch.z, 2 * Ch.r + 0.3, 2 * Ch.r + 0.3, Ch.h - 6, "steel", 4, Ch.h - 10),
    // The turbine hall.
    ...hall(T.x, T.z, T.w, T.d, T.h, {
      doors: [{ side: "n", at: 4 }, { side: "s", at: -4 }],
      hatches: [{ side: "w", at: -12 }, { side: "w", at: 14 }, { side: "e", at: 0 }],
      windows: ["e", "w"],
      mezz: [
        { side: "w", depth: 3, y: POWERPLANT.mezz, stair: -16 },
        { side: "e", depth: 3, y: POWERPLANT.mezz, stair: 16 },
      ],
      columns: 10,
      steel: 2,
      scale: WORKS,
    }),
    // Pipes from the boiler house over to the hall's north end.
    rect(T.x + T.w / 2 - 4, Bo.z + Bo.d / 2 - 2, Bo.x - Bo.w / 2 + 2, T.z - T.d / 2 + 2, 12, 13.2, "steel", 2),
    // The travelling crane across the hall.
    rect(T.x - T.w / 2 + 0.5, T.z - 9, T.x + T.w / 2 - 0.5, T.z - 7, T.h - 4, T.h - 3, "steel", 0),
  ];
  // The turbine-generator sets down the hall's middle: the turbine casing, the generator and its exciter.
  for (const z of [T.z - 16, T.z, T.z + 16]) out.push(box(T.x, z - 2, 4.4, 9, 3.2, "steel", 3, 0), box(T.x, z + 5, 3.6, 4, 3.6, "steel", 1), box(T.x, z + 7.8, 2, 1.6, 2.4, "steel", 2));
  // The fuel tanks inside their bund.
  for (const t of tanks) out.push(...tank(t.x, t.z, 7, 12, "w", 2));
  out.push(rect(15, 40, 33, 40.6, 0, 1.2, "wall", 1), rect(15, 79.4, 33, 80, 0, 1.2, "wall", 1), rect(15, 40.6, 15.6, 79.4, 0, 1.2, "wall", 1));
  // The switchyard: transformers in a row under the busbar frame.
  for (const x of [-24, -12, 0]) out.push(box(x, Bb.z + 6, 4.4, 3.2, 3.4, "steel", 2), box(x, Bb.z + 6, 5.2, 1.0, 2.8, "steel", 1, 0.4), ...[-1.2, 0, 1.2].map((dx) => box(x + dx, Bb.z + 5.4, 0.3, 0.3, 4.8, "steel", 4, 3.4)));
  for (const x of [Bb.x0, -18, -6, Bb.x1]) out.push(box(x, Bb.z, 0.5, 0.5, Bb.top, "steel", 2), box(x, Bb.z + 12, 0.5, 0.5, Bb.top - 2, "steel", 2));
  out.push(rect(Bb.x0 - 0.3, Bb.z - 0.3, Bb.x1 + 0.3, Bb.z + 0.3, Bb.top - 0.6, Bb.top, "steel", 2), rect(Bb.x0 - 0.3, Bb.z + 11.7, Bb.x1 + 0.3, Bb.z + 12.3, Bb.top - 2.6, Bb.top - 2, "steel", 2));
  // The control house by the switchyard, its upper floor over the yard.
  out.push(...tower(24, 96, 12, 8, 2, { doors: [["w", "n"]], windows: [["s"], ["n", "e", "s", "w"]], scale: WORKS }));
  return out;
}

/** The ground a battle's enemy squads land on (`landingPlan()` in battle.ts): the titan's pad, or the harbor's north shore. */
export type Landing = "pad" | "shore";

/**
 * A POI as written in its own frame (its data here and its boxes in its building function), moved
 * into place by its offset in `POI_AT` (areas.ts, which sets each in its area's frame). With it, the facts about it kept nowhere else: its region; how far
 * out from its entry its depot stands, along the line from the POI through the entry (the nearest
 * flat spot where a raid started there is not seen by the POI's squads at once, `checkDepots` in
 * the sim gate); and, for a node of the front (every POI but the boss's), its tier (how deep it
 * lies from the camp, 0 by the camp's gate to 3 at the far end of the harbor, docs/ringfall/island-v2.md
 * 拠点の段), what holding it opens (`NodeUnlock`) and the landing ground it borders, if any.
 */
/**
 * A POI as written: its `Poi` fields in its own frame, its region, its depot's distance out, and
 * where its core is looked for when not round its middle (`coreFrom`, in its frame): a node whose
 * middle is under a roof keeps its core, and so its ziplines' masts, out in the open.
 */
type PoiDef = Omit<Poi, "id" | "boss"> & { region: RegionId; depotOut: number; coreFrom?: { x: number; z: number } };
/** The boss's POI: the enemy's for good, no node of the front. */
type BossDef = PoiDef & { boss: true; front?: never };
type NodeDef = PoiDef & { boss?: never; front: { tier: number; unlocks: NodeUnlock; landing?: Landing } };

/**
 * The launch site's control centre, round (0, 0) in its frame: a works block of three storeys
 * whose ground floor stands in a yard sunk a storey under the plateau (`LEVEL.controlPit`, the
 * walled basin 管制室の掘り込み), so that its second floor opens west onto the plateau over a
 * footbridge. A walled ramp climbs out of the sunk yard on its south. The control room's windows
 * look west, toward where the launch pads stand; on the roof (reached by the block's own stairs)
 * stands the antenna array: a lattice mast, thin aerials and an equipment cabinet. `block` is the
 * block's footprint, `roof` its roof over the sunk yard's floor.
 */
const CONTROL = {
  block: { w: 30, d: 14, floors: 3 },
  roof: 3 * WORKS.storey,
  bridge: { x0: -28, x1: -15, half: 1.4 },
  /** The grounds' wall round the yard (`controlGrounds()`): its bounds and height, over a standing player's eyes. */
  yard: { x0: -72, x1: 72, z0: -62, z1: 66, h: 2.2 },
} as const;
function control(): Floors {
  const { block, roof, bridge: br } = CONTROL;
  const up = (b: Box): Box => ({ ...b, y0: b.y0 + roof, h: b.h + roof });
  const sunk: Box[] = [
    ...tower(0, 0, block.w, block.d, block.floors, { doors: [["s"], ["w"], []], windows: [["w", "n"], ["w", "n", "s"], ["w", "e"]], scale: WORKS }),
    // The antenna array on the roof, clear of the stairwell at its north-east corner.
    ...lattice(-8, 1, 4, 4, 3, 18).map(up),
    ...[[2, 4], [7, 4], [-1, -4]].map(([x, z]) => up(box(x, z, 0.3, 0.3, 9, "steel", 2))),
    up(rect(1.6, 3.9, 7.4, 4.1, 7, 7.2, "steel", 2)),
    up(box(-1, 4.5, 3, 1.4, 1.8, "steel", 1)),
    // Down in the sunk yard: a generator by the east end, drums by the west.
    box(21, 4, 2.6, 4, 2.2, "steel", 1),
    box(-20, -7, 1.2, 1.2, 0.9, "crate"),
    box(-20, -5.8, 1.2, 1.2, 1.8, "crate"),
  ];
  const plateau: Box[] = [
    // The footbridge from the plateau over the sunk yard to the second floor's west door, railed to the wall.
    bridge(br.x0, -br.half, br.x1, br.half, 0),
    rect(br.x0 + 1, -br.half, br.x1, -br.half + 0.15, 0, 1.1, "steel", 2),
    rect(br.x0 + 1, br.half - 0.15, br.x1, br.half, 0, 1.1, "steel", 2),
    // The gatehouse by the ramp's top and cover out on the plateau: containers, sandbags, a truck.
    ...building(20, 50, 6, 5, 3.2, { doors: ["w"], windows: ["n", "s"], scale: HOME }),
    box(-34, 22, 6.1, 2.5, 2.6, "container", 2),
    box(-34, 25.5, 6.1, 2.5, 2.6, "container", 3),
    box(36, -18, 4.5, 0.8, 1.1, "wall", 1),
    box(40, -14, 0.8, 4.5, 1.1, "wall", 1),
    box(-30, -26, 7.3, 2.5, 3, "steel", 3),
    box(44, 20, 1.2, 1.2, 1.8, "crate"),
    ...controlGrounds(),
  ];
  return [
    [LEVEL.controlPit, sunk],
    [LEVEL.plateau, plateau],
  ];
}

/**
 * The control centre's grounds on the plateau (`CONTROL.yard`, docs/ringfall/field-design.md):
 * closed on the north, the east and the south by the ring of rock (`管制の岩` in terrain.ts),
 * entered between its tables (the north cleft, the depot's road east, the south gate toward the
 * assembly building), and on the west by a wall a little over head height with a gate toward the
 * pads. Inside it four large pieces of a launch control
 * centre, each a shape of its own that gives cover by what it is rather than by boxes set round
 * it: the blast-proof bunker under its stepped mound in the north-west (`bunker()`), the water
 * tower and its pipe run in the north-east, the tracking dish on its pedestal ringed by equipment
 * cabinets in the south-west, and the propellant trucks' canopy in the south-east. What loose
 * cover remains is of the place: a barrier chicane at the east gate, blast deflectors in the west
 * yard, cable drums by the ramp's top, and outside a theme to each side (`CONTROL_APPROACH`).
 */
function controlGrounds(): Box[] {
  const { x0, x1, z0, z1, h } = CONTROL.yard;
  const out: Box[] = [
    // The wall stands only on the west, toward the pads, with its gate; on the other sides the
    // ring of rock closes the yard (terrain.ts, 管制の岩).
    ...compound((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, h, [{ side: "w", at: -20 - (z0 + z1) / 2, w: 8 }]).filter((b) => b.x1 < x0 + 1),
    // Rock fallen from the tables into the north cleft.
    box(-30, -66, 5, 3, 1.6, "rock", 0),
    box(-26, -62, 2.4, 2.2, 1.1, "prop", PROP.rubble),
    // North-west: the bunker the launch was run from, under its mound.
    ...bunker(-52, -46),
    // North-east: the water tower, a tank on an open steel tower climbed inside to a platform
    // under it, and its pipes on sleepers along the lane west to the bunker, broken where the lane crosses.
    ...lattice(48, -42, 6, 6, 3, 13),
    ...tank(48, -42, 5.5, 20, "s", 2, 13),
    ...pipeRun(-34, 40, -38, 4),
    // South-west: the tracking dish on its pedestal, looking west up the sky, and its cabinets round it.
    rect(-48.5, 42.5, -43.5, 47.5, 0, 7, "wall", 0),
    ...dish(-46, 8.5, 45, { r: 9, f: 6.5, tilt: Math.PI / 4, face: "w", cell: 1.25, thick: 0.35, rim: 0.9, feed: 0.6 }),
    ...[[-54, 38], [-54, 52], [-38, 38], [-38, 52], [-46, 56]].map(([x, z]) => box(x, z, 3.2, 1.4, 2, "steel", 1)),
    // South-east: the canopy the propellant trucks were loaded under, its roof reached by stairs
    // on its east or from a tanker's back; two tankers under it, one pulled half out.
    ...[32.5, 42, 51.5].flatMap((x) => [box(x, 35.5, 0.6, 0.6, 5, "steel", 2), box(x, 44.5, 0.6, 0.6, 5, "steel", 2)]),
    box(42, 40, 21, 11, 5.5, "slab", 0, 5),
    ...stairs(52.5, 42, "e", 1.4, 5.5),
    ...tanker(37, 40),
    ...tanker(48, 49),
    // The east gate: a chicane of road barriers and the guard's car across the lane.
    box(58, -5, 0.65, 7, 1.1, "prop", PROP.barrier),
    box(52, 5, 0.65, 7, 1.1, "prop", PROP.barrier),
    box(46, -6, 1.9, 4.5, 1.5, "prop", PROP.car),
    // The west yard off the footbridge: blast deflectors, concrete in an L, against the pads' side.
    ...deflector(-56, -2, "w"),
    ...deflector(-60, 18, "w"),
    // Either side of the ramp's top: cable drums stood on end.
    ...[[-12, 34], [-14.6, 35], [-12.6, 36.8], [24, 27], [26.6, 28]].flatMap(([x, z]) => cableDrum(x, z)),
    // The approaches outside the wall, a theme to each side.
    ...CONTROL_APPROACH.flatMap(([x, z, along, kind]) => approachGroup(x, z, along, kind)),
  ];
  return out;
}

/**
 * The blast-proof bunker, its middle at (cx, cz): a concrete room 10 by 8 m under an earth mound
 * stepped in three tiers 1.4 m apart (30 by 26 m at its foot), its roof slab at the top tier's
 * height. A trench 3 m wide runs out of the room's east door through the mound, its sides
 * stepping down a tier at a time toward its mouth, and a blast wall stands across the mouth so
 * the way in turns. Periscope housings stand on the top.
 */
function bunker(cx: number, cz: number): Box[] {
  const out: Box[] = [];
  const [rw, rd, ch] = [5, 4, 1.5];
  for (const [W, D, top] of [[15, 13, 1.4], [13, 11, 2.8], [11, 9, 4.2]]) {
    out.push(
      rect(cx - W, cz - D, cx - rw, cz + D, 0, top, "rock", 0),
      rect(cx - rw, cz - D, cx + rw, cz - rd, 0, top, "rock", 0),
      rect(cx - rw, cz + rd, cx + rw, cz + D, 0, top, "rock", 0),
      rect(cx + rw, cz - D, cx + W, cz - ch, 0, top, "rock", 0),
      rect(cx + rw, cz + ch, cx + W, cz + D, 0, top, "rock", 0),
    );
  }
  // The room's roof (concrete), its consoles, and the blast wall across the trench's mouth.
  out.push(rect(cx - rw, cz - rd, cx + rw, cz + rd, 2.9, 4.2, "slab", 1));
  out.push(box(cx - 3.5, cz, 1, 5, 1.1, "prop", PROP.counter), box(cx, cz - 3, 5, 1, 1.1, "prop", PROP.counter));
  out.push(box(cx + 18, cz + 1, 0.8, 6, 2.4, "wall", 1));
  for (const [x, z] of [[-2, -2], [2, 2], [-3, 3]]) out.push(box(cx + x, cz + z, 0.8, 0.8, 5.2, "steel", 1, 4.2));
  return out;
}

/** Pipes along x from x0 to x1 at z: the bundle 1.6 m high on sleepers every 3 m, broken every 12 m for a way across. */
function pipeRun(x0: number, x1: number, z: number, tint: number): Box[] {
  const out: Box[] = [];
  for (let x = x0; x < x1; x += 12) {
    const end = Math.min(x + 9, x1);
    out.push(rect(x, z - 0.7, end, z + 0.7, 0.5, 1.6, "steel", tint));
    for (let k = x + 0.5; k < end; k += 3) out.push(rect(k, z - 1, k + 0.4, z + 1, 0, 0.5, "wall", 1));
  }
  return out;
}

/** A propellant tanker, its cab facing +x: cab, bed and the tank on it (3 m to the tank's top). */
function tanker(cx: number, cz: number): Box[] {
  return [box(cx + 3.9, cz, 2.3, 2.5, 3.0, "prop", PROP.cab), box(cx - 0.5, cz, 6.5, 2.5, 1.3, "prop", PROP.bed), box(cx - 0.5, cz, 6, 2.2, 3, "steel", 2, 1.3)];
}

/** A blast deflector: a concrete wall 6 m long and 2 m high with a 3 m return on the `back` side. */
function deflector(cx: number, cz: number, back: Side): Box[] {
  const dx = back === "w" ? -1 : 1;
  return [box(cx, cz, 0.7, 6, 2, "wall", 1), box(cx + dx * 1.5, cz - 2.65, 3, 0.7, 2, "wall", 1)];
}

/** A cable drum stood on end, 2.4 m across and 1.7 m high. */
function cableDrum(cx: number, cz: number): Box[] {
  return tank(cx, cz, 1.2, 1.7, "n", 1).slice(0, 3);
}

/**
 * The control centre's approaches, out past its ring of rock and its west wall (`approachGroup()`):
 * at each its middle, whether it lies along x, and its theme: the road's wrecks east, cable drums
 * south toward the assembly building, blast walls west toward the pads.
 */
type Approach = "wreck" | "drums" | "blast";
const CONTROL_APPROACH: [number, number, boolean, Approach][] = [
  [108, -30, false, "wreck"], [108, 30, false, "wreck"], [88, 82, true, "drums"],
  [-2, 102, true, "drums"], [36, 98, true, "drums"], [-104, 88, true, "blast"],
  [-106, -10, false, "blast"], [-100, 22, false, "blast"],
];

/** A cover group for two of the approach's theme, `along` x or z. */
function approachGroup(x: number, z: number, along: boolean, kind: Approach): Box[] {
  const at = (u: number, v: number): [number, number] => (along ? [x + u, z + v] : [x + v, z + u]);
  switch (kind) {
    case "wreck": {
      const [cx, cz] = at(0, 0);
      const [bx, bz] = at(4.8, 0);
      const [kx, kz] = at(-1, 3.4);
      const [w, d] = along ? [2.3, 2.5] : [2.5, 2.3];
      const [bw, bd] = along ? [5, 2.5] : [2.5, 5];
      return [box(cx, cz, w, d, 3.0, "prop", PROP.cab), box(bx, bz, bw, bd, 2.3, "prop", PROP.bed), box(kx, kz, along ? 4.5 : 1.9, along ? 1.9 : 4.5, 1.5, "prop", PROP.car)];
    }
    case "drums":
      return [[0, 0], [2.6, 0.6], [5.2, -0.2], [1.3, 2.6]].flatMap(([u, v]) => cableDrum(...at(u, v)));
    case "blast": {
      const [cx, cz] = at(0, 0);
      const [rx, rz] = at(-2.65, 1.5);
      return [box(cx, cz, along ? 6 : 0.7, along ? 0.7 : 6, 2, "wall", 1), box(rx, rz, along ? 0.7 : 3, along ? 3 : 0.7, 2, "wall", 1)];
    }
  }
}

/**
 * The launch site's landing runway, in the launch area's frame on ground at 0: a concrete strip
 * 40 m wide and 400 m long north to south down the plateau's middle, its centre line dashed, a
 * windsock mast and a low hut by its east edge. The pickup craft lands on it (`EXTRACTS`).
 */
function runway(): Box[] {
  const out: Box[] = [rect(-95, -200, -55, 200, 0, 0.12, "slab", 1)];
  for (let z = -185; z < 190; z += 30) out.push(rect(-75.6, z, -74.4, z + 14, 0.12, 0.14, "steel", 4));
  out.push(box(-48, -40, 0.3, 0.3, 7, "steel", 4), box(-47, -40, 1.6, 0.3, 0.6, "steel", 2, 6.2));
  out.push(...building(-44, 40, 6, 4, 3, { doors: ["w"], windows: ["e"], scale: HOME }));
  return out;
}

/**
 * A rocket standing at (cx, cz) from height y0: each part a round body `r` in radius and `h`
 * high, stacked on the one below and painted plate of its tint, built as three crossing boxes
 * (an octagon in steps) as `tank()`'s are.
 */
function rocketStack(cx: number, cz: number, y0: number, parts: readonly (readonly [r: number, h: number, tint: number])[]): Box[] {
  const out: Box[] = [];
  let y = y0;
  for (const [r, h, tint] of parts) {
    const [s, q] = [r * 0.83, r * 1.42];
    out.push(box(cx, cz, 2 * r, s, y + h, "steel", tint, y), box(cx, cz, s, 2 * r, y + h, "steel", tint, y), box(cx, cz, q, q, y + h, "steel", tint, y));
    y += h;
  }
  return out;
}

/** A rail 1 m high along x from a to b, between z0 and z1, its foot at y, left open over each of `gaps` (x ranges). */
function railAlongX(a: number, b: number, z0: number, z1: number, y: number, gaps: readonly (readonly [number, number])[]): Box[] {
  const out: Box[] = [];
  let cur = a;
  for (const [g0, g1] of [...gaps].sort((p, q) => p[0] - q[0])) {
    if (g0 > cur + 0.01) out.push(rect(cur, z0, g0, z1, y, y + 1, "steel", 2));
    cur = Math.max(cur, g1);
  }
  if (b > cur + 0.01) out.push(rect(cur, z0, b, z1, y, y + 1, "steel", 2));
  return out;
}

/**
 * The launch site's assembly building (組立棟), round (0, 0) in its frame on ground at 0: the
 * region's largest building, `w` east to west, `d` north to south and `h` high, its walls bands of
 * white plate, `wall` thick. A wall down its middle and one across each half part four high bays,
 * joined on the floor by openings under the first tier. In each bay work platforms `deep` deep run
 * along its north and south walls in `tiers` tiers `tier` apart, a stair tower at the bay's inner
 * end climbs to every tier and its roof is the top one, and beside the tower a catwalk crosses the
 * bay at each tier. The south-west bay holds a rocket half built on its launcher platform (`mlp`
 * high), with catwalks out to it from the north platforms every other tier, and its door in the
 * west wall (`door`, at z along the wall) stands open onto the crawlerway; the other bays' doors
 * are shut. People doors at the foot of the outer walls lead in under the platforms.
 */
const VAB = { w: 110, d: 150, h: 110, wall: 1, tier: 2 * WORKS.storey, tiers: 4, deep: 9, door: { z: 32, w: 24, h: 80 }, rocket: { x: -30, z: 37, r: 5 }, mlp: 6 } as const;

/**
 * One of the assembly building's bays, its inside from x0 to x1 and z0 to z1, its stair tower at
 * its east (`end` "e") or west end against its north wall; with `rocket`, catwalks reach out to its
 * north face from the north platforms on every other tier.
 */
function vabBay(x0: number, x1: number, z0: number, z1: number, end: "e" | "w", rocket?: { x: number; z: number; r: number }): Box[] {
  const { tier, tiers, deep } = VAB;
  const out: Box[] = [];
  const far: Side = end === "e" ? "w" : "e";
  const [tw, td] = [10, 9];
  const tx = end === "e" ? x1 - 1.5 - tw / 2 : x0 + 1.5 + tw / 2;
  // The tower's door on every second storey opens onto the north platform, which meets its wall.
  out.push(...tower(tx, z0 + 1.5 + td / 2, tw, td, tiers * 2, { doors: Array.from({ length: tiers * 2 }, (_, k) => (k % 2 === 0 ? [far] : [])), scale: WORKS, open: [far] }));
  const face = end === "e" ? tx - tw / 2 : tx + tw / 2;
  const [na, nb] = end === "e" ? [x0, face] : [face, x1];
  // The catwalk across the bay, 1.5 m clear of the tower.
  const cx = end === "e" ? face - 2.5 : face + 2.5;
  for (let t = 1; t <= tiers; t++) {
    const y = t * tier;
    const across: [number, number] = [cx - 1, cx + 1];
    const reach: [number, number][] = rocket && t % 2 === 0 ? [[rocket.x - 1, rocket.x + 1]] : [];
    out.push(rect(na, z0, nb, z0 + deep, y - 0.3, y, "slab", 1), rect(x0, z1 - deep, x1, z1, y - 0.3, y, "slab", 1));
    out.push(...railAlongX(na, nb, z0 + deep - 0.15, z0 + deep, y, [across, ...reach]), ...railAlongX(x0, x1, z1 - deep, z1 - deep + 0.15, y, [across]));
    out.push(...catwalk(cx, z0 + deep, cx, z1 - deep, y, 2, 2));
    if (rocket && reach.length) out.push(...catwalk(rocket.x, z0 + deep, rocket.x, rocket.z - rocket.r, y, 2, 2));
  }
  return out;
}

function assembly(): Box[] {
  const { w, d, h, wall: T, door, rocket: R, mlp } = VAB;
  const [X, Z] = [w / 2, d / 2];
  const out: Box[] = [];
  // The outer walls in bands of plate, the top band darker; the open door's hole up through the
  // bands under its head, and people doors at the foot of the north, south and east walls.
  const bands = [0, 20, 40, 60, 80, h - 0.5];
  for (let i = 0; i + 1 < bands.length; i++) {
    const [y0, y1] = [bands[i], bands[i + 1]];
    const holes: Hole[] = [];
    if (y0 < door.h) holes.push({ side: "w", at: door.z, w: door.w, head: Math.min(door.h, y1) - y0 });
    if (i === 0) for (const at of [-27, 27]) holes.push({ side: "n", at, w: WORKS.door, head: WORKS.doorHead }, { side: "s", at, w: WORKS.door, head: WORKS.doorHead });
    if (i === 0) for (const at of [-60, 60]) holes.push({ side: "e", at, w: WORKS.door, head: WORKS.doorHead });
    out.push(...shell(0, 0, w, d, y0, y1, holes, "steel", i === bands.length - 2 ? 2 : 9, T));
  }
  out.push(rect(-X, -Z, X, Z, h - 0.5, h, "slab", 0));
  // The shut doors: tall panels on the outside of the other bays' ends.
  out.push(rect(-X - 0.4, -door.z - door.w / 2, -X, -door.z + door.w / 2, 0, door.h, "steel", 2));
  for (const z of [-door.z, door.z]) out.push(rect(X, z - door.w / 2, X + 0.4, z + door.w / 2, 0, door.h, "steel", 2));
  // The walls between the bays: down the middle, and across each half. Openings 12 m wide and
  // 8 m high under the first tier join the bays on the floor.
  const [ia, ib, ja, jb, P] = [-X + T, X - T, -Z + T, Z - T, 0.5];
  const top = h - 0.5;
  for (const [a, b] of [[ja, -43], [-31, 31], [43, jb]]) out.push(rect(-P, a, P, b, 0, top, "wall", 0));
  for (const [a, b] of [[-43, -31], [31, 43]]) out.push(rect(-P, a, P, b, 8, top, "wall", 0));
  for (const [a, b] of [[ia, -33], [-21, -P], [P, 21], [33, ib]]) out.push(rect(a, -P, b, P, 0, top, "wall", 0));
  for (const [a, b] of [[-33, -21], [21, 33]]) out.push(rect(a, -P, b, P, 8, top, "wall", 0));
  out.push(...vabBay(ia, -P, ja, -P, "e"), ...vabBay(ia, -P, P, jb, "e", R), ...vabBay(P, ib, ja, -P, "w"), ...vabBay(P, ib, P, jb, "w"));
  // The south-west bay: the launcher platform with stairs up its east side, and on it the rocket:
  // its first stage, the ring over it and the second stage, then only the frame the rest goes on.
  out.push(box(R.x, R.z, 22, 22, mlp, "steel", 1), ...stairs(R.x + 11, R.z, "e", 3, mlp, 1));
  out.push(...rocketStack(R.x, R.z, mlp, [[R.r, 40, 9], [R.r + 0.2, 2, 1], [4.3, 18, 9]]));
  for (const [dx, dz] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) out.push(box(R.x + dx, R.z + dz, 0.4, 0.4, mlp + 76, "steel", 2, mlp + 60));
  // Its floor: crates and racks of parts by the door, a parts cart.
  out.push(box(-46, 54, 2, 2, 2, "crate"), box(-44, 54, 2, 2, 1.2, "crate"), box(-46, 12, 2.4, 6, 2.4, "steel", 2), box(-12, 54, 6, 2.4, 1.6, "steel", 3));
  // The north-west bay: a stage's ring section standing on the floor, crates beside it.
  out.push(...rocketStack(-30, -37, 0, [[4.8, 6, 9]]), box(-44, -30, 2, 2, 2, "crate"), box(-44, -28, 2, 2, 1.2, "crate"));
  // The north-east bay: sections of tank standing in a row and a rack of parts.
  out.push(...rocketStack(24, -37, 0, [[4, 8, 9]]), ...rocketStack(40, -37, 0, [[4, 5, 9]]), box(32, -22, 8, 2.4, 2.2, "steel", 2));
  // The south-east bay: a first stage lying on two cradles, its round body in three crossing boxes.
  out.push(rect(22, 33, 52, 41, 1.3, 7.7, "steel", 9), rect(22, 35.3, 52, 38.7, 0, 9, "steel", 9), rect(22, 34.2, 52, 39.8, 0.4, 8.6, "steel", 9));
  out.push(rect(24, 31.5, 26.5, 42.5, 0, 3, "steel", 1), rect(47.5, 31.5, 50, 42.5, 0, 3, "steel", 1));
  // Outside the open door: a row of barriers on the apron's north edge, and a parts trailer.
  out.push(box(-70, 12, 9, 0.65, 1.1, "prop", PROP.barrier), box(-64, 52, 6, 2.4, 1.4, "steel", 2));
  out.push(...asmApron());
  return out;
}

/**
 * A run of blast walls along x or z (`alongX`) from a to b at c, on ground at 0: concrete
 * T-wall modules on a wider footing, `h` high, and over [a, c2) a second course stacked on
 * top to 5 m (Apex's Staging lines its apron with such walls, read off its play shots at
 * 2.5 to 3 m a course and about 10 m a run).
 */
function blastWalls(alongX: boolean, a: number, b: number, c: number, h = 3, c2?: number): Box[] {
  const run = (lo: number, hi: number, u0: number, u1: number, y0: number, y1: number, tint: number) => (alongX ? rect(lo, c + u0, hi, c + u1, y0, y1, "wall", tint) : rect(c + u0, lo, c + u1, hi, y0, y1, "wall", tint));
  const out = [run(a, b, -0.9, 0.9, 0, 0.5, 1), run(a, b, -0.35, 0.35, 0.5, h, 1)];
  if (c2 !== undefined) out.push(run(a, c2, -0.35, 0.35, h, 5, 0));
  return out;
}

/**
 * Round the assembly building on its apron and the ground beside it (docs/ringfall/world-rebuild.md,
 * 組立棟の周り): lines of blast walls across the north apron and by the door, broken so a fight is
 * made from one to the next, and east of the building the stage gantry: a crane 17 m high
 * straddling a stage on its transporter, one leg an open stair tower to the girder's walk, the
 * place's one perch over the east side and the foundation pit (`asmPit()`).
 */
function asmApron(): Box[] {
  const out: Box[] = [];
  // The north apron, between the building and the washes: three runs staggered, the middle stacked.
  out.push(...blastWalls(true, -34, -22, -96), ...blastWalls(true, 2, 14, -90, 3, 8), ...blastWalls(true, 30, 42, -98), ...blastWalls(false, -106, -96, 62));
  // By the door, north and south of the crawlerway's mouth, out of the crawler's way.
  out.push(...blastWalls(true, -92, -80, 4), ...blastWalls(true, -92, -80, 62, 3, -86), ...blastWalls(false, 80, 92, -78));
  // West of the building, between it and the runway: off the core's corner and down to the pit's ramp.
  out.push(...blastWalls(false, -36, -24, -80), ...blastWalls(true, -106, -94, -44, 3, -100), ...blastWalls(false, 92, 104, -48));
  // East of the building, on the ground the stage transporters came in over.
  out.push(...blastWalls(false, -62, -50, 78, 3, -56), ...blastWalls(false, 4, 16, 84), ...blastWalls(true, 96, 108, 24));
  // The stage gantry, its girder along x at z = 44: the west leg a stair tower to the girder's
  // walk, the east leg plain posts; its hoist hanging over a first stage on its transporter.
  const [gx0, gx1, gz] = [72, 104, 44];
  const top = 5 * STOREY;
  out.push(...lattice(gx0, gz, 5, 5, 5, top + 1, ["e"]));
  for (const dz of [-2.3, 2.3]) out.push(box(gx1, gz + dz, 0.8, 0.8, top - 0.3, "steel", 2));
  out.push(rect(gx1 - 0.6, gz - 2.7, gx1 + 0.6, gz + 2.7, top - 1.2, top - 0.3, "steel", 2));
  out.push(...catwalk(gx0 + 2.5, gz + 0.6, gx1 + 0.6, gz + 0.6, top, 2.4, 2), rect(gx0 + 2.5, gz - 2.4, gx1 + 0.6, gz - 0.6, top - 1.6, top + 0.4, "steel", 3));
  out.push(box(88, gz - 1.5, 3, 2.4, top - 1.6, "steel", 2, top - 4), box(88, gz - 1.5, 0.3, 0.3, top - 4, "steel", 2, 8));
  out.push(box(88, gz, 22, 3.4, 1.3, "prop", PROP.bed), ...lyingTank(78, 98, gz, 2.6, 1.3, 9).slice(0, 3), box(101, gz, 2.4, 2.6, 3, "prop", PROP.cab));
  return out;
}

/**
 * The foundation pit off the assembly building's south-east corner (`組立棟の基礎の掘削` in
 * terrain.ts), round the assembly building's frame on the pit's floor at 0, 7 m under the
 * plateau: dug for a second building and left, after the hollow beside Apex's Launch Site hangar
 * (its sizes read off play shots: a hollow 6 to 10 m deep, walkways 4 to 6 m over its floor on
 * single columns, crates on them). Two walkways cross it north to south 5 m over the floor, 2 m
 * under the rim, short stairs up to the rim at both ends with a landing over the pit's sloped side, and a platform in the middle of each with
 * stairs down to the floor; on the floor, the pile caps with their starter bars, a length of
 * retaining wall poured, bundles of bar and the digger that dug it. The walkways are loose: they
 * stand against the pit's sides without pressing the rim.
 */
function asmPit(): Floors {
  const [rim, deck, zn, zs] = [LEVEL.plateau - LEVEL.asmPit, 5, 88, 128];
  const floor: Box[] = [];
  const walks: Box[] = [];
  for (const [x, down] of [[18, "w"], [38, "e"]] as const) {
    const n = stepsFor(rim - deck) * STEP_DEPTH;
    walks.push(...stairs(x, zn, "s", 3, rim, 1, deck), ...stairs(x, zs, "n", 3, rim, 1, deck));
    // A landing at the rim's level from each stair's head across the pit's sloped side to the plateau.
    for (const [a, b] of [[zn - 3.5, zn], [zs, zs + 3.5]]) walks.push(rect(x - 1.5, a, x + 1.5, b, rim - 0.3, rim, "slab", 1), rect(x - 1.55, a, x - 1.35, b, rim, rim + 0.5, "steel", 2), rect(x + 1.35, a, x + 1.55, b, rim, rim + 0.5, "steel", 2));
    // The deck in two lengths either side of the middle platform, each on single columns.
    for (const [a, b] of [[zn + n, 104], [112, zs - n]]) {
      walks.push(rect(x - 1.5, a, x + 1.5, b, deck - 0.3, deck, "slab", 1), rect(x - 1.55, a, x - 1.35, b, deck, deck + 0.5, "steel", 2), rect(x + 1.35, a, x + 1.55, b, deck, deck + 0.5, "steel", 2));
      walks.push(box(x, (a + b) / 2, 0.8, 0.8, deck - 0.3, "steel", 2));
    }
    // The platform, 10 by 8 m on four columns, its rail open on the side of its stairs down.
    const sx = down === "w" ? -1 : 1;
    walks.push(rect(x - 5, 104, x + 5, 112, deck - 0.3, deck, "slab", 1));
    for (const [px, pz] of [[x - 4.5, 104.5], [x + 4.5, 104.5], [x - 4.5, 111.5], [x + 4.5, 111.5]]) walks.push(box(px, pz, 0.7, 0.7, deck - 0.3, "steel", 2));
    walks.push(rect(x - 5 * sx - 0.1, 104, x - 5 * sx + 0.1, 112, deck, deck + 0.5, "steel", 2));
    walks.push(rect(x - 5, 104, x - 1.5, 104.2, deck, deck + 0.5, "steel", 2), rect(x + 1.5, 104, x + 5, 104.2, deck, deck + 0.5, "steel", 2));
    walks.push(rect(x - 5, 111.8, x - 1.5, 112, deck, deck + 0.5, "steel", 2), rect(x + 1.5, 111.8, x + 5, 112, deck, deck + 0.5, "steel", 2));
    walks.push(...stairs(x + 5 * sx, 108, down, 2.4, deck, 1));
    // Crates left on the platform: cover up there, as on Apex's walkways.
    walks.push(box(x - 2.5 * sx, 106, 2, 2, deck + 2, "crate", 0, deck), box(x - 2.5 * sx, 108.1, 2, 2, deck + 1.2, "crate", 0, deck), box(x + 2.8 * sx, 110.5, 2.4, 1.2, deck + 1.4, "steel", 3, deck));
  }
  // The pile caps in two rows with their starter bars, clear of the stairs and ramps.
  for (const z of [96, 120]) for (const x of [6, 28, 48, 56]) floor.push(box(x, z, 2.6, 2.6, 1.2, "wall", 1), box(x, z, 1.2, 1.2, 2.4, "steel", 2, 1.2));
  // A length of the retaining wall poured between the walkways, its formwork still on its ends.
  floor.push(rect(23, 107.6, 33, 108.4, 0, 3, "wall", 1), box(22.6, 108, 0.6, 2.4, 3.4, "steel", 3), box(33.4, 108, 0.6, 2.4, 3.4, "steel", 3));
  // Bundles of bar lying by the west ramp's foot, and the digger in the east end with its spoil.
  floor.push(box(8, 110, 1.6, 7, 0.9, "steel", 2), box(10.2, 110, 1.6, 7, 0.9, "steel", 2));
  floor.push(box(52, 108, 3.4, 5, 1.1, "steel", 1), box(52, 108.5, 3, 3.4, 3.5, "steel", 3, 1.1), box(52, 104.6, 1, 4, 2.4, "steel", 3, 1.6), box(46, 103, 5, 4, 1.8, "prop", PROP.rubble));
  return [
    [LEVEL.asmPit, floor],
    [LEVEL.asmPit, walks, "loose"],
  ];
}

/**
 * The crawler-transporter, stopped on the crawlerway round (cx, cz) on ground at 0: a deck 36 by
 * 26 m on four tracked trucks, one at each corner, high enough to walk under, its cabs at the
 * front and back corners and a stair up its east end.
 */
function crawler(cx: number, cz: number): Box[] {
  const [L, W, deck] = [36, 26, 6];
  const out: Box[] = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) out.push(box(cx + sx * (L / 2 - 6), cz + sz * (W / 2 - 3.5), 12, 7, 3.2, "steel", 1));
  out.push(box(cx, cz, L, W, deck, "steel", 2, 3.2));
  out.push(box(cx - L / 2 + 2, cz - W / 2 + 2, 4, 4, deck + 3, "steel", 3, deck), box(cx + L / 2 - 2, cz + W / 2 - 2, 4, 4, deck + 3, "steel", 3, deck));
  out.push(box(cx, cz, 18, 14, deck + 1.2, "steel", 1, deck));
  out.push(...stairs(cx + L / 2, cz + 6, "e", 2, deck, 2));
  return out;
}

/** The crawlerway's low banks: lengths of concrete kerb 1.1 m high along both edges, broken every few lengths to cross. */
function crawlerBanks(ax: number, bx: number, z: number, half: number): Box[] {
  const out: Box[] = [];
  const [a, b] = [Math.min(ax, bx), Math.max(ax, bx)];
  for (let x = a + 4; x + 18 <= b - 4; x += 24) for (const s of [-1, 1]) out.push(rect(x, z + s * (half + 0.5) - 1, x + 18, z + s * (half + 0.5) + 1, 0, 1.1, "wall", 1));
  return out;
}

/**
 * The launch pad (発射台), round (0, 0) in its frame: its deck (`LEVEL.launchPad`) raised over
 * the plateau at its west end facing the sea, the flame trench (`炎の溝`) cut north to south
 * under it, a flame deflector's wedge low in its middle. Over the trench stands the mobile
 * launcher (`mlp`: a platform `mlp.top` high on six pedestals, walked under on the deck and onto
 * by stairs up its east side), and on it the rocket, about 90 m high with two boosters. West of
 * it the service tower (`tower`): an open steel tower round a red lift shaft, climbed by stairs
 * inside to its top platform, its swing arms reaching the rocket from the platforms in `arms`
 * (by their place up the tower), a hammerhead crane and a lightning mast on its top. On the
 * plateau round the deck: the water tower that drowns the launch's noise (`water`), a ball on one
 * column, its pipe running to the deck; the liquid oxygen and hydrogen lying in tanks of two sizes
 * behind a bund south-west (`lox`); banks of gas bottles north; camera bunkers further out. All
 * of it on the deck and in the trench stands without pressing them: their edges stay as cut.
 */
const LAUNCHPAD = {
  tower: { x: -32, z: 0, w: 16, d: 16, floors: 31, top: 116 },
  arms: [5, 11, 16, 21, 24],
  rocket: 5,
  mlp: { x: 14, z: 16, top: 7 },
  water: { x: 66, z: 62, R: 9, y0: 40 },
  lox: { z: 70 },
} as const;
/** The height of a service tower platform over the deck, by its place up the tower (as `lattice()` builds them). */
const towerLevel = (k: number) => (k + 1) * STOREY;

/** `lattice()`, with the knee rail on its `side` left open at the middle on each platform of `arms`, where a swing arm leaves it. */
function serviceTower(cx: number, cz: number, w: number, d: number, floors: number, top: number, arms: readonly number[], side: Side): Box[] {
  const rails = lattice(cx, cz, w, d, floors, top);
  const along = side === "n" || side === "s" ? "x" : "z";
  const mid = along === "x" ? cx : cz;
  const out: Box[] = [];
  for (const b of rails) {
    const y = b.y0;
    const k = arms.find((a) => Math.abs(towerLevel(a) - y) < 0.01);
    const onSide = b.kind === "steel" && b.h - b.y0 === 0.5 && (side === "e" ? b.x0 > cx + w / 2 - 0.2 : side === "w" ? b.x1 < cx - w / 2 + 0.2 : side === "n" ? b.z1 < cz - d / 2 + 0.2 : b.z0 > cz + d / 2 - 0.2);
    if (k === undefined || !onSide) {
      out.push(b);
      continue;
    }
    const [lo, hi] = along === "x" ? [b.x0, b.x1] : [b.z0, b.z1];
    const piece = (p: number, q: number) => (along === "x" ? { ...b, x0: p, x1: q } : { ...b, z0: p, z1: q });
    out.push(piece(lo, mid - 1.2), piece(mid + 1.2, hi));
  }
  return out;
}

/** A tank lying along x from x0 to x1 at z, `r` in radius, on saddles: its round body in three crossing boxes, its belly `under` over the ground. */
function lyingTank(x0: number, x1: number, z: number, r: number, under: number, tint: number): Box[] {
  const yc = under + r;
  const [s, q] = [r * 0.83, r * 1.42];
  const out = [rect(x0, z - r, x1, z + r, yc - s / 2, yc + s / 2, "steel", tint), rect(x0, z - s / 2, x1, z + s / 2, under, yc + r, "steel", tint), rect(x0, z - q / 2, x1, z + q / 2, yc - q / 2, yc + q / 2, "steel", tint)];
  for (const x of [x0 + 3, x1 - 3]) out.push(rect(x - 0.6, z - r * 0.8, x + 0.6, z + r * 0.8, 0, under + r * 0.4, "wall", 1));
  return out;
}

/** A bank of gas bottles: `n` long bottles stacked two high in a frame along x from x0, `len` long, 2.6 m to its top. */
function bottleBank(x0: number, z: number, len: number, n: number): Box[] {
  const out: Box[] = [];
  for (let i = 0; i < n; i++) {
    const dz = (i - (n - 1) / 2) * 1.2;
    out.push(rect(x0, z + dz - 0.5, x0 + len, z + dz + 0.5, 0.3, 1.3, "steel", 2), rect(x0, z + dz - 0.5, x0 + len, z + dz + 0.5, 1.4, 2.4, "steel", 3));
  }
  const half = (n * 1.2) / 2 + 0.2;
  for (const x of [x0, x0 + len - 0.4]) out.push(rect(x, z - half, x + 0.4, z + half, 0, 2.6, "steel", 1));
  out.push(rect(x0 + len, z - 0.8, x0 + len + 1.6, z + 0.8, 0, 1.8, "steel", 1));
  return out;
}

/** A camera bunker `w` square: a squat concrete box with a slit toward `face`, a mast `mast` high and its camera on the roof. */
function cameraBunker(cx: number, cz: number, face: Side, w: number, mast: number): Box[] {
  const [dx, dz] = DIR[face];
  const out = [box(cx, cz, w, w, 1.2, "wall", 1), box(cx - dx * 0.4, cz - dz * 0.4, w - Math.abs(dx) * 0.8, w - Math.abs(dz) * 0.8, 2.2, "wall", 1, 1.2)];
  out.push(box(cx - dx * 1.4, cz - dz * 1.4, 0.3, 0.3, 2.2 + mast, "steel", 2, 2.2), box(cx - dx * 1.1, cz - dz * 1.1, 0.8, 0.8, 2.8 + mast, "steel", 1, 2.2 + mast));
  return out;
}

/** A blast berm of earth along z from z0 to z1 at x, `h` high, in three tiers each climbed in a step; broken over each of `gaps` (z ranges) to walk through. */
function blastBerm(x: number, z0: number, z1: number, h: number, gaps: readonly (readonly [number, number])[] = []): Box[] {
  const out: Box[] = [];
  const runs: [number, number][] = [];
  let cur = z0;
  for (const [g0, g1] of gaps) {
    runs.push([cur, g0]);
    cur = g1;
  }
  runs.push([cur, z1]);
  for (const [a, b] of runs) {
    out.push(rect(x - 5, a, x + 5, b, 0, h * 0.4, "rock", 0));
    if (b - a > 6) out.push(rect(x - 3.2, a + 1.5, x + 3.2, b - 1.5, 0, h * 0.72, "rock", 0));
    if (b - a > 10) out.push(rect(x - 1.6, a + 3, x + 1.6, b - 3, 0, h, "rock", 0));
  }
  return out;
}

function launchpad(): Floors {
  const { tower: t, arms, rocket: r, mlp, water: wt, lox } = LAUNCHPAD;
  const deck: Box[] = [];
  // The mobile launcher over the trench: its platform on six pedestals clear of the trench's
  // walls, the hole the flame goes down under the rocket left open, two tail service masts on it,
  // stairs up its east side; on it the rocket: its core to 88 m in white plate, a scorched ring
  // between its stages, a booster either side.
  const [mx, mz, my] = [mlp.x, mlp.z, mlp.top];
  for (const x of [-mx + 1.5, mx - 1.5]) for (const z of [-mz + 2, 0, mz - 2]) deck.push(box(x, z, 2.6, 2.6, my - 1.6, "steel", 1));
  for (const [a, b] of [[-mz, -r - 3], [r + 3, mz]]) deck.push(rect(-mx, a, mx, b, my - 1.6, my, "steel", 1));
  for (const [a, b] of [[-mx, -r - 1], [r + 1, mx]]) deck.push(rect(a, -r - 3, b, r + 3, my - 1.6, my, "steel", 1));
  deck.push(...rocketStack(0, 0, my, [[r, 50, 9], [r + 0.2, 3, 7], [4.2, 23, 9], [4.2, 6, 9], [3, 3, 9], [1.6, 3, 9]]));
  for (const s of [-1, 1]) deck.push(...rocketStack(0, s * (r + 2.2), my, [[2.2, 34, 9], [1.4, 3, 9]]));
  for (const s of [-1, 1]) deck.push(box(-8.5, s * 11, 3, 3, my + 11, "steel", 0, my), box(-8.5, s * 11, 2, 2, my + 12, "steel", 2, my + 11));
  deck.push(...stairs(mx, -9, "e", 3, my, 1));
  // The service tower west of it round its lift shaft, its swing arms out to the rocket's west
  // face, a white room at the end of the top one; the hammerhead crane and the lightning mast.
  deck.push(...serviceTower(t.x, t.z, t.w, t.d, t.floors, t.top, arms, "e"));
  deck.push(box(t.x - 4, t.z, 4.4, 4.4, t.top + 2, "steel", 0));
  for (const k of arms) deck.push(...catwalk(t.x + t.w / 2, 0, -r, 0, towerLevel(k), 2, 2));
  const white = towerLevel(arms[arms.length - 1]);
  deck.push(rect(-r - 4, -2.2, -r, 2.2, white + 2.6, white + 3, "steel", 9), rect(-r - 4, -2.2, -r, -1.9, white + 0.5, white + 2.6, "steel", 9), rect(-r - 4, 1.9, -r, 2.2, white + 0.5, white + 2.6, "steel", 9));
  deck.push(rect(t.x - 12, -1.2, t.x + 26, 1.2, t.top + 2, t.top + 4, "steel", 0), box(t.x - 10, 0, 4, 3, t.top + 2, "wall", 1, t.top - 1), box(t.x + 22, 0, 1.6, 1.6, t.top + 2, "steel", 2, t.top));
  deck.push(box(t.x, t.z, 1.2, 1.2, t.top + 22, "steel", 2, t.top + 4));
  // On the deck: the pad's equipment room, propellant lines along its north edge, the water's
  // main along its south edge, and valve skids by the launcher.
  deck.push(...building(36, -16, 9, 6, 3.2, { doors: ["w"], windows: ["s"], scale: HOME }));
  deck.push(rect(-24, -24, 30, -22.8, 0, 1.2, "steel", 2), rect(-24, -21.8, 30, -21.2, 1.2, 1.5, "steel", 3));
  deck.push(rect(10, 22, 46, 24.4, 0, 2.2, "steel", 2));
  for (let x = 12; x < 46; x += 6) deck.push(rect(x, 21.4, x + 0.6, 25, 0, 2.6, "steel", 1));
  deck.push(box(22, 15, 4, 2.4, 1.8, "steel", 1), box(23, 15, 0.8, 0.8, 2.6, "steel", 3, 1.8), box(44, 6, 2.6, 4, 1.8, "steel", 1), box(-44, 14, 4, 2.6, 1.6, "steel", 3));
  // Down in the trench under the rocket: the flame deflector's scorched wedge, low enough to climb
  // over, so the trench stays a low road through.
  const trench: Box[] = [rect(-4.5, -7, 4.5, 7, 0, 1.2, "steel", 7), rect(-4.5, -3, 4.5, 3, 1.2, 2.4, "steel", 7)];
  // Steps from the plateau up onto the deck's north and south edges, laid on the cliff without pressing it.
  const steps: Box[] = [...stairs(20, -30, "n", 3, LEVEL.launchPad - LEVEL.plateau, 1), ...stairs(-20, 30, "s", 3, LEVEL.launchPad - LEVEL.plateau, 1)];
  // On the plateau round the deck. The water tower south-east: its ball on one column, the pump
  // house at its foot and its main running toward the deck on sleepers.
  const plateau: Box[] = [...sphereTank(wt.x, wt.z, wt.R, wt.y0, 9), box(wt.x, wt.z, 4, 4, wt.y0 + 1, "steel", 2)];
  plateau.push(...building(wt.x + 12, wt.z + 4, 10, 7, WORKS.storey, { doors: ["s"], windows: ["w"], scale: WORKS }));
  for (let x = 24; x < wt.x - 3; x += 14) {
    plateau.push(rect(x, wt.z - 9.2, x + 11, wt.z - 7, 0.5, 2.7, "steel", 2));
    for (const k of [x + 1, x + 9]) plateau.push(rect(k, wt.z - 9.6, k + 0.5, wt.z - 6.6, 0, 0.5, "wall", 1));
  }
  // The liquid hydrogen and oxygen south-west, lying in tanks of two sizes behind a bund broken
  // at both ends and in its middle.
  plateau.push(...lyingTank(-58, -24, lox.z, 4.5, 1, 9), ...lyingTank(-52, -30, lox.z + 13, 3.4, 1, 4));
  for (const [a, b] of [[-62, -46], [-40, -20]]) plateau.push(rect(a, lox.z - 9, b, lox.z - 8.2, 0, 1.6, "wall", 1));
  plateau.push(rect(-20.8, lox.z - 9, -20, lox.z + 6, 0, 1.6, "wall", 1));
  // Gas bottle banks north of the deck, and the camera bunkers out round the pad, facing it.
  plateau.push(...bottleBank(-44, -52, 14, 4), ...bottleBank(28, -56, 9, 3), ...bottleBank(-12, -70, 11, 2));
  // Where the trench comes up at both ends, the plume's way out between blast berms of earth on
  // scorched ground, each pair its own: the north one long and high, broken once on the east.
  plateau.push(rect(-8, -118, 8, -80, 0, 0.06, "steel", 7), rect(-8, 80, 8, 112, 0, 0.06, "steel", 7));
  plateau.push(...blastBerm(-15, -120, -82, 6), ...blastBerm(15, -116, -84, 5, [[-102, -96]]));
  plateau.push(...blastBerm(-14, 84, 106, 4.5), ...blastBerm(14, 82, 114, 5.5, [[96, 101]]));
  plateau.push(...cameraBunker(-70, -78, "e", 4.4, 3), ...cameraBunker(46, -96, "w", 3.6, 6), ...cameraBunker(-76, 104, "n", 5.2, 1.5), ...cameraBunker(30, 104, "n", 4, 9));
  return [
    [LEVEL.launchPad, deck, "loose"],
    [LEVEL.flameTrench, trench, "loose"],
    [LEVEL.plateau, steps, "loose"],
    [LEVEL.plateau, plateau],
  ];
}

/**
 * A spherical tank `R` in radius whose underside is `y0` over the ground at (cx, cz): slices of
 * crossing boxes (each an octagon in steps, as `tank()`'s) rounding out to the equator and in
 * again, on four legs that reach up into it. Under it is head room to walk through.
 */
function sphereTank(cx: number, cz: number, R: number, y0: number, tint: number): Box[] {
  const out: Box[] = [];
  const n = 12;
  for (let i = 0; i < n; i++) {
    const [ya, yb] = [y0 + (2 * R * i) / n, y0 + (2 * R * (i + 1)) / n];
    const r = Math.sqrt(R * R - ((ya + yb) / 2 - y0 - R) ** 2);
    const [s, q] = [r * 0.83, r * 1.42];
    out.push(box(cx, cz, 2 * r, s, yb, "steel", tint, ya), box(cx, cz, s, 2 * r, yb, "steel", tint, ya), box(cx, cz, q, q, yb, "steel", tint, ya));
  }
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) out.push(box(cx + sx * 0.6 * R, cz + sz * 0.6 * R, 0.6, 0.6, y0 + R * 0.9, "steel", 1));
  return out;
}

/**
 * A pipe rack `y` high along x (`alongX`) or z from `a` to `b` on the line `c`: a deck 4 m wide on
 * pairs of posts every 10 m, two pipes along one edge of it (the low side, `pipeSide` -1 or 1 across
 * the line) and a walkway beside them railed knee-high on its other edge. Over each of `gaps` (ranges
 * along the line, where another rack crosses) the pipes dip under the deck and the rail is left
 * open, so the crossing is walked through; posts stand clear of the gaps.
 */
function walkedRack(alongX: boolean, a: number, b: number, c: number, y: number, pipeSide: 1 | -1, gaps: readonly (readonly [number, number])[]): Box[] {
  const out: Box[] = [];
  const span = (lo: number, hi: number, u0: number, u1: number, y0: number, h: number, kind: BoxKind, tint: number) =>
    alongX ? rect(lo, c + Math.min(u0, u1), hi, c + Math.max(u0, u1), y0, h, kind, tint) : rect(c + Math.min(u0, u1), lo, c + Math.max(u0, u1), hi, y0, h, kind, tint);
  const pieces = (lo: number, hi: number): [number, number][] => {
    const ps: [number, number][] = [];
    let cur = lo;
    for (const [g0, g1] of [...gaps].sort((p, q) => p[0] - q[0])) {
      if (g0 > cur + 0.01) ps.push([cur, g0]);
      cur = Math.max(cur, g1);
    }
    if (hi > cur + 0.01) ps.push([cur, hi]);
    return ps;
  };
  out.push(span(a, b, -2, 2, y - 0.3, y, "slab", 1));
  for (const [lo, hi] of pieces(a, b)) {
    out.push(span(lo, hi, pipeSide * 2, pipeSide * 1.3, y, y + 0.7, "steel", 3), span(lo, hi, pipeSide * 1.3, pipeSide * 0.6, y, y + 0.55, "steel", 2));
    out.push(span(lo, hi, -pipeSide * 2, -pipeSide * 1.85, y, y + 0.5, "steel", 2));
  }
  for (let u = a + 2; u <= b - 1; u += 10) {
    if (gaps.some(([g0, g1]) => u > g0 - 2 && u < g1 + 2)) continue;
    for (const s of [-1.6, 1.6]) out.push(alongX ? box(u, c + s, 0.5, 0.5, y - 0.3, "steel", 1) : box(c + s, u, 0.5, 0.5, y - 0.3, "steel", 1));
  }
  return out;
}

/**
 * The launch site's fuel depot (燃料基地), round (0, 0) in its frame on ground at 0, south of the
 * crawlerway: three spherical tanks in a row along its south side behind a bund (`spheres`: each
 * its x and radius, the hydrogen's the largest), two upright tanks of their own sizes in its
 * north-west, and pipe racks `rack` high running across it east to west and north to south,
 * crossing between the tanks; stairs climb onto both at their ends, so the racks' walkways are a
 * second floor over the yard, and from the east one's end a catwalk runs on to the deck of the
 * loading gantry over the tanker bays in its east. A pump house (the vault) and an office stand in
 * its north, the flare stack (`flare`) over its north-west corner, the boil-off burned at its top,
 * and a siding of tank wagons (`siding`) along its south behind the spheres.
 */
const FUEL = {
  rack: 6,
  alongZ: -8,
  acrossX: 32,
  spheres: [[-40, 12], [-12, 9], [16, 7.5]],
  sphereZ: 28,
  under: 2.6,
  flare: { x: -68, z: -44, top: 70 },
  siding: { z: 52, x0: -76, x1: 104 },
} as const;

/** A tank wagon on the siding at x0..x0+len, its tank `r` in radius over a frame on bogies. */
function tankWagon(x0: number, z: number, len: number, r: number, tint: number): Box[] {
  return [rect(x0 + 1, z - 1.3, x0 + 3, z + 1.3, 0.15, 1, "steel", 1), rect(x0 + len - 3, z - 1.3, x0 + len - 1, z + 1.3, 0.15, 1, "steel", 1), rect(x0, z - 1.4, x0 + len, z + 1.4, 1, 1.4, "steel", 1), ...lyingTank(x0 + 0.5, x0 + len - 0.5, z, r, 1.4, tint).slice(0, 3)];
}

/**
 * A cryogenic transfer line on its low supports from (ax, az) to (bx, bz) along one axis: two
 * insulated pipes 1.8 m to their top in lengths of 9 m with a step between, and an expansion loop
 * rising over it every `loop` metres, a frame to walk under.
 */
function cryoLine(ax: number, az: number, bx: number, bz: number, loop: number): Box[] {
  const alongX = az === bz;
  const [a, b] = alongX ? [Math.min(ax, bx), Math.max(ax, bx)] : [Math.min(az, bz), Math.max(az, bz)];
  const c = alongX ? az : ax;
  const span = (lo: number, hi: number, u0: number, u1: number, y0: number, y1: number, kind: BoxKind, tint: number) =>
    alongX ? rect(lo, c + u0, hi, c + u1, y0, y1, kind, tint) : rect(c + u0, lo, c + u1, hi, y0, y1, kind, tint);
  const out: Box[] = [];
  let next = a + loop;
  for (let u = a; u < b; u += 12) {
    const end = Math.min(u + 9, b);
    out.push(span(u, end, -1.1, -0.1, 0.5, 1.5, "steel", 4), span(u, end, 0.1, 1.1, 0.7, 1.8, "steel", 4));
    for (let k = u + 1; k < end; k += 4) out.push(span(k, k + 0.5, -1.4, 1.4, 0, 0.5, "wall", 1));
    if (end + 3 >= next && end < b) {
      out.push(span(end, end + 0.6, -1.1, 1.1, 0, 4.6, "steel", 4), span(end + 2.4, end + 3, -1.1, 1.1, 0, 4.6, "steel", 4), span(end, end + 3, -1.1, 1.1, 3.6, 4.6, "steel", 4));
      next += loop;
    }
  }
  return out;
}

function fuelDepot(): Box[] {
  const { rack: Y, alongZ: rz, acrossX: rx, spheres, sphereZ: sz, under, flare: fl, siding: sd } = FUEL;
  const out: Box[] = [];
  for (const [x, R] of spheres) out.push(...sphereTank(x, sz, R, under, 9));
  // The bund in front of the spheres, chest high, broken twice to walk in among them.
  for (const [a, b] of [[-54, -30], [-22, 6], [14, 30]]) out.push(rect(a, 14, b, 14.8, 0, 1.5, "wall", 1));
  out.push(...tank(-48, -30, 8, 18, "s", 2), ...tank(-27, -31, 5.5, 11, "e", 1));
  // The upright tanks' bund: a wall 2 m high round both, broken at the middle of its north and
  // south sides, as a tank farm's impounding wall (the yard's cover between the racks and the
  // vaporizers, where it was bare).
  for (const [a, b] of [[-62, -44], [-36, -16]]) out.push(rect(a, -44, b, -43.3, 0, 2, "wall", 1), rect(a, -18.7, b, -18, 0, 2, "wall", 1));
  out.push(rect(-62, -44, -61.3, -18, 0, 2, "wall", 1), rect(-16.7, -44, -16, -18, 0, 2, "wall", 1));
  // The racks, crossing at (rx, rz), each with stairs up at its free end.
  out.push(...walkedRack(true, -60, 50, rz, Y, -1, [[rx - 2, rx + 2]]), ...stairs(-60, rz + 0.7, "w", 2.6, Y, 1));
  out.push(...walkedRack(false, -40, 20, rx, Y, -1, [[rz - 2, rz + 2]]), ...stairs(rx + 0.7, -40, "n", 2.6, Y, 1));
  // The loading gantry over the tanker bays: its deck at the racks' height on six columns, the
  // loading arms hanging from it, reached on a catwalk from the east rack's end.
  out.push(...catwalk(49, rz + 2, 49, 14, Y, 2, 2));
  out.push(rect(42, 14, 62, 34, Y - 0.3, Y, "slab", 1), rect(42, 14, 62, 14.15, Y, Y + 0.5, "steel", 2), rect(42, 33.85, 62, 34, Y, Y + 0.5, "steel", 2), rect(61.85, 14, 62, 34, Y, Y + 0.5, "steel", 2));
  for (const x of [42.4, 61.6]) for (const z of [14.4, 24, 33.6]) out.push(box(x, z, 0.8, 0.8, Y - 0.3, "steel", 0));
  for (const [x, z] of [[49, 20], [49, 28], [56, 20], [56, 28]]) out.push(box(x, z, 0.5, 0.5, Y - 0.3, "steel", 3, 3.8));
  out.push(box(52, 24, 2.6, 9, 3.4, "steel", 9), box(52, 29.75, 2.6, 2.5, 3, "steel", 3));
  // The pump house and the office in the north.
  out.push(...building(8, -32, 16, 10, WORKS.storey, { doors: ["e", "s"], windows: ["n"], scale: WORKS }));
  out.push(...building(50, -30, 12, 9, WORKS.storey, { doors: ["w"], windows: ["s", "e"], scale: WORKS }));
  // The flare stack: its knock-out drum lying at its foot, the stack guyed by platforms every
  // 12 m, the burner at its top scorched.
  out.push(box(fl.x, fl.z, 2.6, 2.6, fl.top - 2, "steel", 2), box(fl.x, fl.z, 3.4, 3.4, fl.top, "steel", 7, fl.top - 2));
  for (let y = 14; y < fl.top - 4; y += 12) out.push(box(fl.x, fl.z, 5, 5, y + 0.3, "steel", 0, y));
  out.push(...lyingTank(fl.x + 4, fl.x + 18, fl.z + 6, 2, 0.8, 2));
  // The siding behind the spheres: its rails, a wagon of each size left on it and a gap between,
  // and the low loading platform along its north side.
  for (const dz of [-0.8, 0.8]) out.push(rect(sd.x0, sd.z + dz - 0.06, sd.x1, sd.z + dz + 0.06, 0, 0.15, "steel", 2));
  out.push(...tankWagon(-66, sd.z, 16, 1.6, 9), ...tankWagon(-48, sd.z, 16, 1.6, 9), ...tankWagon(-12, sd.z, 12, 1.4, 2), ...tankWagon(18, sd.z, 16, 1.6, 7));
  out.push(rect(-60, sd.z - 4.2, -10, sd.z - 2, 0, 1.1, "slab", 1));
  out.push(rect(68, sd.z - 1.4, 82, sd.z + 1.4, 1, 4.2, "steel", 1), rect(69, sd.z - 1.3, 71, sd.z + 1.3, 0.15, 1, "steel", 1), rect(79, sd.z - 1.3, 81, sd.z + 1.3, 0.15, 1, "steel", 1));
  // North toward the crawlerway: the vaporizers, a grove of finned columns 8 m high that warm the
  // gas, and the pumps' substation, its transformers behind a blast wall.
  for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) out.push(box(-44 + i * 3.4, -58 + j * 3.6, 1.4, 1.4, 8.2, "steel", 4), box(-44 + i * 3.4, -58 + j * 3.6, 2, 0.3, 7, "steel", 4, 1));
  for (let j = 0; j < 3; j++) out.push(rect(-45, -58.3 + j * 3.6, -26.6, -57.7 + j * 3.6, 8.2, 8.8, "steel", 2));
  for (const x of [-45, -27.2]) out.push(rect(x, -58.3, x + 0.6, -50.2, 8.2, 8.8, "steel", 2));
  for (const [x, w] of [[30, 4], [37, 3.2], [43.4, 3.6]]) out.push(box(x, -62, w, 2.6, 2.9, "steel", 1), box(x, -60.3, w - 0.6, 0.6, 3.4, "steel", 2, 0.4));
  out.push(rect(26, -57.6, 47, -56.8, 0, 2.6, "wall", 1), box(52, -63, 0.4, 0.4, 9, "steel", 2), box(26, -66, 0.4, 0.4, 9, "steel", 2), ...strand([26, 8.6, -66], [52, 8.6, -63], 0.1, 2));
  // South-west past the fire station, the drum store: a roof on posts over pallets of drums.
  out.push(rect(-96, 74, -70, 90, 4.2, 4.5, "slab", 1));
  for (const [x, z] of [[-95.6, 74.4], [-83, 74.4], [-70.4, 74.4], [-95.6, 89.6], [-83, 89.6], [-70.4, 89.6]]) out.push(box(x, z, 0.5, 0.5, 4.2, "steel", 0));
  for (const [x, z, h] of [[-91, 79, 1.9], [-87.6, 79, 1], [-78, 79, 1.9], [-91, 85, 1], [-80, 85, 1.9], [-76.6, 85, 1.9]]) out.push(box(x, z, 3, 3.6, h, "steel", h > 1 ? 0 : 3));
  // The transfer line to the pad, west out of the yard and north to the crawlerway.
  out.push(...cryoLine(-64, -14, -118, -14, 30), ...cryoLine(-122, -10, -122, -84, 30));
  // East by the gate, the tanker park: bays between concrete dividers, two tankers waiting and a
  // trailer left without its cab.
  for (const z of [11, 19.5, 28, 36.5]) out.push(rect(78, z - 0.35, 96, z + 0.35, 0, 1.6, "wall", 1));
  out.push(...tanker(86, 15.2), ...tanker(88, 23.7), box(85, 32.2, 6, 2.2, 3, "steel", 2, 1.3), box(85, 32.2, 6.5, 2.5, 1.3, "prop", PROP.bed));
  // South-east past the siding, the laydown of pipe spools for the transfer lines: lengths of
  // pipe lying on sleepers in rows, two high at their middle, with ways between the rows.
  for (const [x0, z, r, u] of [[28, 66, 1, 0.3], [48, 66, 1, 0.3], [36, 76, 1.2, 0.3], [58, 76, 1.2, 0.3], [30, 88, 0.9, 0.3]] as const) out.push(...lyingTank(x0, x0 + 12, z, r, u, 4).slice(0, 3), rect(x0 + 1, z - r, x0 + 11, z + r, 0, u, "wall", 1));
  out.push(...lyingTank(50, 60, 66, 0.9, 2.3, 4).slice(0, 3));
  // South past the siding, the fire station: its engine house and the hose tower over it.
  out.push(...building(-18, 84, 18, 10, WORKS.storey, { doors: ["n", "e"], windows: ["s"], scale: WORKS }), box(-30, 84, 4, 4, 16, "steel", 0), box(-30, 84, 5, 5, 16.6, "slab", 1, 16));
  // Cover about the yard: totes of additive, a foam trailer and a row of barriers by the east gate.
  out.push(box(-6, -18, 1.2, 1.2, 1.15, "steel", 4), box(-4.8, -18, 1.2, 1.2, 2.3, "steel", 4), box(-6, -16.8, 1.2, 1.2, 1.15, "steel", 4));
  out.push(box(20, -2, 4.2, 2.2, 2.4, "steel", 0), box(17.4, -2, 1.2, 0.4, 1.4, "steel", 1));
  out.push(box(66, -2, 0.65, 9, 1.1, "prop", PROP.barrier), box(-58, 22, 2.4, 6, 2.4, "steel", 2));
  return out;
}

/**
 * A radome: a white ball `R` in radius on a short drum, from `y0` at (cx, cz), in slices of
 * crossing boxes over the drum.
 */
function radome(cx: number, cz: number, R: number, y0: number): Box[] {
  const out: Box[] = [];
  const drum = 1.6;
  const ring = (r: number, ya: number, yb: number) => [box(cx, cz, 2 * r, r * 0.83, yb, "steel", 9, ya), box(cx, cz, r * 0.83, 2 * r, yb, "steel", 9, ya), box(cx, cz, r * 1.42, r * 1.42, yb, "steel", 9, ya)];
  out.push(...ring(R, y0, y0 + drum));
  const n = 10;
  for (let i = 0; i < n; i++) out.push(...ring(Math.sqrt(R * R - (((i + 0.5) * R) / n) ** 2), y0 + drum + (i * R) / n, y0 + drum + ((i + 1) * R) / n));
  return out;
}

/**
 * The tracking radar (追跡レーダー) on its ridge in the plateau's north, round (0, 0) in its frame on
 * the ridge top (`LEVEL.radarRidge`), each of its three white radomes (`domes`, each its x) raised
 * as its own: the west one low on a concrete plinth by a small equipment room, the middle one high
 * on the roof of a four-storey tower climbed inside (the place's landmark), the east one on the
 * flat roof of a one-storey room. Behind them the operations room, a generator, waveguide runs
 * between the rooms and a mast; the one road comes up the ridge's south side at its east end
 * (`レーダーの坂`), and rock steps climb its west end from the plateau (`LAID`). Below the ridge on
 * the plateau: the phased-array building against its south cliff (`array`), its face stepped down
 * to the plateau so it is climbed as a second way up and its top level with the ridge, and the
 * cooling plant's rows of fans and its switch house under the north cliff (`cooling`). What stands
 * on the plateau is laid without pressing the ground, so the ridge's cliffs stay as cut.
 */
const RADAR = { domes: [-46, 0, 45], z: -2, room: 18, dome: 6.5, floors: 4, array: { x0: -44, x1: -8, steps: 6 }, cooling: -34 } as const;
function radar(): Floors {
  const { domes, z, room, dome, floors, array, cooling } = RADAR;
  const [west, mid, east] = domes;
  const top: Box[] = [];
  // The west dome on its plinth, its small room east of it.
  top.push(box(west, z, 15, 15, 1.2, "wall", 1), ...radome(west, z, dome, 1.2), ...building(west + 14, z + 4, 8, 7, WORKS.storey, { doors: ["s"], windows: ["e"], scale: WORKS }));
  // The middle dome on its tower's roof.
  const windows: Side[][] = [["e", "w"]];
  for (let k = 1; k < floors; k++) windows.push(["n", "s", "e", "w"]);
  top.push(...tower(mid, z, room, room, floors, { doors: [["s"]], windows, scale: WORKS }), ...radome(mid, z, dome, floors * WORKS.storey));
  // The east dome on its room's roof, climbed by outside stairs.
  top.push(...building(east, z, room, room, WORKS.storey, { doors: ["s"], windows: ["e", "w"], scale: WORKS, roof: "w" }), ...radome(east, z, dome, WORKS.storey));
  top.push(...building(-22, 14, 14, 8, WORKS.storey, { doors: ["e"], windows: ["s"], scale: WORKS }));
  // The generator, the mast and its cabinet at the ridge's west end, and the waveguide runs on
  // their low trestles from the operations room to each dome's room.
  top.push(box(22, 14, 4, 2.6, 2.4, "steel", 1), box(-70, -10, 0.5, 0.5, 16, "steel", 2), box(-70, -7.5, 1.6, 1.2, 1.8, "steel", 1));
  top.push(rect(-36, 9.4, -29, 10.4, 0.4, 1.3, "steel", 2), rect(-15, 9.4, -9, 10.4, 0.4, 1.3, "steel", 2), rect(9, 9.4, 30, 10.4, 0.4, 1.3, "steel", 2));
  for (const x of [-34, -31, -13, -10, 12, 18, 24, 29]) top.push(rect(x, 9.2, x + 0.4, 10.6, 0, 0.4, "wall", 1));
  // Cover on the ridge top: sandbags by the road's top, crated dome panels and racks of the
  // trackers' electronics put out of the rooms.
  top.push(box(52, 12, 5, 0.9, 1.1, "prop", PROP.sandbags), box(-62, 8, 3, 1.6, 1.6, "steel", 9), box(-62, 10.2, 3, 1.6, 0.8, "steel", 9), box(26, -16, 1.2, 3.2, 2, "steel", 3), box(28, -16, 0.6, 3.2, 1.4, "steel", 1));
  // Under the south cliff, the phased array: a stepped mass of concrete whose risers are its
  // panels, its top step level with the ridge.
  const below: Box[] = [];
  const H = LEVEL.radarRidge - LEVEL.plateau;
  const depth = 3.4;
  for (let i = 0; i < array.steps; i++) {
    const y1 = (H * (array.steps - i)) / array.steps;
    const zf = 21 + depth * (i + 1);
    below.push(rect(array.x0, 21, array.x1, zf, 0, y1, "wall", 1), rect(array.x0 + 1, zf, array.x1 - 1, zf + 0.15, y1 - H / array.steps + 0.3, y1 - 0.2, "steel", 3));
  }
  // Under the north cliff, the cooling plant: two rows of fans of their own lengths, their pipe
  // down the cliff, and the switch house.
  for (let x = -22; x < 14; x += 6) below.push(box(x + 3, cooling, 6, 3.4, 3.2, "steel", 2), box(x + 3, cooling, 2.6, 2.6, 3.8, "steel", 1, 3.2));
  for (let x = -6; x < 24; x += 6) below.push(box(x + 3, cooling - 12, 6, 3.4, 3.2, "steel", 2), box(x + 3, cooling - 12, 2.6, 2.6, 3.8, "steel", 1, 3.2));
  below.push(rect(-26, cooling - 1, -24, -21, 0, 1.6, "steel", 4), ...building(36, cooling - 4, 10, 7, WORKS.storey, { doors: ["w"], windows: ["n"], scale: WORKS }));
  // Out north, the boresight mast the trackers were aimed by: an open tower to its target cabin,
  // a hut at its foot behind a berm.
  below.push(...lattice(-30, -96, 4, 4, 6, 24), box(-30, -96, 3, 3, 26.5, "steel", 9, 24), ...building(-18, -92, 8, 6, HOME.storey, { doors: ["s"], windows: ["e"], scale: HOME }), ...blastBerm(-6, -104, -82, 3));
  // South-west, a spare radome waiting on its cradle, the mobile crane sent to lift it stopped
  // beside it, its boom raised over the dome.
  below.push(rect(-66, 70, -54, 80, 0, 0.9, "wall", 1), ...radome(-60, 75, 5.5, 0.9));
  below.push(rect(-47, 66, -43, 84, 0, 2.4, "steel", 0), box(-45, 86, 3, 2.4, 3.6, "steel", 0), box(-45, 74, 3.4, 4, 4.2, "steel", 1, 2.4), ...strand([-45, 4.8, 74], [-58, 21, 75], 0.5, 0), ...strand([-58, 20.5, 75], [-60, 12, 75], 0.06, 2));
  // South-east, the station's own power: the generator hall, its day tank lying beside it.
  below.push(...building(34, 62, 16, 10, WORKS.storey, { doors: ["w", "n"], windows: ["s"], scale: WORKS }), ...lyingTank(18, 30, 74, 2.2, 0.8, 4));
  // North-east, the optical tracker's shelter: a squat drum of a room, its dark slit dome on top.
  below.push(...building(72, -72, 11, 11, WORKS.storey, { doors: ["s"], windows: ["e", "w"], scale: WORKS }), box(72, -72, 7, 7, WORKS.storey + 2.6, "steel", 2, WORKS.storey), box(72, -72, 4.6, 4.6, WORKS.storey + 4, "steel", 2, WORKS.storey + 2.6));
  // South of the ridge, the spoil heaped when its road was cut, broken where a track runs through.
  below.push(...blastBerm(-2, 62, 98, 5, [[79, 84]]));
  // By the road's foot, the guard post: a hut, a sandbag ring and the barrier across the way in.
  below.push(...building(42, 100, 5, 5, HOME.storey, { doors: ["e"], windows: ["s", "n"], scale: HOME }), box(46, 108, 0.9, 5, 1.1, "prop", PROP.sandbags), box(42, 110.5, 5, 0.9, 1.1, "prop", PROP.sandbags));
  return [
    [LEVEL.radarRidge, top],
    [LEVEL.plateau, below, "loose"],
  ];
}

/**
 * The spine (背骨), the rock ridge across the launch site's plateau between the control centre and
 * the assembly building (`背骨の尾根` in terrain.ts; docs/ringfall/world-rebuild.md, stage 2), in
 * the launch site's frame: the x of the survey mast at the crest's west end, of the footbridge over
 * the gorge, of the observation post against the north face, and the run of the rock ledge that
 * juts from the north face over the plateau.
 */
const SPINE = { mast: 55, bridge: 96, post: 150, ledge: [108, 128] as const };
/** The crest's middle line at x (its line in terrain.ts), and its half width. */
const spineZ = (x: number) => -14 + ((x - 30) * 8) / 170;
const SPINE_HALF = 11;

/**
 * The spine's works, every group loose (the crest is narrow, and pressing the ground near its
 * edges would round its cliffs off). On the crest: the survey mast, an open tower climbed inside to
 * a platform over the crest, the plateau's landmark from either POI, its hut, rocks to fight from
 * and the footbridge over the gorge at the crest's level. Against the north face, which is too high
 * to climb: the observation post, two storeys whose roof runs out onto the crest, so the one way up
 * from the north is through it; and the ledge jutting out over the plateau, walked on from the crest
 * and stood under from below. Up the terrace's step to the crest, iron stairs by the post; at the
 * gorge's mouths and the north face's foot, cable drums.
 */
function spine(): Floors {
  const crest: Box[] = [];
  const mz = spineZ(SPINE.mast);
  crest.push(...lattice(SPINE.mast, mz, 5, 5, 4, 34), ...building(SPINE.mast + 12, spineZ(SPINE.mast + 12), 8, 6, WORKS.storey, { doors: ["e", "w"], windows: ["n", "s"], scale: WORKS }));
  const bx = SPINE.bridge;
  const bz = spineZ(bx);
  crest.push(rect(bx - 13, bz - 1.6, bx + 13, bz + 1.6, -0.5, 0, "steel", 2), rect(bx - 13, bz - 1.6, bx + 13, bz - 1.45, 0, 1, "steel", 2), rect(bx - 13, bz + 1.45, bx + 13, bz + 1.6, 0, 1, "steel", 2));
  for (const [x, dz, w, d, h] of [[48, 4, 4, 2, 1.3], [80, -5, 3, 2.2, 1.4], [122, 4, 4, 2.4, 1.6], [168, -4, 3, 3, 1.3], [186, 5, 2.6, 2, 1.2]]) crest.push(box(x, spineZ(x) + dz, w, d, h, "rock", 0));
  crest.push(box(SPINE.post + 6, spineZ(SPINE.post) - 4, 4, 0.9, 1.1, "prop", PROP.sandbags));
  const step: Box[] = [];
  const pz = spineZ(SPINE.post);
  step.push(...stairs(SPINE.post - 8, pz + SPINE_HALF - 1.6, "s", 2.4, LEVEL.spine - LEVEL.spineStep, 2));
  const below: Box[] = [];
  const H = LEVEL.spine - LEVEL.plateau;
  const face = pz - SPINE_HALF;
  below.push(
    ...tower(SPINE.post, face - 6.2, 16, 10, 2, { doors: [["e", "w"], []], windows: [["e", "w"], ["n", "e", "w"]], open: ["s"], scale: WORKS }),
    rect(SPINE.post - 8, face - 1.2, SPINE.post + 8, face + 2.5, H - 0.3, H, "slab"),
  );
  const [l0, l1] = SPINE.ledge;
  const ledgeFace = Math.min(spineZ(l0), spineZ(l1)) - SPINE_HALF;
  below.push(rect(l0, ledgeFace - 6, l1, ledgeFace + 2.5, H - 4.4, H + 0.15, "rock", 0));
  // Rocks fallen into the gorge, the cover on its floor.
  for (const [x, z, w, d, h] of [[96.6, -26, 3, 2, 1.5], [95.3, 18, 2.6, 2.4, 1.3]]) below.push(box(x, z, w, d, h, "rock", 0));
  for (const [x, z] of [[89, -34], [91.6, -32], [102, 22], [104.4, 24.4], [136, -30], [178, -27], [180.4, -25.4]]) below.push(...cableDrum(x, z));
  return [
    [LEVEL.spine, crest, "loose"],
    [LEVEL.spineStep, step, "loose"],
    [LEVEL.plateau, below, "loose"],
  ];
}

/**
 * The rocks on the harbor's old islets and knolls (the 小島 and 岩丘 of `LANDFORMS`), after those
 * on Storm Point's Fish Farms islets, 4 to 7 m high: each a wide low slab with a narrower piece on
 * it to one side, written in its area's frame as [area, x, z, width, depth, height]. Laid once the
 * ground is built (`LAID`), each on the ground under it.
 */
const ISLET_ROCKS: readonly [AreaId, number, number, number, number, number][] = [
  ["bay", -158, -484, 5.5, 4.5, 6],
  ["bay", -147, -474, 3.5, 3, 3.5],
  ["bay", -190, -414, 5, 4, 5.5],
  ["bay", 75, -415, 4.5, 4, 5],
  ["bay", -98, -390, 5, 4.5, 6],
  ["bay", -90, -381, 3.5, 3, 3],
  ["town", 28, -235, 6, 5, 7],
  ["town", 44, -228, 4, 4, 4.5],
  ["town", 285, -232, 5, 4, 6],
];

/**
 * The outcrops on the dried strait's banks (the 岩丘 of `LANDFORMS` and beside the walks off its two
 * bridges), after the rocks on the ground beside Apex's Fragment East, 8 to 12 m across and 4.5 to
 * 6.5 m high, written in the city's frame as `ISLET_ROCKS` are. Those beside a walk stand on ground
 * at the walk's own level, not on a mound's slope: `cover.ts` makes spots only on flat ground.
 */
const STRAIT_ROCKS: readonly [AreaId, number, number, number, number, number][] = [
  // Beside the walk from the road bridge's east end toward the car park, either side of it in turn.
  ["city", -234, 304, 9, 7, 5.5],
  ["city", -234, 278, 8, 6, 4.5],
  ["city", -220, 242, 11, 8, 6.5],
  ["city", -202, 218, 8, 7, 5],
  ["city", -177, 231, 9, 7, 5],
  ["city", -167, 189, 10, 8, 6],
  ["city", -202, 150, 8, 6, 4.5],
  ["city", -175, 48, 10, 8, 6],
  // Off the rail bridge's east end, either side of the line.
  ["city", -190, -322, 8, 6, 5],
  ["city", -158, -297, 9, 6, 5.5],
  ["city", -137, -324, 8, 6, 4.5],
  // Along the west bank's lip, north from the rail bridge's west end.
  ["city", -305, -118, 8, 6, 4.5],
  ["city", -303, -150, 8, 7, 5],
  ["city", -314, -182, 10, 8, 6],
  ["city", -300, -218, 8, 6, 4.5],
  ["city", -314, -250, 9, 7, 5.5],
  ["city", -304, -285, 8, 6, 5],
];

function isletRocks(): Box[] {
  const out: Box[] = [];
  for (const [k, [a, fx, fz, w, d, tall]] of [...ISLET_ROCKS, ...STRAIT_ROCKS].entries()) {
    const [x, z] = inArea(a, fx, fz);
    const g = Math.min(terrainHeight(x - w / 2, z - d / 2), terrainHeight(x + w / 2, z + d / 2), terrainHeight(x, z));
    const sx = (k % 2 ? 0.15 : -0.15) * w,
      sz = (k % 3 ? -0.12 : 0.12) * d;
    out.push(rect(x - w / 2, z - d / 2, x + w / 2, z + d / 2, g - 1, g + Math.max(tall * 0.55, Math.min(1.6, tall - 0.4)), "rock", k % 2));
    out.push(rect(x + sx - w * 0.32, z + sz - d * 0.32, x + sx + w * 0.32, z + sz + d * 0.32, g + tall * 0.5, g + tall, "rock", (k + 1) % 2));
  }
  return out;
}

/**
 * Fallen rock at the foot of the launch site's sheer rock (docs/ringfall/world-rebuild.md, 縮尺): Kings
 * Canyon's canyon walls and spires stand on a skirt of broken blocks 4 to 8 m high, cover that is the
 * place's own. Round each pillar's foot, and along the plateau side of the east rim's cliffs, every
 * 16 m with gaps, each a block set off the face by a few metres so a way runs between it and the
 * cliff. Laid once the ground is built (`LAID`): each stands on the ground under it.
 */
/** The most the sand leaning on the control centre's ring (`against` in LANDFORMS) stands over the plateau at a table's foot. */
const SAND_FOOT = 5.5;

function rockFall(): Box[] {
  const out: Box[] = [];
  const h = (i: number, j: number) => {
    let v = Math.imul(i * 73856093 + 19349663, 1) ^ Math.imul(j * 83492791 + 7, 1);
    v = Math.imul(v ^ (v >>> 13), 1274126177);
    return ((v ^ (v >>> 16)) >>> 0) / 4294967296;
  };
  const block = (x: number, z: number, w: number, d: number, tall: number, k: number, hi = 1.5) => {
    const g = Math.min(terrainHeight(x - w / 2, z - d / 2), terrainHeight(x + w / 2, z + d / 2), terrainHeight(x, z));
    if (g > LEVEL.plateau + hi || g < LEVEL.plateau - 1.5) return;
    // A block broken in two, as the references' are: a wide low slab, and on it a narrower piece
    // set to one side, so the pile steps up rather than standing as one cube.
    const sx = (h(Math.round(x), 31) - 0.5) * w * 0.4,
      sz = (h(Math.round(z), 37) - 0.5) * d * 0.4;
    // The slab stands at least chest high (1.6 m) so a crouching robot hides behind it even on a low block.
    out.push(rect(x - w / 2, z - d / 2, x + w / 2, z + d / 2, g - 1, g + Math.max(tall * 0.55, Math.min(1.6, tall - 0.4)), "rock", k % 2));
    out.push(rect(x + sx - w * 0.32, z + sz - d * 0.32, x + sx + w * 0.32, z + sz + d * 0.32, g + tall * 0.5, g + tall, "rock", (k + 1) % 2));
  };
  const [ox, oz] = AREA.launch;
  // Round the pillars: (x, z) of the foot's middle and its half width, in the launch site's frame.
  for (const [n, [px, pz, half]] of ([[-193, -259, 11], [-171, -229.5, 10], [-210, -225.5, 8.5]] as const).entries())
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2 + h(n, k) * 0.9;
      const w = 4 + h(n, k + 9) * 3.5,
        r = half + 2.5 + w / 2;
      block(ox + px + Math.cos(a) * r, oz + pz + Math.sin(a) * r, w, 3.5 + h(n, k + 17) * 3, 4 + h(n, k + 23) * 3.5, k);
    }
  // Along the east rim: find the face (ground standing 15 m over the plateau) from the plateau side.
  for (let z = -400, k = 0; z <= 440; z += 16, k++) {
    if (h(k, 101) < 0.35) continue;
    let x = 150;
    while (x < 252 && terrainHeight(ox + x, oz + z) < LEVEL.plateau + 15) x += 1;
    if (x >= 252 || terrainHeight(ox + x - 6, oz + z) > LEVEL.plateau + 1) continue;
    const w = 4 + h(k, 7) * 3,
      along = 5 + h(k, 11) * 4;
    block(ox + x - 3.5 - w / 2 - h(k, 13) * 3, oz + z, w, along, 4 + h(k, 19) * 4, k);
  }
  // At the foot of the control centre's ring: smaller blocks, 2.2 to 2.9 m high (loose cover, not
  // pieces of their own), a crouching robot hidden behind the lower half, along each table's
  // face toward the yard every 7 m with a few gaps (cover in the yard's sand where its wall stood),
  // and along its face outward every 12 m with more (cover for the way up to it).
  const [cx, cz] = POI_AT.control;
  let k = 200;
  for (const { line } of CONTROL_RING)
    for (let s = 0; s + 1 < line.length; s++) {
      const [ax, az] = line[s],
        [bx, bz] = line[s + 1];
      const len = Math.hypot(bx - ax, bz - az);
      for (const [side, step, gaps] of [[1, 7, 0.1], [-1, 12, 0.35]] as const)
        for (let t = side > 0 ? 4 : 8; t < len; t += step, k++) {
          if (h(k, 211) < gaps) continue;
          const px = ax + ((bx - ax) * t) / len,
            pz = az + ((bz - az) * t) / len;
          // March from the table's middle line toward the yard's middle (or away) until the ground is the
          // plateau's, or past the foot of the face to the toe of the sand leaning on it (`against`
          // in LANDFORMS), where the block lies on ground flat enough to hide behind (cover.ts).
          const d = Math.hypot(px, pz - 2),
            ux = (-side * px) / d,
            uz = (-side * (pz - 2)) / d;
          const g = (m: number) => terrainHeight(cx + px + ux * m, cz + pz + uz * m);
          let m = 0;
          while (m < 20 && g(m) > LEVEL.plateau + 0.5 && (g(m) > LEVEL.plateau + SAND_FOOT || steepAt(cx + px + ux * m, cz + pz + uz * m))) m += 0.5;
          if (m >= 20) continue;
          if (g(m) > LEVEL.plateau + 0.5) while (m < 30 && g(m) - g(m + 0.5) > 0.1) m += 0.5;
          const w = 2.4 + h(k, 7) * 2,
            tall = 2.2 + h(k, 19) * 0.7,
            off = m + 2 + w / 2 + h(k, 13) * 2;
          block(cx + px + ux * off, cz + pz + uz * off, w, 2.2 + h(k, 23) * 1.6, tall, k, SAND_FOOT);
        }
    }
  return out;
}

/**
 * The POIs by id, the boss's (`BossId`) written as one and every other as a node. Their order is
 * the order of `POIS` and `NODES`, which a raid's per-POI state is indexed by (saves name POIs by
 * id): a new POI goes at the end, so the others keep their places and a raid's draws for them hold.
 */
const POI_DEFS: { [K in PoiId]: K extends BossId ? BossDef : NodeDef } = {
  supply: {
    region: "reservoir",
    depotOut: 18,
    front: { tier: 0, unlocks: { shop: 1, depart: true } },
    name: "補給所",
    x: 0,
    z: -5,
    trigger: 95,
    entry: { x: 0, z: 114, yaw: 0 },
    squads: [
      // Four squads of two, each a fight of its own: the west and the east of the assembly hall, the
      // east dune and the beach round the tanker. A fight with one leaves another a flank to come
      // round, across a yard 30 m wide.
      { name: "組立棟", members: [{ kind: "grunt", plate: VAULT.guardPlate, x: -76, z: -30, face: W }, { kind: "grunt", x: -50, z: -9, face: S }] },
      { name: "組立棟東", members: [{ kind: "grunt", x: 10, z: -44, face: W }, { kind: "drone", x: 20, z: -36 }] },
      { name: "砂丘", members: [{ kind: "grunt", x: 74, z: 18, face: W }, { kind: "charger", x: 26, z: 44, face: W }] },
      { name: "タンカー", members: [{ kind: "grunt", x: 24, z: 84, face: E }, { kind: "drone", x: 52, z: 66 }] },
    ],
    bins: [
      { x: 24, z: 8, y: WORKS.storey * 3 },
      { x: -46, z: 25 },
      { x: -56, z: -23 },
      { x: 40, z: -28 },
      { x: 43.5, z: 78, y: TANKER.deck },
      { x: WATCH.x - 3, z: WATCH.z, y: watchFloor(WATCH.x - 3, WATCH.z, 3) },
      { x: 30, z: -56.5, y: WORKS.storey },
      // The cab of the crane whose walkway the stair tower climbs to.
      { x: BRIDGES.cab, z: -26.5, y: ASSEMBLY.crane },
      { x: -84, z: -56.5, y: WORKS.storey, vault: true },
    ],
    loot: { weapon: [["hornet", 1], ["maul", 0], ["lance", 0], ["pike", 1]], armor: [1], heals: 1 },
    stock: [
      { bin: 4, at: [6, 104], weapon: ["hornet", 0] },
      { bin: 4, at: [-6, 104], heal: "syringe" },
      { bin: 0, at: [26, 7], armor: 1 },
      { bin: 7, at: [-36, -23], heal: "battery" },
    ],
  },
  quarry: {
    region: "reservoir",
    depotOut: 18,
    front: { tier: 1, unlocks: { shop: 2, squad: 1 }, landing: "pad" },
    name: "採掘場",
    x: -15,
    z: 18,
    trigger: 140,
    entry: { x: 55, z: -100, yaw: Math.PI },
    squads: [
      // Three squads on the top terrace (by the haul road's foot, at the head of the ramp down, and
      // round the excavator) and one on the floor: the deeper the player goes, the more of the
      // terraces look down on them.
      { name: "上段", members: [{ kind: "grunt", plate: VAULT.guardPlate, x: -12, z: -46, face: S }, { kind: "grunt", x: 88, z: -28, face: SW }] },
      { name: "坂上", members: [{ kind: "grunt", x: 30, z: -50, face: S }, { kind: "drone", x: 40, z: -40 }] },
      { name: "採掘穴", members: [{ kind: "charger", x: -8, z: 28, face: E }, { kind: "grunt", x: -32, z: 8, face: E }] },
      { name: "掘削機", members: [{ kind: "grunt", x: 85, z: 40, face: W }, { kind: "drone", x: 110, z: 40 }] },
    ],
    bins: [
      { x: 104, z: -14 },
      { x: 60, z: 52 },
      { x: 52, z: 6 },
      { x: -28, z: 32 },
      { x: 4, z: 6 },
      // The excavator's cab, out on its boom over the middle terrace.
      { x: (BWE_CAB.x0 + BWE_CAB.x1) / 2, z: 16, y: LEVEL.quarryTop + BWE_CAB.y - LEVEL.quarryMid },
      { x: -31, z: -55, y: WORKS.storey * 2, vault: true },
    ],
    loot: { weapon: [["pike", 1], ["maul", 1], ["lance", 1], ["hornet", 1], ["talon", 1]], armor: [1], heals: 2 },
    stock: [{ bin: 3, at: [-20, 12], heal: "medkit" }],
    carePackage: { x: -15, z: 22, weapon: ["lance", 1] },
  },
  relay: {
    region: "reservoir",
    depotOut: 25,
    front: { tier: 1, unlocks: { shop: 2, scout: true }, landing: "pad" },
    name: "中継塔",
    x: 0,
    z: 0,
    trigger: 100,
    entry: { x: -20, z: 20, yaw: 2.36 },
    squads: [
      { name: "アンテナ", members: [{ kind: "grunt", x: 36, z: -28, face: W }, { kind: "heavy", x: 18, z: 2, face: SW }] },
      { name: "大皿", members: [{ kind: "grunt", x: 50, z: -25, face: W }, { kind: "drone", x: 45, z: 22 }] },
      // Two drones over the mesa's south-east rim, beyond the dish from the way in.
      { name: "南東の縁", members: [{ kind: "drone", x: 60, z: 40 }, { kind: "drone", x: 66, z: 34 }] },
      { name: "機器棟", members: [{ kind: "grunt", plate: VAULT.guardPlate, x: -22, z: -5, face: W }, { kind: "grunt", x: -8, z: -36, face: W }, { kind: "charger", x: 4, z: 14, face: SW }] },
    ],
    bins: [
      { x: 8, z: 18 },
      { x: -42, z: -30 },
      { x: 62, z: 8 },
      // The gallery at the big dish's lowest rim, on its stair tower's top.
      { x: DISH_STAIRS.x - 1.5, z: DISH_STAIRS.z + 2, y: DISH_STAIRS.floors * STOREY },
      { x: -29, z: -20, y: WORKS.storey, vault: true },
    ],
    loot: { weapon: [["pike", 1], ["hornet", 1], ["maul", 1], ["lance", 1], ["talon", 1]], armor: [1], heals: 2 },
    stock: [
      { bin: 1, at: [-20, -18], weapon: ["lance", 1] },
      { bin: 1, at: [-22, -18], armor: 2 },
    ],
  },
  pad: {
    region: "reservoir",
    depotOut: 66,
    name: "発着場",
    x: 0,
    z: 20,
    trigger: 110,
    entry: { x: -105, z: 20, yaw: Math.PI / 2 },
    squads: [{ name: "タイタン", members: [{ kind: "titan", x: 0, z: 16, face: S }, { kind: "drone", x: -10, z: 24 }, { kind: "drone", x: 10, z: 24 }] }],
    bins: [
      { x: -50, z: 18 },
      { x: 50, z: 18 },
      { x: -72, z: -6 },
      { x: 0, z: -24 },
      { x: 80, z: 4, y: WORKS.storey, vault: true },
    ],
    loot: { weapon: [], armor: [1], heals: 2 },
    stock: [],
    boss: true,
  },
  // --- the harbor: three POIs whose squads come in pairs and with heavies more often
  wreck: {
    region: "harbor",
    depotOut: 22,
    front: { tier: 3, unlocks: { shore: true }, landing: "shore" },
    name: "難破船",
    x: 0,
    z: 0,
    trigger: 46,
    entry: { x: 4, z: 26, yaw: 0 },
    squads: [
      // Up high, robots stand on the deck: seen from the ground below, and seeing it.
      { name: "甲板", members: [{ kind: "grunt", plate: VAULT.guardPlate, x: 46, z: -8, y: SHIP_DECK, face: S }, { kind: "heavy", x: 26, z: -3, y: SHIP_DECK, face: S }] },
      {
        name: "浜",
        members: [{ kind: "grunt", x: -12, z: 15, face: S }, { kind: "grunt", x: -9.5, z: 16, face: S }, { kind: "drone", x: -96, z: 14 }],
        patrol: [{ x: -96, z: 14 }, { x: 82, z: 14 }],
      },
      { name: "北の浜", members: [{ kind: "grunt", x: -20, z: -26, face: N }, { kind: "drone", x: 12, z: -25 }] },
      { name: "舳先", members: [{ kind: "charger", x: 30, z: -31, face: W }, { kind: "drone", x: 40, z: -29 }] },
    ],
    bins: [
      { x: -26, z: -4 },
      { x: 32, z: -12 },
      { x: -4, z: -4, y: WORKS.storey },
      { x: -22, z: -8, y: SHIP_DECK },
      { x: 54, z: -10, y: SHIP_DECK + STOREY * 3, vault: true },
    ],
    loot: { weapon: [["talon", 1], ["lance", 1], ["maul", 1], ["pike", 1]], armor: [1], heals: 2 },
    stock: [
      { bin: 2, at: [2, -4], heal: "medkit" },
      { bin: 2, at: [10, -8], weapon: ["lance", 1] },
    ],
  },
  yard: {
    region: "harbor",
    depotOut: 18,
    front: { tier: 2, unlocks: { shop: 3, depart: true } },
    name: "コンテナヤード",
    x: 0,
    z: 0,
    trigger: 70,
    entry: { x: 0, z: 46, yaw: 0 },
    squads: [
      { name: "クレーン", members: [{ kind: "grunt", plate: VAULT.guardPlate, x: 46.75, z: 16, y: CRANE, face: W }, { kind: "heavy", x: 0, z: -8, face: E }] },
      { name: "通路", members: [{ kind: "grunt", x: -50, z: -29.5, face: E }, { kind: "grunt", x: -46, z: 21.7, face: E }] },
      { name: "北の列", members: [{ kind: "grunt", x: 12, z: -38, face: S }, { kind: "drone", x: -40, z: -45 }] },
      {
        name: "東の列",
        members: [{ kind: "grunt", x: 60, z: -12, face: W }, { kind: "drone", x: 58, z: -12 }],
        patrol: [{ x: 60, z: -12 }, { x: 60, z: 0 }, { x: 24, z: 0 }, { x: 24, z: -12 }],
      },
    ],
    bins: [
      { x: -29.7, z: -29.5 },
      { x: 38.4, z: 21.7 },
      { x: -73, z: 1 },
      { x: -73, z: -1, y: WORKS.storey },
      { x: 47.8, z: 22, y: CRANE, vault: true },
    ],
    loot: { weapon: [["hornet", 1], ["maul", 1], ["pike", 1], ["lance", 1]], armor: [1], heals: 2 },
    stock: [
      { bin: 1, at: [14, -12], heal: "battery" },
      { bin: 3, at: [-67, -1], armor: 2 },
    ],
  },
  smelter: {
    region: "harbor",
    depotOut: 25,
    front: { tier: 2, unlocks: { shop: 3, squad: 1 } },
    name: "製錬所",
    x: 8,
    z: 0,
    trigger: 58,
    entry: { x: 8, z: 40, yaw: 0 },
    squads: [
      { name: "制御棟", members: [{ kind: "grunt", plate: VAULT.guardPlate, x: 35, z: 4, y: WORKS.storey * 3, face: S }, { kind: "grunt", x: 24, z: -1, face: S }] },
      { name: "炉", members: [{ kind: "heavy", x: -14, z: 10, face: S }, { kind: "charger", x: -6, z: 20, face: E }] },
      // Behind the works, away from the way in: the last of the POI, or the first for a player who goes round.
      { name: "裏手", members: [{ kind: "grunt", x: 0, z: -42, face: S }, { kind: "drone", x: -30, z: -30 }] },
      { name: "北東", members: [{ kind: "grunt", x: 40, z: -28, face: S }, { kind: "drone", x: 44, z: -36 }] },
    ],
    bins: [
      { x: -29, z: 10 },
      { x: 18.5, z: 14 },
      { x: -14, z: -3.5, y: 34 },
      { x: -34, z: 17 },
      { x: 35, z: -7, y: WORKS.storey * 2, vault: true },
    ],
    loot: { weapon: [["pike", 1], ["lance", 1], ["maul", 1], ["talon", 1], ["hornet", 1]], armor: [1], heals: 2 },
    stock: [{ bin: 1, at: [37, -9], weapon: ["talon", 1] }],
  },

  // --- the nodes built on the open ground between the areas: a garrison of two squads each
  station: {
    region: "reservoir",
    depotOut: 20,
    front: { tier: 1, unlocks: { heal: "cell" } },
    name: "観測所",
    x: 0,
    z: 0,
    trigger: 55,
    entry: { x: 8, z: -42, yaw: S },
    squads: [
      { name: "観測塔", members: [{ kind: "grunt", x: -12, z: -12, face: E }, { kind: "grunt", plate: VAULT.guardPlate, x: 4, z: -12, face: E }] },
      { name: "器材庫", members: [{ kind: "grunt", x: 8, z: 12, face: E }, { kind: "drone", x: -12, z: 24 }] },
    ],
    bins: [
      { x: -20, z: 18 },
      { x: 16, z: 18 },
      { x: 26, z: -6 },
      { x: -18, z: -15.5, y: 4 * STOREY },
      { x: -24, z: 16 },
      { x: 9, z: -22, y: 2 * STOREY },
      { x: 0, z: -21 },
      { x: 8, z: -19, y: STOREY, vault: true },
    ],
    loot: { weapon: [["pike", 1], ["talon", 1], ["hornet", 1]], armor: [1], heals: 2 },
    stock: [{ bin: 5, at: [9, -17], heal: "battery" }],
  },
  waterworks: {
    region: "reservoir",
    depotOut: 20,
    front: { tier: 1, unlocks: { heal: "syringe" } },
    name: "浄水場",
    x: 0,
    z: 0,
    trigger: 55,
    entry: { x: 8, z: -42, yaw: S },
    squads: [
      { name: "ポンプ棟", members: [{ kind: "grunt", x: 8, z: -6, face: S }, { kind: "grunt", x: 22, z: -4, face: S }] },
      { name: "水槽", members: [{ kind: "grunt", plate: VAULT.guardPlate, x: -8, z: -2, face: S }, { kind: "drone", x: -10, z: 22 }] },
    ],
    bins: [
      { x: 20, z: -18 },
      { x: -2, z: 24 },
      { x: 16, z: 11.5 },
      { x: 18, z: -21, y: 3.2 },
      { x: 6, z: -12 },
      { x: -31, z: -2 },
      { x: 30, z: 2 },
      { x: -4, z: 23, y: STOREY, vault: true },
    ],
    loot: { weapon: [["pike", 1], ["maul", 1], ["lance", 1]], armor: [1], heals: 2 },
    stock: [{ bin: 4, at: [6, -12], heal: "syringe" }],
  },
  lodge: {
    region: "harbor",
    depotOut: 20,
    front: { tier: 2, unlocks: { depart: true } },
    name: "峠の宿舎",
    x: 0,
    z: 0,
    trigger: 55,
    entry: { x: 0, z: -42, yaw: S },
    squads: [
      { name: "食堂", members: [{ kind: "grunt", x: 16, z: -2, face: N }, { kind: "heavy", x: 4, z: 10, face: N }] },
      { name: "宿舎棟", members: [{ kind: "grunt", plate: VAULT.guardPlate, x: -24, z: -6, face: N }, { kind: "drone", x: -8, z: 22 }] },
    ],
    bins: [
      { x: 24, z: -16 },
      { x: -30, z: -16 },
      { x: 20, z: 18 },
      { x: -17, z: 16, y: 2 * STOREY },
      { x: -26, z: -16, y: STOREY },
      { x: 12, z: -10 },
      { x: -4, z: 26 },
      { x: -16, z: 20, vault: true },
    ],
    loot: { weapon: [["pike", 1], ["hornet", 1], ["maul", 1], ["talon", 1]], armor: [1], heals: 2 },
    stock: [{ bin: 0, at: [22, -10], heal: "medkit" }],
  },
  cannery: {
    region: "harbor",
    depotOut: 12,
    front: { tier: 2, unlocks: { heal: "battery" } },
    name: "缶詰工場",
    x: 0,
    z: 0,
    trigger: 58,
    entry: { x: 0, z: 40, yaw: N },
    squads: [
      { name: "包装棟", members: [{ kind: "grunt", x: -4, z: -14, face: S }, { kind: "heavy", x: 10, z: -4, face: S }] },
      { name: "岸壁", members: [{ kind: "grunt", plate: VAULT.guardPlate, x: -20, z: 6, face: S }, { kind: "drone", x: 22, z: 8 }] },
    ],
    bins: [
      { x: 12, z: -20 },
      { x: -12, z: -20 },
      { x: 18, z: 18 },
      { x: 4, z: -22.5, y: 3.8 },
      { x: -15, z: -10 },
      { x: -26, z: 20 },
      { x: 6, z: 24 },
      { x: -21, z: 16, y: STOREY, vault: true },
    ],
    loot: { weapon: [["talon", 1], ["lance", 1], ["pike", 1]], armor: [1], heals: 2 },
    stock: [{ bin: 4, at: [-14, -12], heal: "battery" }],
  },
  coldstore: {
    region: "harbor",
    depotOut: 20,
    front: { tier: 2, unlocks: { heal: "medkit" } },
    name: "冷凍倉庫",
    x: 0,
    z: 0,
    trigger: 55,
    entry: { x: 0, z: 46, yaw: N },
    squads: [
      { name: "冷凍庫", members: [{ kind: "grunt", x: 6, z: -8, face: S }, { kind: "heavy", x: -6, z: 0, face: S }] },
      { name: "荷捌き場", members: [{ kind: "grunt", plate: VAULT.guardPlate, x: 18, z: 6, face: S }, { kind: "drone", x: -16, z: 8 }] },
    ],
    bins: [
      { x: -8, z: -18 },
      { x: -20, z: 18 },
      { x: 10, z: -20 },
      { x: -12, z: -10, y: 4.5 },
      { x: 10, z: -8 },
      { x: 19.5, z: 20 },
      { x: -28, z: 10 },
      { x: 25, z: 16, y: STOREY, vault: true },
    ],
    loot: { weapon: [["pike", 1], ["lance", 1], ["maul", 1], ["hornet", 1]], armor: [1], heals: 2 },
    stock: [{ bin: 3, at: [-16, -4], heal: "medkit" }],
  },

  // --- the machine city across the dried strait
  terminal: {
    region: "city",
    depotOut: 20,
    front: { tier: 2, unlocks: { depart: true } },
    name: "中央駅",
    x: 0,
    z: 0,
    trigger: 60,
    entry: { x: -72, z: 8, yaw: E },
    squads: [
      { name: "ホーム", members: [{ kind: "grunt", x: 10, z: -19, y: TERMINAL.platform, face: W }, { kind: "drone", x: -20, z: -13 }] },
      { name: "コンコース", members: [{ kind: "grunt", x: -30, z: 0, face: S }, { kind: "grunt", plate: VAULT.guardPlate, x: 6, z: 9, face: S }] },
      { name: "駅前広場", members: [{ kind: "grunt", x: 18, z: 34, face: S }, { kind: "charger", x: -30, z: 40, face: E }] },
    ],
    bins: [
      { x: -40, z: 0 },
      { x: 40, z: -1 },
      { x: 0, z: 8 },
      { x: -24, z: 32 },
      { x: 30, z: 38 },
      { x: 22, z: 20 },
      { x: -20, z: -19, y: TERMINAL.platform },
      { x: -10, z: 0.5, y: TERMINAL.mezz },
      { x: -8, z: 22, y: WORKS.storey, vault: true },
    ],
    loot: { weapon: [["pike", 1], ["lance", 1], ["talon", 1], ["hornet", 1]], armor: [1], heals: 2 },
    stock: [{ bin: 2, at: [4, 0], heal: "medkit" }],
  },
  // The car park on the west street, the city's nearest node to the bridges: two squads of two.
  carpark: {
    region: "city",
    depotOut: 18,
    front: { tier: 1, unlocks: { depart: true } },
    name: "立体駐車場",
    x: 0,
    z: 0,
    trigger: 50,
    entry: { x: 0, z: -38, yaw: S },
    squads: [
      { name: "一階", members: [{ kind: "grunt", x: -6, z: -4, face: N }, { kind: "grunt", x: 2, z: 20, face: S }] },
      { name: "二階", members: [{ kind: "grunt", plate: VAULT.guardPlate, x: -8, z: -21, y: carDeck(1), face: N }, { kind: "drone", x: 8, z: 4 }] },
    ],
    bins: [
      { x: -4, z: -10 },
      { x: 4, z: 8 },
      { x: -12, z: 14 },
      { x: -11, z: 27 },
      { x: 4, z: -16, y: carDeck(2) },
      { x: -2, z: 4, y: carDeck(3) },
      { x: 8, z: 10, y: carDeck(4) },
      { x: -4, z: -18, y: carDeck(4), vault: true },
    ],
    loot: { weapon: [["pike", 1], ["hornet", 1], ["talon", 1]], armor: [1], heals: 2 },
    stock: [{ bin: 0, at: [6, -8], heal: "battery" }],
  },
  // The robot works at the city's north end: the city's deepest node, heavies in every squad.
  robotworks: {
    region: "city",
    depotOut: 12,
    front: { tier: 3, unlocks: { squad: 1, turret: 1 } },
    name: "ロボット工場",
    x: 5,
    z: 18,
    trigger: 75,
    entry: { x: 25, z: 50, yaw: N },
    squads: [
      { name: "組立ライン", members: [{ kind: "heavy", x: -28, z: -12, face: S }, { kind: "grunt", x: 4, z: -11, face: W }] },
      { name: "充電区画", members: [{ kind: "grunt", x: -40, z: -33, face: E }, { kind: "charger", x: -10, z: -33, face: W }, { kind: "drone", x: 20, z: -34 }] },
      { name: "管制塔", members: [{ kind: "grunt", plate: VAULT.guardPlate, x: -40, z: 30, face: S }, { kind: "heavy", x: -2, z: 30, face: S }] },
      { name: "搬出口", members: [{ kind: "grunt", x: 44, z: 6, face: S }, { kind: "heavy", x: 30, z: 30, face: W }, { kind: "drone", x: 50, z: 18 }] },
    ],
    bins: [
      { x: -50, z: -12 },
      { x: 12, z: -24 },
      { x: -10, z: 0 },
      { x: 46, z: -26 },
      { x: 58, z: -8 },
      { x: -50, z: -34 },
      { x: 42, z: 30 },
      { x: -30, z: -24.5, y: ROBOTWORKS.mezz },
      { x: -51, z: 20, y: WORKS.storey * 5 },
      { x: -51, z: 20, y: WORKS.storey * 3, vault: true },
    ],
    loot: { weapon: [["lance", 2], ["maul", 2], ["talon", 1], ["pike", 1], ["hornet", 1]], armor: [1, 2], heals: 2 },
    stock: [
      { bin: 8, at: [-46, 18], weapon: ["lance", 2] },
      { bin: 4, at: [52, -10], heal: "medkit" },
    ],
  },
  // The high-rise district south-east of the station: the plaza, the shops' roof and the towers' feet,
  // the vault up on the bridge storey.
  highrise: {
    region: "city",
    depotOut: 18,
    front: { tier: 2, unlocks: { mod: true } },
    name: "高層街区",
    x: 0,
    z: 0,
    trigger: 70,
    entry: { x: -64, z: 0, yaw: E },
    squads: [
      { name: "広場", members: [{ kind: "grunt", x: -40, z: -16, face: E }, { kind: "grunt", x: -10, z: -60, face: S }] },
      { name: "商業棟の屋上", members: [{ kind: "grunt", x: -47, z: -50, y: 2 * OFFICE.storey, face: E }, { kind: "drone", x: -30, z: -60 }] },
      { name: "高層棟", members: [{ kind: "grunt", plate: VAULT.guardPlate, x: 30, z: 58, face: S }, { kind: "grunt", x: 8, z: 40, face: W }] },
      { name: "工事中の塔", members: [{ kind: "grunt", x: 30, z: -60, face: N }, { kind: "charger", x: 46, z: -20, face: E }] },
    ],
    bins: [
      { x: -47, z: -30 },
      { x: -40, z: -62 },
      { x: -34, z: 44 },
      { x: 24, z: 46 },
      { x: 24, z: -34 },
      { x: 16, z: -64 },
      { x: -47, z: -20, y: OFFICE.storey },
      { x: -34, z: 36, y: HIGHRISE.bridge * OFFICE.storey },
      { x: 22, z: 36, y: (HIGHRISE.a.floors - 1) * OFFICE.storey },
      { x: 20, z: -34, y: HIGHRISE.c.floors * OFFICE.storey },
      { x: 24, z: 44, y: HIGHRISE.bridge * OFFICE.storey, vault: true },
    ],
    loot: { weapon: [["pike", 1], ["lance", 1], ["talon", 1], ["hornet", 1]], armor: [1], heals: 2 },
    stock: [
      { bin: 3, at: [26, 34], heal: "battery" },
      { bin: 8, at: [24, 40], weapon: ["lance", 2] },
    ],
  },
  // The power plant on the open ground east of the city: the cooling towers, the boiler house's
  // stairs and roof, the turbine hall and the switchyard.
  powerplant: {
    region: "city",
    depotOut: 16,
    front: { tier: 2, unlocks: { turret: 1 } },
    name: "発電所",
    x: 0,
    z: 0,
    trigger: 65,
    entry: { x: -52, z: 0, yaw: E },
    squads: [
      { name: "冷却塔", members: [{ kind: "grunt", x: 12, z: -30, face: W }, { kind: "grunt", x: -22, z: -58, face: N }] },
      { name: "ボイラー棟", members: [{ kind: "grunt", plate: VAULT.guardPlate, x: -18, z: 10, face: W }, { kind: "drone", x: 8, z: 26 }] },
      { name: "タービン建屋", members: [{ kind: "grunt", x: -20, z: 32, face: N }, { kind: "charger", x: -8, z: 70, face: W }] },
      { name: "変電設備", members: [{ kind: "grunt", x: -6, z: 100, face: N }, { kind: "drone", x: 20, z: 90 }] },
    ],
    bins: [
      { x: 12, z: -80 },
      { x: -30, z: -20 },
      { x: -20, z: 60 },
      { x: 8, z: 60 },
      { x: -28, z: 100 },
      { x: 28, z: 96 },
      { x: -24, z: 40, y: POWERPLANT.mezz },
      { x: 2, z: 2, y: POWERPLANT.boilerTop, vault: true },
    ],
    loot: { weapon: [["pike", 1], ["lance", 1], ["maul", 1], ["hornet", 1]], armor: [1], heals: 2 },
    stock: [{ bin: 6, at: [-8, 40], heal: "medkit" }],
  },

  // --- the launch site across the dry canyon
  // The control centre at the plateau's east edge by the two crossings: the sunk yard and the
  // block's floors, its roof, and the plateau round it.
  control: {
    region: "launch",
    depotOut: 18,
    front: { tier: 1, unlocks: { depart: true } },
    name: "管制センター",
    x: 0,
    z: 0,
    trigger: 60,
    entry: { x: 60, z: 0, yaw: W },
    squads: [
      { name: "管制室", members: [{ kind: "grunt", plate: VAULT.guardPlate, x: -4, z: -2, face: W }, { kind: "grunt", x: 6, z: 2, y: WORKS.storey, face: W }] },
      { name: "屋上", members: [{ kind: "grunt", x: 6, z: 2, y: CONTROL.roof, face: E }, { kind: "drone", x: 0, z: -22 }] },
      { name: "掘り込み", members: [{ kind: "grunt", x: 20, z: -8, face: E }, { kind: "charger", x: -40, z: 18, face: E }] },
      { name: "前庭", members: [{ kind: "grunt", x: -46, z: -12, face: W }, { kind: "drone", x: -36, z: -34 }] },
    ],
    bins: [
      { x: -8, z: 0 },
      { x: 4, z: 3 },
      { x: 21, z: -2 },
      { x: -30, z: 14 },
      { x: 30, z: -24 },
      { x: -6, z: 2, y: WORKS.storey },
      { x: 0, z: 3, y: CONTROL.roof },
      { x: -10, z: 3, y: 2 * WORKS.storey, vault: true },
    ],
    loot: { weapon: [["pike", 1], ["hornet", 1], ["talon", 1], ["lance", 1]], armor: [1], heals: 2 },
    stock: [{ bin: 1, at: [2, -2], heal: "battery" }],
  },
  // The assembly building in the plateau's middle: its four bays' floors and work platforms, the
  // rocket's launcher platform, and the apron before its open door; the vault up on a platform.
  assembly: {
    region: "launch",
    depotOut: 40,
    front: { tier: 2, unlocks: { squad: 1 } },
    name: "組立棟",
    x: 0,
    z: 0,
    // On the apron off the building's north-west corner, out from under its roof: the control
    // centre's cable comes in clear of its west face, the pad's goes out over the crawlerway.
    coreFrom: { x: -72, z: -60 },
    trigger: 90,
    entry: { x: -80, z: 30, yaw: E },
    squads: [
      { name: "大扉", members: [{ kind: "grunt", x: -48, z: 26, face: W }, { kind: "grunt", x: -47, z: 44, face: W }] },
      { name: "組みかけのロケット", members: [{ kind: "grunt", x: -30, z: 28, y: VAB.mlp, face: W }, { kind: "charger", x: -20, z: 56, face: W }] },
      { name: "作業足場", members: [{ kind: "grunt", x: -24, z: 69.5, y: VAB.tier, face: N }, { kind: "drone", x: -12, z: 46 }] },
      { name: "東の区画", members: [{ kind: "grunt", plate: VAULT.guardPlate, x: 30, z: -69.5, y: 3 * VAB.tier, face: S }, { kind: "drone", x: 30, z: -46 }] },
    ],
    bins: [
      { x: -46, z: 24 },
      { x: -30, z: -48 },
      { x: 30, z: -50 },
      { x: 30, z: 50 },
      { x: -62, z: 56 },
      { x: -40, z: 5, y: 2 * VAB.tier },
      { x: 30, z: 69.5, y: VAB.tier },
      { x: 40, z: -69.5, y: 3 * VAB.tier, vault: true },
    ],
    loot: { weapon: [["pike", 1], ["lance", 1], ["talon", 1], ["hornet", 1]], armor: [1], heals: 2 },
    stock: [
      { bin: 0, at: [-22, 22], heal: "medkit" },
      { bin: 4, at: [-44, 69.5], weapon: ["lance", 2] },
    ],
  },
  // The launch pad at the plateau's west end: the deck round the rocket, the service tower's
  // platforms, the vault on its top one.
  launchpad: {
    region: "launch",
    depotOut: 18,
    front: { tier: 3, unlocks: { ult: 1 } },
    name: "発射台",
    x: 0,
    z: 0,
    trigger: 80,
    entry: { x: 75, z: 0, yaw: W },
    squads: [
      { name: "発射台の東", members: [{ kind: "heavy", x: 30, z: 12, face: E }, { kind: "grunt", x: 34, z: -10, face: E }] },
      { name: "整備塔", members: [{ kind: "grunt", x: LAUNCHPAD.tower.x + 3, z: 3, y: towerLevel(LAUNCHPAD.arms[0]), face: E }, { kind: "drone", x: -18, z: -20 }] },
      { name: "発射台の西", members: [{ kind: "grunt", x: -46, z: 12, face: W }, { kind: "charger", x: -46, z: -12, face: N }] },
      { name: "塔の上", members: [{ kind: "grunt", plate: VAULT.guardPlate, x: LAUNCHPAD.tower.x + 3, z: -3, y: towerLevel(LAUNCHPAD.tower.floors - 1), face: E }, { kind: "grunt", x: LAUNCHPAD.tower.x + 3, z: 3, y: towerLevel(LAUNCHPAD.arms[3]), face: E }] },
    ],
    bins: [
      { x: 26, z: -6 },
      { x: 22, z: 10 },
      { x: -46, z: 4 },
      { x: 40, z: 0 },
      { x: LAUNCHPAD.tower.x + 3, z: -3, y: towerLevel(LAUNCHPAD.arms[0]) },
      { x: LAUNCHPAD.tower.x + 3, z: 3, y: towerLevel(LAUNCHPAD.arms[2]) },
      { x: LAUNCHPAD.tower.x + 3, z: -3, y: towerLevel(LAUNCHPAD.tower.floors - 1), vault: true },
    ],
    loot: { weapon: [["lance", 1], ["maul", 1], ["talon", 1], ["pike", 1], ["hornet", 1]], armor: [1], heals: 2 },
    stock: [
      { bin: 5, at: [LAUNCHPAD.tower.x + 3, 3], weapon: ["lance", 2] },
      { bin: 1, at: [30, 4], heal: "medkit" },
    ],
  },
  // The fuel depot south of the crawlerway: the yard among its tanks, the walkways on its pipe
  // racks, the pump house (the vault) and the loading bay.
  fuel: {
    region: "launch",
    depotOut: 40,
    front: { tier: 1, unlocks: { ult: 0.5 } },
    name: "燃料基地",
    x: 0,
    z: 0,
    trigger: 75,
    entry: { x: 78, z: -10, yaw: W },
    squads: [
      { name: "球形タンク", members: [{ kind: "grunt", x: -26, z: 28, face: N }, { kind: "grunt", x: 2, z: 28, face: N }] },
      { name: "配管の架台", members: [{ kind: "grunt", x: -20, z: FUEL.alongZ + 0.6, y: FUEL.rack, face: N }, { kind: "drone", x: -10, z: 2 }] },
      { name: "ポンプ棟", members: [{ kind: "grunt", plate: VAULT.guardPlate, x: 5, z: -32, face: E }, { kind: "charger", x: 20, z: -20, face: E }] },
      { name: "積み込み場", members: [{ kind: "heavy", x: 52, z: 8, face: E }, { kind: "grunt", x: 62, z: -14, face: E }] },
    ],
    bins: [
      { x: 3, z: -34 },
      { x: -36, z: -18 },
      { x: -26, z: 12 },
      { x: 47, z: 24 },
      { x: 50, z: -30 },
      { x: -55, z: 5 },
      { x: FUEL.acrossX + 0.6, z: -20, y: FUEL.rack },
      { x: 12, z: -32, vault: true },
    ],
    loot: { weapon: [["pike", 1], ["hornet", 1], ["talon", 1], ["lance", 1]], armor: [1], heals: 2 },
    stock: [
      { bin: 2, at: [-5, 0], heal: "battery" },
      { bin: 6, at: [10, FUEL.alongZ + 0.6], weapon: ["hornet", 1] },
    ],
  },
  // The tracking radar on its ridge in the plateau's north: the rooms under its three domes, the
  // middle one's roof, the operations room and the top of its one road.
  radar: {
    region: "launch",
    depotOut: 18,
    front: { tier: 2, unlocks: { scout: true } },
    name: "追跡レーダー",
    x: 0,
    z: 0,
    trigger: 75,
    entry: { x: 60, z: 104, yaw: N },
    squads: [
      { name: "坂の上", members: [{ kind: "grunt", x: 58, z: 10, face: S }, { kind: "charger", x: 30, z: 14, face: S }] },
      { name: "西のドーム", members: [{ kind: "grunt", x: -62, z: -4, face: W }, { kind: "drone", x: -45, z: -16 }] },
      { name: "中のドーム", members: [{ kind: "grunt", x: -6, z: RADAR.z + 6, y: WORKS.storey * 2, face: S }, { kind: "grunt", x: 20, z: 2, face: S }] },
      { name: "東のドーム", members: [{ kind: "grunt", plate: VAULT.guardPlate, x: 41, z: 0, face: S }, { kind: "drone", x: 30, z: -16 }] },
    ],
    bins: [
      { x: -32, z: 2 },
      { x: 0, z: -4 },
      { x: -22, z: 14 },
      { x: 26, z: 12 },
      { x: 60, z: 6 },
      { x: -76, z: 2 },
      { x: -5, z: RADAR.z - 4, y: WORKS.storey },
      { x: 45, z: -6, vault: true },
    ],
    loot: { weapon: [["pike", 1], ["lance", 1], ["talon", 1], ["hornet", 1]], armor: [1], heals: 2 },
    stock: [
      { bin: 0, at: [-37, -12], heal: "medkit" },
      { bin: 6, at: [-7.3, RADAR.z + 7.3], weapon: ["lance", 2] },
    ],
  },
};

const POI_IDS = Object.keys(POI_DEFS) as PoiId[];

export const POIS: Poi[] = POI_IDS.map((id) => {
  const { region, depotOut, front, coreFrom, ...p } = POI_DEFS[id];
  return placePoi({ id, ...p }, POI_AT[id]);
});

/** A POI's place in `POIS` (and in the run's per-POI state), from its id. */
export const poiIndex = (id: PoiId) => POIS.findIndex((p) => p.id === id);

/** A depot (`DEPOT`): a point on the ground facing its POI, with nothing built there to walk round. */
export interface Depot {
  poi: PoiId;
  x: number;
  y: number;
  z: number;
  /** Facing its POI (0 = north / -z). */
  yaw: number;
}

/** A depot's place in `DEPOTS` (and in the run's `depots`), from its POI. */
export const depotIndex = (poi: PoiId) => DEPOTS.findIndex((d) => d.poi === poi);

export type ExtractId = "ship" | "boat" | "plaza" | "runway";

/**
 * Ways off the island, open from the start: one craft a region, called by standing in its
 * spot and held for while robots beam in round it. (The depots and the camp's yard are the
 * other ways home, `stepDepots()` and `stepHome()`.)
 */
export interface ExtractPoint {
  id: ExtractId;
  name: string;
  short: string;
  x: number;
  z: number;
  radius: number;
  /** Seconds standing inside to leave once it is ready. */
  hold: number;
  /** Seconds from calling until it can be used. */
  call: number;
  /** Where the robots that beam in while it comes appear round (SHIP_WAVES.radius), for one that is called. */
  waves?: { x: number; z: number };
  note: string;
}

export const EXTRACTS: ExtractPoint[] = [
  { id: "ship", name: "発着場のドロップシップ", short: "ドロップシップ", x: POI_AT.pad[0], z: 46 + POI_AT.pad[1], radius: 5, hold: 1.5, call: 20, waves: { x: POIS[poiIndex("pad")].x, z: POIS[poiIndex("pad")].z }, note: "呼んで 20 秒守る。増援が降りてくる" },
  // The harbor's way off: a boat comes up the channel to the quay.
  { id: "boat", name: "埠頭のボート", short: "ボート", ...at("bay", { x: 105, z: -580 }), radius: 5, hold: 1.5, call: 25, waves: at("bay", { x: 100, z: -563 }), note: "呼んで 25 秒守る。増援が降りてくる" },
  // The city's way off: a pickup at its north end, the far side of the station from both bridges.
  { id: "plaza", name: "北端の回収機", short: "北端", ...at("city", { x: 80, z: -380 }), radius: 5, hold: 1.5, call: 25, waves: at("city", { x: 80, z: -350 }), note: "呼んで 25 秒守る。増援が降りてくる" },
  // The launch site's way off: a craft called down onto the landing runway.
  { id: "runway", name: "滑走路の回収機", short: "滑走路", ...at("launch", { x: -75, z: 0 }), radius: 5, hold: 1.5, call: 25, waves: at("launch", { x: -75, z: 30 }), note: "呼んで 25 秒守る。増援が降りてくる" },
];
export const EXTRACT = EXTRACTS[0];

/**
 * A diesel locomotive 15 m long on a track along x, on ground at 0: its frame, a long hood, and
 * the cab at its east end standing over the hood. Cover a heavy hides behind.
 */
function engine(cx: number, cz: number): Box[] {
  return [box(cx, cz, 15, 2.6, 1.3, "steel", 1), box(cx - 1.5, cz, 11, 2.2, 3.6, "steel", 0, 1.3), box(cx + 5.5, cz, 3, 2.8, 4.4, "steel", 3, 1.3)];
}

/**
 * A substation's walled yard, round (0, 0) on ground at 0: transformers in a row under a busbar
 * frame, a two-storey control house (its upper floor at (6.5, 10)), a store (at (-12, 10)).
 * Gates west and east, and north at x = 10; lines leave from the busbar's ends and middle.
 */
function substationYard(): Box[] {
  return [
    ...compound(0, 0, 48, 36, 2.4, [
      { side: "w", w: 8 },
      { side: "e", w: 8 },
      { side: "n", at: 10, w: 6 },
    ]),
    ...[-12, 0, 12].flatMap((x) => [
      box(x, -7, 4.4, 3.2, 3.4, "steel", 2),
      box(x, -7, 5.2, 1.0, 2.8, "steel", 1, 0.4),
      ...[-1.2, 0, 1.2].map((dx) => box(x + dx, -7.6, 0.3, 0.3, 4.8, "steel", 4, 3.4)),
    ]),
    // The busbar frame over the transformers: two rows of posts, beams across at 10 m and 8 m.
    ...[-18, -6, 6, 18].map((x) => box(x, -11, 0.5, 0.5, 10, "steel", 2)),
    rect(-18.3, -11.3, 18.3, -10.7, 9.6, 10.2, "steel", 2),
    ...[-18, -6, 6, 18].map((x) => box(x, -3, 0.5, 0.5, 8, "steel", 2)),
    rect(-18.3, -3.3, 18.3, -2.7, 7.6, 8.2, "steel", 2),
    ...tower(10, 9, 12, 8, 2, { doors: [["w", "s"]], windows: [["e"], ["n", "e", "s", "w"]] }),
    ...building(-12, 10, 8, 6, 3.4, { doors: ["e", "n"], windows: ["w"] }),
    // Cable drums and a spare transformer waiting by the west gate.
    box(-20, 12, 2.2, 2.2, 2.2, "crate"),
    box(-17.4, 12, 2.2, 2.2, 2.2, "crate"),
    box(-6, 14, 3.6, 2.6, 2.8, "steel", 2),
  ];
}

/**
 * A node of the orbital ring, where its lengths joined and its spokes met: a drum `r` metres round
 * that came down on the dry bay north of the wreck and stands sunk in its crater (`CRATERS`), in its
 * own frame round (0, 0) on ground at 0. Built as one place to break into, not a building to search:
 * the broken roots of three spokes stand out from it west, south and east, and each is a corridor
 * `corridor` either side of its middle that runs in through the drum's machinery to the core, a hall
 * `core` round open to the sky with the node's power column still standing in its middle, lit
 * (`GLOWS`). The machinery between the corridors is a solid mass up to `deck`, its top the floor of
 * the ring hall that runs round the drum under its roof, bridged over each corridor. A flight
 * climbs from the core's floor to the hall on its north-west and on its south-east; a ring round
 * the column at the hall's height is reached by a bridge from the north and from each side; two
 * flights climb from the hall to the roof. The roof is torn open over the hall in two places,
 * ports look out of the drum all round from the hall, and a heap of rubble against the drum's
 * north side climbs from the crater's floor to the roof. Where it hit the ground first, on its
 * north-east, the drum is broken open from above the hall's floor to its crown, and the rubble
 * there is walked up into the hall. Its roof is ribbed out from the core, and machinery housings
 * stand on it.
 */
const NODE = { r: 50, wall: 1.5, h: 22, core: 18, deck: 11, corridor: 4, column: 2.5, columnTop: 48 } as const;
/** Where the node lands: the middle of its drum and of its crater (`CRATERS`), in the world. */
const NODE_AT = (() => {
  const c = CRATERS.find((q) => q.name === "環の結節点");
  if (!c) throw new Error("no crater for the ring's node");
  return { x: c.x, z: c.z };
})();
function ringNode(): Box[] {
  const { r, wall, h, core, deck, corridor: c, column, columnTop } = NODE;
  const SKIN = 5;
  const RIB = 6;
  const SCORCH = 7;
  const out: Box[] = [];
  /** A space taken out of what `band()` lays: x0, z0, x1, z1, from y0 up to y1. */
  type Cut = [number, number, number, number, number, number];
  // The rows the round shapes are laid in, along z: the corridors' own width through the middle,
  // so the west and east corridors take whole rows, then rows of 1.5 m out to the rim.
  const rows: [number, number][] = [[-c, c]];
  for (let z = c; z < r; z += 1.5) rows.push([z, Math.min(r, z + 1.5)], [-Math.min(r, z + 1.5), -z]);
  const chord = (rad: number, z: number) => (z < rad ? Math.sqrt(rad * rad - z * z) : 0);
  const near = ([za, zb]: [number, number]) => (za <= 0 && zb >= 0 ? 0 : Math.min(Math.abs(za), Math.abs(zb)));
  /** Lays x a..b by z za..zb from y0 to y1, less the cuts reaching into it. */
  const carve = (a: number, b: number, za: number, zb: number, y0: number, y1: number, kind: BoxKind, tint: number, cuts: Cut[]) => {
    const hit = cuts.filter(([x0, z0, x1, z1]) => x0 < b && x1 > a && z0 < zb && z1 > za);
    const xs = [...new Set([a, b, ...hit.flatMap(([x0, , x1]) => [x0, x1]).filter((x) => x > a && x < b)])].sort((p, q) => p - q);
    for (let i = 0; i + 1 < xs.length; i++) {
      const [p, q] = [xs[i], xs[i + 1]];
      const m = (p + q) / 2;
      const gaps = hit
        .filter(([x0, , x1]) => x0 < m && x1 > m)
        .map(([, , , , g0, g1]): [number, number] => [Math.max(y0, g0), Math.min(y1, g1)])
        .filter(([g0, g1]) => g1 > g0)
        .sort((u, v) => u[0] - v[0]);
      let y = y0;
      for (const [g0, g1] of gaps) {
        if (g0 > y) out.push(rect(p, za, q, zb, y, g0, kind, tint));
        y = Math.max(y, g1);
      }
      if (y1 > y) out.push(rect(p, za, q, zb, y, y1, kind, tint));
    }
  };
  /**
   * A round band from radius r0 to r1 between heights y0 and y1, less `cuts`. A thin band (`thin`)
   * reaches in to where it is narrowest across each row, so it shows no crack between rows; a thick
   * one keeps clear of the round within r0 everywhere.
   */
  const band = (r0: number, r1: number, y0: number, y1: number, kind: BoxKind, tint: number, cuts: Cut[], thin = false) => {
    for (const row of rows) {
      const xo = chord(r1, near(row));
      if (xo <= 0) continue;
      const far = Math.max(Math.abs(row[0]), Math.abs(row[1]));
      const xi = chord(r0, thin ? far : near(row));
      for (const [a, b] of xi > 0 ? [[-xo, -xi], [xi, xo]] : [[-xo, xo]]) carve(a, b, row[0], row[1], y0, y1, kind, tint, cuts);
    }
  };
  /** How far from the middle along z the hall's floor starts over x0..x1 on the north (-1) or south (1): the core's edge as `band()` lays it. */
  const deckEdge = (x0: number, x1: number, side: -1 | 1) => {
    const inside = Math.min(Math.abs(x0), Math.abs(x1));
    for (const row of rows.filter((q) => Math.sign(q[0] + q[1]) === side).sort((p, q) => near(p) - near(q))) if (chord(core, near(row)) <= inside) return side * near(row);
    return side * core;
  };
  // The corridors, through the machinery and out through the wall, as high as the hall's floor.
  const corridors: Cut[] = [
    [-r - 1, -c, 0, c, -2, deck],
    [-c, 0, c, r + 1, -2, deck],
    [0, -c, r + 1, c, -2, deck],
  ];
  // Ports all round at the hall's height, between the corridors.
  const ports: Cut[] = [];
  for (let k = 0; k < 12; k++) {
    const a = ((15 + 30 * k) * Math.PI) / 180;
    const [x, z] = [(r - wall / 2) * Math.cos(a), (r - wall / 2) * Math.sin(a)];
    ports.push([x - 2.2, z - 2.2, x + 2.2, z + 2.2, deck + 2, deck + 5]);
  }
  // The two flights from the hall to the roof, against the drum's wall: their stairwells.
  const flight = stepsFor(h - deck) * STEP_DEPTH;
  const up: { x: number; z: number; away: Side }[] = [
    { x: 0, z: -44.5, away: "s" },
    { x: -26, z: 40, away: "n" },
  ];
  const stairwells: Cut[] = up.map((f) => (f.away === "s" ? [f.x - 1.5, f.z, f.x + 1.5, f.z + flight + 0.5, h - 1, h + 3] : [f.x - 1.5, f.z - flight - 0.5, f.x + 1.5, f.z, h - 1, h + 3]));
  // The roof torn open over the hall in two places.
  const tears: Cut[] = [
    [-34, -32, -22, -22, h - 1, h + 3],
    [20, 18, 33, 27, h - 1, h + 3],
  ];
  // The breach on the north-east: wall, crown and the roof's edge gone from a little over the
  // ground to the top, the hall's floor left, rubble up to it from outside.
  const breach: Cut = [33, -40, r + 2, -24, 6, h + 3];
  const breachRoof: Cut = [33, -38, r + 2, -24, h - 1, h + 3];
  // Where the rubble heap comes up against the drum's north side: no crown in its way.
  const heap = { x: -20, w: 6 };
  let heapReach: number = c;
  while (chord(r, heapReach) >= Math.abs(heap.x)) heapReach += 1.5;
  const heapTop = -heapReach;

  // The drum's wall, its rib round it at the hall's floor, its crown round the roof's edge.
  band(r - wall, r, -1, h, "steel", SKIN, [...corridors, ...ports, breach], true);
  band(r, r + 0.5, deck - 0.6, deck, "steel", RIB, [...corridors, breach], true);
  band(r - 1.2, r + 0.3, h, h + 1.2, "steel", RIB, [[heap.x - heap.w / 2 - 0.5, -r - 2, heap.x + heap.w / 2 + 0.5, heapTop + 3, h - 1, h + 3], breach], true);
  // The machinery, cut by the corridors: the hall's floor.
  band(core, r - wall + 0.05, -1, deck, "steel", 2, corridors);
  // The roof over the hall, open over the core.
  band(core, r, h - 0.4, h, "steel", SKIN, [...stairwells, ...tears, breachRoof]);
  for (const [x0, z0, x1, z1] of [...tears, breachRoof]) out.push(rect(x0, z0, x1, z0 + 0.4, h - 0.7, h, "steel", SCORCH), rect(x0, z1 - 0.4, x1, z1, h - 0.7, h, "steel", SCORCH));
  // Ribs out from the core across the roof, west, east and south (the north's stairwell is where
  // its would run), and housings standing on it.
  out.push(rect(-r + 1.2, -0.75, -core, 0.75, h, h + 0.9, "steel", RIB), rect(core, -0.75, r - 1.2, 0.75, h, h + 0.9, "steel", RIB), rect(-0.75, core, 0.75, r - 1.2, h, h + 0.9, "steel", RIB));
  for (const d of [60, 150, 240, 330]) {
    const a = (d * Math.PI) / 180;
    out.push(box(40 * Math.cos(a), 40 * Math.sin(a), 4, 3, h + 2.2, "steel", 2, h));
  }
  // Rubble up through the breach onto the hall's floor, and the scorch round the break.
  out.push(...stairs(36, -32, "e", 4, deck).map((q) => ({ ...q, kind: "rock" as BoxKind, tint: q.h > deck / 2 ? 1 : 0 })));
  for (const z of [-40, -24]) out.push(rect(33, z - 0.3, r - 0.2, z + 0.3, h - 1.6, h, "steel", SCORCH));
  // Columns under the roof, and machinery left standing on the hall's floor to hide behind.
  for (let k = 0; k < 12; k++) {
    const a = ((15 + 30 * k) * Math.PI) / 180;
    out.push(box(34 * Math.cos(a), 34 * Math.sin(a), 1.2, 1.2, h - 0.4, "steel", 2, deck));
  }
  for (const k of [1, 3, 5, 7]) {
    const a = (k * Math.PI) / 4;
    out.push(box(28 * Math.cos(a), 28 * Math.sin(a), 3.6, 2.4, deck + 1.8, "steel", 1, deck));
  }
  // Bridges over the corridors at the hall's floor, two over each.
  for (const [p, q] of [[25, 28], [37, 40]]) {
    out.push(rect(-q, -c, -p, c, deck - 0.3, deck, "steel", 2));
    out.push(rect(p, -c, q, c, deck - 0.3, deck, "steel", 2));
    out.push(rect(-c, p, c, q, deck - 0.3, deck, "steel", 2));
  }
  // Up from the hall to the roof.
  for (const f of up) out.push(...stairs(f.x, f.z, f.away, 2.4, h, 0, deck).map((q) => ({ ...q, kind: "steel" as BoxKind, tint: 2 })));
  // The core: the column, a ring round it at the hall's height, a bridge to the ring from the north
  // and one from each side, and a flight up from the floor to the hall on the north-west and the south-east.
  out.push(rect(-column, -column, column, column, -1, columnTop, "steel", RIB));
  const ring = column + 3.5;
  out.push(
    rect(-ring, -ring, ring, -column, deck - 0.3, deck, "steel", 2),
    rect(-ring, column, ring, ring, deck - 0.3, deck, "steel", 2),
    rect(-ring, -column, -column, column, deck - 0.3, deck, "steel", 2),
    rect(column, -column, ring, column, deck - 0.3, deck, "steel", 2),
  );
  const rail = (x0: number, z0: number, x1: number, z1: number) => out.push(rect(x0, z0, x1, z1, deck, deck + 0.55, "steel", RIB));
  {
    const n = deckEdge(-1.5, 1.5, -1);
    out.push(rect(-1.5, n - 0.5, 1.5, -ring, deck - 0.3, deck, "steel", 2));
    rail(-1.5, n, -1.35, -ring);
    rail(1.35, n, 1.5, -ring);
    const reach = core + 0.5;
    out.push(rect(-reach, column + 0.5, -ring, ring, deck - 0.3, deck, "steel", 2), rect(ring, -ring, reach, -column - 0.5, deck - 0.3, deck, "steel", 2));
    rail(-reach, ring - 0.15, -ring, ring);
    rail(ring, -ring, reach, -ring + 0.15);
  }
  const fx = 10;
  out.push(...stairs(-fx, deckEdge(-fx - 1.2, -fx + 1.2, -1), "s", 2.4, deck).map((q) => ({ ...q, kind: "steel" as BoxKind, tint: 2 })));
  out.push(...stairs(fx, deckEdge(fx - 1.2, fx + 1.2, 1), "n", 2.4, deck).map((q) => ({ ...q, kind: "steel" as BoxKind, tint: 2 })));
  // The spokes' broken roots: box girders a storey over the hall's floor, the corridors running out
  // through them, ribbed every 6 m, torn off and scorched at their ends. Each is written along u,
  // out from the drum, and v across it.
  const spoke = (to: "w" | "s" | "e", len: number) => {
    const R = (u0: number, v0: number, u1: number, v1: number, y0: number, y1: number, tint: number) => {
      const [a, b] = [Math.min(u0, u1), Math.max(u0, u1)];
      const [p, q] = [Math.min(v0, v1), Math.max(v0, v1)];
      out.push(to === "w" ? rect(-b, p, -a, q, y0, y1, "steel", tint) : to === "e" ? rect(a, p, b, q, y0, y1, "steel", tint) : rect(p, a, q, b, y0, y1, "steel", tint));
    };
    const u0 = r - 2;
    const u1 = r + len;
    const top = deck + 1;
    // The spoke's sides go down past the floor, so no seam shows where they meet the ground.
    const foot = 4;
    for (const s of [-1, 1]) {
      R(u0, s * c, u1 - 1.6, s * (c + 2), -foot, top, SKIN);
      R(u1 - 1.6, s * c, u1 - (s > 0 ? 0 : 0.7), s * (c + 2), -foot, top - (s > 0 ? 1.4 : 0), SCORCH);
      for (let u = u0 + 6; u < u1 - 2; u += 6) R(u - 0.5, s * (c + 2), u + 0.5, s * (c + 2.25), -foot, top + 0.3, RIB);
    }
    R(u0, -c - 2, u1 - 3.2, c + 2, top - 0.6, top, SKIN);
    R(u1 - 3.2, -c - 2, u1 - 1.6, c, top - 0.6, top, SCORCH);
  };
  spoke("w", 30);
  spoke("s", 28);
  spoke("e", 16);
  // Rubble heaped against the drum's north side from the crater's floor to the roof.
  out.push(...stairs(heap.x, heapTop, "n", heap.w, h).map((q) => ({ ...q, kind: "rock" as BoxKind, tint: q.h > h / 2 ? 1 : 0 })));
  return out;
}

/**
 * The dock town, west of the ring's node (`NODE`), in its own frame round (0, 0) on ground at 0:
 * where the base's dock workers lived, a grid of blocks with streets `street` wide between them,
 * the freight station in the middle and the harbor master's tower on the north-west corner, seen
 * from all over the bay. The freight line runs round the station on a viaduct (`TOWN.deck` high)
 * over the four streets round it, so a run goes round the town at roof height: flights come up to
 * it from the streets at its west corners, a plank crosses to it from a roof in the west block, and
 * bridges cross from it onto the station's roof, the platform. From its east side a spur ran on to
 * the node: it stands as far as `spur`, where the node's fall broke it, and from there its deck lies
 * fallen down into the node's west corridor (`TOWN_SPUR_FALL`). The blocks east of the station,
 * toward the node, are the ones its fall broke: a tower torn off at its sixth storey and a heap of
 * what fell beside it, two houses either side of the spur, and a tower leaning back from the blast.
 */
const TOWN = { deck: 9, half: 3, loopX: 27, loopZ: 19, spur: 70 } as const;
/** Where the town stands: the middle of its station, in the world. */
const TOWN_AT = { x: -100, z: -1090 } as const;
function harborTown(): Box[] {
  const { deck, half, loopX, loopZ, spur } = TOWN;
  const out: Box[] = [];
  // The north-west block: the harbor master's tower (a lamp on its roof, `GLOWS`), the harbor
  // office and the pilots' house behind it.
  out.push(...highRise(-62, -50, 12, 12, 12), box(-62, -50, 4, 4, 12 * STOREY + 3, "steel", 2, 12 * STOREY));
  out.push(...tower(-42, -36, 12, 14, 5, { doors: [["s", "w"]], windows: [["e"], ...Array.from({ length: 4 }, (): Side[] => ["n", "e", "s", "w"])] }));
  out.push(...tower(-44, -60, 10, 10, 7, { doors: [["w", "s"]], windows: [["e"], ...Array.from({ length: 6 }, (): Side[] => ["n", "e", "s", "w"])] }));
  // The north block: two rows of houses, the far one a storey taller.
  out.push(...rowHouses(-18, -60, 4, 9, 10, 4), ...rowHouses(-18, -36, 4, 9, 10, 3));
  // The west block: a tall house and a lower one whose roof planks across to the viaduct.
  out.push(...tower(-68, 0, 14, 12, 6, { doors: [["e", "s"]], windows: [["w"], ...Array.from({ length: 5 }, (): Side[] => ["n", "e", "s", "w"])] }));
  out.push(...tower(-45, 2, 12, 14, 3, { doors: [["w", "s"]], windows: [["n"], ["n", "s", "w"], ["n", "s"]], open: ["e"] }));
  // The south-west block: a block of flats, a narrower one, and a shop by the street.
  out.push(...tower(-57, 40, 26, 12, 7, { doors: [["n", "w"]], windows: [["s"], ...Array.from({ length: 6 }, (): Side[] => ["n", "s"])] }));
  out.push(...tower(-42, 59, 10, 10, 6, { doors: [["n", "e"]], windows: [["w"], ...Array.from({ length: 5 }, (): Side[] => ["n", "e", "s", "w"])] }));
  out.push(...building(-63, 60, 14, 10, 3.6, { doors: ["n", "e"], windows: ["s"], roof: "w" }));
  // Cars and a lorry left in the streets on the day the ring fell.
  out.push(box(-22.5, 40, 1.9, 4.5, 1.5, "prop", PROP.car), box(-30.5, 52, 1.9, 4.5, 1.5, "prop", PROP.car), box(-8, -22, 4.5, 1.9, 1.5, "prop", PROP.car));
  out.push(box(-24, -48, 2.5, 2.3, 3.0, "prop", PROP.cab), box(-24, -44.35, 2.5, 5, 2.3, "prop", PROP.bed));
  // The south block: the covered market, open on every side, and its stalls.
  out.push(...hall(0, 48, 34, 28, 6.8, { doors: [{ side: "n" }, { side: "s" }, { side: "w" }, { side: "e" }], columns: 8.5 }));
  for (const [x, z] of [[-8, 42], [8, 42], [-8, 54], [8, 54]]) out.push(box(x, z, 5, 2, 1.1, "prop", PROP.counter));
  // The freight station: a shed the line stops over, its roof the platform, a canopy over it.
  out.push(...hall(0, 0, 36, 22, deck, { doors: [{ side: "n", at: -8 }, { side: "s", at: 8 }, { side: "w" }], hatches: [{ side: "e" }], open: ["n", "s"], mezz: [{ side: "e", depth: 5, y: 4.5 }], columns: 9 }));
  for (const x of [-12, 0, 12]) for (const z of [-4, 4]) out.push(box(x, z, 0.4, 0.4, deck + 4, "steel", 2, deck));
  out.push(rect(-14, -5.5, 14, 5.5, deck + 4, deck + 4.3, "steel", 3));
  // The viaduct round the station: its deck, rails along both edges (open where a flight, a plank or
  // a bridge meets it), two lines of track on it, and its piers under both edges every 12 m.
  const runs: [number, number, number, number][] = [
    [-loopX - half, -loopZ - half, loopX + half, -loopZ + half],
    [-loopX - half, loopZ - half, loopX + half, loopZ + half],
    [-loopX - half, -loopZ - half, -loopX + half, loopZ + half],
    [loopX - half, -loopZ - half, loopX + half, loopZ + half],
  ];
  for (const [x0, z0, x1, z1] of runs) out.push(rect(x0, z0, x1, z1, deck - 0.6, deck, "slab", 1));
  // Gaps in the rails: [side of the loop, from, to along it].
  const gaps: { run: number; edge: -1 | 1; a: number; b: number }[] = [
    { run: 0, edge: 1, a: -3, b: 3 }, // the bridge onto the station's roof
    { run: 1, edge: -1, a: -3, b: 3 },
    { run: 0, edge: -1, a: -29.2, b: -24.8 }, // the north-west flight
    { run: 1, edge: 1, a: -29.2, b: -24.8 }, // the south-west flight
    { run: 2, edge: -1, a: -1, b: 1 }, // the plank from the west block
    { run: 0, edge: -1, a: 24.8, b: 29.2 }, // the north-east flight
    { run: 1, edge: 1, a: 24.8, b: 29.2 }, // the south-east flight
    { run: 3, edge: 1, a: -half, b: half }, // the spur to the node
  ];
  // Where two runs cross at a corner of the loop, its inner rail stops: a run turns the corner.
  const w = 2 * half;
  gaps.push(
    { run: 0, edge: 1, a: -loopX - half, b: -loopX - half + w },
    { run: 0, edge: 1, a: loopX + half - w, b: loopX + half },
    { run: 1, edge: -1, a: -loopX - half, b: -loopX - half + w },
    { run: 1, edge: -1, a: loopX + half - w, b: loopX + half },
    { run: 2, edge: 1, a: -loopZ - half, b: -loopZ - half + w },
    { run: 2, edge: 1, a: loopZ + half - w, b: loopZ + half },
    { run: 3, edge: -1, a: -loopZ - half, b: -loopZ - half + w },
    { run: 3, edge: -1, a: loopZ + half - w, b: loopZ + half },
  );
  runs.forEach(([x0, z0, x1, z1], i) => {
    const alongX = x1 - x0 > z1 - z0;
    for (const edge of [-1, 1] as const) {
      // The loop's inner corners are where two runs cross: no rail across them.
      const [a, b] = alongX ? [x0, x1] : [z0, z1];
      const cuts = gaps.filter((g) => g.run === i && g.edge === edge).sort((p, q) => p.a - q.a);
      let cur = a;
      const piece = (p: number, q: number) => {
        if (q - p < 0.3) return;
        if (alongX) out.push(rect(p, edge < 0 ? z0 : z1 - 0.15, q, edge < 0 ? z0 + 0.15 : z1, deck, deck + 0.6, "steel", 2));
        else out.push(rect(edge < 0 ? x0 : x1 - 0.15, p, edge < 0 ? x0 + 0.15 : x1, q, deck, deck + 0.6, "steel", 2));
      };
      for (const g of cuts) {
        piece(cur, g.a);
        cur = g.b;
      }
      piece(cur, b);
    }
    for (const off of [-1, 1]) {
      const c = (alongX ? (z0 + z1) / 2 : (x0 + x1) / 2) + off * 0.9;
      out.push(alongX ? rect(x0, c - 0.08, x1, c + 0.08, deck, deck + 0.12, "steel", 2) : rect(c - 0.08, z0, c + 0.08, z1, deck, deck + 0.12, "steel", 2));
    }
    const len = alongX ? x1 - x0 : z1 - z0;
    for (let t = 2; t <= len - 2; t += 12)
      for (const e of [-1, 1]) {
        const p = alongX ? x0 + t : (x0 + x1) / 2 + e * (half - 0.9);
        const q = alongX ? (z0 + z1) / 2 + e * (half - 0.9) : z0 + t;
        out.push(box(p, q, 1.2, 1.2, deck - 0.6, "wall", 1));
      }
  });
  // Up to it from the streets at its corners, and onto the station's roof from it.
  out.push(...stairs(-loopX, -loopZ - half, "n", 4, deck), ...stairs(-loopX, loopZ + half, "s", 4, deck));
  out.push(...stairs(loopX, -loopZ - half, "n", 4, deck), ...stairs(loopX, loopZ + half, "s", 4, deck));
  // The spur toward the node, railed and on piers as the loop is, as far as where it broke.
  out.push(rect(loopX + half, -half, spur, half, deck - 0.6, deck, "slab", 1));
  out.push(rect(loopX + half, -half, spur, -half + 0.15, deck, deck + 0.6, "steel", 2), rect(loopX + half, half - 0.15, spur - 2.5, half, deck, deck + 0.6, "steel", 2));
  for (const off of [-0.9, 0.9]) out.push(rect(loopX + half, off - 0.08, spur, off + 0.08, deck, deck + 0.12, "steel", 2));
  for (const x of [36, 48, 60]) for (const e of [-1, 1]) out.push(box(x, e * (half - 0.9), 1.2, 1.2, deck - 0.6, "wall", 1));
  out.push(rect(spur - 0.8, -half, spur, half, deck - 1.2, deck, "steel", 7));
  // The north-east block: a tower torn off at its sixth storey, its walls left standing ragged and
  // scorched over the floor that is now its roof; the heap of what fell, against a low house.
  {
    const top = 6 * STOREY;
    out.push(...tower(50, -52, 14, 14, 6, { doors: [["w", "s"]], windows: [["e"], ...Array.from({ length: 5 }, (): Side[] => ["n", "e", "s", "w"])], open: ["n", "e", "s", "w"] }));
    out.push(rect(43, -59, 50, -58.75, top, top + 2.6, "wall"), rect(56.75, -59, 57, -52, top, top + 1.4, "wall"), rect(43, -45.25, 47, -45, top, top + 3.2, "wall"));
    out.push(rect(43, -59, 46, -58.75, top + 2.6, top + 3, "steel", 7), rect(56.75, -55, 57, -52, top + 1.4, top + 1.8, "steel", 7));
    out.push(...tower(68, -62, 10, 10, 2, { doors: [["w", "s"]], windows: [["e"], ["n", "e", "s", "w"]] }));
    out.push(...stairs(68, -36, "w", 8, 5).map((q) => ({ ...q, kind: "rock" as BoxKind, tint: 1 })), box(72, -36, 8, 8, 5, "rock", 0));
  }
  // The east block: a house either side of the spur.
  out.push(...tower(50, -8, 24, 8, 4, { doors: [["w", "e"]], windows: [["n"], ["n", "s"], ["n", "s"], ["n", "s"]] }));
  out.push(...tower(48, 8, 20, 8, 2, { doors: [["w", "s"]], windows: [["e"], ["n", "s", "e"]] }));
  // The south-east block: a tower leaning back west from the blast, each storey set a little west of
  // the one under it, and plates of the ring's skin thrown into the street before it.
  for (let k = 0; k < 7; k++)
    out.push(...lift(k * STOREY, tower(56 - k * 0.9, 46, 14, 12, 1, { doors: [k === 0 ? ["w", "s"] : []], windows: [k === 0 ? ["n"] : ["n", "e", "s", "w"]], open: k < 6 ? ["n", "e", "s", "w"] : [] })));
  out.push(rect(66, 28, 74, 30.4, 0, 1.4, "steel", 5), rect(74, 28, 75.2, 30.4, 0, 1.1, "steel", 7), rect(38, 64, 40.4, 70, 0, 1.0, "steel", 5));
  out.push(box(27, 40, 1.9, 4.5, 1.5, "prop", PROP.car));
  out.push(bridge(-3, -loopZ + half, 3, -11, deck), bridge(-3, 11, 3, loopZ - half, deck));
  // A plank to it from the roof of the lower house in the west block.
  out.push(bridge(-39, -1, -loopX - half, 1, 3 * STOREY));
  return out;
}

/**
 * Outposts: settlements (as `HAMLET_FRAMES`) larger than a hamlet, each a piece of the base's
 * works that joins its region's POIs, held by a squad of two (the ring's node and the dock town by three).
 * They stand in the open ground between the POIs, so a walk from one POI to the next passes one,
 * and the lines that leave each (`WORKS_LINES`) lead the eye from it to the POIs it serves.
 */
const OUTPOSTS: Hamlet[] = [
  {
    // Between the yard, the smelter and the quay: the power the cranes and the furnaces ran on.
    // A walled yard of transformers under a busbar frame, a two-storey control house, a store.
    id: "substation",
    name: "変電所",
    x: 75,
    z: -675,
    boxes: substationYard(),
    bins: [
      { x: 6.5, z: 10, y: STOREY, table: "smelter" },
      { x: -12, z: 10, table: "yard" },
    ],
    // Its guards watch the yard inside the walls, not the gates: the substation is passed on
    // the way between the POIs, and is fought by walking in, not met by walking by.
    guard: {
      name: "変電所の守備",
      members: [
        { kind: "grunt", x: 0, z: 2, face: S },
        { kind: "grunt", x: 18, z: 4, face: S },
      ],
    },
  },
  {
    // East of the smelter: the fuel the furnaces and the ships burned. White tanks inside a low
    // bund wall, a pump house, a loading bay under a canopy with a tanker left in it.
    id: "harborFuel",
    name: "油槽所",
    x: 350,
    z: -750,
    boxes: [
      ...tank(-16, -10, 6.5, 9, "s", 4),
      ...tank(2, -10, 6.5, 9, "s", 4),
      ...tank(-16, 10, 6.5, 9, "n", 4),
      ...tank(2, 10, 6.5, 9, "n", 4),
      // The bund: knee-high, broken where the aisles leave it.
      rect(-25, -19.5, 11, -19, 0, 1.1, "wall", 1),
      rect(-25, 19, 11, 19.5, 0, 1.1, "wall", 1),
      rect(-25.5, -19.5, -25, -4, 0, 1.1, "wall", 1),
      rect(-25.5, 4, -25, 19.5, 0, 1.1, "wall", 1),
      // Pipes between the tanks and the pump house.
      rect(-16, -0.9, 16, -0.3, 2.9, 3.5, "steel", 2),
      rect(-16, 0.3, 16, 0.9, 2.9, 3.5, "steel", 3),
      ...[-12, -4, 6, 14].map((x) => box(x, 0, 0.4, 2.2, 2.9, "steel", 2)),
      ...tower(20, -8, 10, 8, 2, { doors: [["w", "s"]], windows: [["e"], ["n", "e", "s", "w"]] }),
      // The loading bay's canopy on four posts, and the tanker under it.
      ...[[14, 8], [26, 8], [14, 20], [26, 20]].map(([x, z]) => box(x, z, 0.4, 0.4, 5.6, "steel", 2)),
      rect(13.6, 7.6, 26.4, 20.4, 5.6, 6.0, "slab", 1),
      box(20, 14, 2.6, 7, 3.2, "steel", 4, 0.9),
      box(20, 18.6, 2.5, 2.2, 3.0, "steel", 3),
      box(20, 14, 2.4, 9.2, 0.9, "steel", 1),
    ],
    bins: [
      { x: 16.5, z: -8, y: STOREY, table: "smelter" },
      { x: 22.6, z: 11, table: "smelter" },
    ],
    // Its guards face the pump house and the coast beyond it, away from the ways in from the POIs.
    guard: {
      name: "燃料基地の守備",
      members: [
        { kind: "grunt", x: -7, z: 0, face: E },
        { kind: "charger", x: 9, z: 14, face: E },
      ],
    },
  },
  {
    // West of the yard: where the freight line ended and trains were made up for the yard.
    // Three sidings with wagons left on them, a loading shed with a mezzanine, the yard office.
    id: "freight",
    name: "貨物操車場",
    x: -335,
    z: -700,
    boxes: [
      ...hall(0, -16, 40, 14, 7.5, {
        doors: [{ side: "s", at: -10 }, { side: "s", at: 10 }],
        hatches: [{ side: "w" }, { side: "e" }, { side: "n" }],
        windows: ["n"],
        steel: 3,
        columns: 8,
        mezz: [{ side: "n", depth: 3.2, y: 3.6, stair: 12 }],
      }),
      ...[2, 9, 16].flatMap((z) => track(-40, z, 40, z)),
      ...wagon(-22, 2, true, "box", 0),
      ...wagon(-8, 2, true, "flat", 1),
      ...wagon(24, 9, true, "hopper", 2),
      ...wagon(-26, 16, true, "box", 2),
      ...wagon(4, 16, true, "box", 1),
      ...tower(30, 27, 8, 8, 2, { doors: [["w", "s"]], windows: [["e"], ["n", "e", "s", "w"]] }),
      // Buffer stops at the sidings' west ends.
      ...[2, 9, 16].map((z) => box(-41, z, 1.0, 2.6, 1.3, "steel", 0)),
    ],
    bins: [
      { x: -6, z: -21.4, y: 3.6, table: "yard" },
      { x: 27.5, z: 27, y: STOREY, table: "yard" },
    ],
    guard: {
      name: "操車場の守備",
      members: [
        { kind: "grunt", x: 0, z: 24, face: N },
        { kind: "drone", x: -18, z: 24, face: W },
      ],
    },
  },
  {
    // West of the wreck, on the old shore: where ore came in by rail and went out by ship. An
    // open loading shed with a mezzanine, ore heaps, a crane tower climbed three storeys under its boom, the end of
    // the freight line's spur with wagons on it, the wharf office.
    id: "wharf",
    name: "荷揚げ場",
    x: -280,
    z: -965,
    boxes: [
      ...hall(0, -10, 44, 16, 9, {
        doors: [{ side: "s", at: -12 }, { side: "s", at: 12 }],
        hatches: [{ side: "w" }, { side: "e" }],
        windows: ["n"],
        steel: 0,
        columns: 8,
        mezz: [{ side: "n", depth: 3, y: 4.5, stair: 14 }],
      }),
      ...track(-30, 6, 22, 6),
      ...wagon(-16, 6, true, "hopper", 0),
      ...wagon(-1.5, 6, true, "flat", 0),
      box(-31, 6, 1.0, 2.6, 1.3, "steel", 0),
      // Ore heaps, stepped, as tall as a man and twice that.
      box(-14, 18, 10, 7, 2.2, "rock", 0),
      box(-14, 18, 6, 4, 4.0, "rock", 1),
      box(6, 19, 8, 6, 2.6, "rock", 0),
      ...lattice(26, 14, 5, 5, 3, 22),
      rect(23.5, 13.4, 42, 14.6, 20, 21, "steel", 0),
      ...building(-26, 18, 7, 6, 3.4, { doors: ["e", "n"], windows: ["w"] }),
    ],
    bins: [
      { x: -8, z: -16.5, y: 4.5, table: "wreck" },
      { x: -26, z: 18, table: "wreck" },
    ],
    // Its guards face the shed and the coast, away from the wreck and the fishing village.
    guard: {
      name: "荷揚げ場の守備",
      members: [
        { kind: "grunt", x: 2, z: 12, face: N },
        { kind: "drone", x: 16, z: 22, face: W },
      ],
    },
  },
  {
    // East of the viaduct, where the railway came down into the harbor: the locomotives' shed with
    // its tracks in through roller doors, one engine left inside and one outside, a fuel tank fed
    // by the pipeline from the fuel depot, the two-storey depot office.
    id: "engine",
    name: "保線基地",
    x: 215,
    z: -510,
    boxes: [
      ...hall(0, -6, 40, 16, 8, {
        doors: [{ side: "w", at: -3 }, { side: "w", at: 4 }],
        hatches: [{ side: "e" }, { side: "s" }],
        windows: ["n", "s"],
        steel: 3,
      }),
      ...track(-34, -9, 18, -9),
      ...track(-34, -2, 18, -2),
      ...engine(4, -9),
      ...engine(-26, -2),
      ...tank(24, 14, 3.5, 6, "w", 4),
      ...tower(-16, 14, 8, 8, 2, { doors: [["e", "s"]], windows: [["w"], ["n", "e", "s", "w"]] }),
      box(4, 14, 6.2, 2.5, 2.6, "container", 1),
      box(-35, -9, 1.0, 2.6, 1.3, "steel", 0),
      box(-35, -2, 1.0, 2.6, 1.3, "steel", 0),
    ],
    bins: [
      { x: -18.5, z: 14, y: STOREY, table: "smelter" },
      { x: 14, z: -12.5, table: "smelter" },
    ],
    // Its guards face the depot's own yard and the coast east of it, away from the road under the viaduct.
    guard: {
      name: "保線基地の守備",
      members: [
        { kind: "grunt", x: 2, z: 7, face: E },
        { kind: "charger", x: 20, z: 6, face: N },
      ],
    },
  },
  // --- the reservoir
  {
    // North of the relay's mesa, past the railway: the dam's power stepped down for the relay and
    // the works. The same yard as the harbor's substation.
    id: "eastSubstation",
    name: "東の変電所",
    x: 300,
    z: -175,
    boxes: substationYard(),
    bins: [
      { x: 6.5, z: 10, y: STOREY, table: "relay" },
      { x: -12, z: 10, table: "relay" },
    ],
    // Its guards watch the yard inside the walls, not the gates (as the harbor's).
    guard: {
      name: "東の変電所の守備",
      members: [
        { kind: "grunt", x: 0, z: 2, face: S },
        { kind: "grunt", x: 18, z: 4, face: S },
      ],
    },
  },
  {
    // Between the relay and the east coast: the pumps that lifted water for the works, the housing
    // and the water tower. A pump hall with a mezzanine, two low settling tanks, pipes between, an office.
    id: "pumps",
    name: "揚水ポンプ場",
    x: 375,
    z: 185,
    boxes: [
      ...hall(0, -8, 24, 12, 7, {
        doors: [{ side: "s", at: -5 }],
        hatches: [{ side: "w" }, { side: "e" }],
        windows: ["n"],
        steel: 3,
        mezz: [{ side: "n", depth: 3, y: 3.6, stair: 6 }],
      }),
      ...tank(-16, 14, 6, 3.2, "n", 2),
      ...tank(2, 15, 6, 3.2, "n", 2),
      rect(-16, 4.4, 10, 5.0, 2.8, 3.4, "steel", 3),
      ...[-14, -4, 6].map((x) => box(x, 4.7, 0.4, 0.4, 2.8, "steel", 2)),
      ...building(18, 12, 7, 6, 3.4, { doors: ["w", "n"], windows: ["e"] }),
    ],
    bins: [
      { x: -6, z: -12.5, y: 3.6, table: "relay" },
      { x: 18, z: 12, table: "relay" },
    ],
    // Its guards face the pump hall and the coast, away from the relay and the ranch.
    guard: {
      name: "揚水ポンプ場の守備",
      members: [
        { kind: "grunt", x: -4, z: 2, face: N },
        { kind: "charger", x: 11, z: 4, face: E },
      ],
    },
  },
  {
    // On the dry bay north of the wreck: a node of the ring come down in its crater (`NODE`,
    // `CRATERS`). Its best bins are on the core's floor under the column; its guards hold the hall's
    // floor, the core and the roof.
    id: "ringNode",
    name: "環の結節点",
    ...NODE_AT,
    boxes: ringNode(),
    // The drum, its spokes and the heap against it: the crater's rim stays off them.
    yard: [-NODE.r - 34, -NODE.r - 28, NODE.r + 20, NODE.r + 32],
    bins: [
      { x: 7, z: -7, table: "wreck" },
      { x: -7, z: 7, table: "smelter" },
      { x: 32, z: -18, y: NODE.deck, table: "wreck" },
      { x: -34, z: 14, y: NODE.h, table: "cannery" },
      { x: -66, z: 2, table: "wreck" },
    ],
    guard: {
      name: "環の結節点の守備",
      members: [
        { kind: "grunt", x: -30, z: -10, y: NODE.deck, face: S },
        { kind: "heavy", x: 0, z: 9, face: S },
        { kind: "grunt", x: 24, z: -36, y: NODE.h, face: N },
      ],
    },
  },
  {
    // West of the node: the dock town round its freight station (`TOWN`), its viaduct the way
    // round it at roof height. Its bins are up the harbor master's tower, on the station's
    // mezzanine, in the market and up the houses; its guards walk the streets under the viaduct.
    id: "harborTown",
    name: "波止場町",
    ...TOWN_AT,
    boxes: harborTown(),
    yard: [-84, -74, 84, 74],
    bins: [
      { x: -65, z: -50, y: 11 * STOREY, table: "smelter" },
      { x: 15.5, z: 4, y: 4.5, table: "yard" },
      { x: 0, z: 48, table: "cannery" },
      { x: -71, z: 2, y: STOREY, table: "yard" },
      { x: -50, z: 40, y: 5 * STOREY, table: "wreck" },
      { x: 45, z: -55, y: 4 * STOREY, table: "smelter" },
      { x: 48.5, z: 44, y: 3 * STOREY, table: "wreck" },
    ],
    guard: {
      name: "波止場町の見回り",
      members: [
        { kind: "grunt", x: -21, z: 40, face: N },
        { kind: "charger", x: -21, z: 42, face: N },
        { kind: "grunt", x: 0, z: -19, face: W },
      ],
      // The street inside the viaduct's west run, clear of its piers and of the flights at its corners.
      patrol: [{ x: -21, z: 40 }, { x: -21, z: -19 }, { x: 0, z: -19 }, { x: -21, z: -19 }, { x: -21, z: 19 }, { x: 0, z: 19 }, { x: -21, z: 19 }],
    },
  },
];

/**
 * A town: where the base's people lived, built along a street as a town is, its houses facing the
 * road, shops across from them, a filling station on the corner and a side street off the main
 * one, with a squad walking its streets. Each building (a group of boxes) stands at the level of
 * the ground under its own middle, so the town follows the lie of the land and its streets are the
 * open ground between; a bin names the building it is in.
 */
interface Town {
  name: string;
  x: number;
  z: number;
  /** Its buildings, each written round the town's middle on ground at 0. */
  buildings: Box[][];
  bins: { building: number; x: number; z: number; y?: number; table: PoiId }[];
  /** Written in the town's frame; its members stand on the ground. */
  guard: Squad;
}

const TOWN_FRAMES: Town[] = [
  {
    // On the lakebed's south shore, the ring road its main street (z about -8 in its frame), the
    // side street south off it at x = 3 (`STREETS`' 町の横通り).
    name: "湖畔の町",
    x: -55,
    z: 245,
    buildings: [
      // North of the main street: a row of two-storey houses, their doors on the street, a small
      // square, and the block of flats the town is seen by.
      rowHouses(-38, -19.5, 5, 8, 10, 2),
      [box(7, -20, 2.4, 2.4, 0.8, "wall", 1), box(4, -14.5, 2.2, 0.6, 0.5, "crate"), box(10, -14.5, 2.2, 0.6, 0.5, "crate")],
      tower(24, -19.5, 14, 10, 3, { doors: [["s", "w"]], windows: [["e"], ["n", "e", "s", "w"], ["n", "e", "s", "w"]] }),
      // South of it: a row of shops, their doors on the street, outside stairs up to two roofs.
      ...[-34, -25, -16, -7].map((x, i) => building(x, 5, 8, 9, 3.6, { doors: ["n"], windows: ["s"], ...(i % 2 === 0 ? { roof: "s" as const } : {}) })),
      // The filling station on the corner: a canopy over two pumps, the kiosk behind.
      [
        ...[[16, 0], [30, 0], [16, 10], [30, 10]].map(([x, z]) => box(x, z, 0.4, 0.4, 5.2, "steel", 2)),
        rect(15.5, -0.5, 30.5, 10.5, 5.2, 5.7, "slab", 1),
        box(20, 5, 1.0, 1.6, 1.8, "steel", 3),
        box(26, 5, 1.0, 1.6, 1.8, "steel", 3),
      ],
      building(23, 18, 10, 6, 3.4, { doors: ["n", "w"], windows: ["e"] }),
      // Along the side street: a house each side, a yard wall behind one.
      [...tower(-10, 30, 10, 8, 2, { doors: [["e", "s"]], windows: [["w"], ["n", "e", "w"]] }), rect(-16, 37, -4, 37.4, 0, 1.6, "wall", 1)],
      building(16, 32, 9, 8, 3.4, { doors: ["w"], windows: ["e", "s"] }),
    ],
    bins: [
      { building: 2, x: 19, z: -19.5, y: STOREY * 2, table: "supply" },
      { building: 4, x: -25, z: 5, table: "supply" },
      { building: 8, x: 23, z: 18, table: "quarry" },
      { building: 9, x: -12.5, z: 30, y: STOREY, table: "quarry" },
    ],
    // A pair walking the main street and the side street.
    guard: {
      name: "町の見回り",
      members: [
        { kind: "grunt", x: -40, z: -6, face: E },
        { kind: "charger", x: -38.6, z: -4.6, face: E },
      ],
      patrol: [{ x: -40, z: -6 }, { x: 36, z: -6 }, { x: 3, z: -6 }, { x: 3, z: 40 }, { x: 3, z: -6 }],
    },
  },
];

/** The towns placed: each building at the level of the ground under its middle, the bins in theirs. */
const TOWNS = TOWN_FRAMES.map((t) => {
  const levels = t.buildings.map((b) => {
    const xs = b.flatMap((q) => [q.x0, q.x1]);
    const zs = b.flatMap((q) => [q.z0, q.z1]);
    return floorLevel(t.x + (Math.min(...xs) + Math.max(...xs)) / 2, t.z + (Math.min(...zs) + Math.max(...zs)) / 2);
  });
  return {
    ...t,
    boxes: t.buildings.flatMap((b, k) => onLevel(levels[k], place(t.x, t.z, b))),
    bins: t.bins.map((b) => ({ x: b.x + t.x, z: b.z + t.z, y: levels[b.building] + (b.y ?? 0), table: b.table })),
  };
});

/**
 * Squads between the POIs. Beating them is optional. Most of the ground between the POIs is
 * quiet: one squad holds the drowned town, and a few walk the roads and the open ground
 * between the areas, met on the way rather than found at a post.
 */
export const ROAMERS: Squad[] = (
  [
    // The drowned town, in the heart's frame: a lookout at the church door and a walker round its
    // streets, both on the mud where they can be fought from the ground.
    ["heart", { name: "教会の見張り", members: [{ kind: "grunt", x: -12, z: 24, face: S }] }],
    [
      "heart",
      {
        name: "旧市街の見回り",
        members: [{ kind: "grunt", x: 0, z: 22, face: E }],
        patrol: [{ x: 0, z: 22 }, { x: 0, z: -32 }, { x: 50, z: -32 }, { x: 50, z: 0 }],
      },
    ],
    // Across the open ground between the areas, in the world's coordinates.
    [
      null,
      {
        name: "西の野の巡回",
        roam: true,
        members: [{ kind: "grunt", x: -150, z: 140 }, { kind: "drone", x: -148, z: 142 }],
        patrol: [{ x: -150, z: 140 }, { x: -190, z: 80 }, { x: -150, z: 20 }, { x: -190, z: 80 }],
      },
    ],
    [
      null,
      {
        name: "東の野の巡回",
        roam: true,
        members: [{ kind: "grunt", x: 140, z: 60 }, { kind: "charger", x: 141.4, z: 61.4 }],
        patrol: [{ x: 140, z: 60 }, { x: 160, z: 120 }, { x: 140, z: 60 }, { x: 150, z: 10 }],
      },
    ],
    // Between the regions.
    [
      null,
      {
        name: "峠道の巡回",
        roam: true,
        members: [{ kind: "grunt", x: -60, z: -230 }, { kind: "drone", x: -58, z: -228 }],
        patrol: [{ x: -60, z: -230 }, { x: -90, z: -350 }, { x: -96, z: -430 }, { x: -90, z: -350 }],
      },
    ],
    // The harbor.
    [
      null,
      {
        name: "高架下の巡回",
        roam: true,
        members: [{ kind: "grunt", x: 164, z: -436 }, { kind: "charger", x: 162.6, z: -434.6 }],
        patrol: [{ x: 164, z: -436 }, { x: 164, z: -611 }, { x: 25, z: -610 }, { x: 164, z: -611 }],
      },
    ],
    [
      "bay",
      {
        name: "塩田の巡回",
        roam: true,
        members: [{ kind: "grunt", x: -40, z: -480 }, { kind: "drone", x: -36, z: -482 }],
        patrol: [{ x: -40, z: -480 }, { x: 60, z: -480 }, { x: 60, z: -518 }, { x: -40, z: -518 }],
      },
    ],
  ] satisfies [AreaId | null, Squad][]
)
  .map(([a, sq]) => (a ? placeSquad(sq, AREA[a][0], AREA[a][1]) : placeSquad(sq, 0, 0)))
  .concat(
    // Each outpost's guard stands on its outpost's ground, flat at the level under its middle (as `HAMLETS`).
    OUTPOSTS.flatMap((o) => {
      if (!o.guard) return [];
      const level = floorLevel(o.x, o.z);
      const members = o.guard.members.map((m) => ({ ...m, x: m.x + o.x, z: m.z + o.z, y: level + (m.y ?? 0) }));
      return [{ ...o.guard, members, patrol: o.guard.patrol?.map((q) => ({ x: q.x + o.x, z: q.z + o.z })) }];
    }),
    // Each town's guard walks its streets, on the ground as a roamer does.
    TOWN_FRAMES.map((t) => placeSquad(t.guard, t.x, t.z)),
  );

/**
 * Drone packs (`PACK` in config.ts), in the world's coordinates: each flies its loop over the open
 * ground between the POIs and along the roads, clear of every POI's own ground, and is met on the
 * way from one POI to the next. A raid starts each at one of its waypoints far from the player,
 * so the members' places here only say how many there are and of what kind.
 */
export const PACKS: Squad[] = [
  // The reservoir: the ground south of the lakebed that the ways between the quarry, the supply
  // depot and the relay share, its west half with the quarry's side and its east half with the
  // relay's side up to the landing pad; and an arc north of the pad.
  {
    name: "西の野のドローン群",
    members: [{ kind: "drone", x: -200, z: 260 }, { kind: "drone", x: -200, z: 260 }],
    patrol: [{ x: -200, z: 260 }, { x: -60, z: 250 }, { x: -110, z: 140 }, { x: -185, z: 105 }],
  },
  {
    name: "東の野のドローン群",
    members: [{ kind: "drone", x: 60, z: 250 }, { kind: "drone", x: 60, z: 250 }],
    patrol: [{ x: 60, z: 250 }, { x: 200, z: 230 }, { x: 170, z: 110 }, { x: 140, z: -40 }, { x: 110, z: 120 }],
  },
  {
    name: "発着場の北のドローン群",
    members: [{ kind: "drone", x: -200, z: 0 }, { kind: "drone", x: -200, z: 0 }],
    patrol: [{ x: -200, z: 0 }, { x: -130, z: -170 }, { x: 60, z: -230 }, { x: 190, z: -110 }, { x: 60, z: -230 }, { x: -130, z: -170 }],
  },
  // The harbor: over the ground between the yard and the smelter, and round the wreck.
  {
    name: "港の野のドローン群",
    members: [{ kind: "drone", x: -90, z: -640 }, { kind: "drone", x: -90, z: -640 }],
    patrol: [{ x: -90, z: -640 }, { x: -110, z: -780 }, { x: 100, z: -730 }, { x: 90, z: -640 }],
  },
  {
    name: "湾のドローン群",
    members: [{ kind: "drone", x: -200, z: -860 }, { kind: "drone", x: -200, z: -860 }],
    patrol: [{ x: -250, z: -960 }, { x: -130, z: -1030 }, { x: 60, z: -1030 }, { x: 40, z: -880 }, { x: 60, z: -1030 }, { x: -130, z: -1030 }],
  },
  // The machine city: across the blocks north of the high-rise district and up the east street to
  // its north end and back, clear of the city's POIs and the power plant.
  {
    name: "街のドローン群",
    members: [{ kind: "drone", x: 810, z: -200 }, { kind: "drone", x: 810, z: -200 }],
    patrol: [{ x: 810, z: -200 }, { x: 936, z: -240 }, { x: 936, z: -720 }, { x: 936, z: -240 }],
  },
  // The launch site: up the plateau's west side north of the crawlerway, across the runway's middle
  // and back round the north, clear of the control centre, the assembly building and the pad.
  {
    name: "台地のドローン群",
    members: [{ kind: "drone", x: -1150, z: 100 }, { kind: "drone", x: -1150, z: 100 }],
    patrol: [{ x: -1150, z: 100 }, { x: -990, z: -40 }, { x: -960, z: -300 }, { x: -1150, z: -250 }],
  },
];

/** Stable names for the outposts (`OUTPOSTS`): places to loot with a guard squad of their own, not nodes of the front. */
export type OutpostId = "substation" | "harborFuel" | "freight" | "wharf" | "engine" | "eastSubstation" | "pumps" | "ringNode" | "harborTown";

/** The robots' two factions (see FACTION): the network (網) and the rogues that broke off it (野良機). */
export type Faction = "net" | "rogue";

/** An outpost as the factions see it: where it stands, its region, and the name of the squad that holds it. */
export interface OutpostSite {
  id: OutpostId;
  name: string;
  region: RegionId;
  x: number;
  z: number;
  guard: string;
}

/**
 * The regions by id, in the order the base offers them. A note's `{pois}` is the number of its POIs
 * (`POI_DEFS`).
 */
const REGION_DEFS: { [K in RegionId]: Omit<Region, "id" | "pois"> } = {
  reservoir: { name: "ダム湖", note: "干上がったダム湖の島。拠点 {pois} つ、発着場にタイタン", home: true, entries: ["beach", "checkpoint", "jetty"], exits: ["ship"], label: { x: -330, z: 300 }, bounds: { x0: -600, z0: -340, x1: 600, z1: WORLD.z1 } },
  harbor: { name: "港湾地帯", note: "干上がった湾の港。拠点 {pois} つ、どこにもヘビーがいる", entries: ["outskirts", "quay", "shore"], reach: [{ from: "reservoir", by: "峠道", to: "outskirts" }, { from: "reservoir", by: "鉄橋", to: "outskirts" }], exits: ["boat"], label: { x: -250, z: -520 }, bounds: { x0: -600, z0: WORLD.z0, x1: 600, z1: -380 } },
  city: { name: "機械都市", note: "海峡の向こうの機械仕掛けの街。拠点 {pois} つ", entries: ["bridgehead", "railyard"], reach: [{ from: "reservoir", by: "海峡の道路橋", to: "bridgehead" }, { from: "harbor", by: "海峡の鉄道橋", to: "railyard" }], exits: ["plaza"], label: { x: 870, z: -330 }, bounds: { x0: 620, z0: WORLD.z0, x1: WORLD.x1, z1: WORLD.z1 }, ground: true },
  launch: { name: "発射場", note: "渓谷の向こうの台地にある発射場。拠点 {pois} つ", entries: ["railhead", "cutting"], reach: [{ from: "reservoir", by: "渓谷の鉄道橋", to: "railhead" }, { from: "reservoir", by: "渓谷の切り通し", to: "cutting" }], exits: ["runway"], label: { x: -930, z: 20 }, bounds: { x0: WORLD.x0, z0: -600, x1: -575, z1: 620 }, ground: true },
};

/**
 * The id of the region a point lies in (`regionHere()`): that of a region whose bounds are its
 * ground (`Region.ground`) and hold it, else that of the nearest POI of the other regions.
 */
function regionIdHere(at: { x: number; z: number }): RegionId {
  const inside = (b: Region["bounds"]) => at.x >= b.x0 && at.x <= b.x1 && at.z >= b.z0 && at.z <= b.z1;
  for (const id of Object.keys(REGION_DEFS) as RegionId[]) {
    const r: Omit<Region, "id" | "pois"> = REGION_DEFS[id];
    if (r.ground && inside(r.bounds)) return id;
  }
  let best: Poi | undefined;
  for (const p of POIS) {
    const r: Omit<Region, "id" | "pois"> = REGION_DEFS[POI_DEFS[p.id].region];
    if (r.ground) continue;
    if (!best || hypot2(p.x - at.x, p.z - at.z) < hypot2(best.x - at.x, best.z - at.z)) best = p;
  }
  return POI_DEFS[(best ?? POIS[0]).id].region;
}

export const OUTPOST_SITES: OutpostSite[] = OUTPOSTS.map((o) => ({
  id: o.id!,
  name: o.name,
  region: regionIdHere(o),
  x: o.x,
  z: o.z,
  guard: o.guard?.name ?? "",
}));

export const outpostSite = (id: OutpostId): OutpostSite => OUTPOST_SITES.find((o) => o.id === id) ?? OUTPOST_SITES[0];

/**
 * Squads that walk out between the POIs, outposts and roads (`STREETS`) rather than hold a post,
 * in the world's coordinates. Each walks its `nodes` out and back by the ground's way (hunt.ts's
 * `walkLine()`), so a node is a place on its walk (a junction, an outpost's gate, a POI's way
 * in), not a straight leg. A beat is walked by squads of a POI's garrison (`from`): about half of
 * each POI's strength, so a POI is a smaller fight and the ground between is where most squads
 * are met. A patrol walks a road; a convoy, heavier, walks the network's nodes from one end of the
 * region to the other. A round is a pair whose walk runs through POIs' grounds, past their posts
 * and bins, so a player looting there meets walkers; like a beat it comes to gunfire only as
 * near as a post would, so it does not pile onto every fight at the POIs it passes. Rogue walks
 * (`faction: "rogue"`) are the rogues': those with `rank` while
 * the enemy is weak enough (`ROGUE.patrols`), the others in every raid.
 */
export interface Mobile {
  name: string;
  kind: "beat" | "patrol" | "convoy" | "round";
  faction: Faction;
  region: RegionId;
  /** A beat: the POI whose garrison squad (by name) walks it. */
  from?: { poi: PoiId; squad: string };
  /** A patrol's or convoy's members. */
  members?: EnemyKind[];
  rank?: number;
  nodes: (readonly [number, number])[];
}

export const MOBILES: Mobile[] = [
  // --- the reservoir: the ring of roads south of the lakebed, the mesa's foot, the ways north-west.
  { name: "補給所の北の巡回", kind: "beat", faction: "net", region: "reservoir", from: { poi: "supply", squad: "組立棟東" }, nodes: [[0, 296], [0, 236], [88, 204], [160, 205]] },
  { name: "湖畔の巡回", kind: "beat", faction: "net", region: "reservoir", from: { poi: "supply", squad: "砂丘" }, nodes: [[0, 296], [0, 236], [-110, 238]] },
  { name: "西の環状路の巡回", kind: "beat", faction: "net", region: "reservoir", from: { poi: "quarry", squad: "坂上" }, nodes: [[-110, 238], [-170, 110], [-265, 10]] },
  { name: "北西の道の巡回", kind: "beat", faction: "net", region: "reservoir", from: { poi: "quarry", squad: "掘削機" }, nodes: [[-265, 10], [-209, -77], [-215, -95]] },
  { name: "台地の麓の巡回", kind: "beat", faction: "net", region: "reservoir", from: { poi: "relay", squad: "大皿" }, nodes: [[125, 75], [200, 108], [187, 32], [210, -50]] },
  { name: "台地の東の巡回", kind: "beat", faction: "net", region: "reservoir", from: { poi: "relay", squad: "南東の縁" }, nodes: [[210, -50], [271, -148], [360, -60]] },
  { name: "環状路の警邏", kind: "patrol", faction: "net", region: "reservoir", members: ["grunt", "drone"], nodes: [[0, 236], [88, 204], [250, 205], [200, 108]] },
  { name: "補給の車列", kind: "convoy", faction: "net", region: "reservoir", members: ["heavy", "grunt", "drone"], nodes: [[0, 296], [0, 236], [88, 204], [250, 205], [200, 108], [187, 32], [210, -50], [271, -148]] },
  { name: "ポンプ場の野良機", kind: "patrol", faction: "rogue", region: "reservoir", members: ["grunt", "charger"], nodes: [[342, 190], [309, 191], [250, 205], [200, 108]] },
  { name: "変電所の野良機", kind: "patrol", faction: "rogue", region: "reservoir", members: ["grunt", "grunt"], nodes: [[271, -148], [210, -50], [187, 32]] },
  { name: "西の野良機", kind: "patrol", faction: "rogue", region: "reservoir", rank: 0, members: ["grunt", "drone"], nodes: [[-170, -40], [-117, 274]] },
  { name: "湖畔の野良機", kind: "patrol", faction: "rogue", region: "reservoir", rank: 1, members: ["grunt", "charger"], nodes: [[-117, 274], [-190, 470]] },
  { name: "東の野良機", kind: "patrol", faction: "rogue", region: "reservoir", rank: 2, members: ["grunt", "grunt"], nodes: [[116, 230], [270, 320]] },
  // Pairs whose walks run through the POIs' grounds, past the posts and bins, so a player looting meets walkers.
  { name: "補給所を抜ける警邏", kind: "round", faction: "net", region: "reservoir", members: ["grunt", "drone"], nodes: [[-110, 238], [-50, 411], [24, 504], [0, 534], [74, 438], [88, 204]] },
  { name: "採掘場を抜ける警邏", kind: "round", faction: "net", region: "reservoir", members: ["grunt", "drone"], nodes: [[-265, 10], [-290, 60], [-352, 118], [-235, 150], [-170, 110]] },
  { name: "浜の道の警邏", kind: "round", faction: "net", region: "reservoir", members: ["grunt", "drone"], nodes: [[20, 585], [0, 534], [24, 504], [-50, 411], [-110, 238]] },
  { name: "湖底の町の警邏", kind: "round", faction: "net", region: "reservoir", members: ["grunt", "charger"], nodes: [[-52, 238], [-52, 290], [0, 296], [0, 236], [88, 204]] },
  { name: "採掘穴の警邏", kind: "round", faction: "net", region: "reservoir", members: ["grunt", "drone"], nodes: [[-268, 116], [-316, 116], [-348, 142], [-254, 168]] },
  { name: "発着場の北の警邏", kind: "round", faction: "net", region: "reservoir", members: ["grunt", "drone"], nodes: [[0, -64], [-105, -90], [-215, -95], [-265, 10]] },
  { name: "廃村の外れの警邏", kind: "round", faction: "net", region: "reservoir", members: ["grunt", "drone"], nodes: [[-265, 10], [-215, -95], [-345, -88]] },
  { name: "東の環状路の警邏", kind: "round", faction: "net", region: "reservoir", members: ["grunt", "drone"], nodes: [[0, 236], [88, 204], [250, 205], [200, 108], [187, 32]] },
  // --- the harbor: the yard's, the smelter's and the wreck's roads, the town, the wharf.
  { name: "難破船の西の巡回", kind: "beat", faction: "net", region: "harbor", from: { poi: "wreck", squad: "北の浜" }, nodes: [[-63, -943], [-117, -973], [-245, -965]] },
  { name: "難破船の北の巡回", kind: "beat", faction: "net", region: "harbor", from: { poi: "wreck", squad: "舳先" }, nodes: [[-63, -943], [-67, -800], [-67, -760]] },
  { name: "操車場の道の巡回", kind: "beat", faction: "net", region: "harbor", from: { poi: "yard", squad: "北の列" }, nodes: [[-167, -690], [-240, -680], [-335, -665]] },
  { name: "信号所の巡回", kind: "beat", faction: "net", region: "harbor", from: { poi: "yard", squad: "東の列" }, nodes: [[-167, -690], [-61, -745], [40, -620]] },
  { name: "変電所の通りの巡回", kind: "beat", faction: "net", region: "harbor", from: { poi: "smelter", squad: "裏手" }, nodes: [[166, -697], [105, -675], [40, -620]] },
  { name: "燃料基地への道の巡回", kind: "beat", faction: "net", region: "harbor", from: { poi: "smelter", squad: "北東" }, nodes: [[205, -735], [275, -763]] },
  { name: "港町の警邏", kind: "patrol", faction: "net", region: "harbor", members: ["grunt", "drone"], nodes: [[40, -590], [240, -625], [215, -540]] },
  { name: "燃料基地の野良機", kind: "patrol", faction: "rogue", region: "harbor", members: ["grunt", "grunt", "charger"], nodes: [[315, -750], [262, -845], [235, -890]] },
  { name: "荷揚げ場の野良機", kind: "patrol", faction: "rogue", region: "harbor", members: ["grunt", "grunt", "drone"], nodes: [[-245, -965], [-287, -925], [-300, -815]] },
  { name: "保線基地の野良機", kind: "patrol", faction: "rogue", region: "harbor", members: ["grunt", "charger"], nodes: [[215, -540], [240, -625], [205, -735]] },
  { name: "操車場の野良機", kind: "patrol", faction: "rogue", region: "harbor", members: ["grunt", "grunt"], nodes: [[-335, -665], [-300, -815]] },
  { name: "漁村の野良機", kind: "patrol", faction: "rogue", region: "harbor", rank: 0, members: ["grunt", "charger"], nodes: [[-277, -835], [-281, -588]] },
  { name: "港町の野良機", kind: "patrol", faction: "rogue", region: "harbor", rank: 1, members: ["grunt", "grunt"], nodes: [[240, -625], [264, -864]] },
  { name: "丘の野良機", kind: "patrol", faction: "rogue", region: "harbor", rank: 2, members: ["grunt", "drone"], nodes: [[240, -625], [105, -675], [166, -697]] },
  { name: "ヤードを抜ける警邏", kind: "round", faction: "net", region: "harbor", members: ["grunt", "drone"], nodes: [[-167, -690], [-218, -693], [-172, -723], [-160, -753], [-61, -745]] },
  { name: "製錬所を抜ける警邏", kind: "round", faction: "net", region: "harbor", members: ["grunt", "drone"], nodes: [[105, -675], [166, -697], [152, -717], [158, -779], [198, -765], [205, -735]] },
  { name: "難破船の浜の警邏", kind: "round", faction: "net", region: "harbor", members: ["grunt", "drone"], nodes: [[-245, -965], [-28, -984], [-20, -943], [-4, -932], [110, -955]] },
  { name: "塩田の警邏", kind: "round", faction: "net", region: "harbor", members: ["grunt", "charger"], nodes: [[45, -675], [-61, -745], [-67, -800], [-63, -943]] },
  // --- the machine city: down the middles of its streets, so they pass between the elevated line's pillars.
  { name: "大通りの警邏", kind: "patrol", faction: "net", region: "city", members: ["grunt", "drone"], nodes: [[804, -152], [936, -152], [936, -570]] },
  { name: "橋の野良機", kind: "patrol", faction: "rogue", region: "city", rank: 2, members: ["grunt", "charger"], nodes: [[740, -570], [804, -570], [804, -152]] },
  // --- the launch site: down the plateau's east side between the control centre and the assembly
  // building, and across its south-east past the fuel depot, both well out from the two crossings.
  { name: "台地の警邏", kind: "patrol", faction: "net", region: "launch", members: ["grunt", "drone"], nodes: [[-880, -110], [-900, 30], [-940, 90]] },
  { name: "渓谷の野良機", kind: "patrol", faction: "rogue", region: "launch", rank: 2, members: ["grunt", "charger"], nodes: [[-760, 330], [-820, 450], [-900, 515]] },
];

export type RegionId = "reservoir" | "harbor" | "city" | "launch";

export type EntryId = "beach" | "checkpoint" | "jetty" | "outskirts" | "quay" | "shore" | "bridgehead" | "railyard" | "railhead" | "cutting";

/**
 * A way into a region on foot, out on its open ground: a raid that does not start at a depot
 * begins here, with the teammate beside the player, facing in. Each is out of every robot's
 * sight for the first seconds (`checkEntries` in the sim gate holds them to it), and a walk
 * from the nearest POI.
 */
export interface Entry {
  id: EntryId;
  region: RegionId;
  name: string;
  x: number;
  z: number;
  /** Facing in (0 = north / -z). */
  yaw: number;
}

export const ENTRIES: Entry[] = [
  { id: "beach", region: "reservoir", name: "南の浜", x: 20, z: 590, yaw: 0 },
  { id: "checkpoint", region: "reservoir", name: "東の検問道", x: 470, z: -30, yaw: -Math.PI / 2 },
  { id: "jetty", region: "reservoir", name: "西の釣り桟橋", x: -520, z: 140, yaw: Math.PI / 2 },
  { id: "outskirts", region: "harbor", name: "港町の外れ", x: 40, z: -500, yaw: 0 },
  { id: "quay", region: "harbor", name: "埠頭の東の道", x: 215, z: -940, yaw: -Math.PI / 2 },
  { id: "shore", region: "harbor", name: "西の漁村の浜", x: -340, z: -820, yaw: Math.PI / 2 },
  { id: "bridgehead", region: "city", name: "橋のたもと", x: 680, z: 4, yaw: Math.PI / 2 },
  { id: "railyard", region: "city", name: "貨物ヤード", x: 700, z: -640, yaw: Math.PI / 2 },
  { id: "railhead", region: "launch", name: "鉄道橋の西詰", x: -688, z: 42, yaw: -Math.PI / 2 },
  { id: "cutting", region: "launch", name: "切り通しの上", x: -728, z: -102, yaw: -Math.PI / 2 },
];

export const entryOf = (id: EntryId): Entry => ENTRIES.find((e) => e.id === id) ?? ENTRIES[0];

/**
 * The regions a raid can start in. Each holds its own POIs, ways off and ways in; the pass road
 * and the railway join them, so a raid may cross from one to the other on foot.
 */
export interface Region {
  id: RegionId;
  name: string;
  /** A line for the base's start choice. */
  note: string;
  /** Its ways in on foot (`ENTRIES`), the first of them the one offered first. */
  entries: EntryId[];
  /**
   * The crossings a raid walks from a neighbouring region (`from`) over `by` to one of this
   * region's ways in (`to`): learning a way in so opens the region to start in. The departure names
   * them while the region is locked; the home region, known from the start, has none.
   */
  reach?: { from: RegionId; by: string; to: EntryId }[];
  /** Its POIs (those whose `POI_DEFS` name it), in `POIS` order. */
  pois: PoiId[];
  exits: ExtractId[];
  /** Where the world map writes the region's name, large and faint under everything. */
  label: { x: number; z: number };
  /** The part of the world the map frames when it shows this region: its land, its ways in and the ends of the ways out of it. */
  bounds: { x0: number; z0: number; x1: number; z1: number };
  /** The region the camp stands in (`HOME_REGION`): the one a new profile starts in. */
  home?: true;
  /**
   * Its bounds are its ground: every point in them is its, whichever POI is nearest, and its POIs
   * claim no point outside them. A region across a natural border (the dried strait) is written so,
   * where the nearest POI would reach over the border.
   */
  ground?: true;
}

export const REGIONS: Region[] = (Object.keys(REGION_DEFS) as RegionId[]).map((id) => {
  const pois = POI_IDS.filter((p) => POI_DEFS[p].region === id);
  return { id, ...REGION_DEFS[id], note: REGION_DEFS[id].note.replace("{pois}", String(pois.length)), pois };
});

/** The region the camp stands in: the one region written `home`. */
export const HOME_REGION: Region = (() => {
  const homes = REGIONS.filter((r) => r.home);
  if (homes.length !== 1) throw new Error(`one region must be home, not ${homes.length}`);
  return homes[0];
})();

export const regionOf = (id: RegionId): Region => REGIONS.find((r) => r.id === id) ?? REGIONS[0];

/** The region a POI belongs to. */
export const poiRegion = (id: PoiId): Region => regionOf(POI_DEFS[id].region);

/** The region a point lies in: that of the nearest POI. */
export const regionHere = (at: { x: number; z: number }): Region => regionOf(regionIdHere(at));

/**
 * A small settlement out on the open ground between the areas: a few buildings to look into
 * and fight round, and a bin or two. No robots post at a hamlet; the roads' patrols and the
 * reinforcements pass by. An outpost (`OUTPOSTS`) is a larger one with a squad of its own.
 */
interface Hamlet {
  /** An outpost's stable name (`OutpostId`). */
  id?: OutpostId;
  name: string;
  x: number;
  z: number;
  /** Its boxes, written round (0, 0) on ground at 0. */
  boxes: Box[];
  /** Its bins in the same frame, with the POI whose loot table each uses. */
  bins: { x: number; z: number; y?: number; table: PoiId }[];
  /** An outpost's squad, written in the same frame (`OUTPOSTS`); a hamlet has none. */
  guard?: Squad;
  /** The ground an outpost presses flat and is walked at its level (`FlatShape.walked`), x0, z0, x1, z1 in its frame, given where it is not all round its boxes (the ring's node: its drum, not its crater's rim). */
  yard?: [number, number, number, number];
}

/**
 * The launch site's wayside places (docs/ringfall/world-rebuild.md, stage 2): small unnamed
 * places on the walks between its POIs, one about every 150 m where no bin stood within 30 m of
 * the way, each the launch site's own kind of thing and none like another, after the huts and
 * yards Apex leaves on the ground between its named places (a building or a big piece to fight
 * round and a bin or two). Written in the launch site's frame, each round its own middle on
 * ground at 0, and placed as hamlets (`HAMLET_FRAMES`), flat at the level under its middle.
 */
const LAUNCH_WAYSIDE: Hamlet[] = [
  // Between the assembly building and the radar: a stage section laid down on its cradles, the
  // contractor's office in a container, cable drums.
  at("launch", {
    name: "段の仮置き場",
    x: -17,
    z: 24,
    boxes: [
      ...lyingTank(-9, 9, 0, 2.7, 0.9, 0),
      box(4, -8, 6.2, 2.5, 2.6, "container", 2),
      ...cableDrum(-6, -7),
      ...cableDrum(-3.4, -8.2),
      box(-11, 6, 2.6, 1.2, 1.1, "prop", PROP.pallets),
    ],
    bins: [{ x: 4, z: -5.6, table: "assembly" }],
  }),
  // A blast shelter: a concrete room under earth banked in two steps on three sides (climbed onto
  // its roof), its door to the east behind a blast wall.
  at("launch", {
    name: "退避壕",
    x: -20,
    z: -95,
    boxes: [
      ...walls(0, 0, 6, 4, 0, 2.7, ["e"], [], HOUSE),
      box(0, 0, 6, 4, 3.0, "slab", 1, 2.7),
      rect(-9, -6, -3, 6, 0, 1.4, "rock", 0),
      rect(-3, -6, 4, -2, 0, 1.4, "rock", 0),
      rect(-3, 2, 4, 6, 0, 1.4, "rock", 0),
      rect(-7.4, -4.4, -3, 4.4, 1.4, 2.8, "rock", 0),
      rect(-3, -4.4, 2.6, -2, 1.4, 2.8, "rock", 0),
      rect(-3, 2, 2.6, 4.4, 1.4, 2.8, "rock", 0),
      box(7, 0, 0.8, 5.4, 2.4, "wall", 1),
    ],
    bins: [{ x: -1.5, z: 0, table: "radar" }],
  }),
  // A cable junction: the vault's concrete lid, a hut over its hatch, cable trays on posts running
  // off north and south, drums of cable.
  at("launch", {
    name: "ケーブルの中継所",
    x: -37,
    z: -220,
    boxes: [
      box(0, 0, 9, 6, 1.1, "wall", 1),
      ...walls(-1.5, 0, 4, 4, 1.1, 3.8, ["e"], ["w"], HOUSE),
      box(-1.5, 0, 4, 4, 4.1, "slab", 1, 3.8),
      ...[-18, -13, -8, 8, 13, 18].map((z) => box(2.5, z, 0.3, 0.3, 2.6, "steel", 2)),
      rect(2.1, -18.2, 2.9, -4, 2.3, 2.6, "steel", 2),
      rect(2.1, 4, 2.9, 18.2, 2.3, 2.6, "steel", 2),
      ...cableDrum(-6, 6),
      ...cableDrum(-3.4, 7.2),
      ...cableDrum(-7, -6.5),
    ],
    bins: [{ x: 3, z: 4.2, table: "radar" }],
  }),
  // A generator park by the way to the control centre: two generator trailers, a light tower,
  // cable drums.
  at("launch", {
    name: "電源車の溜まり",
    x: 180,
    z: -145,
    boxes: [
      box(-4, -3, 7.5, 2.6, 3.0, "steel", 2),
      box(4.5, 3.5, 2.6, 7.5, 3.0, "steel", 3),
      box(-4, 4, 0.5, 0.5, 9, "steel", 1),
      box(-4, 4, 2.4, 0.6, 9.6, "steel", 2, 8.8),
      ...cableDrum(1, -7),
      ...cableDrum(-8.5, 1.5),
    ],
    bins: [{ x: 0, z: 1, table: "control" }],
  }),
  // A checkpoint on the way from the fuel depot: blast walls in a chicane across the way and the
  // guard's booth.
  at("launch", {
    name: "防爆壁の検問",
    x: 158,
    z: 100,
    boxes: [
      ...blastWalls(true, -11, 1, -5, 3, -5),
      ...blastWalls(true, -1, 11, 5, 3),
      ...building(9, -9, 3.4, 3.4, 2.9, { doors: ["s"], windows: ["n", "w"] }),
      box(-8, 9, 2.4, 0.6, 1.0, "prop", PROP.barrier),
    ],
    bins: [{ x: 9, z: -6, table: "fuel" }],
  }),
  // At the rail bridge's west end: the track gang's hut, concrete sleepers stacked, a rail trolley.
  at("launch", {
    name: "保線小屋",
    x: 230,
    z: 20,
    boxes: [
      ...building(0, 0, 8, 5, 3.2, { doors: ["e", "w"], windows: ["s"] }),
      box(-3, -6.5, 2.6, 2.2, 1.2, "wall", 1),
      box(0.2, -6.5, 2.6, 2.2, 0.8, "wall", 1),
      box(3.4, -6.5, 2.6, 2.2, 1.6, "wall", 1),
      box(7, 5, 3, 2, 1.0, "steel", 2),
    ],
    bins: [{ x: -1.5, z: 0.5, table: "fuel" }],
  }),
  // On the canyon's floor by the road cut: a stream gauge's hut on stilts, the gauge's post, rocks
  // come down from the walls.
  at("launch", {
    name: "水位観測所",
    x: 320,
    z: -82,
    boxes: [
      ...[[-2.7, -2.2], [2.7, -2.2], [-2.7, 2.2], [2.7, 2.2]].map(([x, z]) => box(x, z, 0.4, 0.4, 2.4, "steel", 2)),
      rect(-3, -2.5, 3, 2.5, 2.4, 2.7, "slab", 1),
      ...walls(-0.4, 0, 4.4, 4, 2.7, 5.4, ["e"], ["n", "s"], HOUSE),
      box(-0.4, 0, 4.4, 4, 5.7, "slab", 1, 5.4),
      ...stairs(3, 0, "e", 1.2, 2.7),
      box(-6, -4, 0.3, 0.3, 6, "steel", 2),
      box(-7, 5, 3, 2.4, 1.8, "rock", 0),
      box(5, -6, 2.2, 2.6, 1.5, "rock", 0),
    ],
    bins: [{ x: -1, z: 0, table: "control" }],
  }),
];

/**
 * The reservoir's wayside places (docs/ringfall/world-rebuild.md, stage 2): small unnamed places on
 * the walks out of the reservoir, one about every 150 m where no bin stood within 30 m of the way,
 * each a thing the dried lake's farms, roads and works would leave and none like another. Written
 * in the world's frame, each round its own middle on ground at 0, and placed as hamlets
 * (`HAMLET_FRAMES`), flat at the level under its middle.
 */
const RESERVOIR_WAYSIDE: Hamlet[] = [
  // Between the supply depot and the quarry, in the dunes: a bus left at its stop, sanded to the
  // wheel arches, and the stop's shelter.
  {
    name: "砂に埋もれたバス停",
    x: -186,
    z: 286,
    boxes: [
      box(0, -3, 11, 2.6, 2.2, "steel", 3, -0.6),
      box(0, -3, 10.6, 2.4, 2.9, "steel", 1, 2.2),
      box(2, 5.6, 4.2, 0.25, 2.4, "wall", 1),
      box(0.1, 4.5, 0.25, 2.2, 2.4, "wall", 1),
      box(2, 4.6, 4.4, 2.4, 2.6, "slab", 1, 2.4),
      box(2.4, 5.1, 2.4, 0.5, 0.45, "prop", PROP.bench),
      box(5.2, 3, 0.15, 0.15, 2.6, "steel", 2),
      box(-7, 3, 3.2, 1.4, 1.2, "prop", PROP.rubble),
    ],
    bins: [{ x: 2.2, z: 3.8, table: "supply" }],
  },
  // Between the supply depot and the relay: an irrigation pump house, its main running east on low
  // saddles, and the empty sump it drew from.
  {
    name: "用水のポンプ小屋",
    x: 140,
    z: 283,
    boxes: [
      ...building(0, 0, 5, 4, 3.2, { doors: ["s"], windows: ["e", "w"] }),
      ...[4, 8, 12, 16].map((x) => box(x, 0.5, 0.5, 1.4, 0.4, "wall", 1)),
      rect(2.5, 0.05, 18, 0.95, 0.4, 1.3, "steel", 2),
      box(18.4, 0.5, 0.8, 1.6, 1.8, "steel", 3),
      box(-6.5, -3, 0.4, 5, 1.0, "wall", 1),
      box(-11.5, -3, 0.4, 5, 1.0, "wall", 1),
      box(-9, -5.3, 5, 0.4, 1.0, "wall", 1),
      box(-9, -0.7, 5, 0.4, 1.0, "wall", 1),
    ],
    bins: [{ x: -1, z: -0.5, table: "supply" }],
  },
  // On the quarry's rim where the ways to the pass and the canyon part: the bucket-wheel's spare
  // buckets, a stack of track pads, the fitters' cabin on blocks and a fuel bowser.
  {
    name: "替えのバケット置き場",
    x: -283,
    z: 17,
    boxes: [
      box(-5, -3, 3.4, 3, 2.8, "steel", 3),
      box(-1, -3.5, 3.4, 3, 2.8, "steel", 3),
      box(-3, 3, 3.4, 3, 2.8, "steel", 3),
      box(4, -4, 2.4, 1.6, 0.7, "steel", 2),
      box(4, -4, 2.4, 1.6, 1.4, "steel", 1, 0.7),
      box(4, 4, 6.2, 2.5, 2.9, "container", 4, 0.4),
      box(9, -1, 2.0, 4.6, 2.2, "steel", 2),
    ],
    bins: [{ x: 4, z: 1.8, table: "quarry" }],
  },
  // On the fields below the pass: an open cattle shed on posts, a feed wall down its middle, bales
  // under tarps, a dry-stone paddock.
  {
    name: "牛舎",
    x: -181,
    z: -111,
    boxes: [
      ...[-6, -2, 2, 6].flatMap((x) => [box(x, -4, 0.3, 0.3, 3.6, "steel", 2), box(x, 4, 0.3, 0.3, 3.6, "steel", 2)]),
      box(0, 0, 13, 8.6, 3.9, "slab", 1, 3.6),
      box(0, 0, 10, 0.4, 1.1, "wall", 1),
      box(-3, 2.2, 2.6, 1.6, 1.3, "prop", PROP.tarp),
      box(-3, 2.2, 1.6, 1.6, 2.5, "prop", PROP.tarp, 1.3),
      box(10.5, -9, 0.5, 10, 1.15, "wall", 1),
      box(4.5, -13.8, 12, 0.5, 1.15, "wall", 1),
    ],
    bins: [{ x: 3, z: -2, table: "quarry" }],
  },
  // On the slope up to the pass: a wayside shrine on a stone platform, its gate and lanterns, a
  // boulder behind it.
  {
    name: "峠下の祠",
    x: -99,
    z: -228,
    boxes: [
      rect(-5, -5, 5, 4, 0, 1.0, "wall", 1),
      ...stairs(0, 4, "s", 2.4, 1.0, 1),
      ...building(0, -1.5, 3.2, 3.2, 2.9, { doors: ["s"] }).map((b) => ({ ...b, y0: b.y0 + 1.0, h: b.h + 1.0 })),
      box(-1.6, 9, 0.35, 0.35, 3.4, "steel", 3),
      box(1.6, 9, 0.35, 0.35, 3.4, "steel", 3),
      box(0, 9, 4.6, 0.4, 3.8, "steel", 3, 3.3),
      box(-3, 6.5, 0.6, 0.6, 1.6, "wall", 1),
      box(3, 6.5, 0.6, 0.6, 1.6, "wall", 1),
      box(-6, -8, 4.5, 3.5, 3.2, "rock", 0),
    ],
    bins: [{ x: 3.5, z: 6.5, table: "quarry" }],
  },
  // Under the relay's mesa: its stores yard, mast sections laid on sleepers, a crane truck, the
  // storeman's container.
  {
    name: "中継塔の資材置き場",
    x: 212,
    z: 70,
    boxes: [
      ...[-5, -1, 3].map((z) => box(-2, z, 9, 1.8, 1.9, "steel", 2, 0.3)),
      box(-6, -1, 0.4, 10, 0.3, "wall", 1),
      box(2, -1, 0.4, 10, 0.3, "wall", 1),
      box(7, -4, 2.5, 2.6, 3.0, "prop", PROP.cab),
      box(7, 1.2, 2.5, 7.4, 2.3, "prop", PROP.bed),
      box(-3, 8, 6.2, 2.5, 2.6, "container", 2),
    ],
    bins: [{ x: -3, z: 5.8, table: "relay" }],
  },
  // On the way north from the relay: a field left fallow, hay stacked under tarps, a tractor and
  // its trailer, a lean-to by a dry-stone wall.
  {
    name: "干し草の休耕地",
    x: 197,
    z: -95,
    boxes: [
      box(-4, -3, 6, 2.6, 1.4, "prop", PROP.tarp),
      box(-4, -3, 4, 2.6, 2.8, "prop", PROP.tarp, 1.4),
      box(4, 2, 2.2, 2.6, 2.6, "prop", PROP.cab),
      box(4, 6.4, 2.2, 4.6, 1.6, "prop", PROP.bed),
      ...[[-6, 4], [-1, 4], [-6, 8], [-1, 8]].map(([x, z]) => box(x, z, 0.3, 0.3, z === 4 ? 2.9 : 2.3, "steel", 2)),
      box(-3.5, 6, 6, 4.6, 3.1, "slab", 1, 2.8),
      box(-3.5, 9.4, 12, 0.5, 1.15, "wall", 1),
    ],
    bins: [{ x: -3.5, z: 6, table: "relay" }],
  },
  // By the railway's embankment below the pass: a signal gantry that came down across the way, one
  // leg still standing, and the relay cabinet's hut.
  {
    name: "倒れた信号橋",
    x: 174,
    z: -273,
    boxes: [
      box(-6, 0, 0.6, 0.6, 7, "steel", 2),
      box(1, 0, 13, 0.9, 1.6, "steel", 2, 0.4),
      box(7.5, 0.8, 0.6, 3, 0.6, "steel", 2),
      box(-6, 0, 2.6, 0.9, 7.6, "steel", 2, 6.8),
      ...building(0, 6, 3.4, 2.6, 2.8, { doors: ["s"] }),
      rect(-9, -3.2, 9, -2.6, 0, 0.6, "wall", 1),
    ],
    bins: [{ x: 0, z: 6.2, table: "relay" }],
  },
  // East of the relay: a dry irrigation channel between concrete walls, its sluice gate's frame
  // across it and the keeper's hut.
  {
    name: "涸れ用水の水門",
    x: 388,
    z: 82,
    boxes: [
      box(-1.8, 0, 0.5, 22, 1.6, "wall", 1),
      box(1.8, 0, 0.5, 22, 1.6, "wall", 1),
      box(-2.6, 0, 0.6, 0.6, 4.4, "steel", 2),
      box(2.6, 0, 0.6, 0.6, 4.4, "steel", 2),
      box(0, 0, 5.8, 0.7, 4.8, "steel", 2, 4.0),
      box(0, 0, 3.1, 0.3, 1.8, "steel", 3),
      ...building(6.5, 5, 3.4, 3, 2.8, { doors: ["w"], windows: ["s"] }),
    ],
    bins: [{ x: 6.5, z: 5.2, table: "relay" }],
  },
  // On the east shore over the strait: an old coastal battery, a gun pit walled half round, its
  // barrel rusted level, and the shell store sunk under a mound.
  {
    name: "砲台跡",
    x: 463,
    z: 38,
    boxes: [
      box(0, -5, 8, 0.8, 1.4, "wall", 1),
      box(-4.6, -2, 0.8, 6, 1.4, "wall", 1),
      box(4.6, -2, 0.8, 6, 1.4, "wall", 1),
      box(-3.4, 1.6, 2.4, 0.8, 1.4, "wall", 1),
      box(3.4, 1.6, 2.4, 0.8, 1.4, "wall", 1),
      box(0, -1, 2, 2, 1.2, "steel", 2),
      box(0, -5.5, 0.6, 8, 1.6, "steel", 3, 1.0),
      ...walls(0, 9, 5, 4, 0, 2.4, ["n"], [], HOUSE),
      box(0, 9, 5, 4, 2.7, "slab", 1, 2.4),
      rect(-4.5, 10.5, 4.5, 13, 0, 2.0, "rock", 0),
    ],
    bins: [{ x: 0, z: 9.5, table: "relay" }],
  },
  // By the road to the strait's bridge: the old toll plaza, three booths on their islands under a
  // canopy, a barrier left down, a car left at it.
  {
    name: "旧料金所",
    x: 539,
    z: -1,
    boxes: [
      ...[-6, 0, 6].flatMap((x) => [box(x, 0, 1.2, 9, 0.3, "wall", 1), ...building(x, 0, 2, 3, 2.8, { doors: ["n", "s"] })]),
      ...[[-6, -4], [6, -4], [-6, 4], [6, 4]].map(([x, z]) => box(x, z, 0.5, 0.5, 5.2, "steel", 2)),
      box(0, 0, 15, 9.4, 5.6, "slab", 1, 5.2),
      box(-3, -4.2, 4.6, 0.2, 1.1, "prop", PROP.barrier),
      box(3, 6, 1.9, 4.5, 1.5, "prop", PROP.car),
    ],
    bins: [{ x: 0, z: 0.4, table: "relay" }],
  },
  // On the fields toward the canyon: two silos, the feed shed at their feet, a stack of sacks.
  {
    name: "牧草地のサイロ",
    x: -441,
    z: -21,
    boxes: [
      ...tank(-4, -4, 3, 14, "e", 2),
      ...tank(3, -5, 2.4, 11, "w", 3),
      ...building(0, 5, 7, 5, 3.6, { doors: ["s", "e"], windows: ["w"] }),
      box(7, 3, 2.4, 1.6, 1.2, "prop", PROP.pallets),
    ],
    bins: [{ x: -1, z: 5, table: "quarry" }],
  },
  // On the dunes south of the observatory: a lifeguard's tower on legs, climbed by its stair, two
  // beach huts and a boat turned over.
  {
    name: "浜の監視塔",
    x: -311,
    z: 264,
    boxes: [
      ...[[-1.4, -1.4], [1.4, -1.4], [-1.4, 1.4], [1.4, 1.4]].map(([x, z]) => box(x, z, 0.3, 0.3, 4.3, "steel", 2)),
      box(0, 0, 3.4, 3.4, 4.3, "slab", 1, 4.0),
      ...walls(0, 0, 3.4, 3.4, 4.3, 6.4, ["s"], ["n", "e", "w"], HOUSE),
      box(0, 0, 3.8, 3.8, 6.7, "slab", 1, 6.4),
      ...stairs(0.6, 1.7, "s", 1.0, 4.3, 2),
      ...building(-7, 6, 3, 2.5, 2.6, { doors: ["e"] }),
      ...building(-7, -1, 3, 2.5, 2.6, { doors: ["e"] }),
      box(6, 7, 1.6, 4.8, 0.9, "steel", 3),
    ],
    bins: [{ x: -7, z: 6, table: "station" }],
  },
  // On the plain west of the observatory: a light plane come down short of a field, a wing torn
  // off behind it, its cargo spilled.
  {
    name: "不時着した軽飛行機",
    x: -407,
    z: 193,
    boxes: [
      box(0, 0, 8, 1.4, 1.8, "steel", 1, 0.2),
      box(0.5, 2.3, 1.6, 4.4, 1.6, "steel", 1, 1.2),
      box(-4.4, 0, 1.2, 0.3, 3.4, "steel", 3, 1.6),
      box(-4.2, 0, 1.4, 3.2, 1.9, "steel", 1, 1.7),
      box(4.6, 0, 1.2, 1.4, 1.5, "steel", 2),
      box(-8, -5, 1.6, 5, 0.6, "steel", 1),
      box(6.5, -3.5, 1.2, 1.2, 1.0, "crate"),
      box(5, -5, 1.2, 1.2, 1.0, "crate"),
    ],
    bins: [{ x: 3, z: -2.4, table: "station" }],
  },
  // On the canyon's east rim: a surveyors' tower of open steel, climbed inside to its two decks, a
  // tent and their marker posts.
  {
    name: "測量の櫓",
    x: -561,
    z: 55,
    boxes: [
      ...lattice(0, 0, 6.4, 4, 2, 7.6),
      box(-7, 4, 3, 4, 2.0, "prop", PROP.tarp),
      ...[[-4, -6], [5, -6], [6, 5]].map(([x, z]) => box(x, z, 0.2, 0.2, 1.4, "steel", 3)),
    ],
    bins: [{ x: -4.6, z: 4, table: "station" }],
  },
];

const HAMLET_FRAMES: Hamlet[] = [
  // --- the reservoir
  {
    name: "西の農場",
    x: -110,
    z: 270,
    boxes: [
      ...tower(0, 0, 8, 8, 2, { doors: [["s", "e"]], windows: [["w"], ["n", "e", "w"]] }),
      ...building(14, 4, 12, 8, 4.2, { doors: ["w", "e"], windows: ["n"] }),
      ...building(4, 14, 5, 4, 3.0, { doors: ["n"] }),
      box(-8, 12, 0.5, 10, 1.15, "wall", 1),
      box(-2, 18, 12, 0.5, 1.15, "wall", 1),
      box(8, -7, 1.2, 1.2, 0.9, "crate"),
      box(9.2, -7, 1.2, 1.2, 1.8, "crate"),
    ],
    bins: [{ x: 14, z: 4, table: "quarry" }, { x: -2.5, z: -1.5, y: STOREY, table: "quarry" }],
  },
  {
    name: "西の飯場",
    x: -170,
    z: -40,
    boxes: [
      ...building(-8, -6, 6, 5, 3.4, { doors: ["e"], windows: ["s"] }),
      ...building(-8, 6, 6, 5, 3.4, { doors: ["e"], windows: ["n"], roof: "w" }),
      ...building(8, 0, 7, 6, 3.4, { doors: ["w", "s"], windows: ["e"] }),
      box(0, -14, 6.2, 2.5, 2.6, "container", 1),
      ...walls(2, 14, 6, 6, 0, 2.4, ["n", "s"], ["e"]),
    ],
    bins: [{ x: 8, z: 0, table: "quarry" }],
  },
  {
    name: "南の漁師小屋",
    x: -190,
    z: 470,
    boxes: [
      ...building(-6, 0, 7, 6, 3.4, { doors: ["n", "e"], windows: ["s"] }),
      ...building(8, -4, 6, 5, 3.4, { doors: ["w"], roof: "e" }),
      ...walls(4, 12, 10, 6, 0, 2.6, ["s", "n"]),
      box(-8, 10, 1.2, 1.2, 0.9, "crate"),
      box(-6.8, 10, 1.2, 1.2, 1.8, "crate"),
    ],
    bins: [{ x: -6, z: 0, table: "supply" }],
  },
  {
    name: "給水所",
    x: 110,
    z: 230,
    boxes: [
      // The water tower: seen from the shore, a bin on its top floor.
      ...tower(0, 0, 8, 8, 3, { doors: [["s", "w"]], windows: [[], ["n", "e"], ["n", "e", "s", "w"]] }),
      ...building(14, 6, 7, 6, 3.4, { doors: ["w", "n"], windows: ["e"] }),
      ...walls(-14, 8, 6, 6, 0, 2.4, ["e", "w"], ["n"]),
      box(6, -12, 2.5, 6.2, 2.6, "container", 2),
    ],
    bins: [{ x: -2.5, z: 1.5, y: STOREY * 2, table: "relay" }, { x: 14, z: 6, table: "relay" }],
  },
  {
    name: "東の牧場",
    x: 270,
    z: 175,
    boxes: [
      ...tower(0, 0, 8, 8, 2, { doors: [["w", "s"]], windows: [["e"], ["n", "w", "s"]] }),
      ...building(-14, -4, 12, 8, 4.2, { doors: ["e", "w"], windows: ["s"] }),
      ...building(2, 14, 6, 5, 3.4, { doors: ["n"], roof: "e" }),
      box(-14, 8, 10, 0.5, 1.15, "wall", 1),
      box(10, -8, 0.5, 8, 1.15, "wall", 1),
    ],
    bins: [{ x: -14, z: -4, table: "relay" }],
  },
  {
    name: "東の検問所",
    x: 440,
    z: -110,
    boxes: [
      ...tower(0, 0, 8, 8, 2, { doors: [["w", "s"]], windows: [["e"], ["n", "e", "w", "s"]] }),
      ...building(-12, -8, 6, 5, 3.4, { doors: ["e"], roof: "s" }),
      box(12, -6, 6.2, 2.5, 2.6, "container", 0),
      box(12, 4, 2.5, 6.2, 2.6, "container", 1),
      box(-12, 6, 3.4, 0.5, 1.15, "wall", 1),
      box(-13.5, 7.5, 0.5, 3.4, 1.15, "wall", 1),
    ],
    bins: [{ x: -2, z: 1.5, table: "relay" }],
  },
  ...RESERVOIR_WAYSIDE,
  // --- the harbor
  {
    name: "西の漁村",
    x: -277,
    z: -835,
    boxes: [
      ...building(-10, -6, 7, 6, 3.4, { doors: ["e", "s"], windows: ["w"] }),
      ...building(4, -10, 6, 6, 3.4, { doors: ["s"], windows: ["n"], roof: "e" }),
      ...tower(8, 6, 8, 8, 2, { doors: [["w", "s"]], windows: [["e"], ["n", "e", "w"]] }),
      ...walls(-12, 10, 6, 6, 0, 2.4, ["n", "e"], ["w"]),
      // A boat hauled up and left to rot.
      box(-2, 20, 8, 3, 1.6, "steel", 3),
    ],
    bins: [{ x: -10, z: -6, table: "wreck" }, { x: 6, z: 8, table: "wreck" }],
  },
  {
    name: "北西の倉庫",
    x: -285,
    z: -595,
    boxes: [
      ...tower(0, 0, 16, 10, 2, { doors: [["s", "e"]], windows: [["w"], ["n", "e", "w"]] }),
      ...building(14, 8, 6, 5, 3.4, { doors: ["w"], roof: "s" }),
      box(-12, 10, 6.2, 2.5, 2.6, "container", 1),
      box(-4, 12, 1.2, 1.2, 0.9, "crate"),
    ],
    bins: [{ x: -5, z: 2, table: "yard" }],
  },
  {
    name: "東の燃料所",
    x: 262,
    z: -865,
    boxes: [
      box(-10, -8, 6, 6, 5, "tower", 1),
      box(-10, 4, 6, 6, 5, "tower", 0),
      ...building(6, -4, 8, 6, 3.4, { doors: ["w", "s"], windows: ["e"], roof: "n" }),
      box(8, 10, 6.2, 2.5, 2.6, "container", 2),
      box(-2, 12, 3.4, 0.5, 1.15, "wall", 1),
    ],
    bins: [{ x: 6, z: -4, table: "smelter" }],
  },
  {
    name: "信号所",
    x: -67,
    z: -745,
    boxes: [
      ...tower(0, 0, 8, 8, 3, { doors: [["e", "s"]], windows: [["w"], ["n", "e", "w"], ["n", "e", "s", "w"]] }),
      ...walls(12, 6, 6, 6, 0, 2.4, ["w", "s"], ["n"]),
      box(-8, 8, 1.2, 1.2, 0.9, "crate"),
      box(-6.8, 8, 1.2, 1.2, 1.8, "crate"),
    ],
    bins: [{ x: -2.5, z: 1.5, y: STOREY * 2, table: "yard" }],
  },
  {
    name: "東の丘の家",
    x: 240,
    z: -625,
    boxes: [
      ...building(-6, 0, 7, 6, 3.4, { doors: ["e", "n"], windows: ["s"], roof: "w" }),
      ...building(8, 4, 6, 6, 3.4, { doors: ["w"], windows: ["e"] }),
      box(0, -10, 8, 0.5, 1.15, "wall", 1),
    ],
    bins: [{ x: -6, z: 0, table: "smelter" }],
  },
  // --- the launch site
  ...LAUNCH_WAYSIDE,
  ...OUTPOSTS,
];

/**
 * The frames areas are written in, by name: each POI's (`POI_AT`, by its id) and each hamlet's. Data
 * outside the map that points into one of them (the shots gate's cameras) is written in its frame,
 * so moving an area moves it too.
 */
export const FRAMES: Record<string, { x: number; z: number }> = Object.fromEntries([
  ...POI_IDS.map((id): [string, { x: number; z: number }] => [id, { x: POI_AT[id][0], z: POI_AT[id][1] }]),
  ...HAMLET_FRAMES.map((h): [string, { x: number; z: number }] => [h.name, { x: h.x, z: h.z }]),
  ...TOWN_FRAMES.map((t): [string, { x: number; z: number }] => [t.name, { x: t.x, z: t.z }]),
  // The areas' frames (areas.ts), as "area:" and the area's id.
  ...Object.entries(AREA).map(([id, [x, z]]): [string, { x: number; z: number }] => [`area:${id}`, { x, z }]),
]);

/** Names on the world map for the districts and landmarks between the POIs, where each is written. */
export const LANDMARKS: readonly { name: string; x: number; z: number }[] = [
  at("heart", { name: "湖底の旧市街", x: 0, z: 10 }),
  at("heart", { name: "教会", x: -25, z: -24 }),
  at("heart", { name: "取水塔", x: -35, z: -86 }),
  at("supply", { name: "座礁したタンカー", x: 51, z: 128 }),
  at("supply", { name: "組立工場", x: -27, z: -40 }),
  at("supply", { name: "砂丘の崖", x: -140, z: 15 }),
  at("heart", { name: "堤", x: 0, z: -121 }),
  at("heart", { name: "放水路", x: 122, z: -125 }),
  at("heart", { name: "台地", x: -112, z: -26 }),
  at("factory", { name: "工場", x: -55, z: -62 }),
  at("factory", { name: "住宅地", x: -30, z: 62 }),
  at("factory", { name: "立体駐車場", x: 75, z: -12 }),
  at("village", { name: "段々畑", x: 10, z: 30 }),
  at("village", { name: "風車", x: -35, z: -82 }),
  at("relay", { name: "鉄の階段", x: -120, z: 0 }),
  at("relay", { name: "パラボラアンテナ", x: 45, z: -5 }),
  at("anchor", { name: "アンカー", x: 0, z: 0 }),
  at("anchor", { name: "倒れた昇降路", x: -160, z: 16 }),
  at("quarry", { name: "コンベヤー", x: 10, z: -40 }),
  at("quarry", { name: "バケット掘削機", x: 100, z: 12 }),
  at("pass", { name: "峠", x: -60, z: -236 }),
  at("railway", { name: "鉄橋", x: 140, z: -190 }),
  at("railway", { name: "駅", x: 108, z: -228 }),
  at("town", { name: "港町", x: 20, z: -312 }),
  { name: "高架", x: 30, z: -627 },
  at("bay", { name: "塩田", x: -10, z: -480 }),
  at("bay", { name: "灯台", x: -116, z: -538 }),
  at("bay", { name: "水路", x: 140, z: -604 }),
  // The outposts and the works between the harbor's POIs.
  ...[...OUTPOSTS, ...TOWN_FRAMES].map((o) => ({ name: o.name, x: o.x, z: o.z })),
  { name: "貨物線", x: -130, z: -770 },
  { name: "送電線", x: 100, z: -860 },
  { name: "パイプライン", x: 260, z: -910 },
  at("city", { name: "機械都市", x: 0, z: 200 }),
  at("city", { name: "中央駅", x: 0, z: -120 }),
  at("city", { name: "立体駐車場", x: -94, z: 58 }),
  at("city", { name: "ロボット工場", x: -25, z: -315 }),
  at("city", { name: "高層街区", x: 64, z: 178 }),
  at("powerplant", { name: "発電所", x: 0, z: 0 }),
  at("powerplant", { name: "冷却塔", x: 10, z: -58 }),
  at("launch", { name: "発射場", x: -100, z: 120 }),
  at("launch", { name: "管制センター", x: 100, z: -250 }),
  at("launch", { name: "組立棟", x: 40, z: 210 }),
  at("launch", { name: "運搬路", x: -120, z: 242 }),
  at("launch", { name: "発射台", x: -270, z: 242 }),
  at("launch", { name: "燃料基地", x: -110, z: 350 }),
  at("launch", { name: "追跡レーダー", x: -120, z: -390 }),
  at("launch", { name: "滑走路", x: -75, z: -120 }),
  { name: "渓谷", x: -606, z: 200 },
  { name: "渓谷の鉄道橋", x: -614, z: 30 },
  { name: "切り通し", x: -606, z: -90 },
];

/**
 * Open ground off the POIs where a raid may stop, one or more per district and on the ways
 * between: the sim gate checks that each is reached on foot and that reinforcements find a
 * hidden spot a walk away from each.
 */
export const STOPS: readonly { name: string; x: number; z: number }[] = [
  at("factory", { name: "工場", x: 0, z: 0 }),
  at("factory", { name: "住宅地", x: -50, z: 25 }),
  at("heart", { name: "台地", x: -100, z: 8 }),
  at("village", { name: "廃村", x: 10, z: 64 }),
  at("village", { name: "丘", x: -10, z: -50 }),
  at("heart", { name: "放水路", x: 112, z: -112 }),
  at("anchor", { name: "昇降路の通路", x: -117, z: 0 }),
  at("relay", { name: "台地の麓", x: -110, z: 72 }),
  at("quarry", { name: "採掘場の上段", x: -90, z: -40 }),
  at("pass", { name: "峠", x: -60, z: -222 }),
  at("railway", { name: "駅", x: 122, z: -230 }),
  at("town", { name: "港町", x: 20, z: -306 }),
  { name: "高架下", x: 55, z: -609 },
  at("bay", { name: "塩田", x: 10, z: -500 }),
  at("bay", { name: "岬", x: -122, z: -545 }),
  at("city", { name: "駅前通り", x: -66, z: -20 }),
  at("city", { name: "北の街区", x: 0, z: -205 }),
  at("city", { name: "南の街区", x: -66, z: 200 }),
  at("launch", { name: "滑走路の西", x: -170, z: 150 }),
  at("launch", { name: "台地の北", x: -60, z: -280 }),
];

/**
 * Where hunting parties (`PARTY` in config.ts) go, by region: stops on the open ground between
 * the POIs and hamlets (`STOPS`, `FRAMES`), all on the ground the parties' field covers. A POI's
 * way in would put a party beside the POI's own squads, where a raid's first fight there would
 * meet both; the village, the plateau and the salt flats by the wreck, beside the quieter ways
 * off and a depot, are left out too, and so is the headland, which the ground's field reaches up
 * a slope too steep for a walker.
 */
export const PARTY_STOPS: Record<RegionId, readonly { name: string; x: number; z: number }[]> = {
  reservoir: [stopAt("工場"), stopAt("住宅地"), stopAt("放水路"), stopAt("昇降路の通路"), stopAt("西の飯場"), stopAt("南の漁師小屋")],
  // The signal box's own middle is its house: the party stands on the open ground south of it.
  harbor: [stopAt("港町"), stopAt("高架下"), stopAt("信号所", 0, 14), stopAt("西の漁村"), stopAt("東の丘の家")],
  city: [stopAt("駅前通り"), stopAt("北の街区"), stopAt("南の街区")],
  launch: [stopAt("滑走路の西"), stopAt("台地の北")],
};

/** A party's stop at the stop or hamlet `name`, `dx`, `dz` metres off it. */
function stopAt(name: string, dx = 0, dz = 0): { name: string; x: number; z: number } {
  const at = STOPS.find((q) => q.name === name) ?? FRAMES[name];
  if (!at) throw new Error(`no stop or hamlet named ${name}`);
  return { name, x: at.x + dx, z: at.z + dz };
}

/** The hamlets placed, each flat at the level of the ground under its middle (an outpost's whole yard, a few metres round its boxes). */
const HAMLETS = HAMLET_FRAMES.map((h) => {
  const level = floorLevel(h.x, h.z);
  if (h.guard && !h.yard) {
    const at = place(h.x, h.z, h.boxes);
    FLAT.push({ x0: Math.min(...at.map((b) => b.x0)) - 4, z0: Math.min(...at.map((b) => b.z0)) - 4, x1: Math.max(...at.map((b) => b.x1)) + 4, z1: Math.max(...at.map((b) => b.z1)) + 4, y: level });
  }
  const boxes = onLevel(level, place(h.x, h.z, h.boxes));
  // A yard built to be walked goes in after its boxes' own ground, so it is what the ground under them is built to.
  if (h.yard) FLAT.push({ x0: h.x + h.yard[0], z0: h.z + h.yard[1], x1: h.x + h.yard[2], z1: h.z + h.yard[3], y: level, walked: true });
  return {
    ...h,
    boxes,
    bins: h.bins.map((b) => ({ ...b, x: b.x + h.x, z: b.z + h.z, y: level + (b.y ?? 0) })),
  };
});

/**
 * What still glows in the world, for the view to light (it changes no rule), each `half` metres
 * either side of its middle from y0 up to y1: the ring's node's power column (`NODE`), from the
 * core's floor to its broken top, and the lamp on the harbor master's tower (`TOWN`).
 */
export const GLOWS: { kind: "column" | "lamp"; x: number; z: number; y0: number; y1: number; half: number }[] = [
  { kind: "column", ...NODE_AT, y0: floorLevel(NODE_AT.x, NODE_AT.z), y1: floorLevel(NODE_AT.x, NODE_AT.z) + NODE.columnTop, half: NODE.column },
  { kind: "lamp", x: TOWN_AT.x - 62, z: TOWN_AT.z - 50, y0: floorLevel(TOWN_AT.x, TOWN_AT.z) + 12 * STOREY + 0.6, y1: floorLevel(TOWN_AT.x, TOWN_AT.z) + 12 * STOREY + 3.05, half: 2.05 },
];

type ExtraBin = { x: number; z: number; y?: number; table: PoiId; top?: true };

/** Bins outside the POIs, mostly up high. `table` is the POI whose loot table they use. */
export const EXTRA_BINS: ExtraBin[] = (
  [
    at("supply", { x: -140, z: 10, table: "supply" }),
    // The drowned town: on the mud, inside a house, on the plateau's lookout.
    at("heart", { x: 6, z: -4, table: "quarry" }),
    at("heart", { x: 26, z: -18, y: STOREY, table: "quarry" }),
    at("heart", { x: 12, z: 32, table: "quarry" }),
    at("heart", { x: -117, z: -14, y: 7.2, table: "relay" }),
    // The works and the housing: the sawtooth shed's floor and mezzanine, the car park, a flat.
    at("factory", { x: -40, z: -30, table: "relay" }),
    at("factory", { x: -60, z: -18, y: WORKS.storey, table: "relay" }),
    at("factory", { x: 80, z: -35, y: 6.4, table: "relay" }),
    at("factory", { x: -60, z: 45, y: HOME.storey, table: "relay" }),
    at("factory", { x: 40, z: 5, table: "relay" }),
    // The terraced fields: a barn, the temple, a farmhouse's upper floor, the windmill.
    at("village", { x: 20, z: 12, table: "quarry" }),
    at("village", { x: 2, z: -66, y: 0.4, table: "quarry" }),
    at("village", { x: -21, z: 50, y: HOME.storey, table: "quarry" }),
    at("village", { x: -37, z: -70, y: HOME.storey * 2, table: "quarry" }),
    // Top floor of each tall building, on the side away from its stairs. These hold the
    // best (`top`, TOP_BINS).
    ...HIGH_RISES.map((h) => ({ x: h.x - h.w / 2 + 1.5, z: h.z, y: (h.floors - 1) * h.sc.storey, table: "relay" as const, top: true as const })),
    // The anchor: by its scaffold's foot inside the shaft, and on the gallery at its top (a top bin).
    { ...anchorBin(7.5, 7.5, ANCHOR.ringTop), table: "relay" },
    { ...anchorBin(-7.5, 0, ANCHOR_GALLERY), table: "relay", top: true },
    // The harbor: the town's hut and warehouse, the viaduct and the road under it, a lone bin
    // out on the salt flats, the saddle of the pass.
    at("town", { x: 14, z: -288, table: "yard" }),
    at("town", { x: 56, z: -290, y: STOREY, table: "yard" }),
    { x: 87, z: -615, y: LEVEL.rail, table: "smelter" },
    { x: 55, z: -620, table: "smelter" },
    at("bay", { x: -20, z: -505, table: "wreck" }),
    at("pass", { x: -62, z: -220, table: "yard" }),
    // The lighthouse's top floor, like the high-rises', is a top bin.
    at("bay", { x: LIGHTHOUSE.x - 2.5, z: LIGHTHOUSE.z + 0.5, y: (LIGHTHOUSE.floors - 1) * STOREY, table: "wreck", top: true }),
    // The launch site: in the spine's gorge under the footbridge, on the way from the control centre
    // to the assembly building (the wayside places, stage 2, are hamlets, `LAUNCH_WAYSIDE`).
    at("launch", { x: 94, z: -16, table: "control" }),
  ] satisfies ExtraBin[]
)
  .map((b): ExtraBin => onFloor(b))
  .concat(HAMLETS.flatMap((h) => h.bins))
  .concat(TOWNS.flatMap((t) => t.bins));

/**
 * A ramp of shallow steps (risers of 0.2 m) over [x0, x1] x [z0, z1] from height `from` at one end
 * to `to` at the end toward `up`, each step standing on `base`: a car park's ramp between decks.
 */
function ramp(x0: number, z0: number, x1: number, z1: number, from: number, to: number, up: Side, base: number): Box[] {
  const n = Math.ceil(Math.abs(to - from) / 0.2);
  const out: Box[] = [];
  for (let k = 0; k < n; k++) {
    const [t0, t1] = [k / n, (k + 1) / n];
    const h = from + ((to - from) * (k + 1)) / n;
    if (up === "n") out.push(rect(x0, z1 - (z1 - z0) * t1, x1, z1 - (z1 - z0) * t0, base, h, "step"));
    else if (up === "s") out.push(rect(x0, z0 + (z1 - z0) * t0, x1, z0 + (z1 - z0) * t1, base, h, "step"));
    else if (up === "e") out.push(rect(x0 + (x1 - x0) * t0, z0, x0 + (x1 - x0) * t1, z1, base, h, "step"));
    else out.push(rect(x1 - (x1 - x0) * t1, z0, x1 - (x1 - x0) * t0, z1, base, h, "step"));
  }
  return out;
}

/**
 * A steel lattice mast painted in red and white bands, as `lattice()` (platforms with stairs inside
 * up to its `floors`) but with its corner posts and girders banded every `band` metres, so it reads
 * as a radio mast from anywhere it is seen; a dish and a lamp on its top.
 */
function mast(cx: number, cz: number, w: number, floors: number, top: number, band = 6): Box[] {
  const out: Box[] = [];
  for (const b of lattice(cx, cz, w, w, floors, top)) {
    const post = b.h === top && b.x1 - b.x0 < 0.5 && b.z1 - b.z0 < 0.5;
    if (!post) {
      out.push(b.kind === "steel" && b.y0 > floors * STOREY ? { ...b, tint: Math.floor(b.y0 / band) % 2 === 0 ? 0 : 4 } : b);
      continue;
    }
    for (let y = 0; y < top; y += band) out.push({ ...b, y0: y, h: Math.min(top, y + band), tint: Math.floor(y / band) % 2 === 0 ? 0 : 4 });
  }
  out.push(box(cx, cz, 2, 2, top + 1.4, "tower", 1, top));
  return out;
}

/** The side opposite `s`. */
const BACK: Record<Side, Side> = { n: "s", s: "n", e: "w", w: "e" };

/**
 * Stairs bolted to a cliff: from (x, z) on the lower floor, in the frame of area `a`, it looks
 * toward `toward` for the lip of the floor at height `top`, and runs a flight `width` wide from that lip down to `base`, standing
 * on the cliff and the floor below. Laid once the ground is built, which it does not press flat.
 */
function cliffStairs(a: AreaId, fx: number, fz: number, toward: Side, top: number, base: number, width: number, tint: number, kind: BoxKind = "step"): Box[] {
  const [x, z] = inArea(a, fx, fz);
  const [dx, dz] = DIR[toward];
  for (let d = 0; d < 40; d += 0.25)
    if (terrainHeight(x + dx * d, z + dz * d) >= top - 0.15) return paint(lift(base, stairs(x + dx * d, z + dz * d, BACK[toward], width, top - base, tint)), "step", kind, () => tint);
  throw new Error(`no lip at ${top} m from ${fx},${fz} in ${a} toward ${toward}`);
}

/**
 * Stairs bolted to a cliff up to the open ground above it, whatever its height there: as
 * `cliffStairs()`, its top the ground where the cliff's face ends.
 */
function rimStairs(a: AreaId, fx: number, fz: number, toward: Side, base: number, width: number, tint: number, kind: BoxKind = "step"): Box[] {
  const [x, z] = inArea(a, fx, fz);
  const [dx, dz] = DIR[toward];
  let d = 0;
  while (d < 40 && terrainHeight(x + dx * d, z + dz * d) < base + 2) d += 0.25;
  while (d < 60 && terrainHeight(x + dx * (d + 0.5), z + dz * (d + 0.5)) - terrainHeight(x + dx * d, z + dz * d) > 0.15) d += 0.25;
  return cliffStairs(a, fx, fz, toward, terrainHeight(x + dx * d, z + dz * d), base, width, tint, kind);
}

/** Paints the walls a building was built with (tint 0) as dry stone (wall tint 3): a farmhouse, a barn, a windmill. */
const stone = (boxes: Box[]): Box[] => paint(boxes, "wall", "wall", () => 3, (b) => b.tint === 0);

/** The quarry's processing plant on the rim yard, in the quarry's frame, and the conveyor that runs from it down to the floor. */
const PLANT = { x: 10, z: -104 } as const;
const BELT = { x: 10, z0: -91, z1: 18, y0: 9, y1: LEVEL.pit + 6 } as const;

/** A stay cable from (xa, ya) to (xb, yb) at z: blocks stepping along it, not overlapping along x. */
function stay(xa: number, ya: number, xb: number, yb: number, z: number): Box[] {
  const n = Math.ceil(Math.abs(xb - xa) / 0.8);
  const out: Box[] = [];
  for (let i = 0; i < n; i++) {
    const [a, b] = [xa + ((xb - xa) * i) / n, xa + ((xb - xa) * (i + 1)) / n];
    const [p, q] = [ya + ((yb - ya) * i) / n, ya + ((yb - ya) * (i + 1)) / n];
    out.push(rect(Math.min(a, b), z - 0.15, Math.max(a, b), z + 0.15, Math.min(p, q) - 0.15, Math.max(p, q) + 0.15, "steel", 2));
  }
  return out;
}

/**
 * The excavator (`BWE`): what stands on the top terrace, and what reaches out over the terraces
 * below (laid without pressing them flat).
 */
function excavator(): { on: Box[]; out: Box[] } {
  const { root, roof: R, mast: M, wheel: W } = BWE;
  const on: Box[] = [];
  // Crawlers, the frame between them, the turntable, the deck the house stands on: 10 m inside the
  // top terrace's edges, so the ground pressed flat under them leaves the terraces' walls as they are.
  on.push(rect(88, 2, 112, 7, 0, 4.5, "steel", 1), rect(88, 17, 112, 22, 0, 4.5, "steel", 1), rect(92, 7, 108, 17, 1.5, 4.5, "steel", 2));
  on.push(...disc(100, 12, 9, 2, 4.5, 6, "steel", 2), rect(88, 4, 112, 20, 6, 7, "steel", 0));
  // The machine house, its roof walked on: a band of windows down each side, knee rails round the
  // roof open where the boom's walkway leaves it and where the stair tower's bridge comes in.
  on.push(rect(root, 5, 112, 19, 7, R, "steel", 0));
  for (const x of [95, 101, 107]) on.push(rect(x, 4.94, x + 3.5, 5, 12, 14.5, "steel", 3), rect(x, 19, x + 3.5, 19.06, 12, 14.5, "steel", 3));
  on.push(rect(root, 5, 112, 5.15, R, R + 0.5, "steel", 2), rect(root, 18.85, 101.5, 19, R, R + 0.5, "steel", 2), rect(104.5, 18.85, 112, 19, R, R + 0.5, "steel", 2));
  on.push(rect(root, 5.15, root + 0.15, 10.5, R, R + 0.5, "steel", 2), rect(root, 13.5, root + 0.15, 18.85, R, R + 0.5, "steel", 2), rect(111.85, 5.15, 112, 18.85, R, R + 0.5, "steel", 2));
  // The stair tower south of the house, on past the crawlers, and its bridge onto the roof.
  on.push(...lattice(103, 26.5, 6, 7, 5, R + 0.6, ["n"]), rect(101.5, 19, 104.5, 23, R - 0.3, R, "slab", 1));
  on.push(rect(101.5, 19, 101.65, 23, R, R + 0.5, "steel", 2), rect(104.35, 19, 104.5, 23, R, R + 0.5, "steel", 2));
  // The mast: two legs from the roof, a brace and a head.
  on.push(rect(101, 7.5, 102.2, 8.7, R, M, "steel", 0), rect(101, 15.3, 102.2, 16.5, R, M, "steel", 0), rect(101.1, 8.7, 102.1, 15.3, 32, 33, "steel", 0), rect(100.6, 7.1, 102.6, 16.9, M, M + 1.6, "steel", 0));
  const out: Box[] = [];
  // The wheel boom: per step its box girder, the walkway on it and knee rails, the south rail open at the cab.
  BOOM_STEPS.forEach(({ x0, x1, y }, k) => {
    out.push(rect(x0, 10.2, x1, 13.8, y - 3, y - 0.5, "steel", 0), rect(x0, 10.5, x1, 13.5, y - 0.5, y, "slab", 1), rect(x0, 10.5, x1, 10.7, y, y + 0.5, "steel", 2));
    if (k < BWE.cab[0] || k > BWE.cab[1]) out.push(rect(x0, 13.3, x1, 13.5, y, y + 0.5, "steel", 2));
  });
  // The counterweight boom on its post, out over the terrace's east edge, the weight at its end, and the stays.
  out.push(rect(104, 10, 110, 14, R, 20.5, "steel", 0), rect(104.5, 10.3, 122, 13.7, 20.5, 22.5, "steel", 2), rect(120, 8, 128, 16, 15, 23.5, "steel", 1));
  out.push(...stay(101.6, M, 124, 23.5, 12), ...stay(101.6, M, 44, 6, 12));
  // The boom's head and the wheel's axle; the wheel beside it: a rim of rows, two spokes, buckets round it.
  out.push(rect(W.x - 2, 9.8, W.x, 14.2, -3, BWE.end + 0.5, "steel", 0), rect(W.x - 1.2, W.z0 - 1, W.x + 1.2, 14, W.y - 1.2, W.y + 1.2, "steel", 2));
  const ri = W.r - 2.5;
  for (let y = -W.r; y < W.r; y += 1) {
    const m = y + 0.5;
    const wo = Math.sqrt(W.r * W.r - m * m);
    if (Math.abs(m) < ri) {
      const wi = Math.sqrt(ri * ri - m * m);
      out.push(rect(W.x - wo, W.z0, W.x - wi, W.z1, W.y + y, W.y + y + 1, "steel", 0), rect(W.x + wi, W.z0, W.x + wo, W.z1, W.y + y, W.y + y + 1, "steel", 0));
    } else out.push(rect(W.x - wo, W.z0, W.x + wo, W.z1, W.y + y, W.y + y + 1, "steel", 0));
  }
  const hub = Math.sqrt(ri * ri - 0.25);
  out.push(rect(W.x - hub, W.z0 + 1, W.x + hub, W.z1 - 1, W.y - 0.5, W.y + 0.5, "steel", 2), rect(W.x - 0.5, W.z0 + 0.8, W.x + 0.5, W.z1 - 0.8, W.y - ri, W.y + ri, "steel", 2));
  for (let k = 0; k < 12; k++) {
    const a = ((k + 0.5) * Math.PI) / 6;
    const [x, y] = [W.x + 9.7 * Math.cos(a), W.y + 9.7 * Math.sin(a)];
    out.push(rect(x - 0.95, W.z0 - 0.2, x + 0.95, W.z1 + 0.2, y - 0.95, y + 0.95, "steel", 1));
  }
  // The operator's cab beside the walkway's landing, hung off the boom, its bin inside.
  const c = BWE_CAB;
  const [cx, cz] = [(c.x0 + c.x1) / 2, (c.z0 + 0.3 + c.z1) / 2];
  out.push(rect(c.x0, c.z0, c.x1, c.z1, c.y - 0.3, c.y, "slab", 1), rect(c.x0 + 0.6, 13.8, c.x1 - 0.6, 14.8, c.y - 2.8, c.y - 0.3, "steel", 0));
  const holes: Hole[] = [{ side: "n", at: c.door - cx, w: 2.2, head: 2.2 }, { side: "w", w: 2, sill: 1, head: 2.1 }, { side: "e", w: 2, sill: 1, head: 2.1 }, { side: "s", w: 3, sill: 1, head: 2.1 }];
  out.push(...shell(cx, cz, c.x1 - c.x0, c.z1 - c.z0 - 0.3, c.y, c.y + 2.5, holes, "steel", 3, 0.25), rect(c.x0 - 0.1, c.z0 + 0.2, c.x1 + 0.1, c.z1 + 0.1, c.y + 2.5, c.y + 2.8, "slab", 1));
  return { on, out };
}

/**
 * The quarry, in its own frame, built to `WORKS`: the processing plant and its hoppers on the rim
 * yard, the office tower (`HIGH_RISES`) and the bucket-wheel excavator (`BWE`) on the top terrace, a
 * shed, dump trucks on the terraces, a digger and spoil heaps on the floor. The conveyor down into it, the iron stairs between its
 * terraces and the tunnel's roof are laid once the ground is (`QUARRY_WORKS`). Each part is lifted
 * to the floor it stands on.
 */
/** A berm of rock blocks 1.6 m across and 1.2 m high along `line`, each a step apart, so it reads as one bank. */
function berm(line: readonly (readonly [number, number])[]): Box[] {
  const out: Box[] = [];
  for (let i = 0; i + 1 < line.length; i++) {
    const [ax, az] = line[i], [bx, bz] = line[i + 1];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 1.4));
    for (let k = 0; k < n; k++) out.push(box(ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n, 1.6, 1.6, 1.2, "rock", 1));
  }
  return out;
}

function quarry(): Floors {
  const S = WORKS.storey;
  const out: Floors = [];
  // The rim yard: the crusher hall with the belt leaving its west wall, two hoppers on legs, a stack.
  out.push([
    LEVEL.shore,
    [
      ...hall(PLANT.x, PLANT.z, 30, 26, S * 3, { scale: WORKS, steel: 0, doors: [{ side: "e", at: -4, w: 7 }], hatches: [{ side: "s", at: -8 }, { side: "w" }], windows: ["e", "w"], mezz: [{ side: "w", depth: 6, y: S, stair: -4 }], columns: 8, roof: "n" }),
      box(PLANT.x + 8, PLANT.z - 6, 2.4, 2.4, S * 3 + 12, "steel", 2, S * 3),
      ...tank(-20, -110, 4, 9, "e", 0, 5),
      ...tank(-20, -98, 4, 9, "e", 0, 5),
      ...[-1, 1].flatMap((sx) => [-110, -98].map((z) => box(-20 + sx * 2.6, z, 0.5, 0.5, 5, "steel", 2))),
      box(45, -110, 9, 2.6, 3.4, "steel", 0),
      box(39.5, -110, 2.4, 2.6, 2.4, "steel", 3),
    ],
  ]);
  // The top terrace: a shed by the haul road, a dump truck, spoil heaps against the walls.
  out.push([
    LEVEL.quarryTop,
    [
      ...building(95, -48, 14, 9, S, { scale: WORKS, doors: ["s", "w"], windows: ["e"] }),
      box(70, 50, 3.4, 9, 3.6, "steel", 0),
      box(70, 44.5, 3.4, 2.6, 2.8, "steel", 3),
      box(-100, -10, 9, 7, 3.2, "rock", 1),
      box(-60, -52, 7, 6, 2.6, "rock"),
      box(112, 30, 6, 5, 2.4, "rock", 1),
      box(-40, 60, 6.2, 2.5, 2.6, "container", 0),
      // A safety berm of tipped rock along the top terrace's crest where it bends round over the
      // middle terrace by the south haul road's end (a real bench keeps one, about half a wheel high).
      ...berm([[49, 59], [55, 57], [59, 55], [63, 51], [67, 47], [70, 43], [73, 39], [76, 35.5], [79, 32]]),
    ],
  ]);
  // The middle terrace: a truck, a fuel bowser, a site hut.
  out.push([
    LEVEL.quarryMid,
    [
      box(55, 30, 3.4, 9, 3.6, "steel", 0),
      box(55, 24.5, 3.4, 2.6, 2.8, "steel", 3),
      box(62, -8, 2.5, 6.2, 2.6, "container", 2),
      ...building(-75, 30, 8, 7, HOME.storey, { scale: HOME, doors: ["e", "s"], windows: ["n"] }),
      box(-20, -22, 7, 5, 2.4, "rock"),
      box(-80, -10, 5, 6, 3, "rock", 1),
    ],
  ]);
  // The bucket-wheel excavator on the top terrace's east end, its boom out over the middle terrace.
  const bwe = excavator();
  out.push([LEVEL.quarryTop, bwe.on], [LEVEL.quarryTop, bwe.out, "loose"]);
  // The floor: a digger at work, spoil heaps and crates, a rock face to fight round.
  out.push([
    LEVEL.pit,
    [
      box(-14, 36, 1.4, 7, 1.2, "steel", 2),
      box(-8.6, 36, 1.4, 7, 1.2, "steel", 2),
      box(-11.3, 36, 6, 6, 4.2, "steel", 0, 1.2),
      box(-11.3, 33, 2, 2, 6.5, "steel", 3, 4.2),
      box(-11.3, 28, 1.2, 8, 7.2, "steel", 0, 6.2),
      box(-11.3, 23, 2.4, 2, 6.2, "steel", 2, 3),
      box(20, 22, 6, 7, 3.2, "rock", 1),
      box(-40, 28, 5, 5, 2.4, "rock"),
      box(10, 38, 1.2, 1.2, 0.9, "crate"),
      box(11.2, 38, 1.2, 1.2, 1.8, "crate"),
      box(-24, 2, 6.2, 2.5, 2.6, "container", 1),
      box(-50, 14, 1.2, 1.2, 0.9, "crate"),
    ],
  ]);
  return out;
}

/**
 * A parabolic dish antenna of aperture radius `r` and focal length `f`, its vertex at (vx, vy, vz),
 * its axis tilted `tilt` from the vertical toward `face`. The bowl is columns over a plan grid
 * `cell` wide that do not overlap, each from the lowest point of the bowl over it (less `thick`) to
 * the highest, so it reads as one stepped shell: white paint, its outer ring grey. The tilt stays
 * under the bowl's own slope at its rim from the vertical, so a column meets the bowl once. Its
 * feed legs from the rim's sides to the receiver at the focus are blocks stepping along them.
 */
interface DishOpts {
  r: number;
  f: number;
  tilt: number;
  face: Side;
  cell: number;
  thick: number;
  /** How wide the grey ring round the rim is. */
  rim: number;
  /** The receiver's cabin at the focus, its half size, and whether feed legs carry it. */
  feed?: number;
}
/** Plan axes of a dish facing `face`: local X runs back from its face, local Z across it. */
function dishAxes(face: Side) {
  const [dx, dz] = DIR[face];
  return { X: [-dx, -dz] as const, Z: [dz, -dx] as const };
}
/** A point of a dish at local (X, y, Z) in the world, for its vertex at (vx, vz). */
function dishPoint(vx: number, vz: number, face: Side, X: number, Z: number): [number, number] {
  const a = dishAxes(face);
  return [vx + X * a.X[0] + Z * a.Z[0], vz + X * a.X[1] + Z * a.Z[1]];
}
/** Blocks stepping from p to q, `t` thick, along the axis they run furthest on, not overlapping along it. */
function strand(p: readonly [number, number, number], q: readonly [number, number, number], t: number, tint: number): Box[] {
  const d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
  const ax = Math.abs(d[0]) >= Math.abs(d[2]) ? 0 : 2;
  const n = Math.max(1, Math.ceil(Math.abs(d[ax]) / 0.8));
  const out: Box[] = [];
  for (let i = 0; i < n; i++) {
    const a = p.map((v, j) => v + (d[j] * i) / n);
    const b = p.map((v, j) => v + (d[j] * (i + 1)) / n);
    const lo = a.map((v, j) => (j === ax ? Math.min(v, b[j]) : Math.min(v, b[j]) - t / 2));
    const hi = a.map((v, j) => (j === ax ? Math.max(v, b[j]) : Math.max(v, b[j]) + t / 2));
    out.push(rect(lo[0], lo[2], hi[0], hi[2], lo[1], hi[1], "steel", tint));
  }
  return out;
}
function dish(vx: number, vy: number, vz: number, o: DishOpts): Box[] {
  const { r, f, tilt, face, cell, thick } = o;
  const [c, s] = [Math.cos(tilt), Math.sin(tilt)];
  const k = s / (4 * f);
  // The bowl's height over local plan (X, Z), and its distance from the axis there squared, or null off it.
  const at = (X: number, Z: number): { y: number; d2: number } | null => {
    const D = c * c - 4 * k * (X + k * Z * Z);
    if (D < 0) return null;
    const u = (c - Math.sqrt(D)) / (2 * k);
    const d2 = u * u + Z * Z;
    return d2 <= r * r ? { y: vy + u * s + (d2 / (4 * f)) * c, d2 } : null;
  };
  const depth = (r * r) / (4 * f);
  const [x0, x1] = [-r * c - depth * s, r * c - depth * s];
  const out: Box[] = [];
  for (let X = x0; X < x1; X += cell)
    for (let Z = -r; Z < r; Z += cell) {
      const mid = at(X + cell / 2, Z + cell / 2);
      if (!mid) continue;
      const ys = [mid.y];
      for (const [a, b] of [[X, Z], [X + cell, Z], [X, Z + cell], [X + cell, Z + cell]]) {
        const q = at(a, b);
        if (q) ys.push(q.y);
      }
      const [px, pz] = dishPoint(vx, vz, face, X, Z);
      const [qx, qz] = dishPoint(vx, vz, face, X + cell, Z + cell);
      const rim = mid.d2 > (r - o.rim) ** 2;
      const [ax, az, bx, bz, lo] = [Math.min(px, qx), Math.min(pz, qz), Math.max(px, qx), Math.max(pz, qz), Math.min(...ys) - thick];
      out.push(rect(ax, az, bx, bz, lo, Math.max(...ys), "steel", rim ? 2 : 4));
      // The backing trusses under the bowl: a cross through the axis and a ring half way out.
      const d = Math.sqrt(mid.d2);
      const back = Math.abs(Z + cell / 2) < cell / 2 || Math.abs(X + cell / 2) < cell / 2 || Math.abs(d - r * 0.55) < cell / 2;
      if (back && !rim) out.push(rect(ax, az, bx, bz, lo - 1.4, lo, "steel", 2));
    }
  if (o.feed) {
    // The receiver at the focus, on legs from the rim either side of the axis and from its far edge.
    const [fx, fz] = dishPoint(vx, vz, face, -f * s, 0);
    const fy = vy + f * c;
    const h = o.feed;
    out.push(rect(fx - h, fz - h, fx + h, fz + h, fy - h, fy + h, "steel", 2));
    const foot = (X: number, Z: number, y: number): [number, number, number] => {
      const [x, z] = dishPoint(vx, vz, face, X, Z);
      return [x, y, z];
    };
    for (const side of [-1, 1]) out.push(...strand(foot(-depth * s, side * (r - cell / 2), vy + depth * c), [fx, fy, fz], 0.5, 2));
    out.push(...strand(foot(r * c - depth * s - cell / 2, 0, vy + r * s + depth * c), [fx, fy, fz], 0.5, 2));
  }
  return out;
}


/**
 * The relay station on the sandstone mesa, in its own frame, built to `WORKS`: the base's station
 * for talking to the ring. The big dish (`BIG_DISH`, 56 m across, its rim 49 m over the top) faces
 * west over the island on its pedestal, an open stair tower up to a gallery at its lowest rim; two
 * small dishes, the red-and-white mast (62 m) towards the north-west corner, the equipment block
 * (`HIGH_RISES`) and a generator hall inside a walled compound, a hut where the ledge road comes
 * up, a fuel tank.
 */
function relay(): Floors {
  const S = WORKS.storey;
  const D = BIG_DISH;
  // The pedestal: a concrete drum, the turntable on it, the yoke's two arms and the elevation axle
  // behind the dish's vertex, and the hub between the axle and the dish.
  const B = { x: D.x + 6 * Math.sin(D.tilt), y: D.y - 6 * Math.cos(D.tilt) };
  const pedestal: Box[] = [
    ...disc(B.x, D.z, 7, 2, 0, 12, "wall", 0),
    rect(B.x - 6, D.z - 13, B.x + 6, D.z + 13, 12, 13, "steel", 2),
    rect(B.x - 2.5, D.z - 12.5, B.x + 2.5, D.z - 10, 13, B.y + 1.6, "steel", 0),
    rect(B.x - 2.5, D.z + 10, B.x + 2.5, D.z + 12.5, 13, B.y + 1.6, "steel", 0),
    rect(B.x - 1.2, D.z - 10, B.x + 1.2, D.z + 10, B.y - 1.2, B.y + 1.2, "steel", 2),
  ];
  for (const t of [0.25, 0.6]) {
    const [hx, hy] = [B.x + (D.x - B.x) * t, B.y + (D.y - B.y) * t];
    pedestal.push(rect(hx - 1.6, D.z - 4.3, hx + 1.6, D.z + 4.3, hy - 1.6, hy + 1.6, "steel", 2));
  }
  const big = BIG_BOWL;
  // The stair tower to the gallery at the dish's lowest rim, the gallery from its top to the rim.
  const [T, rimX, G] = [DISH_STAIRS, DISH_RIM_X, DISH_STAIRS.floors * STOREY];
  const gallery = [...lattice(T.x, T.z, 6, 7, T.floors, G + 0.6, ["e"]), rect(T.x + 3, T.z - 2, rimX, T.z + 2, G - 0.3, G, "slab", 1)];
  gallery.push(rect(T.x + 3, T.z - 2, rimX, T.z - 1.85, G, G + 0.5, "steel", 2), rect(T.x + 3, T.z + 1.85, rimX, T.z + 2, G, G + 0.5, "steel", 2));
  // Two small dishes on concrete posts: one facing south by the north cliff, one west by the generators.
  const small = (x: number, z: number, face: Side) => [rect(x - 1.4, z - 1.4, x + 1.4, z + 1.4, 0, 5.2, "wall", 0), ...dish(x, 6.2, z, { r: 6, f: 4.8, tilt: Math.PI / 4, face, cell: 1.25, thick: 0.3, rim: 0.7, feed: 0.5 })];
  const top: Box[] = [
    ...pedestal,
    ...gallery,
    ...mast(-48, -28, 7, 4, 62),
    ...hall(45, 22, 20, 14, S + 2.5, { scale: WORKS, steel: 3, doors: [{ side: "w" }], hatches: [{ side: "s", at: 4 }], windows: ["n", "s"] }),
    ...tank(60, -30, 4, 8, "w"),
    ...compound(5, -5, 110, 70, 2.4, [
      { side: "w", at: 20, w: 8 },
      { side: "w", at: -22, w: 6 },
      { side: "s", at: -10, w: 8 },
      { side: "e", at: -5, w: 8 },
      { side: "n", at: 20, w: 6 },
    ]),
    ...building(-70, -20, 10, 8, S, { scale: WORKS, doors: ["e", "s"], windows: ["w"], roof: "n" }),
    box(-5, 12, 2.5, 6.2, 2.6, "container", 1),
    box(30, 14, 6.2, 2.5, 2.6, "container", 2),
    box(-40, -12, 6.2, 2.5, 2.6, "container", 0),
    box(10, -32, 1.2, 1.2, 0.9, "crate"),
    box(11.2, -32, 1.2, 1.2, 1.8, "crate"),
    box(34, -16, 4, 0.6, 2.4, "wall"),
    box(-60, 10, 0.6, 5, 1.2, "wall"),
  ];
  // The iron stairs bolted to the west cliff: a stair tower of five storeys from the foot, its
  // roof level with the top, and a catwalk from it across to the top's edge.
  const stairsTower = paint(tower(-106, 0, 8, 8, 5, { scale: WORKS, doors: [["w", "s"]], windows: [[], ["w"], ["w"], ["w"], ["w"]], open: ["e"] }), "wall", "steel", () => 2, (b) => b.tint === 0);
  return [
    [LEVEL.mesa, top],
    // The dishes stand on the top as it is: their bowls hang out past their posts, and pressing the
    // ground flat under a box near the edge would pull the cliff's foot up toward the top.
    [LEVEL.mesa, [...big, ...small(-25, -36, "s"), ...small(64, 20, "w")], "loose"],
    [LEVEL.foot, stairsTower],
    [LEVEL.foot, catwalk(-102, 0, -80, 0, LEVEL.mesa - LEVEL.foot, 2.2, 2), "loose"],
  ];
}

/**
 * The landing pad on top of the dam, in its own frame (the heart's, 190 m north): the titan's
 * arena on the open pad ringed by blast walls, an old runway along its north side, two hangars
 * between them with mezzanines and stairs up their sides to their roofs, the control tower
 * (`HIGH_RISES`) with its glazed cab, fuel tanks, and a parapet along the dam's crest.
 */
function pad(): Box[] {
  const S = WORKS.storey;
  const out: Box[] = [
    box(0, 34, 16, 14, 0.25, "pad"),
    box(-20, 8, 2.4, 2.4, 3.8, "wall"),
    box(20, 8, 2.4, 2.4, 3.8, "wall"),
    box(-32, 34, 2.4, 2.4, 3.8, "wall"),
    box(32, 34, 2.4, 2.4, 3.8, "wall"),
    box(-30, 18, 1.2, 1.2, 0.9, "crate"),
    box(30, 18, 1.2, 1.2, 0.9, "crate"),
    box(0, -6, 6.2, 2.5, 2.6, "container", 0),
    box(-36, 46, 4, 8, 2.4, "tower"),
    ...stairs(-34, 46, "e", 2, 2.4),
    box(36, 46, 4, 8, 2.4, "tower"),
    ...stairs(34, 46, "w", 2, 2.4),
  ];
  // The runway's paint: a dashed centre line and the thresholds at both ends.
  for (let x = -100; x <= 100; x += 14) out.push(rect(x - 3.5, -42.3, x + 3.5, -41.7, 0, 0.04, "steel", 4));
  for (const x of [-112, 112]) for (let z = -50; z <= -34; z += 2.6) out.push(rect(x - 3, z - 0.5, x + 3, z + 0.5, 0, 0.04, "steel", 4));
  for (const sx of [-1, 1] as const)
    out.push(
      ...hall(sx * 72, -5, 40, 28, S * 3, {
        scale: WORKS,
        steel: 2,
        doors: [{ side: "n", w: 14 }],
        hatches: [{ side: "s", at: -sx * 10 }, { side: sx < 0 ? "e" : "w", at: 4 }],
        windows: ["s"],
        mezz: [{ side: "s", depth: 6, y: S, stair: sx * 8 }],
        columns: 10,
        roof: sx < 0 ? "w" : "e",
      }),
      box(sx * 72, 18, 6.2, 2.5, 2.6, "container", sx < 0 ? 0 : 1),
    );
  // The control tower's cab: glass all round on its roof, an aerial over it.
  const top = PAD_TOWER.floors * S;
  const holes: Hole[] = SIDES.flatMap((side) => [-2.5, 2.5].map((at) => ({ side, at, w: 3.2, sill: 0.9, head: 2.4 })));
  out.push(...shell(PAD_TOWER.x, PAD_TOWER.z, 10, 10, top, top + 2.7, holes));
  out.push(box(PAD_TOWER.x, PAD_TOWER.z, 10.6, 10.6, top + 3.0, "slab", 1, top + 2.7));
  out.push(box(PAD_TOWER.x + 3, PAD_TOWER.z - 3, 0.3, 0.3, top + 9, "steel", 2, top + 3.0));
  out.push(...tank(98, 38, 5, 9, "w", 0), ...tank(98, 54, 4, 7, "w", 1));
  return out;
}

/**
 * A round of radius r about (cx, cz) from y0 to h, built of columns `step` wide along x that do not
 * overlap (so their tops never fight on screen), each as deep as the round at its middle.
 */
function disc(cx: number, cz: number, r: number, step: number, y0: number, h: number, kind: BoxKind, tint = 0): Box[] {
  const out: Box[] = [];
  const n = Math.round((2 * r) / step);
  for (let i = 0; i < n; i++) {
    const x0 = cx - r + i * step;
    const hz = Math.sqrt(r * r - (x0 + step / 2 - cx) ** 2);
    out.push(rect(x0, cz - hz, x0 + step, cz + hz, y0, h, kind, tint));
  }
  return out;
}

/** How far the edge of `disc(0, 0, r, step)` lies from its middle along z at x = 0 (the column there). */
const discEdge = (r: number, step: number) => Math.sqrt(r * r - (step / 2) ** 2);

/**
 * The anchor of the tether that once climbed from here to the orbital ring, in its own frame, in
 * heights over the landing pad (`ANCHOR`): the concrete plinth, the clamp ring on it with stairs up
 * every side and four anchor blocks, and the shaft that held the tether's root. The shaft is of the
 * tether's pale composite, banded and railed at its corners, and broken off at different heights on
 * each side, scorched where it broke; doors at its foot open on a steel scaffold that climbs nine
 * storeys inside it to a gallery with windows all round. The stairs up the plinth's sides from the
 * ground round it are laid once the ground is built (`LAID`).
 */
function anchor(): Box[] {
  const { r, top, foot, ring, ringTop, shaft: S, wall: T, floors } = ANCHOR;
  const G = ANCHOR_GALLERY;
  const out: Box[] = [...disc(0, 0, r, 6, foot, top, "wall", 0), ...disc(0, 0, ring, 5.5, top, ringTop, "wall", 1)];
  // Up onto the clamp ring from the plinth, on every side.
  const edge = discEdge(ring, 5.5);
  for (const side of SIDES) {
    const [dx, dz] = DIR[side];
    const e = dz !== 0 ? edge : ring;
    out.push(...lift(top, stairs(dx * e, dz * e, side, dz !== 0 ? 8 : 5, ringTop - top)));
  }
  // The anchor blocks the tether's cables were made fast to.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) out.push(box(sx * 13, sz * 13, 5, 5, ringTop + 4.5, "tower", 0, ringTop));
  // The shaft: up to the gallery, doors north and south and tall slits for light; the gallery's
  // band of windows; then the broken walls above it, each side ending at its own height.
  const slits: Hole[] = SIDES.flatMap((side) => [-6.5, 6.5].map((at) => ({ side, at, w: 1.4, sill: 4, head: G - ringTop - 2.5 })));
  out.push(...shell(0, 0, 2 * S, 2 * S, ringTop, G - 0.3, [{ side: "s", w: 6, head: 8 }, { side: "n", w: 6, head: 8 }, ...slits], "steel", 5, T));
  out.push(...shell(0, 0, 2 * S, 2 * S, G - 0.3, G + 3.7, SIDES.flatMap((side) => [-6, 0, 6].map((at) => ({ side, at, w: 3.5, sill: 1.2, head: 3.6 }))), "steel", 5, T));
  const I = S - T;
  const tops: Record<Side, number> = { n: 92, e: 80, s: 70, w: 86 };
  const wallAt: Record<Side, (y0: number, h: number, a?: number, b?: number) => Box> = {
    n: (y0, h, a = -S, b = S) => rect(a, -S, b, -I, y0, h, "steel", 5),
    s: (y0, h, a = -S, b = S) => rect(a, I, b, S, y0, h, "steel", 5),
    w: (y0, h, a = -I, b = I) => rect(-S, a, -I, b, y0, h, "steel", 5),
    e: (y0, h, a = -I, b = I) => rect(I, a, S, b, y0, h, "steel", 5),
  };
  const scorch = (b: Box): Box => ({ ...b, tint: 7 });
  for (const side of SIDES) out.push(wallAt[side](G + 3.7, tops[side] - 5), scorch(wallAt[side](tops[side] - 5, tops[side])));
  // Jagged teeth left standing over the breaks.
  out.push(scorch(wallAt.n(tops.n, tops.n + 7, -S, -6)), scorch(wallAt.n(tops.n, tops.n + 3.5, 2, 5)));
  out.push(scorch(wallAt.w(tops.w, tops.w + 6, 3, I)), scorch(wallAt.e(tops.e, tops.e + 9, -I, -4)), scorch(wallAt.s(tops.s, tops.s + 5, 5, S)));
  // The guide rails up its corners, the tallest still the highest thing on the island.
  const rails: [number, number, number][] = [[-1, -1, 104], [1, -1, 84], [1, 1, 66], [-1, 1, 78]];
  for (const [sx, sz, h] of rails) out.push(box(sx * (S + 0.3), sz * (S + 0.3), 3, 3, h - 3, "steel", 6, ringTop), box(sx * (S + 0.3), sz * (S + 0.3), 3, 3, h, "steel", 7, h - 3));
  // Bands round it every 12 m, below where each side broke.
  for (let y = 14; y < 90; y += 12) {
    if (y > G - 2 && y < G + 5) continue;
    const band: Record<Side, Box> = {
      n: rect(-S - 0.35, -S - 0.35, S + 0.35, -S, y, y + 0.8, "steel", 6),
      s: rect(-S - 0.35, S, S + 0.35, S + 0.35, y, y + 0.8, "steel", 6),
      w: rect(-S - 0.35, -S, -S, S, y, y + 0.8, "steel", 6),
      e: rect(S, -S, S + 0.35, S, y, y + 0.8, "steel", 6),
    };
    for (const side of SIDES) if (y + 0.8 < tops[side] - 5) out.push(band[side]);
  }
  // Inside: the scaffold from the floor to the gallery, open onto it on every side at its top,
  // and the gallery's floor round it to the walls.
  out.push(...lift(ringTop, lattice(0, 0, 10, 10, floors, floors * STOREY + 0.6, ["n", "s", "e", "w"])));
  out.push(...slabWithHole(-I, -I, I, I, G - 0.3, G, -5, -5, 5, 5));
  return out;
}

/**
 * A length of the fallen tether lying along x from x0 to x1 round z = 0 in the anchor's frame,
 * 12 m across: its sides from `foot` up, shoulders stepping in over them, its back's top at `back`, darker ribs
 * every 9 m round it. A broken end (`broken`) is scorched, its back left reaching on past its sides.
 * Hollow (`ceiling`), its floor is a deck at 0 between its sides, under a roof `ceiling` high, its
 * sides open where `breaches` (ranges along x) tore them: a corridor to walk through; else it is
 * solid, to climb onto and to hide behind.
 */
interface TetherPiece {
  x0: number;
  x1: number;
  foot: number;
  back: number;
  broken: { w?: true; e?: true };
  ceiling?: number;
  breaches?: { side: "n" | "s"; a: number; b: number }[];
}

function tetherPiece(t: TetherPiece): Box[] {
  const out: Box[] = [];
  const SCORCH = 1.6;
  // A length along x of one part of the cross-section, its broken ends scorched; `reach` runs it on past the sides there.
  const run = (z0: number, z1: number, y0: number, h: number, reach = 0, a = t.x0, b = t.x1) => {
    const wa = t.broken.w && a === t.x0 ? a - reach : a;
    const eb = t.broken.e && b === t.x1 ? b + reach : b;
    const lo = t.broken.w && a === t.x0 ? wa + SCORCH : wa;
    const hi = t.broken.e && b === t.x1 ? eb - SCORCH : eb;
    out.push(rect(lo, z0, hi, z1, y0, h, "steel", 5));
    if (lo > wa) out.push(rect(wa, z0, lo, z1, y0, h, "steel", 7));
    if (hi < eb) out.push(rect(hi, z0, eb, z1, y0, h, "steel", 7));
  };
  const ribs = (zs: number, y0: number, h: number, skip: (x: number) => boolean = () => false) => {
    for (let x = t.x0 + 4.5; x + 0.8 < t.x1 - 2; x += 9) if (!skip(x)) out.push(rect(x, -zs, x + 0.8, zs, y0, h, "steel", 6));
  };
  // Solid: the sides, a chamfer stepping in over them, and the back, so it reads round from the ground.
  if (t.ceiling === undefined) {
    const [side, chamfer] = [t.back - 3, t.back - 1.5];
    run(-6, 6, t.foot, side);
    run(-5, 5, side, chamfer, 1.2);
    run(-3.5, 3.5, chamfer, t.back, 2.5);
    ribs(6.3, t.foot, side + 0.3);
    ribs(5.3, side, chamfer + 0.3);
    ribs(3.8, chamfer, t.back + 0.25);
    return out;
  }
  const c = t.ceiling;
  // The sides, broken through where breached.
  for (const side of ["n", "s"] as const) {
    const [z0, z1] = side === "n" ? [-6, -4.4] : [4.4, 6];
    const gaps = (t.breaches ?? []).filter((g) => g.side === side).sort((p, q) => p.a - q.a);
    let cur = t.x0;
    for (const g of gaps) {
      run(z0, z1, t.foot, c, 0, cur, g.a);
      cur = g.b;
    }
    run(z0, z1, t.foot, c, 0, cur, t.x1);
  }
  run(-4.8, -3, c, t.back - 1, 1.2);
  run(3, 4.8, c, t.back - 1, 1.2);
  run(-3, 3, c, t.back, 2.5);
  out.push(rect(t.x0, -4.4, t.x1, 4.4, 0, 0.2, "slab"));
  const breached = (x: number) => (t.breaches ?? []).some((g) => x + 0.8 > g.a - 0.5 && x < g.b + 0.5);
  for (const zs of [-1, 1]) for (let x = t.x0 + 4.5; x + 0.8 < t.x1 - 2; x += 9) if (!breached(x)) out.push(rect(x, zs < 0 ? -6.3 : 6, x + 0.8, zs < 0 ? -6 : 6.3, t.foot, c, "steel", 6));
  // Starting inside the roof keeps the rib's underside out of the ceiling's plane, which would flicker.
  ribs(5.1, c + 0.2, t.back - 0.7);
  ribs(3.3, t.back, t.back + 0.3);
  return out;
}

/** The fallen tether's lengths, in the anchor's frame: east of the plinth and west past the pass road, gaps between them to walk through. */
const TETHER = {
  /** The root end, lying from the plinth's east side, its back level with the plinth's top: walked out onto from it. */
  east: { x0: ANCHOR.r, x1: 96 },
  /** Further east, sunk deeper, broken at both ends short of the railway's embankment. */
  far: { x0: 108, x1: 150 },
  /** West of the pass road: hollow, a corridor through it with its sides torn open. */
  corridor: { x0: -150, x1: -84 },
  /** The far west, sunk to its shoulders, stairs of rubble up its south side; it ends short of the village's hill. */
  west: { x0: -250, x1: -162 },
} as const;
/** The corridor's floor: the ground between at its middle, pressed flat under it. */
const TETHER_FLOOR = floorLevel(...inArea("anchor", (TETHER.corridor.x0 + TETHER.corridor.x1) / 2, 0));

/** The parapet along the dam's crest, in the pad's frame, open where the intake tower's catwalk lands and over the inspection gallery's cut. It stands on the crest's edge, which it does not press flat. */
const CREST_PARAPET: Box[] = [rect(-58, 72.4, -37.2, 72.8, 0, 1.0, "wall", 1), rect(-32.8, 72.4, 6.5, 72.8, 0, 1.0, "wall", 1), rect(33.5, 72.4, 58, 72.8, 0, 1.0, "wall", 1)];

/**
 * The dam's face, in the heart's frame, on the lakebed: the intake tower standing in front of it,
 * six storeys of 5 m from the mud to the crest with stairs inside and windows over the lakebed
 * from its second storey up (its ground storey shut, so it is gone down, never climbed into), a
 * catwalk from its roof to the crest; and the outflow pipes lying out from the dam's foot.
 */
function damFace(): Box[] {
  const windows: Side[][] = [[], ["s", "e"], ["s", "w"], ["s", "e", "w"], ["s", "e", "w"], ["s", "e", "w"]];
  const intake = tower(-35, -95, 9, 9, 6, { scale: INTAKE, doors: [[], [], [], [], [], []], windows, open: ["n"] });
  return [
    ...intake,
    box(-12, -96, 3, 15, 3, "steel", 2),
    box(-12, -88.2, 3.6, 0.6, 3.6, "steel", 2),
    box(-4, -97, 3, 13, 3, "steel", 2),
    box(-4, -90.2, 3.6, 0.6, 3.6, "steel", 2),
  ];
}

/**
 * The drowned town on the lakebed, in the heart's frame: houses built to `HOUSE` with stairs up to
 * their roofs and planks between some, so a fight goes from roof to roof; the church with its
 * spire (`HIGH_RISES`, its steeple added here); the piers of the old road bridge across the valley
 * standing out of the mud with a span still on two of them; a bus sunk to its windows.
 */
function heartTown(): Box[] {
  const spire = HIGH_RISES[0];
  const [hx, hz] = AREA.heart;
  const sx = spire.x - hx;
  const sz = spire.z - hz;
  const steeple = spire.floors * STOREY;
  return [
    // The church: a nave of two storeys' height, the spire at its north end, the steeple over it.
    ...hall(-25, 4, 14, 26, 8.5, { hatches: [{ side: "s" }, { side: "e", at: 4 }, { side: "w", at: -4 }], windows: ["e", "w"], columns: 6 }),
    box(sx, sz, 7.4, 7.4, steeple + 1.4, "wall", 1, steeple),
    box(sx, sz, 5, 5, steeple + 4.5, "wall", 1, steeple + 1.4),
    box(sx, sz, 3, 3, steeple + 8, "wall", 1, steeple + 4.5),
    box(sx, sz, 1, 1, steeple + 12, "wall", 1, steeple + 8),
    // Houses round two streets, roofs to climb onto.
    ...building(10, -20, 9, 7, STOREY, { doors: ["s", "w"], windows: ["n"], roof: "e" }),
    ...tower(26, -20, 8, 8, 2, { doors: [["s", "w"]], windows: [["e"], ["n", "e"]] }),
    ...building(42, -14, 8, 8, STOREY, { doors: ["w"], windows: ["e"], roof: "n" }),
    ...tower(10, 10, 10, 8, 2, { doors: [["s", "w"]], windows: [["n"], ["n", "w"]], open: ["e"] }),
    ...tower(26, 10, 8, 8, 2, { doors: [["s", "e"]], windows: [["n"], ["n", "e"]], open: ["w"] }),
    bridge(15, 9, 22, 11, STOREY * 2),
    ...building(42, 14, 7, 8, STOREY, { doors: ["w", "n"], windows: ["e"], roof: "s" }),
    ...building(-2, 34, 10, 6, STOREY, { doors: ["n", "e"], windows: ["s"] }),
    ...building(22, 36, 8, 6, STOREY, { doors: ["w"], windows: ["e"], roof: "s" }),
    ...building(-48, 22, 8, 7, STOREY, { doors: ["e", "n"], windows: ["w"], roof: "s" }),
    ...tower(-50, -22, 9, 8, 2, { doors: [["e", "s"]], windows: [["w"], ["n", "w"]] }),
    ...building(8, -46, 8, 6, STOREY, { doors: ["s", "e"], roof: "w" }),
    box(-6, 12, 1.2, 1.2, 0.9, "crate"),
    box(34, 0, 1.2, 1.2, 1.8, "crate"),
    box(-38, 6, 0.6, 8, 1.4, "wall"),
    box(56, 22, 0.6, 8, 1.4, "wall"),
    // The old road bridge's piers, a span still lying across the middle two.
    ...[-45, -15, 15, 45].map((x) => box(x, 78, 6, 9, 20, "tower")),
    rect(-18, 73.5, 18, 82.5, 19.2, 20, "slab", 1),
    rect(45, 73.5, 54, 82.5, 19.2, 20, "slab", 1),
    // The bus, sunk to its windows.
    box(32, 52, 2.6, 11, 1.6, "steel", 3, -1.4),
    box(32, 52, 2.65, 10.6, 1.25, "steel", 1, 0.85),
  ];
}

/** The catwalk from the intake tower's roof to the crest, in the heart's frame over the lakebed: over the dam's face, which it does not press. */
const INTAKE_CATWALK = catwalk(-35, -99.5, -35, -119, LEVEL.dam - LEVEL.lakebed, 2.2, 2);

/** Where the drowned town's other roofs stick out of the mud banks, in the heart's frame: [x, z, width, depth]. */
const BURIED_ROOFS: [number, number, number, number][] = [
  [-48, 62, 9, 7],
  [52, 46, 8, 9],
  [-58, -50, 8, 6],
];

/** The plateau over the lakebed's west side, in the heart's frame: three rock terraces climbing to a lookout over the lakebed. */
function plateau(): Box[] {
  return [
    box(-112, -10, 30, 24, 2.4, "rock"),
    box(-115, -12, 18, 14, 4.8, "rock", 1),
    box(-118, -14, 8, 8, 7.2, "rock"),
    ...stairs(-97, -5, "e", 3, 2.4, 1),
    ...stairs(-109, -22, "n", 3, 2.4, 1),
    ...stairs(-106, -9, "e", 2, 4.8, 1, 2.4),
    ...stairs(-114, -12, "e", 1.6, 7.2, 1, 4.8),
    box(-118, -19.6, 8, 0.4, 8.2, "wall", 1, 7.2),
  ];
}

/**
 * The terraced fields and the abandoned village, in the village's frame, built to `HOME` in dry
 * stone: farmhouses and barns on the terraces, the windmill and a small temple on the hill,
 * chest-high dry-stone walls along the fields (the cover there), irrigation channels too low to
 * stop a step. Each part is lifted to its terrace; the steps between terraces are laid once the
 * ground is (`TERRACE_STAIRS`).
 */
function village(): Floors {
  const S = HOME.storey;
  const wall = (x0: number, z0: number, x1: number, z1: number) => rect(x0, z0, x1, z1, 0, 1.3, "wall", 3);
  const channel = (x0: number, x1: number, z: number) => [rect(x0, z - 0.7, x1, z - 0.5, 0, 0.4, "wall", 1), rect(x0, z + 0.5, x1, z + 0.7, 0, 0.4, "wall", 1)];
  return [
    [
      LEVEL.field,
      [
      ...stone(tower(-20, 50, 10, 8, 2, { scale: HOME, doors: [["s", "e"]], windows: [["w"], ["n", "s", "w"]] })),
      ...stone(tower(40, 64, 9, 8, 2, { scale: HOME, doors: [["w", "s"]], windows: [["e"], ["n", "e"]] })),
      ...stone(hall(10, 58, 16, 10, 6, { scale: HOME, doors: [{ side: "s", w: 4 }], hatches: [{ side: "n" }] })),
      wall(-58, 40, -30, 40.6),
      wall(-24, 40, 0, 40.6),
      wall(56, 44, 56.6, 72),
      wall(-8, 70, 24, 70.6),
      ...channel(-55, 85, 74),
    ]],
    [
      LEVEL.fieldMid,
      [
      ...stone(hall(20, 12, 20, 12, 6.5, { scale: HOME, doors: [{ side: "s", w: 4 }, { side: "n", w: 4 }], hatches: [{ side: "w" }] })),
      ...stone(building(-40, 18, 9, 7, S, { scale: HOME, doors: ["s", "e"], windows: ["n"], roof: "w" })),
      wall(-70, 4, -52, 4.6),
      wall(-30, 4, 4, 4.6),
      wall(40, 26, 40.6, 32),
      ...channel(-70, 70, 28),
    ]],
    [
      LEVEL.fieldTop,
      [
      ...stone(tower(-40, -25, 10, 8, 2, { scale: HOME, doors: [["s", "e"]], windows: [["w"], ["n", "s"]] })),
      ...stone(building(20, -28, 8, 7, S, { scale: HOME, doors: ["s"], windows: ["e"] })),
      wall(-70, -36, -54, -35.4),
      wall(-14, -36, 8, -35.4),
      wall(32, -40, 32.6, -14),
    ]],
    [
      LEVEL.hill,
      [
      // The windmill: a stone tower of three storeys, its cap, and its sails across its south face.
      ...stone(tower(-35, -70, 8, 8, 3, { scale: HOME, doors: [["e"]], windows: [["w"], ["s", "n"], ["s", "e", "w"]] })),
      box(-35, -70, 8.6, 8.6, S * 3 + 1.4, "wall", 1, S * 3),
      box(-35, -65.6, 1, 1, 9.2, "steel", 2, 8),
      box(-35, -65.3, 1.2, 0.3, 16.6, "steel", 1, 1.2),
      box(-35, -65.3, 15.4, 0.3, 9.2, "steel", 1, 8),
      // The temple: a hall on a low plinth, its roof stepping up to a ridge.
      box(2, -68, 18, 14, 0.4, "wall", 3),
      ...building(2, -68, 14, 10, 4.4, { scale: HOME, doors: ["s"], windows: ["e", "w"] }).map((b) => ({ ...b, y0: b.y0 + 0.4, h: b.h + 0.4 })),
      box(2, -68, 16, 12, 5.2, "wall", 2, 4.8),
      box(2, -68, 11, 7, 6.0, "wall", 2, 5.2),
      box(2, -68, 6, 2, 6.8, "wall", 2, 6.0),
      ...stairs(2, -60.8, "s", 3, 0.4, 1),
      wall(-60, -52, -50, -51.4),
      wall(18, -50, 28, -49.4),
    ]],
  ];
}

/** A stack of storey-high decks over [x0, x1] x [z0, z1] with ramps between them along its east and west edges: a multi-storey car park. */
function carPark(x0: number, z0: number, x1: number, z1: number, decks: number): Box[] {
  const H = HOME.storey;
  const lane = 6;
  const out: Box[] = [];
  for (let k = 1; k <= decks; k++) {
    const y = k * H;
    // The deck, open over the lane its ramp comes up through.
    const [ax0, ax1] = k % 2 === 1 ? [x0, x1 - lane] : [x0 + lane, x1];
    out.push(rect(ax0, z0, ax1, z1, y - 0.3, y, "slab"));
    // Its ramp up from the deck below: east lane rising north, west lane rising south, in turn.
    if (k % 2 === 1) out.push(...ramp(x1 - lane, z0, x1, z1, y - H, y, "n", y - H - 0.3 < 0 ? 0 : y - H));
    else out.push(...ramp(x0, z0, x0 + lane, z1, y - H, y, "s", y - H));
    // A knee-high wall round its outer edges, open at its lanes' ends.
    if (ax0 === x0) out.push(rect(x0, z0, x0 + 0.25, z1, y, y + 1.0, "wall", 1));
    if (ax1 === x1) out.push(rect(x1 - 0.25, z0, x1, z1, y, y + 1.0, "wall", 1));
    out.push(rect(ax0, z1 - 0.25, ax1, z1, y, y + 1.0, "wall", 1));
  }
  for (let x = x0 + 0.4; x <= x1; x += (x1 - x0 - 0.8) / 4)
    for (const z of [z0 + 0.4, (z0 + z1) / 2, z1 - 0.4]) out.push(box(x, z, 0.7, 0.7, decks * H - 0.3, "wall", 0));
  return out;
}

/**
 * The works and the housing beside them, in the factory's frame, on one floor: the sawtooth-roofed
 * shed (`WORKS`), the water tower over it all, the multi-storey car park, four blocks of flats of
 * five storeys (`HOME`, one of them in `HIGH_RISES`), trucks and containers about the yards.
 */
function factory(): Box[] {
  const S = WORKS.storey;
  const out: Box[] = [
    ...hall(-55, -35, 72, 40, S * 2, {
      scale: WORKS,
      doors: [{ side: "n", at: -20, w: 7 }, { side: "s", at: 15, w: 7 }],
      hatches: [{ side: "e" }, { side: "w", at: 6 }, { side: "s", at: -20 }],
      windows: ["n"],
      mezz: [{ side: "s", depth: 6, y: S, stair: -4 }],
      columns: 9,
    }),
  ];
  // The sawtooth roof: six teeth across the shed, each rising east and falling sheer.
  for (let i = 0; i < 6; i++) {
    const xa = -91 + i * 12;
    for (let k = 0; k < 3; k++) out.push(rect(xa + k * 4, -55, xa + (k + 1) * 4, -15, S * 2, S * 2 + (k + 1) * 1.1, k === 2 ? "steel" : "wall", k === 2 ? 2 : 1));
  }
  // The water tower: a tank on four legs, 28 m to its cap.
  for (const [dx, dz] of [[-3.5, -3.5], [3.5, -3.5], [-3.5, 3.5], [3.5, 3.5]]) out.push(box(5 + dx, -50 + dz, 0.6, 0.6, 20, "steel", 2));
  out.push(...tank(5, -50, 4.5, 7, "s", 0, 20));
  out.push(...carPark(55, -50, 95, -20, 3));
  for (const x of [-95, -55, -15, 25]) if (x !== HIGH_RISES[4].x - AREA.factory[0]) out.push(...tower(x, 45, 30, 12, 5, { scale: HOME, doors: [["s", "w"]], windows: [["n", "e"], ["n", "s"], ["n", "s"], ["n", "s"], ["n", "s", "e"]] }));
  out.push(
    box(-10, -5, 3.4, 9, 3.6, "steel", 1),
    box(-10, -10.5, 3.4, 2.6, 2.8, "steel", 3),
    box(30, -10, 6.2, 2.5, 2.6, "container", 0),
    box(30, -10, 6.2, 2.5, 5.2, "container", 2, 2.6),
    box(-100, 0, 2.5, 6.2, 2.6, "container", 1),
    box(60, 10, 1.2, 1.2, 0.9, "crate"),
    box(61.2, 10, 1.2, 1.2, 1.8, "crate"),
    box(-70, 15, 6, 0.6, 1.2, "wall"),
    box(80, 25, 0.6, 6, 1.2, "wall"),
  );
  return out;
}

/**
 * The hall's shell: the segment door the full height of a segment in its east end (its shutter
 * half down), roller doors and plain doors through the plinth, low windows to shoot from, a band
 * of tall windows high in the cladding over the cranes, pilasters outside every 10 m, a cornice,
 * and a roof of four strips with skylights between them, torn open over the fallen crane; the
 * south cladding torn away over the segment (`GASH`), so the sun reaches it and it is seen from the street.
 */
function assemblyShell(): Box[] {
  const { x0, x1, z0, z1, H, plinth: P } = ASSEMBLY;
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  const w = x1 - x0;
  const d = z1 - z0;
  const along = (x: number) => x - cx;
  const roller = (side: Side, at: number): Hole => ({ side, at, w: 8, head: 7 });
  const hatch = (side: Side, at: number): Hole => ({ side, at, w: WORKS.door, head: WORKS.doorHead });
  const low = (side: Side, at: number): Hole => ({ side, at, w: WORKS.window, sill: WORKS.sill, head: WORKS.windowHead });
  const DOOR = { w: 26, head: 30 };
  const plinthHoles: Hole[] = [
    { side: "e", at: 0, w: DOOR.w, head: DOOR.head },
    roller("w", 0),
    roller("s", along(-70)),
    roller("s", along(12)),
    hatch("s", along(-30)),
    hatch("n", along(-60)),
    roller("n", along(0)),
    ...[-90, -50, -10, 30].map((x) => low("s", along(x))),
    ...[-85, -40, 20, 38].map((x) => low("n", along(x))),
    low("w", -12),
    low("w", 12),
  ];
  // The tall windows over the cranes, between the pilasters; the segment door runs on up through
  // the cladding. Over the segment the south cladding is torn away (`GASH`), its pilasters left standing.
  const high: Hole[] = [{ side: "e", at: 0, w: DOOR.w, head: DOOR.head - P }, { side: "s", at: along((GASH.x0 + GASH.x1) / 2), w: GASH.x1 - GASH.x0, sill: GASH.y0 - P, head: GASH.y1 - P }];
  const pane = (side: Side, at: number): Hole => ({ side, at, w: 4, sill: 30 - P, head: 37 - P });
  for (let x = x0 + 5; x < x1; x += 10) {
    high.push(pane("n", along(x)));
    if (x + 2 < GASH.x0 || x - 2 > GASH.x1) high.push(pane("s", along(x)));
  }
  for (const z of [-10, 0, 10]) high.push(pane("w", z));
  // The plinth stands 0.2 m proud of the cladding, so a ledge runs round the hall at its top.
  const out: Box[] = [...shell(cx, cz, w + 0.4, d + 0.4, 0, P, plinthHoles, "wall", 0, 0.8), ...shell(cx, cz, w, d, P, H - 0.5, high, "steel", 3, 0.5)];
  // Torn cladding left hanging into the gash and standing up from its foot, set into the wall's thickness.
  for (const [a, b, lo, hi] of [[GASH.x0, GASH.x0 + 5, GASH.y0, GASH.y0 + 4], [GASH.x0 + 4, GASH.x0 + 9, GASH.y1 - 5, GASH.y1], [GASH.x1 - 12, GASH.x1 - 7, GASH.y1 - 3, GASH.y1], [GASH.x1 - 6, GASH.x1, GASH.y0, GASH.y0 + 3]] as const) out.push(rect(a + 0.05, z1 - 0.45, b - 0.05, z1 - 0.05, lo, hi, "steel", 3));
  // The shutter of the segment door, half down, and its drum outside over the opening.
  out.push(rect(x1 - 0.4, cz - DOOR.w / 2, x1 - 0.1, cz + DOOR.w / 2, 23, DOOR.head, "steel", 2), rect(x1, cz - DOOR.w / 2 - 1, x1 + 1.3, cz + DOOR.w / 2 + 1, DOOR.head, DOOR.head + 1.6, "steel", 2));
  // Pilasters up the long sides, from the plinth's ledge to the cornice.
  for (let x = x0 + 10; x < x1 - 1; x += 10) out.push(rect(x - 0.45, z0 - 0.6, x + 0.45, z0 + 0.1, P, H - 1.6, "steel", 2), rect(x - 0.45, z1 - 0.1, x + 0.45, z1 + 0.6, P, H - 1.6, "steel", 2));
  // The cornice: the long sides' run the full length, the ends' between them.
  out.push(
    rect(x0 - 0.4, z0 - 0.4, x1 + 0.4, z0, H - 1.6, H + 0.5, "steel", 2),
    rect(x0 - 0.4, z1, x1 + 0.4, z1 + 0.4, H - 1.6, H + 0.5, "steel", 2),
    rect(x0 - 0.4, z0, x0, z1, H - 1.6, H + 0.5, "steel", 2),
    rect(x1, z0, x1 + 0.4, z1, H - 1.6, H + 0.5, "steel", 2),
  );
  // The roof in four strips along the hall, skylights between them; the middle two torn open
  // where the ring's debris came through and brought the crane down.
  // Steel deck, so its underside reads grey from the floor.
  const strips: [number, number, boolean][] = [
    [z0, -53, false],
    [-48, -42.5, true],
    [-37.5, -32, true],
    [-27, z1, false],
  ];
  const skylights = [[-53, -48], [-42.5, -37.5], [-32, -27]] as const;
  const torn = [BRIDGES.fallen - 9, BRIDGES.fallen + 7];
  for (const [a, b, middle] of strips)
    if (middle) out.push(rect(x0, a, torn[0], b, H - 0.5, H, "steel", 2), rect(torn[1], a, x1, b, H - 0.5, H, "steel", 2));
    else out.push(rect(x0, a, x1, b, H - 0.5, H, "steel", 2));
  // Purlins across the skylights every 10 m, under the roof's plane.
  for (let x = x0 + 5; x < x1; x += 10) for (const [a, b] of skylights) if (x < torn[0] || x > torn[1] || a === -53 || a === -32) out.push(rect(x - 0.2, a, x + 0.2, b, H - 1.1, H - 0.6, "steel", 2));
  return out;
}

/**
 * Inside the hall: the mezzanines along its walls, the open stair tower up to the crane runway in
 * its north-west corner, the runway's walkway along the north wall to the cab crane's bridge (its cab
 * at the south end holds a bin), the crane over the segment lowering a frame into it, the crane that
 * fell, its bridge lying from the floor up onto the south mezzanine, the roof's debris round it,
 * rails along the floor out of the segment door, and the stock and the work benches on the floor.
 */
function assemblyFloor(): Box[] {
  const S = WORKS.storey;
  const { x0, x1, z0, z1, crane: C } = ASSEMBLY;
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  const w = x1 - x0;
  const d = z1 - z0;
  // The plinth's inner face: the mezzanines stop at it.
  const WALL = 0.6;
  const along = (x: number) => x - cx;
  // A concrete floor over the dune's sand.
  const out: Box[] = [rect(x0 + 0.6, z0 + 0.6, x1 - 0.6, z1 - 0.6, 0, 0.1, "step", 0)];
  // The north mezzanine in two lengths (a flight up to each), east of the stair tower; the south
  // one a storey higher, from the west end to the plain door, its rail open where the fallen bridge lands.
  out.push(
    ...mezzanine(cx, cz, w, d, WALL, { side: "n", depth: 6, y: S, stair: along(-60), from: along(-88), to: along(-20) }, WORKS.stair),
    ...mezzanine(cx, cz, w, d, WALL, { side: "n", depth: 6, y: S, stair: along(20), from: along(-20) }, WORKS.stair),
    ...mezzanine(cx, cz, w, d, WALL, { side: "s", depth: 5, y: 2 * S, stair: along(-84), to: along(BRIDGES.fallen - 2) }, WORKS.stair),
    ...mezzanine(cx, cz, w, d, WALL, { side: "s", depth: 5, y: 2 * S, stair: along(-40), from: along(BRIDGES.fallen + 2), to: along(-32) }, WORKS.stair),
    rect(BRIDGES.fallen - 2, z1 - WALL - 5, BRIDGES.fallen + 2, z1 - WALL, 2 * S - 0.3, 2 * S, "slab"),
  );
  // The stair tower, open onto the walkway at its top.
  const T = { x: -95, z: -52 };
  out.push(...lattice(T.x, T.z, 7, 6, 8, C + 1, ["n"]), ...catwalk(T.x + 2, T.z - 3, T.x + 2, -57.6, C, 1.6, 2));
  // The runway's walkway along the north wall: its rail toward the hall open at the tower and at the cab crane's bridge.
  out.push(rect(T.x + 0.5, -59.2, x1 - WALL, -57.6, C - 0.3, C, "slab", 1));
  const gaps = [[T.x + 1.1, T.x + 2.9], [BRIDGES.cab - 1.2, BRIDGES.cab + 1.2]];
  let at = T.x + 0.5;
  for (const [a, b] of gaps) {
    out.push(rect(at, -57.8, a, -57.55, C, C + 0.5, "steel", 2));
    at = b;
  }
  out.push(rect(at, -57.8, x1 - WALL, -57.55, C, C + 0.5, "steel", 2));
  // The runway girders along both walls, on posts every 10 m (none in front of a door).
  out.push(rect(x0 + 0.6, -59.4, x1 - 0.6, -57.4, C - 1.6, C - 0.3, "steel", 2), rect(x0 + 0.6, z1 - 2.6, x1 - 0.6, z1 - 0.6, C - 1.6, C - 0.3, "steel", 2));
  const doorsAt = { n: [-60, 0], s: [-70, 12, -30] };
  for (let x = x0 + 5; x < x1; x += 10) {
    if (doorsAt.n.every((dx) => Math.abs(x - dx) > 5.5)) out.push(rect(x - 0.4, -59.3, x + 0.4, -58.5, 0, C - 1.6, "steel", 2));
    if (doorsAt.s.every((dx) => Math.abs(x - dx) > 5.5)) out.push(rect(x - 0.4, z1 - 1.5, x + 0.4, z1 - 0.7, 0, C - 1.6, "steel", 2));
  }
  // A crane's bridge across the hall at x: its two box girders under the runway's height.
  const girders = (x: number) => [rect(x - 1.75, z0 + 1, x - 1.2, z1 - 1, C - 2.4, C - 0.1, "steel", 0), rect(x + 1.2, z0 + 1, x + 1.75, z1 - 1, C - 2.4, C - 0.1, "steel", 0)];
  // The cab crane: a walkway across from the runway's to the cab at its south end, the cab's bin inside.
  const xb = BRIDGES.cab;
  out.push(...girders(xb), ...catwalk(xb, -57.6, xb, -29.5, C, 2.2, 0));
  out.push(rect(xb - 2.5, -29.5, xb + 2.5, -24.5, C - 0.35, C, "slab", 1));
  out.push(...walls(xb, -27, 5, 5, C, C + 2.5, ["n"], ["e", "w", "s"]).map((b) => ({ ...b, kind: "steel" as const, tint: 0 })));
  out.push(rect(xb - 2.6, -29.6, xb + 2.6, -24.4, C + 2.5, C + 2.8, "slab", 1));
  // The crane over the segment: its trolley, and the cable down to the spreader holding a frame
  // a few metres over its place in the segment (`SEGMENT`).
  const xo = BRIDGES.over;
  const hung = segmentFrame(xo, 2.5);
  const top = Math.max(...hung.map((b) => b.h));
  out.push(...girders(xo), rect(xo - 2.2, -42.2, xo + 2.2, -37.8, C - 0.1, C + 1.6, "steel", 0), ...hung);
  out.push(rect(xo - 0.15, -44.15, xo + 0.15, -43.85, top, top + 1.5, "steel", 2), rect(xo - 0.15, -36.15, xo + 0.15, -35.85, top, top + 1.5, "steel", 2));
  out.push(rect(xo - 0.4, -44.6, xo + 0.4, -35.4, top + 1.5, top + 1.9, "steel", 0), rect(xo - 0.7, -40.7, xo + 0.7, -39.3, top + 1.9, top + 3.1, "steel", 0));
  out.push(rect(xo - 0.12, -40.12, xo + 0.12, -39.88, top + 3.1, C - 0.1, "steel", 2));
  // The fallen crane: its bridge lying from the floor by the north mezzanine up onto the south one
  // in steps a body walks up, its trolley and its cab on the floor beside it.
  const xf = BRIDGES.fallen;
  const [za, zb] = [-54, z1 - WALL - 5];
  const n = Math.ceil(zb - za);
  for (let k = 0; k < n; k++) {
    const t = 2 * S * ((k + 1) / n);
    out.push(rect(xf - 1.7, za + ((zb - za) * k) / n, xf + 1.7, za + ((zb - za) * (k + 1)) / n, Math.max(0, t - 2.2), t, "steel", k < 3 ? 7 : 0));
  }
  out.push(rect(xf + 3, -49, xf + 7.4, -44.6, 0, 1.7, "steel", 0), rect(xf - 7.5, -40, xf - 2.5, -35, 0, 2.5, "steel", 0), rect(xf - 7.3, -39.8, xf - 2.7, -35.2, 2.5, 2.8, "slab", 1));
  // The roof's debris under the hole it tore.
  for (const [x, z, w, dd, h] of [[-78, -46, 4, 3, 1.4], [-66, -38, 3, 4, 2.0], [-62, -46, 2.4, 2.4, 0.9], [-80, -33, 3, 2, 1.1]] as const) out.push(box(x, z, w, dd, h, "wall", 1));
  // Rails the segments rolled out on, from the buffer stop at the west end through the segment door.
  for (const z of [-44, -36]) out.push(rect(x0 + 2, z - 0.12, x1, z + 0.12, 0, 0.18, "steel", 2));
  out.push(rect(x0 + 1, -45, x0 + 2, -35, 0, 1.2, "steel", 0));
  // Stock and benches about the floor: skin panels stacked under the north mezzanine, spare frames
  // in a rack, containers of parts, a site office, crates.
  for (const x of [-30, -8]) for (let k = 0; k < 3; k++) out.push(rect(x - 3, -52.6, x + 3, -50, k * 0.5, k * 0.5 + 0.45, "steel", 5));
  for (const x of [-12, -9.5, -7]) out.push(rect(x, -28, x + 0.6, -23.5, 0, 4.2, "steel", 2));
  out.push(box(-55, -45, 6.1, 2.5, 2.6, "container", 1), box(-55, -45, 6.1, 2.5, 5.2, "container", 0, 2.6), box(-90, -30, 2.5, 6.1, 2.6, "container", 2));
  out.push(...building(-22, -26, 8, 6, 3.4, { doors: ["w", "e"], windows: ["n"] }));
  out.push(box(38, -52, 1.2, 1.2, 1.8, "crate"), box(39.3, -52, 1.2, 1.2, 0.9, "crate"), box(42, -26, 1.2, 1.2, 1.8, "crate"), box(-98, -26, 1.2, 1.2, 0.9, "crate"), box(-38, -48, 1.2, 1.2, 1.8, "crate"));
  return out;
}

/**
 * The ring segment on the hall's floor (`SEGMENT`): a length of the ring's box section curved up
 * like an arch, 60 m along the rails, 12 m across and 8 m deep, its ends on cradles 3 m high, so
 * the floor under its middle is open, 12 m high. Columns 2 m wide along x, not overlapping. The
 * west half is finished, in the ring's pale composite with darker ribs; the east half is still its
 * keel and its frames standing on it, one more frame hung over its place by the crane.
 */
const SEGMENT = { x0: -25, cols: 30, step: 2, z0: -46, z1: -34, end: 3, sag: 9, deep: 8, done: 17 } as const;
/** The segment's underside and top at x. */
function segmentAt(x: number): { lo: number; hi: number } {
  const { x0, cols, step, end, sag, deep } = SEGMENT;
  const half = (cols * step) / 2;
  const mid = x0 + half;
  const R = (half * half + sag * sag) / (2 * sag);
  const y = end + sag - R;
  return { lo: y + Math.sqrt(R * R - (x - mid) ** 2), hi: y + Math.sqrt((R + deep) ** 2 - (x - mid) ** 2) };
}
/** A frame of the segment's section at x, `lift` metres over the keel: flanges top and bottom, webs at its sides. */
function segmentFrame(x: number, lift: number): Box[] {
  const { z0, z1 } = SEGMENT;
  const { lo, hi } = segmentAt(x);
  const b = lo + 0.6 + lift;
  const t = hi + lift;
  return [rect(x - 0.4, z0, x + 0.4, z1, b, b + 0.8, "steel", 2), rect(x - 0.4, z0, x + 0.4, z1, t - 0.8, t, "steel", 2), rect(x - 0.4, z0, x + 0.4, z0 + 0.8, b + 0.8, t - 0.8, "steel", 2), rect(x - 0.4, z1 - 0.8, x + 0.4, z1, b + 0.8, t - 0.8, "steel", 2)];
}
function ringSegment(): Box[] {
  const { x0, cols, step, z0, z1, done } = SEGMENT;
  const out: Box[] = [];
  for (let i = 0; i < cols; i++) {
    const a = x0 + i * step;
    const { lo, hi } = segmentAt(a + step / 2);
    if (i < done) {
      // Finished: skin, a rib every 8 m (and at the finished end) standing proud of it.
      if (i % 4 === 0) out.push(rect(a, z0 - 0.3, a + step, z1 + 0.3, lo - 0.3, hi + 0.3, "steel", 6));
      else out.push(rect(a, z0, a + step, z1, lo, hi, "steel", 5));
    } else out.push(rect(a, z0, a + step, z1, lo, lo + 0.6, "steel", 5));
    // Cradles under its ends, trestles at its sides under its middle and its keel.
    const cradle = i < 2 || i >= cols - 2;
    const trestle = i === 14 || i === 23;
    const under = i % 4 === 0 && i < done ? lo - 0.3 : lo;
    if (cradle) out.push(rect(a, z0 + 1, a + step, z1 - 1, 0, under, "steel", 0));
    if (trestle) out.push(rect(a, z0 + 0.2, a + step, z0 + 1.6, 0, under, "steel", 0), rect(a, z1 - 1.6, a + step, z1 - 0.2, 0, under, "steel", 0));
  }
  // The frames standing on the keel, at the middle of every third column.
  for (const i of [done + 1, done + 4, done + 7, done + 10, cols - 1]) out.push(...segmentFrame(x0 + i * step + step / 2, 0));
  return out;
}

/**
 * A finished length of segment that never shipped, on the flat car outside the segment door: 22 m
 * of the same section, its arch barely showing over that length, its east end run into the dune.
 */
function shippedSegment(): Box[] {
  const { z0, z1, deep } = SEGMENT;
  const out: Box[] = [];
  for (let i = 0; i < 11; i++) {
    const a = 51 + i * 2;
    const t = (a + 1 - 62) / 11;
    const lo = 1.2 + 0.9 * (1 - t * t);
    const rib = i % 4 === 1;
    out.push(rib ? rect(a, z0 - 0.3, a + 2, z1 + 0.3, lo - 0.3, lo + deep + 0.3, "steel", 6) : rect(a, z0, a + 2, z1, lo, lo + deep, "steel", 5));
    // Chocks on the car under it.
    if (a >= 52 && a + 2 <= 62) out.push(rect(a, z0 + 1, a + 2, z1 - 1, 1.2, rib ? lo - 0.3 : lo, "steel", 2));
  }
  return out;
}

/** Rails out of the segment door, on under the east dune's sand: laid without pressing the dune flat. */
const BURIED_RAILS: Box[] = [-44, -36].map((z) => rect(ASSEMBLY.x1, z - 0.12, 100, z + 0.12, -0.3, 0.18, "steel", 2));

/**
 * The supply depot on the dune coast, in its own frame, built to `WORKS`: the base's assembly plant
 * for the ring's segments. The assembly hall north of the yard (`ASSEMBLY`), the long shed of stores
 * south of it and the office block east of that, round a street 31 m wide; the material silos north
 * of the hall, fed by their conveyor house and feeding it by a gallery; the beached tanker on the
 * beach to the south-east, and trailers and containers about the yard.
 */
function supply(): Floors {
  const S = WORKS.storey;
  const out: Box[] = [...assemblyShell(), ...assemblyFloor(), ...ringSegment()];
  // The office block, four storeys, stairs inside up to its roof.
  out.push(...tower(30, 5, 16, 12, 4, { scale: WORKS, doors: [["s", "w"]], windows: [["e"], ["s", "w", "e"], ["s", "w", "e"], ["n", "s", "e", "w"]] }));
  // The long shed south of the yard, two storeys, a mezzanine along its south wall.
  out.push(
    ...hall(-30, 22, 66, 22, S * 2, {
      scale: WORKS,
      doors: [{ side: "n", at: -18, w: 7 }, { side: "n", at: 14, w: 7 }, { side: "e", w: 7 }],
      hatches: [{ side: "s", at: -20 }, { side: "w" }],
      windows: ["n", "s"],
      mezz: [{ side: "s", depth: 5, y: S, stair: -4 }],
      columns: 11,
    }),
  );
  // The material silos, 32 m high, the conveyor house over them and its gallery into the hall.
  for (const x of [-40, -22, -4]) out.push(...tank(x, -84, 6.5, 32, "s"));
  out.push(box(-22, -84, 44, 4, 35, "steel", 0, 32), rect(-24, -82, -20, ASSEMBLY.z0, 32.2, 34.6, "steel", 2));
  // About the yard: trailers left at the doors, a stack of containers, a fuel tank; a flat car on the
  // rails outside the segment door with a length of segment on it.
  out.push(box(-14, -6, 2.6, 13, 4, "container", 1), box(-44, 2, 13, 2.6, 4, "container", 0), box(30, -14, 13, 2.6, 4, "container", 2));
  out.push(box(10, 10, 6.1, 2.5, 2.6, "container", 0), box(10, 10, 6.1, 2.5, 5.2, "container", 2, 2.6), box(10, 13, 6.1, 2.5, 2.6, "container", 1));
  out.push(box(-24, -69, 6.1, 2.5, 2.6, "container", 2), box(-17, -69, 6.1, 2.5, 2.6, "container", 0), box(-17, -69, 6.1, 2.5, 5.2, "container", 1, 2.6));
  out.push(rect(52, -46, 62, -34, 0, 1.2, "steel", 0));
  out.push(...tank(48, 2, 3.5, 7, "w", 0));
  out.push(...tankerBow());
  return [
    [LEVEL.shore, out],
    // The rails and the shipped segment run on into the east dune, which they leave as it is.
    [LEVEL.shore, [...BURIED_RAILS, ...shippedSegment()], "loose"],
  ];
}

/** The tanker's hull (`TANKER`): solid at the bow and the stern, its hold between open. */
function tankerBow(): Box[] {
  const { x0, x1, z0, z1, deck } = TANKER;
  const out: Box[] = [];
  /** A run of hull from y0 to h: red below the boot-top at 6 m, grey above. */
  const hull = (ax0: number, az0: number, ax1: number, az1: number, y0: number, h: number) => {
    if (y0 < 6) out.push(rect(ax0, az0, ax1, az1, y0, Math.min(6, h), "steel", 1));
    if (h > 6) out.push(rect(ax0, az0, ax1, az1, Math.max(6, y0), h, "steel", 2));
  };
  // [z0, z1, the deck's height, how far the hull narrows in from each side]: the stem first.
  const slices = [
    [54, 58, 38, 8],
    [58, 64, 36, 5],
    [64, z0, 33, 1.5],
    [z0, 82, 29.5, 0],
    [82, 92, 26, 0],
    [92, 102, 22.5, 0],
    [102, z1, 19, 0],
    [z1, 120, 15.5, 0],
  ] as const;
  // The holes torn in the hull: z from, z to, and how high, in the east and the west side.
  const tears = { e: [84, 96, 8], w: [100, 106, 5] } as const;
  for (const [a, b, top, inset] of slices) {
    if (a < z0 || b > z1) {
      hull(x0 + inset, a, x1 - inset, b, 0, top);
      continue;
    }
    // The hold: the deck overhead, the sides with their tears.
    out.push(rect(x0, a, x1, b, top - 1, top, "steel", 0));
    for (const [side, xa, xb] of [["w", x0, x0 + 1], ["e", x1 - 1, x1]] as const) {
      const [ta, tb, th] = tears[side];
      const lo = Math.max(a, ta);
      const hi = Math.min(b, tb);
      if (lo >= hi) hull(xa, a, xb, b, 0, top - 1);
      else {
        if (lo > a) hull(xa, a, xb, lo, 0, top - 1);
        if (hi < b) hull(xa, hi, xb, b, 0, top - 1);
        hull(xa, lo, xb, hi, th, top - 1);
      }
    }
  }
  // The tween deck along the west side, its rail open at the head of its stairs.
  out.push(rect(x0 + 1, z0 + 1, x0 + 7, z1 - 1, deck - 0.3, deck, "slab", 1));
  out.push(rect(x0 + 6.85, z0 + 1, x0 + 7, z1 - 7.9, deck, deck + 1, "steel", 2), rect(x0 + 6.85, z1 - 6.1, x0 + 7, z1 - 1, deck, deck + 1, "steel", 2));
  out.push(...stairs(x0 + 7, z1 - 7, "e", WORKS.stair, deck));
  return out;
}

/** The watchtower (`WATCH`), placed: only what stands above the sand. */
function watchtower(): Box[] {
  const { x, z, floors, w, base, sand } = WATCH;
  const t = tower(x, z, w, w, floors, { scale: WORKS, doors: [[], [], ["s", "e"]], windows: [["w"], ["n", "w"], ["w"], ["n", "s", "e", "w"]] });
  return lift(base, t).filter((b) => b.h > sand - 0.5);
}

/**
 * The beached container ship, in its own frame, at the size of a real feeder: a hull 140 m long
 * and 26 m in the beam, three `WORKS` storeys deep, lying east to west on the old bay floor north
 * of its middle line (`SHIP`), holed on both sides of its hold, with stairs inside at both ends up
 * to the main deck and bulkheads cutting each deck into holds. Forward of the accommodation block
 * the deck is stacked with containers in bays (`DECK_BAYS`) with gaps between them, a maze with a
 * narrow way along each side; the block aft rises five storeys over the deck to the bridge, its
 * wings reaching out over both sides, the funnel behind it. Containers lost overboard lie on the
 * sand beside it. The pointed bow is solid.
 */
function wreck(): Box[] {
  const { z: cz, beam } = SHIP;
  const [zn, zs] = [cz - beam / 2, cz + beam / 2];
  const hull = paint(
    tower(0, cz, SHIP.length, beam, 3, { scale: WORKS, doors: [["s", "n"], [], []], windows: [["e", "w"], ["n", "s"], ["n", "s"]], twin: true }),
    "wall",
    "steel",
    (b) => (b.y0 < WORKS.storey ? 1 : 0),
  );
  const out: Box[] = [...hull];
  // Bulkheads across the holds and the decks above, each with a door in the middle.
  for (const x of [-47, -23, 23, 47])
    for (let k = 0; k < 3; k++) {
      const y0 = k * WORKS.storey;
      const y1 = y0 + WORKS.storey - 0.3;
      out.push(rect(x - 0.2, zn + 0.5, x + 0.2, cz - 1.4, y0, y1, "steel", 2), rect(x - 0.2, cz + 1.4, x + 0.2, zs - 0.5, y0, y1, "steel", 2));
      out.push(rect(x - 0.2, cz - 1.4, x + 0.2, cz + 1.4, y0 + 3.0, y1, "steel", 2));
    }
  // The bow, narrowing in steps to a point, and a blunt stern.
  out.push(box(-73.5, cz, 7, 20, SHIP_DECK + 0.7, "steel", 1), box(-79, cz, 4, 15, SHIP_DECK + 1, "steel", 1), box(-83, cz, 4, 8, SHIP_DECK + 1.3, "steel", 1), box(-86, cz, 2, 3, SHIP_DECK + 1.5, "steel", 1));
  out.push(box(71.5, cz, 3, beam - 2, SHIP_DECK, "steel", 1));
  // The deck cargo: bays of containers across the beam, some stacks gone (holes to cut through).
  DECK_BAYS.forEach((x, i) => {
    for (let r = 0; r < 9; r++) {
      const n = STACK[(i * 4 + r * 5 + 3) % STACK.length] % 4;
      for (let k = 0; k < n; k++) out.push(box(x, cz + (r - 4) * 2.5, 12.2, 2.5, SHIP_DECK + 2.6 * (k + 1), "container", (i + r + k) % 3, SHIP_DECK + 2.6 * k));
    }
  });
  // The accommodation block with the bridge on top, its wings over both sides, and the funnel.
  const block = tower(SHIP.block, cz, 14, 18, 5, { doors: [["w", "s"], [], [], [], ["n", "s"]], windows: [["n"], ["n", "s", "w"], ["n", "s", "w"], ["n", "s", "w"], ["n", "s", "w", "e"]] });
  out.push(...lift(SHIP_DECK, block));
  const wing = SHIP_DECK + STOREY * 4;
  for (const [a, b] of [[zn, cz - 9], [cz + 9, zs]] as const) {
    out.push(rect(SHIP.block - 4, a, SHIP.block + 4, b, wing - 0.3, wing, "slab", 1));
    const edge = a === zn ? a : b - 0.15;
    out.push(rect(SHIP.block - 4, edge, SHIP.block + 4, edge + 0.15, wing, wing + 0.9, "steel", 2));
    for (const x of [SHIP.block - 4, SHIP.block + 3.85]) out.push(rect(x, a, x + 0.15, b, wing, wing + 0.9, "steel", 2));
  }
  out.push(box(63, cz, 4, 7, SHIP_DECK + 26, "steel", 3, SHIP_DECK), box(63, cz, 4.4, 7.4, SHIP_DECK + 27, "steel", 1, SHIP_DECK + 26));
  out.push(box(-66, cz, 0.8, 0.8, SHIP_DECK + 14, "steel", 2, SHIP_DECK), box(-66, cz, 0.5, 9, SHIP_DECK + 11.4, "steel", 2, SHIP_DECK + 11));
  // In the holds: containers and crates that came loose.
  out.push(box(-40, cz - 4, 12.2, 2.5, 2.6, "container", 0), box(36, cz + 4, 12.2, 2.5, 2.6, "container", 1), box(-14, cz + 4, 2.5, 6.2, 2.6, "container", 2));
  out.push(box(-19, cz - 7, 1.2, 1.2, 0.9, "crate"), box(-20.2, cz - 7, 1.2, 1.2, 1.8, "crate"), box(5, cz + 8, 1.2, 1.2, 0.9, "crate"));
  // Lost overboard: containers on the sand beside the hull, one crushed under another.
  out.push(box(-10, zs + 3.5, 12.2, 2.5, 2.6, "container", 1), box(15, zs + 3.5, 6.2, 2.5, 2.6, "container", 0), box(15.4, zs + 3.5, 6.2, 2.5, 4.6, "container", 2, 2.6));
  out.push(box(24, zn - 8, 12.2, 2.5, 2.6, "container", 2), box(3.8, zs + 5.5, 2, 1.4, 1.0, "rock", 1), box(-4.2, zs + 6, 1.6, 1.2, 0.7, "rock"));
  return place(SHIP.x, 0, out);
}

/**
 * The yard's stacking blocks of 40-foot containers laid along x: per block the middles of its bays
 * (12.2 m long, end to end but for the alleys between blocks) and of its rows (2.5 m wide, side
 * by side in groups of three or two, an alley between the groups). The north road leaves between
 * the north blocks, the street from the marshalling yard and the roads from the viaduct come in between the south
 * ones, onto an apron, and
 * the main lane runs east and west between north and south, a low island of boxes down its middle.
 */
const NORTH_ROWS = [[-38.5, -35.9, -33.3], [-25.7, -23.1, -20.5]];
const SOUTH_ROWS = [[13.3, 15.9, 18.5], [25, 27.6]];
const YARD_BLOCKS: { bays: number[]; rows: number[][] }[] = [
  { bays: [-64, -51.2, -38.4], rows: NORTH_ROWS },
  { bays: [-21, -8.2], rows: NORTH_ROWS },
  { bays: [32, 44.8, 57.6], rows: NORTH_ROWS },
  { bays: [-64, -51.2, -38.4], rows: SOUTH_ROWS },
  { bays: [46.4, 59.2], rows: SOUTH_ROWS },
];
/** How high each stack stands, from its block, bay and row: 0 (a hole) to 4, never over the gantries' catwalks. */
const STACK = [2, 3, 1, 4, 2, 0, 3, 2, 4, 1, 3, 2, 0, 4, 3];
/**
 * The rubber-tyred gantries, each straddling a block's rows across z at `x`, its stair-tower leg
 * in the main lane (`z0`, the end it climbs from) and its far leg at `z1`, the cab at `cab`.
 */
const GANTRIES = [
  { x: -38.4, z0: -17, z1: -42, cab: -30 },
  { x: 46.4, z0: 10, z1: 31, cab: 22 },
] as const;
/** The quay cranes over the freight line north of the fence: their middles along x; the east one is climbed. */
const QUAY_CRANES = [-40, 46] as const;

/**
 * A ship-to-shore quay crane at `cx`, landmark of the yard: four legs straddling the freight
 * line, the portal and the deck over it 34 m up with the machinery house, the boom 40 m up
 * reaching out north over the old sea floor and back over the yard, and the A-frame holding it
 * by its stays. With `stair` an open stair tower beside its east legs climbs to the deck.
 */
function quayCrane(cx: number, stair: boolean, raised = false): Box[] {
  const out: Box[] = [];
  const [zs, zn, deck] = [-43, -57, 34];
  for (const x of [cx - 9, cx + 9]) {
    for (const z of [zs, zn]) out.push(box(x, z, 1.6, 1.6, deck - 0.3, "steel", 2));
    out.push(rect(x - 0.6, zn, x + 0.6, zs, 12, 13.2, "steel", 2));
  }
  for (const z of [zs, zn]) out.push(rect(cx - 9.8, z - 0.8, cx + 9.8, z + 0.8, deck - 2, deck - 0.3, "steel", 2));
  out.push(rect(cx - 10, zn - 1, cx + 10, zs + 1, deck - 0.3, deck, "slab", 1));
  for (const b of parapet(cx, (zs + zn) / 2, 20, zs - zn + 2, deck, stair ? ["e"] : [])) out.push({ ...b, kind: "steel", tint: 2, h: deck + 0.5 });
  if (stair) {
    out.push(rect(cx + 9.85, zn - 1, cx + 10, -53, deck, deck + 0.5, "steel", 2), rect(cx + 9.85, -47, cx + 10, zs + 1, deck, deck + 0.5, "steel", 2));
    out.push(...lattice(cx + 13, -50, 6, 6, 10, deck + 4, ["w"]));
  }
  out.push(box(cx - 3, -50, 9, 9, deck + 6, "steel", 3, deck));
  if (raised) {
    // Its boom left raised, as a crane stands idle: the back reach over the yard, the boom
    // itself standing up over the sea floor from its hinge, held by its stay.
    out.push(rect(cx - 1.6, -46, cx + 1.6, -34, 40, 42.4, "steel", 3));
    out.push(...strand([cx, 42.4, -46], [cx, 96, -58], 3, 3));
    out.push(box(cx, -50, 2, 2, 58, "steel", 3, 42.4), ...strand([cx, 58, -50], [cx, 84, -55], 0.3, 2), ...strand([cx, 58, -50], [cx, 42.4, -36], 0.3, 2));
    return out;
  }
  out.push(rect(cx - 1.6, -110, cx + 1.6, -34, 40, 42.4, "steel", 3));
  out.push(box(cx, -50, 2, 2, 58, "steel", 3, 42.4), ...strand([cx, 58, -50], [cx, 42.4, -104], 0.3, 2), ...strand([cx, 58, -50], [cx, 42.4, -36], 0.3, 2));
  return out;
}

/** A road trailer with a container on it, along x: cover in the lanes. */
const trailer = (cx: number, cz: number, tint: number): Box[] => [box(cx, cz, 12.4, 2.5, 1.4, "steel", 1), box(cx, cz, 12.2, 2.5, 4.0, "container", tint, 1.4)];

/**
 * The container yard, in its own frame, at the scale of a real terminal: stacking blocks of
 * 40-foot containers up to four high with alleys between their groups of rows, a rubber-tyred
 * gantry over a north and a south block (one leg a stair tower up to the catwalk along its top,
 * the driver's cab on the catwalk), the main lane between north and south with trailers left in
 * it, two quay cranes over the freight line beyond the north fence, the three-storey terminal
 * office at the west end and the gate house by the way in.
 */
function yard(): Box[] {
  const out: Box[] = [];
  YARD_BLOCKS.forEach(({ bays, rows }, b) =>
    bays.forEach((x, i) =>
      rows.flat().forEach((z, r) => {
        const n = STACK[(b * 5 + i * 3 + r * 7) % STACK.length];
        // The ring's fall shook the stacks: the top box of each slid along its bay, by its own amount.
        const slid = ((b * 4 + i * 5 + r * 3) % 7 - 3) * 0.45;
        for (let k = 0; k < n; k++) out.push(box(x + (k === n - 1 && n > 1 ? slid : 0), z, 12.2, 2.5, 2.6 * (k + 1), "container", (b + i + r + k) % 3, 2.6 * k));
      }),
    ),
  );
  // The island down the main lane: two rows, one or two high.
  // The island down the main lane: two rows, one or two high, and in the middle a pair of
  // 20-foot boxes where a 40-foot one stood.
  [-12.8, 0, 12.8].forEach((x, i) => [-1.3, 1.3].forEach((z, r) => {
    const n = (i + r) % 2 === 0 ? 2 : 1;
    if (i === 1 && r === 0) {
      out.push(box(x - 3.1, z, 6, 2.5, 2.6, "container", 2), box(x + 3.4, z, 6, 2.5, 2.6, "container", 0), box(x + 3.1, z, 6, 2.5, 5.2, "container", 1, 2.6));
      return;
    }
    for (let k = 0; k < n; k++) out.push(box(x + (k === 1 ? (i - 1) * 0.8 : 0), z, 12.2, 2.5, 2.6 * (k + 1), "container", (i + r + k + 1) % 3, 2.6 * k));
  }));
  for (const g of GANTRIES) {
    const crane = gantry(g.x, Math.min(g.z0, g.z1), Math.max(g.z0, g.z1), CRANE, g.cab);
    // The helper climbs from its north end; a gantry climbed from the south is the same, mirrored.
    out.push(...(g.z0 < g.z1 ? crane : crane.map((b) => ({ ...b, z0: g.z0 + g.z1 - b.z1, z1: g.z0 + g.z1 - b.z0 }))));
  }
  QUAY_CRANES.forEach((x, i) => out.push(...quayCrane(x, i === QUAY_CRANES.length - 1, i === 0)));
  // Left in the lanes: two trailers with their boxes, one with a 20-foot box, and a flatbed
  // emptied but for its lashing frame.
  out.push(...trailer(-22, -12, 0), ...trailer(-62, 6, 2));
  out.push(box(34, -8, 12.4, 2.5, 1.4, "steel", 1), box(31, -8, 6.1, 2.5, 4.0, "container", 1, 1.4), box(37.8, -8, 0.4, 2.5, 3, "steel", 2, 1.4));
  out.push(box(30, 14, 12.4, 2.5, 1.4, "steel", 0), box(24.5, 14, 0.4, 2.5, 3, "steel", 2, 1.4), box(35.5, 14, 0.4, 2.5, 3, "steel", 2, 1.4));
  // The terminal office, and the gate house by the way in.
  out.push(...tower(-70, 0, 12, 10, 3, { scale: WORKS, doors: [["e", "s"]], windows: [["n"], ["n", "e", "s"], ["n", "e", "s"]] }));
  out.push(...building(-10, 44, 6, 4, WORKS.storey, { scale: WORKS, doors: ["e"], windows: ["s", "w"] }));
  return out;
}

/**
 * The smelter, in its own frame, built to `WORKS`: the blast furnace in the middle, its hearth
 * against the north wall of the cast house, its shaft rising to a railed platform 34 m up,
 * reached by an open stair tower beside it, and its top and gas uptakes over 50 m. Three
 * hot-blast stoves stand in a row east of it, the skip incline climbs to its top from the ore
 * heaps along the north edge, and the dust catcher and two stacks stand to the west. South of the
 * stoves the rolling mill, joined at roof height to the cast house by a railed bridge and to the
 * five-storey control block north of it; a cooling tower stands south-west and slag heaps east.
 * The stoves, the furnace and the halls close the works into lanes: one between the stoves and
 * the mill, one along the north under the incline, and the alley between the two halls.
 */
function smelter(): Box[] {
  const S = WORKS.storey;
  const H = S * 3;
  const out: Box[] = [];
  // The cast house: the tapping floor on a mezzanine along the furnace side, ladles below.
  out.push(
    ...hall(-14, 5, 36, 16, H, {
      scale: WORKS,
      doors: [{ side: "s", at: -6, w: 7 }],
      hatches: [{ side: "w", at: 3 }, { side: "e", at: -3 }],
      windows: ["s", "w"],
      mezz: [{ side: "n", depth: 5, y: S, stair: 12 }],
      columns: 9,
      open: ["e"],
      roof: "w",
    }),
  );
  out.push(box(-24, 9, 3.2, 3.2, 3, "steel", 3), box(-4, 9, 3.2, 3.2, 3, "steel", 3), rect(-26, 5.5, -2, 6.1, 0, 0.4, "steel", 1));
  // The furnace: hearth, shaft, the platform round its throat, the top and the uptakes.
  const F = { x: -14, z: -10, deck: 34 } as const;
  out.push(box(F.x, F.z, 14, 14, 16, "steel", 2));
  out.push(box(F.x, F.z, 11, 11, F.deck - 0.3, "steel", 3, 16));
  out.push(box(F.x, F.z, 16, 16, F.deck, "slab", 1, F.deck - 0.3));
  for (const b of parapet(F.x, F.z, 16, 16, F.deck, ["w"])) out.push({ ...b, kind: "steel", tint: 2, h: F.deck + 0.5 });
  out.push(rect(F.x - 8, F.z - 8, F.x - 7.85, F.z - 1.4, F.deck, F.deck + 0.5, "steel", 2), rect(F.x - 8, F.z + 1.4, F.x - 7.85, F.z + 8, F.deck, F.deck + 0.5, "steel", 2));
  out.push(box(F.x, F.z, 8, 8, F.deck + 10, "steel", 3, F.deck), box(F.x, F.z, 10, 6, F.deck + 14, "steel", 1, F.deck + 10));
  for (const [dx, dz] of [[-3, -1.8], [3, -1.8], [-3, 1.8], [3, 1.8]] as const) out.push(box(F.x + dx, F.z + dz, 1.2, 1.2, F.deck + 21, "steel", 2, F.deck + 14));
  out.push(...lattice(-26.5, F.z, 6, 6, 10, 40, ["e"]));
  out.push(...catwalk(-23.5, F.z, F.x - 8, F.z, F.deck, 2.4, 2));
  // The downcomer from the top to the dust catcher, west of the stair tower.
  out.push(...tank(-35, F.z, 3.5, 18, "s", 1));
  out.push(rect(-35.8, F.z - 0.8, F.x - 4, F.z + 0.8, F.deck + 12, F.deck + 13.6, "steel", 2), box(-35, F.z, 1.6, 1.6, F.deck + 12, "steel", 2, 18.6));
  // Three hot-blast stoves, their main running to the furnace's tuyeres.
  for (const x of [8, 18, 28]) out.push(...tank(x, F.z, 4.5, 32, "s", 2));
  out.push(rect(F.x + 5.5, F.z - 0.9, 28, F.z + 0.9, 22, 23.8, "steel", 1));
  // The skip incline: a gallery climbing from its hopper by the heaps to the furnace top, on legs.
  const inc = { x0: 32, x1: F.x + 4, z: -17, top: F.deck + 10 } as const;
  const steps = Math.round((inc.x0 - inc.x1) / 2);
  for (let i = 0; i < steps; i++) {
    const xa = inc.x0 - i * 2;
    const y = (inc.top * i) / steps;
    out.push(rect(xa - 2, inc.z - 1.5, xa, inc.z + 1.5, Math.max(0, y - 0.6), y + 2.4, "steel", 3));
  }
  for (const x of [22, 12, 2, -8]) out.push(box(x, inc.z, 0.8, 0.8, (inc.top * (inc.x0 - x)) / (inc.x0 - inc.x1) - 0.6, "steel", 2));
  // The ore heaps along the north edge, either side of the road out north.
  for (const [x0, x1] of [[-36, -12], [4, 34]] as const)
    for (let x = x0; x < x1; x += 4) {
      const t = Math.sin((Math.PI * (x - x0 + 2)) / (x1 - x0));
      out.push(rect(x, -28, x + 4, -21, 0, 1.2 + 4.2 * t, "rock", 1), rect(x + 0.6, -27, x + 3.4, -22, 0, 1.8 + 5.4 * t, "rock", 0));
    }
  // The rolling mill: roll stands along it, its roof bridged to the cast house and the control block.
  out.push(
    ...hall(25, 11, 34, 18, H, {
      scale: WORKS,
      doors: [{ side: "s", at: -15, w: 7 }],
      hatches: [{ side: "e", at: 4 }, { side: "w", at: 4 }, { side: "n", at: -6 }],
      windows: ["n", "s", "e"],
      mezz: [{ side: "s", depth: 4, y: S * 2, stair: 6 }],
      columns: 8,
      open: ["w", "n"],
    }),
  );
  // Roll stands in the bays between the columns (x 16, 24, 32) and clear of the mezzanine's
  // stair at x 30, each gap wider than a body so nobody is wedged between a stand and a column.
  for (const x of [12, 20, 27, 36]) out.push(box(x, 9, 3, 4, 3.4, "steel", 2));
  out.push(bridge(4, 7, 8, 9.5, H), rect(4, 7, 8, 7.2, H, H + 0.8, "steel", 2), rect(4, 9.3, 8, 9.5, H, H + 0.8, "steel", 2));
  out.push(...tower(38, -8, 10, 10, 5, { scale: WORKS, doors: [["w", "s"], [], [], ["s"]], windows: [["e"], ["n", "e"], ["n", "e"], ["n", "e"], ["n", "e", "w"]] }));
  out.push(bridge(37, -3, 39.5, 2, H), rect(37, -3, 37.2, 2, H, H + 0.8, "steel", 2), rect(39.3, -3, 39.5, 2, H, H + 0.8, "steel", 2));
  // The stacks, flued from the cast house.
  out.push(box(-44, 4, 5, 5, 56, "tower"), box(-44, 4, 5.4, 5.4, 60, "steel", 0, 56));
  out.push(box(-44, -6, 4, 4, 44, "tower"), box(-44, -6, 4.4, 4.4, 48, "steel", 0, 44));
  out.push(rect(-41.5, 3.2, -32, 4.8, 9, 10.6, "steel", 2));
  // The cooling tower, waisted and open to nobody.
  for (const [r, y0, h] of [[8, 0, 7], [7.2, 7, 13], [6.6, 13, 19], [7, 19, 24]] as const) out.push(...disc(-22, 24, r, 2, y0, h, "wall", 0));
  // The fuel tank, and slag heaps past the mill.
  out.push(...tank(58, 14, 4, 9, "w", 0));
  out.push(box(50, 24, 7, 5, 2.6, "rock", 1), box(58, 26, 5, 4, 1.8, "rock"), box(48, 14, 4, 6, 2.2, "rock", 1));
  return out;
}

/**
 * The viaduct, in the world's coordinates: from the north embankment's end (`z0`) it runs north
 * along `x` to its corner at `z`, past the town's east end where stairs come down (`stair`),
 * then west along `z`, north of the town, to its end by the container yard at `x0`.
 */
const VIADUCT = { x: 168, z0: -406, z: -615, x0: -67, stair: -564.6 } as const;

/** Everything built in the harbor and on the way there, outside the POIs. */
const HARBOR: Box[] = [
  ...onLevel(LEVEL.seabed, place(POI_AT.wreck[0], POI_AT.wreck[1], wreck())),
  ...onLevel(LEVEL.shore, place(POI_AT.yard[0], POI_AT.yard[1], yard())),
  ...onLevel(LEVEL.terrace, place(POI_AT.smelter[0], POI_AT.smelter[1], smelter())),
  // --- 港町: a hut, a warehouse with a roof to watch from, cottages, crates
  ...onLevel(LEVEL.shore, placeIn("town", [
    ...building(14, -288, 6, 5, 3.4, { doors: ["s"], windows: ["e"], roof: "e" }),
    ...tower(60, -293, 16, 10, 2, { doors: [["s", "w"]], windows: [["e"], ["n", "e", "w"]] }),
    ...tower(-22, -308, 8, 8, 2, { doors: [["s", "e"]], windows: [["w"], ["n", "e", "w"]] }),
    ...building(30, -314, 8, 6, 3.4, { doors: ["n", "w"], windows: ["s"], roof: "e" }),
    ...building(92, -311, 7, 6, 3.4, { doors: ["n", "w"], windows: ["e"] }),
    box(-2, -315, 6.2, 2.5, 2.6, "container", 1),
    box(42, -290, 1.2, 1.2, 0.9, "crate"),
    box(43.2, -290, 1.2, 1.2, 1.8, "crate"),
    box(76, -306, 2.5, 6.2, 2.6, "container", 2),
  ])),
  // --- 岬: the lighthouse, banded red every other storey, its lantern on top, and the keeper's cottage
  ...onLevel(LEVEL.headland, placeIn("bay", [
    ...paint(
      tower(LIGHTHOUSE.x, LIGHTHOUSE.z, 8, 8, LIGHTHOUSE.floors, { doors: [["s", "e"]], windows: [[], ["n"], ["e"], ["s"], ["w"], ["n", "e"], ["n", "e", "s", "w"]] }),
      "wall",
      "wall",
      () => 2,
      (b) => b.tint === 0 && Math.floor(b.y0 / STOREY) % 2 === 1,
    ),
    ...[-1, 1].flatMap((sx) => [-1, 1].map((sz) => box(LIGHTHOUSE.x + sx * 3.6, LIGHTHOUSE.z + sz * 3.6, 0.4, 0.4, LIGHTHOUSE.floors * STOREY + 2.5, "steel", 2, LIGHTHOUSE.floors * STOREY))),
    box(LIGHTHOUSE.x, LIGHTHOUSE.z, 1.6, 1.6, LIGHTHOUSE.floors * STOREY + 1.5, "steel", 3, LIGHTHOUSE.floors * STOREY),
    box(LIGHTHOUSE.x, LIGHTHOUSE.z, 8.4, 8.4, LIGHTHOUSE.floors * STOREY + 2.8, "steel", 0, LIGHTHOUSE.floors * STOREY + 2.5),
    ...building(-107, -563, 6, 5, 3.4, { doors: ["w", "s"], windows: ["e"] }),
  ])),
  // --- 峠: a ruined wall and a signpost on the saddle
  ...onLevel(LEVEL.pass, placeIn("pass", [box(-52.5, -219.5, 3.2, 0.6, 1.2, "wall", 1), box(-51, -221, 0.6, 2.4, 1.6, "wall", 1), box(-55, -216.5, 0.3, 0.3, 3.2, "steel", 2)])),
  // --- the station on the railway's north embankment: a canopy over the platform
  ...onLevel(LEVEL.rail, placeIn("railway", [
    box(125.6, -222, 0.3, 0.3, 3.2, "steel", 2),
    box(125.6, -234, 0.3, 0.3, 3.2, "steel", 2),
    rect(124, -236, 127, -220, 3.0, 3.25, "slab", 1),
    box(118.6, -228, 1.2, 1.2, 0.9, "crate"),
  ])),
  // --- the viaduct's pillars, standing on the road under it, and its stairs
  ...onLevel(LEVEL.shore, [
    ...Array.from({ length: 16 }, (_, i) => box(VIADUCT.x, VIADUCT.z0 - 16 - i * 12, 2.4, 1.6, LEVEL.rail - 0.3, "tower")),
    ...Array.from({ length: 19 }, (_, i) => box(VIADUCT.x0 + 6 + i * 12, VIADUCT.z, 1.6, 2.4, LEVEL.rail - 0.3, "tower")),
    ...stairs(VIADUCT.x0, VIADUCT.z, "w", 2.4, LEVEL.rail),
    ...stairs(VIADUCT.x + 3.5, VIADUCT.stair, "s", 1.8, LEVEL.rail),
    // A carriage fallen from the line onto the road below.
    box(-35, VIADUCT.z - 3.8, 12, 2.8, 3, "steel", 3),
  ]),
];

/**
 * The spans over the dried strait to the machine city: a road bridge and a rail bridge, each a
 * deck from bank to bank (`x0..x1` along x, `half` either side of `z`, at height `y`) on piers
 * standing in the strait's floor, railed along both sides where it is over the strait. The banks
 * at its ends are pressed flat at its level, so it is walked onto as a road; its deck is in DECKS.
 */
const STRAIT_SPANS = [
  { name: "道路橋", x0: 540, x1: 640, z: 0, half: 5, y: 4, piers: [575, 605], rails: false },
  { name: "鉄道橋", x0: 562, x1: 664, z: -640, half: 3.5, y: 3, piers: [592, 622], rails: true },
] as const;
/**
 * The rail bridge over the dry canyon to the launch site, built as the strait's spans are: the
 * rail spur's embankment (terrain.ts) carries the line up to its east end, the plateau's edge
 * holds its west end, and its piers stand on the canyon's floor.
 */
const CANYON_SPANS = [{ name: "渓谷の鉄道橋", x0: -662, x1: -566, z: 30, half: 3.5, y: LEVEL.plateau, piers: [-618, -594], rails: true }] as const;
/** Every span over a natural border, with the floor its piers stand on. */
const SPANS = [...STRAIT_SPANS.map((sp) => ({ ...sp, base: -12 })), ...CANYON_SPANS.map((sp) => ({ ...sp, base: LEVEL.canyon }))];
/** How far each end of a span rests on its bank, pressed flat at its level. */
const SPAN_REST = 10;
const SPAN_BRIDGES: Box[] = SPANS.flatMap(({ x0, x1, z, half, y, piers, rails, base }) => {
  FLAT.push({ x0: x0 - 12, z0: z - half - 3, x1: x0 + SPAN_REST, z1: z + half + 3, y }, { x0: x1 - SPAN_REST, z0: z - half - 3, x1: x1 + 12, z1: z + half + 3, y });
  const [r0, r1] = [x0 + SPAN_REST, x1 - SPAN_REST];
  return [
    bridge(x0, z - half, x1, z + half, y),
    rect(r0, z - half, r1, z - half + 0.3, y, y + 1.1, "steel", 2),
    rect(r0, z + half - 0.3, r1, z + half, y, y + 1.1, "steel", 2),
    ...piers.map((px) => rect(px - 2, z - half + 0.6, px + 2, z + half - 0.6, base, y - 0.3, "tower", 0)),
    ...(rails ? [-0.75, 0.75].map((dz) => rect(x0, z + dz - 0.08, x1, z + dz + 0.08, y, y + 0.12, "steel", 2)) : []),
  ];
});

/**
 * Walkways that the ground's path finding (nav.ts for the bot, hunt.ts for routed robots)
 * treats as ground at height `y`: the railway bridge's deck over the gorge and the spans over
 * the dried strait and the dry canyon, between their railings. Everything else built up off the ground is out of their reach.
 */
export interface Deck {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  y: number;
}
export const DECKS: Deck[] = [
  ...placeIn("railway", [rect(120.2, -201.5, 123.8, -178.5, 0, 0, "slab")]).map((b) => ({ x0: b.x0, z0: b.z0, x1: b.x1, z1: b.z1, y: LEVEL.rail })),
  ...SPANS.map(({ x0, x1, z, half, y }) => ({ x0, z0: z - half + 0.3, x1, z1: z + half - 0.3, y })),
];

/**
 * A kerb along the quay's edge, knee high: walkers fighting round the boat's pickup point
 * cannot step off into the channel, where they could not climb out. The slipway east of it
 * stays open.
 */
const QUAY: Box[] = placeIn("bay", [rect(89, -583.2, 146, -582.6, -6.2, -2.3, "wall", 1)]);

/**
 * The railway's decks: the bridge over the gorge on two piers (in the railway's frame), and the
 * viaduct from the north embankment out over the harbor (`VIADUCT`, its pillars and stairs in
 * HARBOR), railed along its length, with an abandoned carriage on it. They are not pressed
 * flat: the gorge and the road run under them, and their ends rest on the embankments.
 */
const { x: VX, z: VZ, z0: VZ0, x0: VX0, stair: VS } = VIADUCT;
const RAILWAY: Box[] = [
  ...placeIn("railway", [
    bridge(119.5, -208, 124.5, -172, LEVEL.rail),
    rect(119.5, -202, 119.8, -178, LEVEL.rail, LEVEL.rail + 1.2, "steel", 2),
    rect(124.2, -202, 124.5, -178, LEVEL.rail, LEVEL.rail + 1.2, "steel", 2),
    box(122, -185, 3, 2, LEVEL.rail - 0.3, "tower", 0, -9),
    box(122, -195, 3, 2, LEVEL.rail - 0.3, "tower", 0, -9),
    ...[121.2, 122.8].map((x) => rect(x - 0.08, -205, x + 0.08, -175, LEVEL.rail, LEVEL.rail + 0.12, "steel", 2)),
  ]),
  // The viaduct: north from the embankment, then west over the road to its end by the yard.
  bridge(VX - 2.5, VZ - 2.5, VX + 2.5, VZ0, LEVEL.rail),
  bridge(VX0, VZ - 2.5, VX - 2.5, VZ + 2.5, LEVEL.rail),
  rect(VX + 2.5, VS - 2.4, VX + 4.6, VS, LEVEL.rail - 0.3, LEVEL.rail, "slab", 1),
  rect(VX - 2.5, VZ + 2.5, VX - 2.25, VZ0 - 12, LEVEL.rail, LEVEL.rail + 0.9, "wall", 1),
  rect(VX + 2.25, VZ - 2.5, VX + 2.5, VS - 2.4, LEVEL.rail, LEVEL.rail + 0.9, "wall", 1),
  rect(VX + 2.25, VS, VX + 2.5, VZ0 - 12, LEVEL.rail, LEVEL.rail + 0.9, "wall", 1),
  rect(VX0 + 3, VZ - 2.5, VX + 2.5, VZ - 2.25, LEVEL.rail, LEVEL.rail + 0.9, "wall", 1),
  rect(VX0 + 3, VZ + 2.25, VX - 2.5, VZ + 2.5, LEVEL.rail, LEVEL.rail + 0.9, "wall", 1),
  // Rails along the decks.
  ...[VX - 0.8, VX + 0.8].map((x) => rect(x - 0.08, VZ, x + 0.08, VZ0 - 4, LEVEL.rail, LEVEL.rail + 0.12, "steel", 2)),
  ...[VZ - 0.8, VZ + 0.8].map((z) => rect(VX0 + 2, z - 0.08, VX - 1, z + 0.08, LEVEL.rail, LEVEL.rail + 0.12, "steel", 2)),
  box(43, VZ, 12, 2.6, LEVEL.rail + 3, "steel", 3, LEVEL.rail),
];


/** Everything placed by hand: POIs, districts, landmarks. */
/** Groups of boxes written in a frame at (dx, dz), each lifted onto the floor it stands on. */
const onFloors = (dx: number, dz: number, floors: Floors): Box[] => floors.flatMap(([level, boxes, loose]) => (loose ? lift(level, place(dx, dz, boxes)) : onLevel(level, place(dx, dz, boxes))));

/** Everything placed by hand: POIs, districts, landmarks. */
const AUTHORED: Box[] = [
  ...HARBOR,
  ...HAMLETS.flatMap((h) => h.boxes),
  ...TOWNS.flatMap((t) => t.boxes),
  ...onFloors(POI_AT.supply[0], POI_AT.supply[1], supply()),
  ...place(POI_AT.supply[0], POI_AT.supply[1], watchtower()),
  ...onFloors(POI_AT.quarry[0], POI_AT.quarry[1], quarry()),
  ...onFloors(POI_AT.relay[0], POI_AT.relay[1], relay()),
  ...onFloors(POI_AT.pad[0], POI_AT.pad[1], [
    [LEVEL.dam, pad()],
    [LEVEL.dam, CREST_PARAPET, "loose"],
  ]),
  // --- the tether's anchor north of the pad, and the fallen tether's lengths whose ground is known before it is built
  ...lift(LEVEL.dam, placeIn("anchor", anchor())),
  ...placeIn("anchor", tetherPiece({ ...TETHER.east, foot: 2, back: LEVEL.dam + ANCHOR.top, broken: { e: true } })),
  ...onLevel(
    TETHER_FLOOR,
    placeIn(
      "anchor",
      tetherPiece({
        ...TETHER.corridor,
        foot: -2.5,
        back: 10,
        ceiling: 6.5,
        broken: { w: true, e: true },
        breaches: [
          { side: "s", a: -142, b: -136 },
          { side: "n", a: -122, b: -116 },
          { side: "s", a: -104, b: -98 },
        ],
      }),
    ),
  ),
  // --- the drowned town and the dam's face, on the lakebed
  ...onFloors(AREA.heart[0], AREA.heart[1], [
    [LEVEL.lakebed, [...heartTown(), ...damFace()]],
    [LEVEL.lakebed, INTAKE_CATWALK, "loose"],
  ]),
  // --- tall buildings, seen from anywhere on the island
  ...HIGH_RISES.flatMap((h) => onLevel(h.level, highRise(h.x, h.z, h.w, h.d, h.floors, h.sc))),
  // --- the plateau over the lakebed
  ...onLevel(LEVEL.shore, placeIn("heart", plateau())),
  // --- the terraced fields, and the works and housing
  ...onFloors(AREA.village[0], AREA.village[1], village()),
  ...onLevel(LEVEL.shore, placeIn("factory", factory())),
  // --- the nodes on the open ground between the areas
  ...onLevel(LEVEL.station, placeIn("station", station())),
  ...onLevel(LEVEL.waterworks, placeIn("waterworks", waterworks())),
  ...onFloors(AREA.lodge[0], AREA.lodge[1], lodge()),
  ...onLevel(LEVEL.cannery, placeIn("cannery", cannery())),
  ...onLevel(LEVEL.coldstore, placeIn("coldstore", coldstore())),
  // --- the machine city
  ...onLevel(LEVEL.city, place(POI_AT.terminal[0], POI_AT.terminal[1], terminal())),
  ...onLevel(LEVEL.city, place(POI_AT.carpark[0], POI_AT.carpark[1], carpark())),
  ...onLevel(LEVEL.city, place(POI_AT.robotworks[0], POI_AT.robotworks[1], robotworks())),
  ...onLevel(LEVEL.city, place(POI_AT.highrise[0], POI_AT.highrise[1], highrise())),
  ...onLevel(LEVEL.powerplant, placeIn("powerplant", powerplant())),
  ...onLevel(LEVEL.city, placeIn("city", city())),
  // --- the launch site
  ...onFloors(POI_AT.control[0], POI_AT.control[1], control()),
  ...onLevel(LEVEL.plateau, placeIn("launch", runway())),
  ...onLevel(LEVEL.plateau, place(POI_AT.assembly[0], POI_AT.assembly[1], assembly())),
  ...onFloors(POI_AT.assembly[0], POI_AT.assembly[1], asmPit()),
  ...onFloors(POI_AT.launchpad[0], POI_AT.launchpad[1], launchpad()),
  // The crawlerway's banks and the crawler stopped on it halfway to the pad.
  ...onLevel(LEVEL.plateau, crawlerBanks(POI_AT.assembly[0] - VAB.w / 2, POI_AT.launchpad[0] + 95, POI_AT.assembly[1] + VAB.door.z, 15)),
  ...onLevel(LEVEL.plateau, crawler(POI_AT.assembly[0] - VAB.w / 2 - 120, POI_AT.assembly[1] + VAB.door.z)),
  ...onLevel(LEVEL.plateau, place(POI_AT.fuel[0], POI_AT.fuel[1], fuelDepot())),
  ...onFloors(POI_AT.radar[0], POI_AT.radar[1], radar()),
  ...onFloors(AREA.launch[0], AREA.launch[1], spine()),
];


/**
 * Cover scattered over the open ground so that a fight is mostly about breaking
 * line of sight and coming back from another side. Pieces are placed on a jittered
 * grid from a fixed seed, and a candidate is dropped when it would crowd a building,
 * another piece, or any authored point (robot posts, patrol routes, bins, entries).
 */
interface Keep {
  points: { x: number; z: number; r: number }[];
  segments: { ax: number; az: number; bx: number; bz: number }[];
}

/**
 * Roads that are the only ways between areas: the way between the regions, the ramps into the
 * lakebed, the quarry and the harbor's bay, the ways up the pad, the mesa and the fields, and the
 * ways over the dry canyon, down into the control centre's sunk yard and up onto the rock tables.
 * Cover is kept off them, and they are pressed to their own floor along their middle, so no
 * rock or building nearby can close them.
 */
const KEPT_ROADS = ["湖への坂", "湖の西坂", "東の坂", "発着場の西坂", "採掘場の運搬路", "中段への坂", "底への坂", "採掘場の坑道", "台地への道", "台地の坂", "村の坂", "峠道", "鉄道の土手（南）", "鉄道の土手（北）", "駅の坂", "高架下", "西の道", "製錬所の坂", "塩田への坂", "ヤードの北道", "製錬所の北道", "岬の坂", "斜路", "引き込み線の土手", "切り通し", "管制室の坂", "発射台の坂", "レーダーの坂", "背骨の西の坂", "背骨の東の坂", "西の岩台の坂", "西の岩台の上の坂", "見張り岩の坂"];

/**
 * The quarry's wider iron stairs, in its frame: each from (x, z) on its floor toward the wall it
 * climbs, to the terrace above or (no `top`) the open ground round the quarry. With the haul road,
 * the ramps, the tunnel, the narrow stairs and the lifts (`QUARRY_LIFTS`) they are the quarry's
 * ways up, which the sim gate walks (`checkQuarryExits()`).
 */
export const QUARRY_EXITS: readonly { name: string; x: number; z: number; toward: Side; base: number; top?: number }[] = [
  { name: "上段から南西へ", x: -90, z: 50, toward: "s", base: LEVEL.quarryTop },
  { name: "上段から南東へ", x: 70, z: 55, toward: "s", base: LEVEL.quarryTop },
  { name: "上段から東へ", x: 105, z: -30, toward: "e", base: LEVEL.quarryTop },
  { name: "上段から西へ", x: -108, z: -20, toward: "w", base: LEVEL.quarryTop },
  { name: "上段から北西へ", x: -60, z: -52, toward: "n", base: LEVEL.quarryTop },
  { name: "中段から東へ", x: 62, z: 12, toward: "e", base: LEVEL.quarryMid, top: LEVEL.quarryTop },
  { name: "中段から北へ", x: 40, z: -15, toward: "n", base: LEVEL.quarryMid, top: LEVEL.quarryTop },
  { name: "底から南へ", x: -20, z: 32, toward: "s", base: LEVEL.pit, top: LEVEL.quarryMid },
  { name: "底から北へ", x: -5, z: 6, toward: "n", base: LEVEL.pit, top: LEVEL.quarryMid },
];

/** Every authored point (with the room it needs), patrol leg and kept road. */
function authoredKeep(): Keep {
  const points: Keep["points"] = [];
  const segments: Keep["segments"] = [];
  for (const name of KEPT_ROADS) {
    const line = roadLine(name);
    for (let i = 0; i + 1 < line.length; i++) segments.push({ ax: line[i][0], az: line[i][1], bx: line[i + 1][0], bz: line[i + 1][1] });
  }
  const squadArea = (sq: Squad) => {
    for (const m of sq.members) points.push({ x: m.x, z: m.z, r: 3 });
    const loop = sq.patrol ?? [];
    loop.forEach((a, i) => {
      const b = loop[(i + 1) % loop.length];
      segments.push({ ax: a.x, az: a.z, bx: b.x, bz: b.z });
    });
  };
  for (const p of POIS) {
    points.push({ x: p.entry.x, z: p.entry.z, r: 5 });
    p.squads.forEach(squadArea);
    for (const b of p.bins) points.push({ x: b.x, z: b.z, r: 2.5 });
    for (const k of p.stock) points.push({ x: k.at[0], z: k.at[1], r: 2.5 });
    if (p.carePackage) points.push({ x: p.carePackage.x, z: p.carePackage.z, r: 4 });
    if (p.boss) points.push({ x: p.x, z: p.z, r: 34 }); // the titan's arena stays open
  }
  ROAMERS.forEach(squadArea);
  // The walks of the patrols and convoys between the areas: a lane kept along each leg, so no cover scattered there closes it.
  for (const m of MOBILES) for (let i = 0; i + 1 < m.nodes.length; i++) segments.push({ ax: m.nodes[i][0], az: m.nodes[i][1], bx: m.nodes[i + 1][0], bz: m.nodes[i + 1][1] });
  for (const b of EXTRA_BINS) points.push({ x: b.x, z: b.z, r: 2.5 });
  // The boat's point keeps less flat ground round it: the channel's water starts a few metres off.
  for (const x of EXTRACTS) points.push({ x: x.x, z: x.z, r: x.id === "boat" ? 6 : 10 });
  for (const e of ENTRIES) points.push({ x: e.x, z: e.z, r: 6 });
  // The feet of the quarry's iron stairs stay open: cover there would shut a way up out of a terrace.
  for (const q of QUARRY_EXITS) points.push({ x: q.x + POI_AT.quarry[0], z: q.z + POI_AT.quarry[1], r: 6 });
  return { points, segments };
}

/**
 * The ground scattered with cover, each region with its own seed and grid (`step`, metres
 * between candidate spots), so that adding to one region leaves the other's cover as it was:
 * the spots lie on whole multiples of `step` (not on the bounds), each spot draws its own
 * random numbers from the seed and its place on the grid, each region's pieces keep clear only
 * of each other, and every piece stays inside its region's bounds (`checkScatterApart()`).
 * On the salt flats only one candidate in two
 * stands, and only a container, a truck or a rock: the most open ground, yet with a wreck to get behind
 * a few steps away, since in the open a robot's burst lands. The
 * channel, under water, gets none.
 */
const SCATTER: { region: RegionId; x0: number; x1: number; z0: number; z1: number; seed: number; step: number; urban?: true }[] = [
  { region: "reservoir", x0: -600, x1: 600, z0: -350, z1: WORLD.z1, seed: 7_332, step: 13 },
  { region: "harbor", x0: -600, x1: 600, z0: WORLD.z0, z1: -351, seed: 4_517, step: 14 },
  // The launch site's plateau, west of the canyon.
  { region: "launch", x0: WORLD.x0, x1: -601, z0: WORLD.z0, z1: WORLD.z1, seed: 6_211, step: 15 },
  // The machine city's ground: only what a city's streets are left with (`urbanAt()`).
  { region: "city", x0: 620, x1: WORLD.x1, z0: WORLD.z0, z1: WORLD.z1, seed: 9_173, step: 14, urban: true },
];
/** Each region's scattered ground: what `checkBetweenApart()` holds still while another region changes. */
export const SCATTER_AREAS: readonly { region: RegionId; x0: number; x1: number; z0: number; z1: number }[] = SCATTER;
/** Where cover is sparse: the salt flats, and the supply depot's dune coast, whose dunes are its cover. */
const SPARSE = new Set(["塩田", "補給所"]);
/** The harbor's channel, which holds water: nothing is scattered in it. */
const WATER = "水路";
/** The ground between the basins and roads (terrain.ts). */
const BETWEEN = "野";
/**
 * Ground left bare: the launch site's runway, where the pickup craft lands, the crawlerway the
 * rocket rode out on, the assembly building's floor (inside it too), the launch pad's deck and trench,
 * the fuel depot's yard and the radar's ridge and its road.
 */
const BARE = new Set(["滑走路", "運搬路", "組立棟の床", "発射台", "発射台の坂", "炎の溝", "燃料基地の床", "追跡レーダーの尾根", "レーダーの坂"]);
/** The first state of a scatter spot's own random stream, from its region's seed and its place on the grid. */
function spotSeed(seed: number, kx: number, kz: number): number {
  let h = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(kx | 0, 0xc2b2ae35) ^ Math.imul(kz | 0, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  h ^= h >>> 16;
  return 1 + ((h >>> 0) % 2147483646);
}
/** Where on the ground between the cover clumps: above 0.55 in blobs about a hundred metres across. */
const clump = (x: number, z: number) => 0.5 + 0.25 * Math.sin(x / 37 + 1.3) * Math.sin(z / 41 + 0.7) + 0.25 * Math.sin((x + z) / 53);

/** Things in 8 m squares, so a test against "anything near" looks only at the squares it reaches. */
class Near<T> {
  private cells = new Map<number, T[]>();
  private static readonly SIZE = 8;
  /** Every square the box [x0, x1] x [z0, z1] touches. */
  private each(x0: number, z0: number, x1: number, z1: number, f: (k: number) => void) {
    const S = Near.SIZE;
    for (let j = Math.floor(z0 / S); j <= Math.floor(z1 / S); j++) for (let i = Math.floor(x0 / S); i <= Math.floor(x1 / S); i++) f(j * 65_536 + i);
  }
  add(x0: number, z0: number, x1: number, z1: number, t: T) {
    this.each(x0, z0, x1, z1, (k) => {
      const list = this.cells.get(k);
      if (list) list.push(t);
      else this.cells.set(k, [t]);
    });
  }
  /** Whether `ok` holds for everything in the squares the box touches (some things are seen more than once). */
  every(x0: number, z0: number, x1: number, z1: number, ok: (t: T) => boolean): boolean {
    let all = true;
    this.each(x0, z0, x1, z1, (k) => {
      if (all) for (const t of this.cells.get(k) ?? []) if (!ok(t)) return void (all = false);
    });
    return all;
  }
}

/**
 * What a scattered piece must keep clear of, by square: the authored boxes, the authored points
 * with their room, and the kept roads and patrol legs as the points
 * along them a piece must stay 2.5 m from. Each is filed under the squares its own box (with the
 * room it keeps) touches, so a piece is tested against exactly the things it could crowd.
 */
interface Clearance {
  authored: Near<Box>;
  points: Near<Keep["points"][number]>;
  along: Near<{ x: number; z: number }>;
}

/** Where a POI's depot stands (`DEPOTS`): on the road out from its entry. */
function depotSpot(p: Poi): { x: number; z: number } {
  const ax = p.entry.x - p.x;
  const az = p.entry.z - p.z;
  const len = hypot2(ax, az);
  return { x: +(p.entry.x + (ax / len) * POI_DEFS[p.id].depotOut).toFixed(1), z: +(p.entry.z + (az / len) * POI_DEFS[p.id].depotOut).toFixed(1) };
}

/**
 * What the scattered pieces keep clear of. With `within`, only what lies near those bounds is
 * filed: a region's cover worked out from that alone must be the same as from all of it.
 */
function clearance(authored: Box[], { points, segments }: Keep, within?: { x0: number; z0: number; x1: number; z1: number }): Clearance {
  const m = 12;
  const nearBy = (x0: number, z0: number, x1: number, z1: number) => !within || (x1 > within.x0 - m && x0 < within.x1 + m && z1 > within.z0 - m && z0 < within.z1 + m);
  const near: Clearance = { authored: new Near(), points: new Near(), along: new Near() };
  for (const b of authored) if (nearBy(b.x0, b.z0, b.x1, b.z1)) near.authored.add(b.x0, b.z0, b.x1, b.z1, b);
  // Each depot keeps room round it and round the start behind it.
  const depots = POIS.map((p) => ({ ...depotSpot(p), r: 6 }));
  // The camp's yard keeps clear: a circle round it, out past its corners.
  const yard = { x: CAMP_AT[0], z: CAMP_AT[1], r: hypot2(CAMP_HALF.x, CAMP_HALF.z) + 1 };
  // Where a raid stops and where hunting parties stand stay open too, without pressing the ground.
  const stops = [...STOPS, ...Object.values(PARTY_STOPS).flat()].map((q) => ({ x: q.x, z: q.z, r: 8 }));
  const room = (q: { x: number; z: number; r: number }) => {
    if (nearBy(q.x - q.r, q.z - q.r, q.x + q.r, q.z + q.r)) near.points.add(q.x - q.r, q.z - q.r, q.x + q.r, q.z + q.r, q);
  };
  for (const q of [...points, ...depots, ...stops, yard]) room(q);
  for (const sg of segments) {
    const n = Math.max(1, Math.ceil(hypot2(sg.bx - sg.ax, sg.bz - sg.az)));
    for (let k = 0; k <= n; k++) {
      const x = sg.ax + ((sg.bx - sg.ax) * k) / n;
      const z = sg.az + ((sg.bz - sg.az) * k) / n;
      if (nearBy(x - 2.5, z - 2.5, x + 2.5, z + 2.5)) near.along.add(x - 2.5, z - 2.5, x + 2.5, z + 2.5, { x, z });
    }
  }
  return near;
}

/** Each region's scattered cover, in `SCATTER`'s order. */
/** The set pieces `scatterArea()` lays on open ground. */
type ScatterPiece =
  | "sandbags" | "barriers" | "pallets" | "containers" | "truck" | "outcrop" | "ruin"
  | "stoneWall" | "culverts" | "shard" | "mooring" | "reels" | "boat" | "drums" | "deflector" | "racks" | "tanker";
/**
 * What each region's open ground is left with, and how often (weights): the reservoir its fields'
 * stone walls, the works' culverts and pieces of the ring; the harbor its quay's mooring blocks,
 * cable reels, boats on the dry bed and containers; the launch site its cable drums, blast
 * deflectors, equipment cabinets and propellant tankers, and no containers or pallets. The city
 * draws from `urbanAt()` instead. docs/ringfall/field-design.md: no region the same few objects.
 */
const SCATTER_MENU: Record<RegionId, readonly [ScatterPiece, number][]> = {
  reservoir: [["stoneWall", 14], ["outcrop", 14], ["culverts", 12], ["ruin", 12], ["truck", 11], ["pallets", 10], ["sandbags", 9], ["shard", 10], ["containers", 6], ["barriers", 2]],
  harbor: [["containers", 18], ["mooring", 13], ["reels", 12], ["boat", 12], ["pallets", 10], ["truck", 10], ["shard", 8], ["outcrop", 9], ["ruin", 8]],
  launch: [["outcrop", 18], ["drums", 16], ["deflector", 14], ["racks", 14], ["tanker", 10], ["sandbags", 10], ["truck", 8], ["ruin", 6], ["shard", 4]],
  city: [["barriers", 1]],
};

function scatterCover(authored: Box[], keep: Keep): Box[][] {
  const near = clearance(authored, keep);
  return SCATTER.map((area) => scatterArea(near, area));
}

function scatterArea(near: Clearance, area: (typeof SCATTER)[number]): Box[] {
  let seed = area.seed;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  // The pieces already placed in this region, which a later one keeps clear of.
  const laid = new Near<Box>();

  const len = (a: number, b: number) => a + rnd() * (b - a);
  // Set pieces in real sizes, each a group of boxes written along u (its length) and v (across),
  // laid along x or z: low cover to crouch behind (about 1.1 m) and tall cover to stand behind
  // (to 2.2 m and more). Each region draws them from its own menu (`SCATTER_MENU`), the things
  // its ground would be left with (docs/ringfall/field-design.md), so that no region's open ground
  // is the same few objects as another's.
  type At = (u: number, v: number, l: number, w: number, h: number, kind: BoxKind, tint?: number, y0?: number) => Box;
  const PIECES: Record<ScatterPiece, (at: At) => Box[]> = {
    sandbags: (at) => {
      // A sandbag line, 1.1 m high, bent in two or three lengths: hides a crouching player.
      const n = 2 + Math.floor(rnd() * 2);
      const out: Box[] = [];
      let u = 0;
      for (let i = 0; i < n; i++) {
        const l = len(1.7, 2.2);
        out.push(at(u + l / 2, i === 1 ? 0.45 : i === 2 ? 1.2 : 0, l + 0.1, 0.85, 1.1, "prop", PROP.sandbags));
        u += l;
      }
      return out;
    },
    barriers: (at) => {
      // A row of concrete road barriers, 3 m long and 1.1 m high, one knocked askew.
      const n = 2 + Math.floor(rnd() * 3);
      const askew = Math.floor(rnd() * n);
      return Array.from({ length: n }, (_, i) => at(i * 3.35, i === askew ? len(-0.9, 0.9) : 0, 3, 0.65, 1.1, "prop", PROP.barrier));
    },
    pallets: (at) => {
      // Stacked pallets of goods, two rows of two or three stacks from 1 m to 2.2 m, one of them full height.
      const cols = 2 + Math.floor(rnd() * 2);
      const tall = Math.floor(rnd() * cols * 2);
      const out: Box[] = [];
      for (let i = 0; i < cols; i++)
        for (let j = 0; j < 2; j++) {
          const n = i * 2 + j;
          if (n !== tall && rnd() < 0.2) continue;
          out.push(at(i * 1.32, j * 1.12, 1.22, 1.02, n === tall ? 2.2 : [1.0, 1.4, 1.8, 2.2][Math.floor(rnd() * 4)], "prop", PROP.pallets));
        }
      return out;
    },
    containers: (at) => {
      // Shipping containers side by side, staggered, one of them stacked two high.
      const n = 2 + Math.floor(rnd() * 2);
      const tint = Math.floor(rnd() * 3);
      const out: Box[] = [];
      for (let i = 0; i < n; i++) out.push(at(len(-1.6, 1.6), i * 2.6, 6.1, 2.44, 2.6, "container", (tint + i) % 3));
      if (rnd() < 0.6) {
        const under = out[Math.floor(rnd() * n)];
        out.push({ ...under, y0: 2.6, h: 5.2, tint: (under.tint + 1) % 3 });
      }
      return out;
    },
    truck: (at) => {
      // A wrecked flatbed truck: a 3 m cab and a 5 m bed under a tarp, often a car left beside it.
      const out = [at(1.15, 0, 2.3, 2.5, 3.0, "prop", PROP.cab), at(2.3 + 2.5, 0, 5, 2.5, 2.3, "prop", PROP.bed)];
      if (rnd() < 0.55) out.push(at(len(1, 4), 3.9, 4.5, 1.9, 1.5, "prop", PROP.car));
      return out;
    },
    outcrop: (at) => {
      // An outcrop: two or three rocks leaning together.
      const n = 2 + Math.floor(rnd() * 2);
      const tint = Math.floor(rnd() * 2);
      return Array.from({ length: n }, (_, i) => at(i * 3 + len(-0.5, 0.5), len(-1, 1), len(2.6, 4.5), len(2.4, 4), i === 0 ? len(2.4, 3.4) : len(1.3, 2.6), "rock", tint));
    },
    ruin: (at) => ruin(at, len(7.5, 9.5), len(6.5, 8.5)),
    stoneWall: (at) => {
      // A field's dry-stone wall left standing in lengths, a little over chest high (1.5 to 1.7 m,
      // so a robot hides behind it too) where it is whole and knee high where it has fallen, a gap
      // where a gate was.
      const n = 3 + Math.floor(rnd() * 3);
      const gap = 1 + Math.floor(rnd() * (n - 2));
      const out: Box[] = [];
      let u = 0;
      for (let i = 0; i < n; i++) {
        const l = len(2.2, 3.4);
        if (i !== gap) out.push(at(u + l / 2, len(-0.15, 0.15), l, 0.7, rnd() < 0.3 ? len(0.6, 0.9) : len(1.5, 1.7), "rock", 1));
        u += l + (i === gap ? 1.2 : 0);
      }
      return out;
    },
    culverts: (at) => {
      // Concrete culvert sections left by the works, 1.6 m across: a row of two or three on the
      // ground with one more laid in the hollow on top.
      const n = 2 + Math.floor(rnd() * 2);
      const out = Array.from({ length: n }, (_, i) => at(0, i * 1.75, 2.4, 1.6, 1.6, "wall", 1));
      if (rnd() < 0.7) out.push(at(0, (n - 1) * 0.875, 2.4, 1.6, 3.1, "wall", 1, 1.5));
      return out;
    },
    shard: (at) => {
      // A piece of the ring: a plate of its composite skin standing on edge in the ground where it
      // came down, scorched, with a rib broken off beside it (steel tints 5 to 7, the tether's).
      const l = len(4, 7);
      return [at(0, 0, l, 0.6, len(2.4, 3.6), "steel", 5), at(l / 2 - 0.4, 0.6, 0.8, 0.6, len(1.4, 2), "steel", 7), at(len(-l / 3, l / 3), len(1.6, 2.4), len(2, 3), 0.9, len(0.9, 1.3), "steel", 6)];
    },
    mooring: (at) => {
      // Concrete mooring blocks dragged off the old quay in a row, 1.6 m cubes, one tipped.
      const n = 3 + Math.floor(rnd() * 2);
      const tip = Math.floor(rnd() * n);
      return Array.from({ length: n }, (_, i) => at(i * 2.3, i === tip ? 0.8 : len(-0.2, 0.2), 1.6, 1.6, i === tip ? 1.1 : 1.6, "wall", 2));
    },
    reels: (at) => {
      // Cable reels from the docks, stood on end, two to four of them.
      const n = 2 + Math.floor(rnd() * 3);
      const out: Box[] = [];
      for (let i = 0; i < n; i++) out.push(...drumAt(at, i * 2.7 + len(-0.3, 0.3), i % 2 ? 1.2 : 0));
      return out;
    },
    boat: (at) => {
      // A fishing boat on its side on the dry bed: the hull 8 m long, its keel up, the wheelhouse
      // broken off beside it.
      const l = len(7, 9);
      return [at(0, 0, l, 2.6, 2.2, "steel", 3), at(0, -0.9, l - 1.5, 0.8, 2.9, "steel", 2), at(len(-1, 1), 2.6, 2, 1.8, 1.8, "steel", 4)];
    },
    drums: (at) => {
      // Cable drums stood on end, three to five of them in a loose heap.
      const n = 3 + Math.floor(rnd() * 3);
      const out: Box[] = [];
      for (let i = 0; i < n; i++) out.push(...drumAt(at, (i % 3) * 2.6 + len(-0.3, 0.3), Math.floor(i / 3) * 2.6 + len(-0.3, 0.3)));
      return out;
    },
    deflector: (at) => {
      // A blast deflector: a concrete wall 6 m long and 2 m high with a 3 m return.
      return [at(0, 0, 6, 0.7, 2, "wall", 1), at(-2.65, 1.5, 0.7, 3, 2, "wall", 1)];
    },
    racks: (at) => {
      // A row of equipment cabinets on a plinth, 2 m high, a door hanging open on one.
      const n = 3 + Math.floor(rnd() * 2);
      const out = [at((n - 1) * 0.9, 0, n * 1.8 + 0.4, 1.6, 0.3, "wall", 1)];
      for (let i = 0; i < n; i++) out.push(at(i * 1.8, 0, 1.6, 1.3, 2.1, "steel", 1, 0.3));
      return out;
    },
    tanker: (at) => {
      // A propellant tanker: cab, bed and the tank on it, 3 m to the tank's top.
      return [at(3.9, 0, 2.3, 2.5, 3.0, "prop", PROP.cab), at(-0.5, 0, 6.5, 2.5, 1.3, "prop", PROP.bed), at(-0.5, 0, 6, 2.2, 3, "steel", 2, 1.3)];
    },
  };
  /** A cable drum or reel stood on end, 2.4 m across and 1.7 m high, at (u, v). */
  const drumAt = (at: At, u: number, v: number): Box[] => [at(u, v, 2.4, 1.6, 1.7, "steel", 1), at(u, v, 1.6, 2.4, 1.7, "steel", 1)];
  const menu = SCATTER_MENU[area.region];
  const menuTotal = menu.reduce((s, [, w]) => s + w, 0);
  const pieceAt = (x: number, z: number): Box[] => {
    const alongX = rnd() < 0.5;
    const flip = rnd() < 0.5 ? 1 : -1;
    const at: At = (u, v, l, w, h, kind, tint = 0, y0 = 0) => (alongX ? box(x + u, z + v * flip, l, w, h, kind, tint, y0) : box(x + v * flip, z + u, w, l, h, kind, tint, y0));
    let pick = rnd() * menuTotal;
    for (const [name, w] of menu) if ((pick -= w) < 0) return PIECES[name](at);
    return PIECES[menu[menu.length - 1][0]](at);
  };
  /**
   * A city street's leavings: a row of concrete barriers, cars parked nose to tail, a truck, a bus,
   * a bus shelter of glass under a pale roof, two delivery containers, a planter with its tree, a
   * street kiosk, or a row of vending machines. No sand, rock or ruin.
   */
  const urbanAt = (x: number, z: number): Box[] => {
    const alongX = rnd() < 0.5;
    const flip = rnd() < 0.5 ? 1 : -1;
    const at = (u: number, v: number, l: number, w: number, h: number, kind: BoxKind, tint = 0, y0 = 0): Box =>
      alongX ? box(x + u, z + v * flip, l, w, h, kind, tint, y0) : box(x + v * flip, z + u, w, l, h, kind, tint, y0);
    const kind = rnd();
    if (kind < 0.12) {
      const n = 2 + Math.floor(rnd() * 3);
      const askew = Math.floor(rnd() * n);
      return Array.from({ length: n }, (_, i) => at(i * 3.35, i === askew ? len(-0.9, 0.9) : 0, 3, 0.65, 1.1, "prop", PROP.barrier));
    }
    if (kind < 0.28) {
      const n = 2 + Math.floor(rnd() * 2);
      return Array.from({ length: n }, (_, i) => at(i * 5.6, len(-0.4, 0.4), 4.5, 1.9, 1.5, "prop", PROP.car));
    }
    if (kind < 0.38) {
      const out = [at(1.15, 0, 2.3, 2.5, 3.0, "prop", PROP.cab), at(2.3 + 2.5, 0, 5, 2.5, 2.3, "prop", PROP.bed)];
      if (rnd() < 0.5) out.push(at(len(1, 4), 3.9, 4.5, 1.9, 1.5, "prop", PROP.car));
      return out;
    }
    if (kind < 0.48) return [at(0, 0, 11, 2.6, 3.2, "steel", 4), at(0, 0, 10.2, 2.7, 2.6, "steel", 8, 1.6), at(0, 0, 10.2, 2.7, 1.2, "steel", 3, 0.9)];
    if (kind < 0.58)
      return [
        at(0, -0.7, 4.2, 0.15, 2.4, "steel", 8),
        at(-1.95, 0, 0.15, 1.6, 2.4, "steel", 2),
        at(1.95, 0, 0.15, 1.6, 2.4, "steel", 2),
        at(0, 0, 4.4, 1.8, 2.6, "slab", 2, 2.4),
        at(0, -0.2, 3.2, 0.5, 0.5, "prop", PROP.bench),
      ];
    if (kind < 0.72) {
      // Planters in a row along the pavement, concrete boxes 1.1 m high with a tree's trunk in each.
      const n = 2 + Math.floor(rnd() * 2);
      const out: Box[] = [];
      for (let i = 0; i < n; i++) out.push(at(i * 4.2, 0, 3, 1.4, 1.1, "wall", 2), at(i * 4.2, 0, 0.35, 0.35, 3.2, "rock", 1, 1.1));
      return out;
    }
    if (kind < 0.84)
      // A street kiosk: a booth 3 by 2.2 m under a deeper roof, its shutter down, a counter on its front.
      return [at(0, 0, 3, 2.2, 2.5, "steel", 9), at(0, 0, 3.6, 2.8, 2.8, "slab", 2, 2.5), at(0, -1.35, 2.4, 0.5, 1.05, "prop", PROP.counter)];
    if (kind < 0.94) {
      // Vending machines side by side against nothing, 1.9 m high, one fallen on its face.
      const n = 3 + Math.floor(rnd() * 2);
      const down = Math.floor(rnd() * n);
      return Array.from({ length: n }, (_, i) => (i === down ? at(i * 1.1, 1.3, 1, 1.9, 0.8, "steel", 3) : at(i * 1.1, 0, 1, 0.8, 1.9, "steel", 3 + (i % 2) * 5)));
    }
    const tint = Math.floor(rnd() * 3);
    return [at(0, 0, 6.1, 2.44, 2.6, "container", tint), at(len(-1.2, 1.2), 2.7, 6.1, 2.44, 2.6, "container", (tint + 1) % 3)];
  };
  /**
   * A roofless ruin: walls 0.45 m thick and up to 3.2 m high, broken into lengths of about 2 m
   * whose tops step down and up again, a doorway at each end and a breach in one side, and a
   * heap of rubble inside.
   */
  const ruin = (at: (u: number, v: number, l: number, w: number, h: number, kind: BoxKind, tint?: number, y0?: number) => Box, w: number, d: number): Box[] => {
    const T = 0.45;
    const out: Box[] = [];
    let top = 3.2;
    const ragged = () => (top = Math.max(1.4, Math.min(3.2, top + [-0.9, -0.5, 0, 0.5, 0.9][Math.floor(rnd() * 5)])));
    const breach = Math.floor(rnd() * 2);
    // One wall: along u from u0 to u1 at v, with a doorway (2 m) in its middle when `door`, a gap when `gap`.
    const run = (u0: number, u1: number, v: number, alongU: boolean, door: boolean, gap: boolean) => {
      const mid = (u0 + u1) / 2;
      const holes = door ? [[mid - 1, mid + 1]] : gap ? [[mid - 0.4 + len(-1, 1), mid + 1.4]] : [];
      let a = u0;
      while (a < u1 - 0.05) {
        let b = Math.min(u1, a + len(1.6, 2.4));
        const hole = holes.find(([h0, h1]) => b > h0 && a < h1);
        if (hole && a < hole[0]) b = hole[0];
        else if (hole) {
          a = hole[1];
          continue;
        }
        if (u1 - b < 0.6) b = u1;
        if (b - a < 0.3) {
          a = b;
          continue;
        }
        const h = ragged();
        out.push(alongU ? at((a + b) / 2, v, b - a, T, h, "wall", 0) : at(v, (a + b) / 2, T, b - a, h, "wall", 0));
        a = b;
      }
    };
    run(-w / 2, w / 2, -d / 2, true, false, breach === 0);
    run(-w / 2, w / 2, d / 2, true, false, breach === 1);
    run(-d / 2 + T, d / 2 - T, -w / 2 + T / 2, false, true, false);
    run(-d / 2 + T, d / 2 - T, w / 2 - T / 2, false, true, false);
    out.push(at(len(-w / 4, w / 4), len(-d / 4, d / 4), len(1.6, 2.6), len(1.2, 2), len(0.5, 0.9), "prop", PROP.rubble));
    return out;
  };

  const clear = (b: Box, gap: number) => (o: Box) => b.x1 + gap <= o.x0 || o.x1 + gap <= b.x0 || b.z1 + gap <= o.z0 || o.z1 + gap <= b.z0;
  const distToBox = (b: Box, x: number, z: number) => hypot2(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.z0 - z, 0, z - b.z1));
  // A piece goes only on low ground that is not a cliff. It starts at the lowest ground
  // under it and keeps its full height above the highest, so it never floats or sinks; what is
  // stacked on it (a container two high) sits on its top.
  const groundUnder = (piece: Box[]): { lo: number; hi: number } | null => {
    let lo = Infinity;
    let hi = -Infinity;
    for (const b of piece)
      for (const [x, z] of [[b.x0, b.z0], [b.x1, b.z0], [b.x0, b.z1], [b.x1, b.z1], [(b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2]]) {
        if (steepAt(x, z) || offshore(x, z) > -4) return null;
        if (highGround(x, z)) return null; // cover belongs on the low ground people walk
        const h = terrainHeight(x, z);
        lo = Math.min(lo, h);
        hi = Math.max(hi, h);
      }
    return hi - lo > 1.2 ? null : { lo, hi };
  };
  // Wrecks out on the salt flats: a rusted container, a truck left where it stopped, or a rock.
  const wreckAt = (x: number, z: number): Box[] => {
    const r = rnd();
    if (r < 0.5) return [rnd() < 0.5 ? box(x, z, 6.1, 2.44, 2.6, "container", 0) : box(x, z, 2.44, 6.1, 2.6, "container", 0)];
    if (r < 0.75) return rnd() < 0.5 ? [box(x, z, 2.3, 2.5, 3.0, "prop", PROP.cab), box(x + 3.65, z, 5, 2.5, 2.3, "prop", PROP.bed)] : [box(x, z, 2.5, 2.3, 3.0, "prop", PROP.cab), box(x, z + 3.65, 2.5, 5, 2.3, "prop", PROP.bed)];
    return [box(x, z, 2.6 + rnd() * 2.5, 2.6 + rnd() * 2.5, 1.5 + rnd() * 1.5, "rock", Math.floor(rnd() * 2))];
  };
  const placed: Box[] = [];
  // Candidates on a grid of whole multiples of the step from 11 m inside the area's bounds, each
  // nudged at random: set pieces up to 10 m across, few enough that the open ground reads as open.
  // Each draws from its own stream, so what one spot draws never shifts another's.
  const edge = 11;
  const keep = 1.25;
  for (let kx = Math.ceil((area.x0 + edge) / area.step); kx * area.step <= area.x1 - edge; kx++)
    for (let kz = Math.ceil((area.z0 + edge) / area.step); kz * area.step <= area.z1 - edge; kz++) {
      const gx = kx * area.step;
      const gz = kz * area.step;
      seed = spotSeed(area.seed, kx, kz);
      const x = gx + (rnd() - 0.5) * 7;
      const z = gz + (rnd() - 0.5) * 7;
      const at = surfaceAt(x, z);
      const sparse = SPARSE.has(at);
      if ((sparse && rnd() > 0.5) || at === WATER || BARE.has(at)) continue;
      // The streets' asphalt stays clear. On the ground between the areas, cover gathers along
      // the streets (what was left by the roadside) and in a few clumps a hundred metres or so
      // across away from them: open country to cross, broken by places to break the sightline.
      const road = offStreet(x, z);
      if (road < 2) continue;
      if (at === BETWEEN && (road < 22 ? rnd() > 0.55 || clump(x, z) < 0.45 : rnd() > 0.4 || clump(x, z) < 0.62)) continue;
      const piece = area.urban ? urbanAt(x, z) : sparse ? wreckAt(x, z) : pieceAt(x, z);
      const base = groundUnder(piece);
      if (base === null) continue;
      for (const b of piece) {
        b.y0 += b.y0 > 0 ? base.hi : base.lo;
        b.h += base.hi;
      }
      const ok = piece.every(
        (b) =>
          near.authored.every(b.x0 - 3, b.z0 - 3, b.x1 + 3, b.z1 + 3, clear(b, 3)) &&
          b.x0 >= area.x0 + keep && b.x1 <= area.x1 - keep && b.z0 >= area.z0 + keep && b.z1 <= area.z1 - keep &&
          laid.every(b.x0 - 2.5, b.z0 - 2.5, b.x1 + 2.5, b.z1 + 2.5, clear(b, 2.5)) &&
          near.points.every(b.x0, b.z0, b.x1, b.z1, (q) => distToBox(b, q.x, q.z) > q.r) &&
          near.along.every(b.x0, b.z0, b.x1, b.z1, (q) => distToBox(b, q.x, q.z) >= 2.5) &&
          [[b.x0, b.z0], [b.x1, b.z0], [b.x0, b.z1], [b.x1, b.z1], [(b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2]].every(([px, pz]) => offStreet(px, pz) > 0.8),
      );
      if (ok) {
        placed.push(...piece);
        for (const b of piece) laid.add(b.x0, b.z0, b.x1, b.z1, b);
      }
    }
  return placed;
}

/**
 * The bridge over the spillway, in the heart's frame: two rock pillars standing on the canyon's
 * floor and a deck between the two small floors that hold the ground at its ends. They are not
 * pressed flat: the spillway runs under them.
 */
const BRIDGE: Box[] = placeIn("heart", [
  box(98, -92, 4, 4, LEVEL.terrace - 0.3, "rock", 0, -18),
  box(114, -92, 4, 4, LEVEL.terrace - 0.3, "rock", 1, -18),
  bridge(90, -94.2, 122, -89.8, LEVEL.terrace),
]);

/**
 * The camp between raids, on the south beach behind the reservoir's first way in: a yard of
 * sheet fence 34 by 28 m with its gate facing north into the region, the stations a raid is
 * made ready at, and the tent they wake in. Walking out of the gate opens the departure map.
 * Written in its own frame round (0, 0), north = -z, on ground at 0; `CAMP` gives its places in
 * the world. Robots never walk in (`inCamp()`), and a raid ends alive when the player walks back
 * into it (`HOME`).
 */
const CAMP_AT: [number, number] = [2, 616];
/** The camp's floor, pressed flat over the whole yard. */
const CAMP_LEVEL = 1;
const CAMP_HALF = { x: 17, z: 14 };
/** Half the gate's width, in the middle of the north fence. */
const CAMP_GATE = 4.25;

export type StationId = "stash" | "shop" | "workshop" | "factory" | "signal";

/** A place in the camp the use key acts at: a station's panel. */
export interface CampSpot {
  id: StationId;
  name: string;
  /** The middle of what stands there; the use key works within `reach` of it. */
  x: number;
  y: number;
  z: number;
  reach: number;
  /** Where its name floats, over the camp's floor. */
  top: number;
}

/** A thin tarp roof `w` by `d` at height `y` round (cx, cz), on a grey post at each corner. */
function tarp(cx: number, cz: number, w: number, d: number, y: number): Box[] {
  const out = [box(cx, cz, w, d, y + 0.1, "prop", PROP.tarp, y)];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) out.push(box(cx + sx * (w / 2 - 0.15), cz + sz * (d / 2 - 0.15), 0.12, 0.12, y, "steel", 2));
  return out;
}

function camp(): Box[] {
  const { x: X, z: Z } = CAMP_HALF;
  const out: Box[] = [];
  // The fence: panels of rust and teal sheet between grey posts, open over the gate.
  const panel = (k: number) => (k % 3 === 1 ? 3 : 0);
  for (let k = 0; k < 8; k++) {
    const u0 = -X + k * 4.25;
    const u1 = u0 + 4.25;
    out.push(rect(u0, Z - 0.1, u1, Z + 0.1, 0, 2.4, "steel", panel(k + 1)));
    if (u1 <= -CAMP_GATE + 0.01 || u0 >= CAMP_GATE - 0.01) out.push(rect(u0, -Z - 0.1, u1, -Z + 0.1, 0, 2.4, "steel", panel(k)));
  }
  for (let k = 0; k < 7; k++) {
    const v0 = -Z + k * 4;
    out.push(rect(-X - 0.1, v0, -X + 0.1, v0 + 4, 0, 2.4, "steel", panel(k + 2)), rect(X - 0.1, v0, X + 0.1, v0 + 4, 0, 2.4, "steel", panel(k)));
  }
  for (let k = 0; k <= 8; k++) for (const v of [-Z, Z]) if (v === Z || Math.abs(-X + k * 4.25) >= CAMP_GATE) out.push(box(-X + k * 4.25, v, 0.22, 0.3, 2.6, "steel", 2));
  for (let k = 1; k < 7; k++) for (const u of [-X, X]) out.push(box(u, -Z + k * 4, 0.3, 0.22, 2.6, "steel", 2));
  // The gate: tall posts, a white bar over them, and its two leaves swung back along the fence.
  for (const s of [-1, 1]) out.push(box(s * (CAMP_GATE + 0.15), -Z, 0.3, 0.3, 3.6, "steel", 2), rect(s > 0 ? CAMP_GATE + 0.3 : -CAMP_GATE - 4.1, -Z + 0.15, s > 0 ? CAMP_GATE + 4.1 : -CAMP_GATE - 0.3, -Z + 0.27, 0.05, 2.0, "fence"));
  out.push(rect(-CAMP_GATE - 0.3, -Z - 0.15, CAMP_GATE + 0.3, -Z + 0.15, 3.3, 3.6, "steel", 4));
  // A board west of the gate (scenery only; not a station).
  out.push(box(-8, -10.5, 3, 0.12, 2.3, "prop", PROP.board, 0.9));
  for (const u of [-9.4, -6.6]) out.push(box(u, -10.6, 0.14, 0.14, 2.4, "steel", 2));
  // The trader's stall against the east fence, south of the shelves: a counter in the sun, its
  // goods behind it under an awning whose shade falls on the fence (the sun stands to the south-west).
  out.push(box(14, 7.5, 1, 3.4, 1.05, "prop", PROP.counter), box(15.9, 6.2, 1.2, 1.2, 1.2, "crate"), box(16, 7.7, 1.0, 1.2, 0.9, "crate"), box(15.8, 9.1, 1.2, 1.0, 1.6, "crate"), ...tarp(15.6, 7.5, 2.6, 4.6, 2.9));
  // The workshop in the south-west corner: a bench, crates, a container of parts on the south fence.
  out.push(box(-10, 10.5, 3, 1.1, 0.95, "prop", PROP.bench), box(-14.6, 12.4, 1.4, 1.4, 1.4, "crate"), box(-13.2, 12.6, 1.1, 1.1, 0.9, "crate"));
  out.push(box(-1.5, 12.35, 6.1, 2.44, 2.6, "container", 1));
  // Spare crates and sandbags along the west fence.
  out.push(box(-15.4, 1.6, 1.2, 1.2, 1.2, "crate"), box(-15.5, 3.2, 1.0, 1.2, 0.9, "crate"), box(-15.9, -3, 0.85, 3.6, 1.1, "prop", PROP.sandbags));
  // The stash's shelves against the east fence.
  out.push(box(15.9, -0.6, 0.8, 2.8, 2.0, "prop", PROP.shelf), box(15.9, 2.4, 0.8, 2.8, 2.0, "prop", PROP.shelf));
  // The tent on the south fence: two bedrolls under a tarp.
  out.push(box(4.8, 11.6, 0.8, 2.0, 0.22, "prop", PROP.bedroll), box(7.2, 11.6, 0.8, 2.0, 0.22, "prop", PROP.bedroll), ...tarp(6, 11.4, 5, 4.4, 2.3));
  return out;
}

const CAMP_BOXES: Box[] = onLevel(CAMP_LEVEL, place(CAMP_AT[0], CAMP_AT[1], camp()));
FLAT.push({ x0: CAMP_AT[0] - CAMP_HALF.x, z0: CAMP_AT[1] - CAMP_HALF.z, x1: CAMP_AT[0] + CAMP_HALF.x, z1: CAMP_AT[1] + CAMP_HALF.z, y: CAMP_LEVEL });

const campSpot = (id: CampSpot["id"], name: string, u: number, v: number, reach: number, top: number): CampSpot => ({ id, name, x: CAMP_AT[0] + u, y: CAMP_LEVEL, z: CAMP_AT[1] + v, reach, top });

/** The camp's places in the world. */
export const CAMP = {
  x0: CAMP_AT[0] - CAMP_HALF.x,
  x1: CAMP_AT[0] + CAMP_HALF.x,
  z0: CAMP_AT[1] - CAMP_HALF.z,
  z1: CAMP_AT[1] + CAMP_HALF.z,
  y: CAMP_LEVEL,
  /** The gate's opening in the north fence. */
  gate: { x0: CAMP_AT[0] - CAMP_GATE, x1: CAMP_AT[0] + CAMP_GATE, z: CAMP_AT[1] - CAMP_HALF.z },
  /** Where the player wakes between raids, in front of the tent, facing the gate. */
  wake: { x: CAMP_AT[0] + 6, z: CAMP_AT[1] + 8, yaw: 0 },
  spots: [
    campSpot("stash", "倉庫の棚", 15.9, 0.9, 3.0, 2.6),
    campSpot("shop", "商人の屋台", 14, 7.5, 2.6, 3.3),
    campSpot("workshop", "作業場", -10, 10.5, 2.6, 2.0),
    // The factory: the parts container on the south fence, where the camp's own robots are put together.
    campSpot("factory", "工場", -1.5, 10.4, 2.4, 3.2),
    // The signal station by the west fence: a mast with a green lamp, where the camp talks to the other islands out at sea (drawn by the view, no box).
    campSpot("signal", "信号所", -14.2, 6.6, 2.6, 4.6),
  ] satisfies CampSpot[],
};

/** Whether (x, z) lies in the camp's yard, or within `r` of its fence. */
export const inCampAt = (x: number, z: number, r = 0) => x > CAMP.x0 - r && x < CAMP.x1 + r && z > CAMP.z0 - r && z < CAMP.z1 + r;
/** Whether `at` lies in the camp's yard, or within `r` of its fence. */
export const inCamp = (at: { x: number; z: number }, r = 0) => inCampAt(at.x, at.z, r);

const KEEP = authoredKeep();
// Hand-built things keep flat ground around them, at their level.
buildTerrain([
  ...FLAT,
  ...KEEP.points.map((q) => ({ x0: q.x - q.r, z0: q.z - q.r, x1: q.x + q.r, z1: q.z + q.r })),
  ...KEEP.segments.flatMap((sg) => {
    const n = Math.max(1, Math.ceil(hypot2(sg.bx - sg.ax, sg.bz - sg.az) / 2));
    return Array.from({ length: n + 1 }, (_, k) => {
      const x = sg.ax + ((sg.bx - sg.ax) * k) / n;
      const z = sg.az + ((sg.bz - sg.az) * k) / n;
      return { x0: x - 1, z0: z - 1, x1: x + 1, z1: z + 1 };
    });
  }),
]);

/**
 * What is laid in the quarry and the fields once the ground is built, standing on it without
 * pressing it flat: the quarry's conveyor from the plant down over its terraces to the floor on
 * its pylons, the iron stairs bolted to the terraces' walls, and the roof over the tunnel where it
 * runs under the middle terrace (a portal at its foot); the stone steps between the fields; and
 * the drowned town's roofs sticking out of the mud banks.
 */

/**
 * The quarry's lifts, in its frame: cables from its floor straight up over the terraces to the
 * ground round it, ridden as the ziplines are but up whoever holds what (zips.ts).
 */
export const QUARRY_LIFTS: readonly { a: string; b: string; from: { x: number; z: number }; to: { x: number; z: number } }[] = [
  { a: "lift:quarry", b: "lift:quarry-s", from: { x: -45, z: 36 }, to: { x: -53, z: 88 } },
  { a: "lift:quarry", b: "lift:quarry-n", from: { x: -25, z: 6 }, to: { x: -25, z: -82 } },
].map((l) => ({ ...l, from: { x: l.from.x + POI_AT.quarry[0], z: l.from.z + POI_AT.quarry[1] }, to: { x: l.to.x + POI_AT.quarry[0], z: l.to.z + POI_AT.quarry[1] } }));

const LAID: Box[] = (() => {
  const [qx, qz] = POI_AT.quarry;
  const out: Box[] = [];
  // The conveyor: lengths of belt stepping down along its line, a pylon under every third.
  const n = Math.round((BELT.z1 - BELT.z0) / 5);
  const bx = qx + BELT.x;
  for (let k = 0; k < n; k++) {
    const za = qz + BELT.z0 + k * 5;
    const y = BELT.y0 + ((BELT.y1 - BELT.y0) * (k + 0.5)) / n;
    out.push(rect(bx - 0.8, za, bx + 0.8, za + 5, y - 0.5, y, "steel", 2), rect(bx - 0.6, za, bx + 0.6, za + 5, y, y + 0.15, "steel", 1));
    if (k % 3 === 1) {
      const g = terrainHeight(bx, za + 2.5);
      if (y - 0.5 - g > 1) out.push(rect(bx - 0.4, za + 2.1, bx + 0.4, za + 2.9, g - 0.5, y - 0.5, "steel", 0));
    }
  }
  // The iron stairs between the quarry's terraces, and from the top terrace up to the ground on
  // every side the quarry is left by: south toward the station and the supply depot, east toward
  // the reservoir, west to the coast, north-west to the pass.
  out.push(
    ...cliffStairs("quarry", -70, -20, "n", LEVEL.quarryTop, LEVEL.quarryMid, 1.8, 0, "steel"),
    ...cliffStairs("quarry", -86, 12, "w", LEVEL.quarryTop, LEVEL.quarryMid, 1.8, 0, "steel"),
    ...cliffStairs("quarry", 28, 18, "e", LEVEL.quarryMid, LEVEL.pit, 1.8, 0, "steel"),
    ...QUARRY_EXITS.flatMap((q) => {
      // From the floor as it lies at the foot (a terrace dips a little from its level), so the first riser is a step.
      const [x, z] = inArea("quarry", q.x, q.z);
      const [dx, dz] = DIR[q.toward];
      let base = q.base;
      for (let d = 0; d < 30 && terrainHeight(x + dx * d, z + dz * d) < q.base + 1; d += 0.5) base = Math.min(base, terrainHeight(x + dx * d, z + dz * d) - 0.02);
      return q.top === undefined ? rimStairs("quarry", q.x, q.z, q.toward, base, 2.6, 0, "steel") : cliffStairs("quarry", q.x, q.z, q.toward, q.top, base, 2.6, 0, "steel");
    }),
  );
  // The tunnel's roof, flush with the middle terrace over the cut, and its portal on the floor.
  out.push(...placeIn("quarry", [rect(-80, 13, -67, 30, LEVEL.quarryMid - 0.6, LEVEL.quarryMid, "slab", 1), rect(-67.6, 13, -66.8, 16.5, LEVEL.pit, LEVEL.quarryMid, "wall", 0), rect(-67.6, 26.5, -66.8, 30, LEVEL.pit, LEVEL.quarryMid, "wall", 0)]));
  // Stone steps up the walls between the fields.
  out.push(
    ...cliffStairs("village", -30, 40, "n", LEVEL.fieldMid, LEVEL.field, 2, 1),
    ...cliffStairs("village", -10, 2, "n", LEVEL.fieldTop, LEVEL.fieldMid, 2, 1),
    ...cliffStairs("village", -20, -38, "n", LEVEL.hill, LEVEL.fieldTop, 2, 1),
  );
  // The roofs sticking out of the mud: red tiles stepping up to a ridge, from below the mud's top.
  for (const [x, z, w, d] of BURIED_ROOFS) {
    const [rx, rz] = inArea("heart", x, z);
    const g = terrainHeight(rx, rz);
    out.push(box(rx, rz, w, d, g + 0.9, "wall", 2, g - 1), box(rx, rz, w - 2.4, d, g + 1.8, "wall", 2, g + 0.9), box(rx, rz, w - 4.8, d, g + 2.6, "wall", 2, g + 1.8));
  }
  // The anchor's plinth: stairs up its north and west sides from the ground there.
  const top = LEVEL.dam + ANCHOR.top;
  for (const [fx, fz, side, width] of [[0, -discEdge(ANCHOR.r, 6), "n", 8], [-ANCHOR.r, 0, "w", 6]] as const) {
    const [x, z] = inArea("anchor", fx, fz);
    const [dx, dz] = DIR[side];
    // The ground where the flight will end: its length depends on the rise, so look twice.
    let g = terrainHeight(x + dx * 3, z + dz * 3);
    g = terrainHeight(x + dx * (stepsFor(top - g) + 1) * STEP_DEPTH, z + dz * (stepsFor(top - g) + 1) * STEP_DEPTH);
    if (top - g > WORLD.stepUp) out.push(...stairs(x, z, side, width, top, 0, g));
  }
  // The fallen tether's far lengths, sunk into the ground they lie on: their foot under its lowest
  // point, their back a fixed height over it. The far west one has rubble stairs up its south side.
  const sunk = (p: { x0: number; x1: number }, back: number, broken: TetherPiece["broken"]) => {
    let g = Infinity;
    for (let x = p.x0; x <= p.x1; x += 2) for (const fz of [-6, 0, 6]) g = Math.min(g, terrainHeight(...inArea("anchor", x, fz)));
    return { ...p, foot: g - 1.5, back: g + back, broken };
  };
  const far = sunk(TETHER.far, 7.5, { w: true, e: true });
  const west = sunk(TETHER.west, 8.5, { w: true, e: true });
  out.push(...placeIn("anchor", [...tetherPiece(far), ...tetherPiece(west)]));
  const [sx, sz] = inArea("anchor", -196, 3.5);
  out.push(...stairs(sx, sz, "s", 3, west.back, 1, terrainHeight(sx, sz + 9)));
  // The radar ridge's back way: rock steps up its west end from the plateau, between boulders.
  {
    const [rx, rz] = POI_AT.radar;
    let lx = rx - 110;
    while (terrainHeight(lx, rz) < LEVEL.radarRidge - 0.15) lx += 0.25;
    let g = terrainHeight(lx - 3, rz);
    g = terrainHeight(lx - (stepsFor(LEVEL.radarRidge - g) + 1) * STEP_DEPTH, rz);
    const run = (stepsFor(LEVEL.radarRidge - g) + 1) * STEP_DEPTH;
    out.push(...paint(stairs(lx, rz, "w", 3, LEVEL.radarRidge, 1, g), "step", "rock", () => 1));
    out.push(rect(lx - run * 0.7, rz - 4.2, lx - run * 0.3, rz - 2.5, g - 0.5, g + 2.2, "rock", 0), rect(lx - run * 0.5, rz + 2.5, lx - run * 0.1, rz + 4.6, g - 0.5, g + 4.5, "rock", 1));
  }
  out.push(...rockFall());
  out.push(...isletRocks());
  return out;
})();

// The canyon floors pay for the detour: a bin under each bridge.
for (const { x, z, table } of [at("heart", { x: 108, z: -100, table: "relay" as const }), at("railway", { x: 127, z: -192, table: "smelter" as const })])
  EXTRA_BINS.push({ x, z, y: terrainHeight(x, z), table });
// The machine city's tallest offices, on their top floors.
for (const o of CITY_OFFICES) EXTRA_BINS.push(onFloor(at("city", { x: o.x - o.w / 2 + 1.5, z: o.z, y: (o.floors - 1) * OFFICE.storey, table: "terminal" as const })));

/**
 * One depot per POI, on the road out from its entry: in reach on the way in or out, yet
 * outside the fight round the POI. They are not boxes and do not press the ground flat; the
 * scattered cover only keeps off them (`depotSpot()`). They are placed on the built ground, so
 * each stands at the floor level the walkers find there.
 */
export const DEPOTS: Depot[] = POIS.map((p) => {
  const at = onFloor(depotSpot(p));
  return { poi: p.id, x: at.x, y: at.y, z: at.z, yaw: Math.atan2(p.x - at.x, -(p.z - at.z)) };
});

function outpost(name: string): Hamlet {
  const o = OUTPOSTS.find((h) => h.name === name);
  if (!o) throw new Error(`no outpost named ${name}`);
  return o;
}
const SUBSTATION = outpost("変電所");
const EAST_SUBSTATION = outpost("東の変電所");
const FUEL_DEPOT = outpost("油槽所");
const ENGINE_DEPOT = outpost("保線基地");
const PUMPS = outpost("揚水ポンプ場");
/**
 * The works that join the POIs and outposts, in the world's coordinates, laid on the ground once
 * it is built (they do not press it flat): what fed the POIs, so a line seen from anywhere leads
 * to the next place worth going.
 * - Power lines on lattice pylons: in the harbor from the substation to the yard, the smelter
 *   and the quay; in the reservoir from the east substation to the dam and to the relay's mesa.
 * - Pipelines on supports high enough to walk under: from the fuel depot to the smelter, the
 *   quay and the engine depot; from the pumping station past the works to the water tower.
 * - The freight line from the marshalling yard round the north of the container yard, past the
 *   signal box, to the smelter, and its spur north past the fishing village to the wharf, with
 *   wagons left on them as cover along the way.
 * Each run is a list of legs along x or along z.
 */
const POWER_LINES: { from: [number, number, number]; pylons: [number, number][]; to?: [number, number, number] }[] = [
  // The harbor.
  ...[
    { from: -18, pylons: [[46, -685], [0, -685], [-50, -685], [-100, -685]] },
    { from: 18, pylons: [[104, -685], [150, -685]] },
    { from: 6, pylons: [[95, -698], [95, -750], [95, -820], [95, -890], [95, -950]] },
  ].map((l) => busbarLine(SUBSTATION, l.from, l.pylons as [number, number][])),
  // The reservoir: west over the railway toward the dam, south to the foot of the relay's mesa.
  busbarLine(EAST_SUBSTATION, -18, [[262, -186], [215, -186], [140, -186]]),
  busbarLine(EAST_SUBSTATION, 18, [[328, -150], [328, -95], [328, -42]]),
  // The machine city: from the power plant's switchyard south along the city's east edge to the
  // cable terminal in its south-east corner, where the line goes under the streets.
  {
    from: (() => {
      const [x, z] = inArea("powerplant", POWERPLANT.busbar.x0, POWERPLANT.busbar.z);
      return [x, LEVEL.powerplant + POWERPLANT.busbar.top, z] as [number, number, number];
    })(),
    pylons: [[996, -200], [992, -130], [976, -40]],
    to: (() => {
      const [x, z] = inArea("city", CABLE_END.x, CABLE_END.z - 2);
      return [x + 5, LEVEL.city + CABLE_END.top, z] as [number, number, number];
    })(),
  },
];
/** A power line leaving a substation's busbar `dx` metres from its middle (as `substationYard()` builds it). */
function busbarLine(s: Hamlet, dx: number, pylons: [number, number][]): { from: [number, number, number]; pylons: [number, number][] } {
  return { from: [s.x + dx, floorLevel(s.x, s.z) + 10, s.z - 11], pylons };
}
const PIPELINES: [number, number][][] = [
  [[FUEL_DEPOT.x - 27, -770], [212, -770]],
  [[FUEL_DEPOT.x, FUEL_DEPOT.z - 22], [FUEL_DEPOT.x, -905], [160, -905], [160, -960]],
  [[FUEL_DEPOT.x, FUEL_DEPOT.z + 22], [FUEL_DEPOT.x, -640], [280, -640], [280, ENGINE_DEPOT.z + 14], [ENGINE_DEPOT.x + 28, ENGINE_DEPOT.z + 14]],
  [[PUMPS.x - 21, PUMPS.z + 14], [300, PUMPS.z + 14], [300, 222], [128, 222]],
];
/** The main line from the marshalling yard to the smelter (a buffer stop at its end), and the spur north from it to the wharf. */
const FREIGHT_LINES: [number, number][][] = [
  [[-295, -691], [-258, -691], [-258, -765], [-10, -765], [-10, -712], [118, -712]],
  [[-258, -765], [-258, -959]],
];
const FREIGHT_WAGONS: { x: number; z: number; alongX: boolean; load: "box" | "hopper" | "flat"; tint: number }[] = [
  { x: -200, z: -765, alongX: true, load: "box", tint: 0 },
  { x: -185.5, z: -765, alongX: true, load: "flat", tint: 0 },
  { x: -95, z: -765, alongX: true, load: "hopper", tint: 0 },
  { x: -40, z: -765, alongX: true, load: "box", tint: 1 },
  { x: -10, z: -740, alongX: false, load: "box", tint: 2 },
  { x: 40, z: -712, alongX: true, load: "flat", tint: 0 },
  { x: 54.5, z: -712, alongX: true, load: "box", tint: 0 },
  { x: -258, z: -858, alongX: false, load: "hopper", tint: 0 },
  { x: -258, z: -904, alongX: false, load: "box", tint: 2 },
];
/** A pylon's height, the height its cross-arm carries the wires at, and how far out either side. */
const PYLON = { top: 24, arm: 19.6, reach: 3.4 } as const;

/** A lattice pylon on ground at `g` for a line along x (`alongX`) or z: four legs, bands, a cross-arm and a peak. */
function pylon(cx: number, cz: number, alongX: boolean, g: number): Box[] {
  const out: Box[] = [];
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    out.push(box(cx + sx * 2, cz + sz * 2, 0.45, 0.45, g + PYLON.arm - 1, "steel", 2, g - 0.3));
    out.push(box(cx + sx * 1, cz + sz * 1, 0.35, 0.35, g + PYLON.top, "steel", 2, g + PYLON.arm - 1));
  }
  for (let y = g + 4; y < g + PYLON.arm - 1; y += 4)
    out.push(...(alongX ? [rect(cx - 2.2, cz - 2.2, cx + 2.2, cz - 1.9, y - 0.25, y, "steel", 2), rect(cx - 2.2, cz + 1.9, cx + 2.2, cz + 2.2, y - 0.25, y, "steel", 2)] : [rect(cx - 2.2, cz - 2.2, cx - 1.9, cz + 2.2, y - 0.25, y, "steel", 2), rect(cx + 1.9, cz - 2.2, cx + 2.2, cz + 2.2, y - 0.25, y, "steel", 2)]));
  const r = PYLON.reach + 0.4;
  out.push(alongX ? rect(cx - 0.3, cz - r, cx + 0.3, cz + r, g + PYLON.arm, g + PYLON.arm + 0.5, "steel", 2) : rect(cx - r, cz - 0.3, cx + r, cz + 0.3, g + PYLON.arm, g + PYLON.arm + 0.5, "steel", 2));
  return out;
}

/**
 * A wire from p to q ([x, y, z]) sagging `sag` metres at its middle: lengths stepping along it,
 * short enough that none rises more than a hand's width, so it reads as a line and not as steps.
 */
function wire(p: readonly [number, number, number], q: readonly [number, number, number], sag: number): Box[] {
  const rise = Math.abs(q[1] - p[1]) + 2 * sag;
  const n = Math.max(2, Math.ceil(hypot2(q[0] - p[0], q[2] - p[2]) / 3), Math.ceil(rise / 0.12));
  const at = (t: number): [number, number, number] => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t - sag * 4 * t * (1 - t), p[2] + (q[2] - p[2]) * t];
  const out: Box[] = [];
  for (let i = 0; i < n; i++) {
    const a = at(i / n);
    const b = at((i + 1) / n);
    if (Math.abs(a[0] - b[0]) < 0.01 || Math.abs(a[2] - b[2]) < 0.01)
      out.push(rect(Math.min(a[0], b[0]) - 0.06, Math.min(a[2], b[2]) - 0.06, Math.max(a[0], b[0]) + 0.06, Math.max(a[2], b[2]) + 0.06, Math.min(a[1], b[1]) - 0.06, Math.max(a[1], b[1]) + 0.06, "steel", 2));
    else out.push(...strand(a, b, 0.12, 2));
  }
  return out;
}

/** The legs of a run, cut into lengths of about `step` metres: each length's ends and whether it runs along x. */
function lengths(run: readonly [number, number][], step: number): { a: [number, number]; b: [number, number]; alongX: boolean }[] {
  const out: { a: [number, number]; b: [number, number]; alongX: boolean }[] = [];
  for (let i = 0; i + 1 < run.length; i++) {
    const [p, q] = [run[i], run[i + 1]];
    const n = Math.max(1, Math.round(hypot2(q[0] - p[0], q[1] - p[1]) / step));
    for (let k = 0; k < n; k++)
      out.push({ a: [p[0] + ((q[0] - p[0]) * k) / n, p[1] + ((q[1] - p[1]) * k) / n], b: [p[0] + ((q[0] - p[0]) * (k + 1)) / n, p[1] + ((q[1] - p[1]) * (k + 1)) / n], alongX: Math.abs(q[0] - p[0]) >= Math.abs(q[1] - p[1]) });
  }
  return out;
}

const WORKS_LINES: Box[] = (() => {
  const out: Box[] = [];
  const g = (x: number, z: number) => terrainHeight(x, z);
  // Power: each line leaves its substation's busbar frame for its first pylon, then runs pylon to pylon.
  for (const line of POWER_LINES) {
    const tips = line.pylons.map(([x, z], i) => {
      const next = line.pylons[Math.min(i + 1, line.pylons.length - 1)];
      const prev = line.pylons[Math.max(i - 1, 0)];
      const alongX = Math.abs(next[0] - prev[0]) >= Math.abs(next[1] - prev[1]);
      const base = Math.min(g(x - 2, z - 2), g(x + 2, z - 2), g(x - 2, z + 2), g(x + 2, z + 2));
      out.push(...pylon(x, z, alongX, base));
      const y = base + PYLON.arm - 0.4;
      return (alongX ? [-1, 1].map((s) => [x, y, z + s * PYLON.reach]) : [-1, 1].map((s) => [x + s * PYLON.reach, y, z])) as [number, number, number][];
    });
    for (const t of tips[0]) out.push(...wire(line.from, t, 0.6));
    for (let i = 0; i + 1 < tips.length; i++) for (let k = 0; k < 2; k++) out.push(...wire(tips[i][k], tips[i + 1][k], 2.2));
    if (line.to) for (const t of tips[tips.length - 1]) out.push(...wire(t, line.to, 0.6));
  }
  // Fuel: two pipes side by side on a support every length, high enough for a heavy to walk under.
  for (const run of PIPELINES)
    for (const { a, b, alongX } of lengths(run, 10)) {
      const y = Math.max(g(a[0], a[1]), g(b[0], b[1])) + 4;
      for (const [off, tint] of [[-0.5, 2], [0.5, 3]] as const)
        out.push(alongX ? rect(Math.min(a[0], b[0]), a[1] + off - 0.35, Math.max(a[0], b[0]), a[1] + off + 0.35, y, y + 0.7, "steel", tint) : rect(a[0] + off - 0.35, Math.min(a[1], b[1]), a[0] + off + 0.35, Math.max(a[1], b[1]), y, y + 0.7, "steel", tint));
      const base = g(a[0], a[1]);
      for (const off of [-1.1, 1.1]) out.push(alongX ? box(a[0], a[1] + off, 0.35, 0.35, y, "steel", 2, base - 0.3) : box(a[0] + off, a[1], 0.35, 0.35, y, "steel", 2, base - 0.3));
      out.push(alongX ? box(a[0], a[1], 0.35, 2.6, y, "steel", 2, y - 0.3) : box(a[0], a[1], 2.6, 0.35, y, "steel", 2, y - 0.3));
    }
  // Freight: the track in lengths that follow the ground, a buffer stop at its east end, the wagons.
  // A length on a slope is cut shorter, so that no two lengths stand further apart than a step a walker takes along it.
  for (const run of FREIGHT_LINES)
    for (const { a, b } of lengths(run, 6)) {
      const n = Math.max(1, Math.ceil(Math.abs(g(a[0], a[1]) - g(b[0], b[1])) / 0.35));
      for (let k = 0; k < n; k++) {
        const [x0, z0] = [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n];
        const [x1, z1] = [a[0] + ((b[0] - a[0]) * (k + 1)) / n, a[1] + ((b[1] - a[1]) * (k + 1)) / n];
        out.push(...track(x0, z0, x1, z1, g((x0 + x1) / 2, (z0 + z1) / 2)));
      }
    }
  const main = FREIGHT_LINES[0];
  const [ex, ez] = main[main.length - 1];
  out.push(box(ex + 0.5, ez, 1.0, 2.6, g(ex, ez) + 1.3, "steel", 0, g(ex, ez) - 0.2));
  for (const w of FREIGHT_WAGONS) out.push(...wagon(w.x, w.z, w.alongX, w.load, w.tint, Math.min(g(w.x - 6, w.z), g(w.x + 6, w.z), g(w.x, w.z - 6), g(w.x, w.z + 6)) - 0.1));
  return out;
})();

/**
 * Perimeter fences round the base's works, in the world's coordinates: steel bars 2.6 m high in
 * panels that follow the ground, which stop a body but not a look or a shot (`rayWorld` passes
 * them, `cover.ts` takes none behind them). A fence is the way a place is entered only by its
 * gates: each run is a line of legs along x or z, and a panel is left out where a street or a
 * kept road crosses it (a gate, a white post each side), where anything built stands in its way
 * (the freight line's track, a wall) and on cliffs, so it closes the open ground between and
 * nothing else.
 */
const FENCES: { name: string; line: [number, number][] }[] = [
  { name: "コンテナヤードの外周", line: [[-250, -664], [-98, -664], [-98, -762], [-250, -762], [-250, -664]] },
  { name: "製錬所の外周", line: [[104, -696], [224, -696], [224, -780], [104, -780], [104, -696]] },
  { name: "補給所の境界", line: [[-115, 300], [128, 300], [128, 480]] },
];
const FENCE_RUNS: Box[] = (() => {
  const out: Box[] = [];
  const standing = [...AUTHORED, ...BRIDGE, ...RAILWAY, ...SPAN_BRIDGES, ...QUAY, ...LAID, ...WORKS_LINES].filter((b) => b.y0 < terrainHeight((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2) + 3);
  const roads = KEPT_ROADS.flatMap((name) => {
    const line = roadLine(name);
    return line.slice(1).map((q, k) => [line[k], q] as const);
  });
  const toRoad = (x: number, z: number) =>
    Math.min(
      ...roads.map(([p, q]) => {
        const dx = q[0] - p[0];
        const dz = q[1] - p[1];
        const t = Math.max(0, Math.min(1, ((x - p[0]) * dx + (z - p[1]) * dz) / (dx * dx + dz * dz || 1)));
        return hypot2(x - p[0] - dx * t, z - p[1] - dz * t);
      }),
    );
  const gatePost = (x: number, z: number) => {
    const g = terrainHeight(x, z);
    out.push(box(x, z, 0.3, 0.3, g + 3.0, "steel", 4, g - 0.3));
  };
  for (const f of FENCES) {
    // Whether the last panel stood, and whether the gap since was a street's.
    let open = false;
    let gate = false;
    for (const { a, b, alongX } of lengths(f.line, 3)) {
      const mx = (a[0] + b[0]) / 2;
      const mz = (a[1] + b[1]) / 2;
      const panel = alongX ? rect(Math.min(a[0], b[0]), mz - 0.04, Math.max(a[0], b[0]), mz + 0.04, 0, 1, "fence", 0) : rect(mx - 0.04, Math.min(a[1], b[1]), mx + 0.04, Math.max(a[1], b[1]), 0, 1, "fence", 0);
      const street = offStreet(mx, mz) < 2 || toRoad(mx, mz) < 7;
      const blocked =
        street ||
        steepAt(mx, mz) ||
        steepAt(a[0], a[1]) ||
        steepAt(b[0], b[1]) ||
        offshore(mx, mz) > -2 ||
        standing.some((o) => o.x1 + 0.8 > panel.x0 && panel.x1 + 0.8 > o.x0 && o.z1 + 0.8 > panel.z0 && panel.z1 + 0.8 > o.z0) ||
        KEEP.points.some((q) => hypot2(Math.max(panel.x0 - q.x, 0, q.x - panel.x1), Math.max(panel.z0 - q.z, 0, q.z - panel.z1)) < q.r);
      if (blocked) {
        // A gate where a street or road passes: a white post at either side of it.
        if (open && street) gatePost(a[0], a[1]);
        gate = street;
        open = false;
        continue;
      }
      if (gate) gatePost(a[0], a[1]);
      const g = Math.min(terrainHeight(a[0], a[1]), terrainHeight(b[0], b[1]), terrainHeight(mx, mz));
      out.push({ ...panel, y0: g - 0.2, h: g + 2.6 });
      out.push(box(a[0], a[1], 0.14, 0.14, g + 2.8, "steel", 2, g - 0.3));
      open = true;
      gate = false;
    }
  }
  return out;
})();

/**
 * The ring's own wreckage: lengths of the orbital ring that came down on the island on the day it
 * fell, lying on the open ground between the POIs in the world's coordinates. Each is a box girder
 * 20 m across whose back stands about 18 m over the highest ground under it, sunk into the ground
 * along its length, so nothing crosses it but where it is broken: gaps between its lengths to go
 * through, a hollow length to walk through as a tunnel (its sides torn open where `tunnel` says),
 * and heaps of rubble against one side (`rubble`) to climb onto its back, from which the far side
 * is a drop with no way back up. A broken-off length may lie leaning across one (`lean`): its foot
 * on the ground, its top resting on the back, a ramp up whose high end is an arch to walk under.
 * They are the big shapes that close the open ground into ways.
 */
const RING = {
  /** Half its width, and how high its back stands over the highest ground under it. */
  half: 10,
  back: 18,
  /** The lengths its sides follow the ground in, and the tunnel's roof over that highest ground. */
  step: 8,
  tunnel: 6,
  /** Each step of a rubble heap: its rise, its tread out from the side, and how wide it runs along. */
  rise: 1.5,
  tread: 1.8,
  heap: 7,
  /** A leaning length: half its width, its girder's depth under its deck, the most a stride of it rises. */
  leanHalf: 5,
  leanDepth: 3.5,
  leanRise: 0.42,
};
interface RingWreck {
  name: string;
  /** It lies along `along` from `a` to `b`, its middle `at` across. */
  along: "x" | "z";
  at: number;
  a: number;
  b: number;
  broken: { a?: true; b?: true };
  /** Hollow: a tunnel the length of it, its sides torn open over these ranges along it on side -1 or +1. */
  tunnel?: { side: -1 | 1; a: number; b: number }[];
  /** Heaps of rubble against side -1 or +1, centred `u` along it. */
  rubble?: { side: -1 | 1; u: number }[];
  /** A length leaning across it at `u`, its foot on the ground `length` metres out on `side`. */
  lean?: { side: -1 | 1; u: number; length: number };
}
const RING_WRECKS: RingWreck[] = [
  // South of the quarry: three lengths stepping east, the middle one hollow, between the quarry's
  // rim and the dunes of the coast.
  { name: "採掘場の南の残骸（西の端）", along: "x", at: 202, a: -506, b: -470, broken: { b: true } },
  { name: "採掘場の南の残骸（西）", along: "x", at: 215, a: -455, b: -380, broken: { b: true }, rubble: [{ side: 1, u: -420 }] },
  { name: "採掘場の南の残骸（中）", along: "x", at: 230, a: -366, b: -296, broken: { a: true, b: true }, tunnel: [{ side: -1, a: -352, b: -342 }, { side: 1, a: -322, b: -312 }], lean: { side: 1, u: -334, length: 62 } },
  { name: "採掘場の南の残骸（東）", along: "x", at: 250, a: -282, b: -214, broken: { a: true }, rubble: [{ side: -1, u: -240 }] },
  // North of the relay's mesa: lengths across the fields, broken where the roads, a patrol and a
  // power line pass.
  { name: "西の残骸（桟橋の北）", along: "z", at: -498, a: 112, b: 178, broken: { a: true }, rubble: [{ side: 1, u: 150 }] },
  { name: "中継塔の北の残骸（西）", along: "x", at: -115, a: 110, b: 168, broken: { b: true }, rubble: [{ side: 1, u: 140 }] },
  { name: "中継塔の北の残骸（西の端）", along: "x", at: -117, a: 196, b: 230, broken: { a: true, b: true } },
  { name: "中継塔の北の残骸（中）", along: "x", at: -112, a: 252, b: 318, broken: { a: true, b: true }, tunnel: [{ side: 1, a: 266, b: 276 }, { side: -1, a: 294, b: 304 }], lean: { side: 1, u: 286, length: 56 } },
  // The east coast: two lengths along it, the northern one hollow, between the relay's mesa and the
  // shore, the gap between them the way along it.
  { name: "東の浜の残骸（検問道の南）", along: "z", at: 440, a: -34, b: 26, broken: { a: true, b: true }, lean: { side: -1, u: -4, length: 48 } },
  { name: "東の浜の残骸（北）", along: "z", at: 440, a: 40, b: 118, broken: { b: true }, tunnel: [{ side: -1, a: 70, b: 80 }] },
  { name: "東の浜の残骸（南）", along: "z", at: 432, a: 134, b: 200, broken: { a: true }, rubble: [{ side: -1, u: 180 }] },
  { name: "東の浜の残骸（工場の東）", along: "z", at: 436, a: 262, b: 318, broken: { a: true }, tunnel: [{ side: -1, a: 284, b: 294 }] },
  // The west: two lengths along the coast west of the quarry, a length leaning across the
  // southern one from the quarry's side.
  { name: "西の残骸（北）", along: "z", at: -500, a: -56, b: 6, broken: { b: true }, rubble: [{ side: 1, u: -40 }] },
  { name: "西の残骸（南）", along: "z", at: -498, a: 22, b: 96, broken: { a: true }, lean: { side: 1, u: 60, length: 50 } },
  // The harbor: lengths on its open ground in each quarter, between the town, the yard, the smelter
  // and the wreck.
  { name: "難破船の西の残骸（北）", along: "x", at: -1060, a: -260, b: -190, broken: { b: true }, rubble: [{ side: 1, u: -230 }] },
  { name: "難破船の西の残骸（南）", along: "z", at: -210, a: -1035, b: -975, broken: { a: true }, tunnel: [{ side: -1, a: -1015, b: -1005 }] },
  { name: "難破船の西の残骸（漁村の東）", along: "z", at: -214, a: -960, b: -908, broken: { a: true }, rubble: [{ side: 1, u: -934 }] },
  { name: "港町の西の残骸（町の外れ）", along: "x", at: -560, a: -190, b: -140, broken: { a: true }, tunnel: [{ side: 1, a: -170, b: -160 }] },
  { name: "港町の東の残骸（線路の北）", along: "z", at: 334, a: -720, b: -654, broken: { b: true }, rubble: [{ side: -1, u: -700 }] },
  { name: "港町の西の残骸（西）", along: "x", at: -565, a: -350, b: -290, broken: { b: true }, rubble: [{ side: -1, u: -320 }] },
  { name: "港町の西の残骸（東）", along: "x", at: -556, a: -276, b: -205, broken: { a: true }, lean: { side: 1, u: -240, length: 46 } },
  { name: "港町の東の残骸（北）", along: "z", at: 300, a: -628, b: -572, broken: { b: true }, tunnel: [{ side: -1, a: -606, b: -596 }] },
  { name: "港町の東の残骸（南）", along: "z", at: 308, a: -556, b: -486, broken: { a: true }, rubble: [{ side: 1, u: -520 }] },
  { name: "製錬所の北の残骸（西）", along: "x", at: -1060, a: 178, b: 205, broken: { b: true }, rubble: [{ side: 1, u: 192 }] },
  { name: "製錬所の北の残骸（東）", along: "x", at: -1024, a: 216, b: 285, broken: { a: true }, lean: { side: 1, u: 250, length: 46 } },
  { name: "中継塔の北の残骸（東）", along: "x", at: -105, a: 340, b: 388, broken: { a: true }, rubble: [{ side: 1, u: 362 }] },
];
const RING_RUNS: Box[] = (() => {
  const out: Box[] = [];
  const SCORCH = 1.6;
  for (const w of RING_WRECKS) {
    // A box in the wreck's own terms: u along it, v across it from its middle.
    const R = (u0: number, v0: number, u1: number, v1: number, y0: number, h: number, kind: BoxKind, tint = 0): Box =>
      w.along === "x" ? rect(Math.min(u0, u1), w.at + Math.min(v0, v1), Math.max(u0, u1), w.at + Math.max(v0, v1), y0, h, kind, tint) : rect(w.at + Math.min(v0, v1), Math.min(u0, u1), w.at + Math.max(v0, v1), Math.max(u0, u1), y0, h, kind, tint);
    const ground = (u: number, v: number) => (w.along === "x" ? terrainHeight(u, w.at + v) : terrainHeight(w.at + v, u));
    const H = RING.half;
    let high = -Infinity;
    for (let u = w.a; u <= w.b; u += 2) for (const v of [-H, 0, H]) high = Math.max(high, ground(u, v));
    const top = high + RING.back;
    const side = top - 4;
    const shoulder = top - 2;
    // A run from u0 to u1, its broken ends scorched, `reach` running it on past the sides there.
    const run = (v0: number, v1: number, y0: number, h: number, reach = 0, u0 = w.a, u1 = w.b) => {
      const ua = w.broken.a && u0 === w.a ? u0 - reach : u0;
      const ub = w.broken.b && u1 === w.b ? u1 + reach : u1;
      const lo = w.broken.a && u0 === w.a ? ua + SCORCH : ua;
      const hi = w.broken.b && u1 === w.b ? ub - SCORCH : ub;
      out.push(R(lo, v0, hi, v1, y0, h, "steel", 5));
      if (lo > ua) out.push(R(ua, v0, lo, v1, y0, h, "steel", 7));
      if (hi < ub) out.push(R(hi, v0, ub, v1, y0, h, "steel", 7));
    };
    // The lowest ground under each length, where its sides start: sunk a metre into it.
    const foot = (u0: number, u1: number) => {
      let lo = Infinity;
      for (let u = u0; u <= u1 + 0.01; u += 2) for (const v of [-H - 0.5, 0, H + 0.5]) lo = Math.min(lo, ground(u, v));
      return lo - 1;
    };
    const lengthsAlong: [number, number][] = [];
    for (let u = w.a; u < w.b - 0.01; u += RING.step) lengthsAlong.push([u, Math.min(w.b, u + RING.step)]);
    const torn = (sd: -1 | 1, u: number) => (w.tunnel ?? []).some((g) => g.side === sd && u > g.a && u < g.b);
    if (!w.tunnel) {
      for (const [u0, u1] of lengthsAlong) run(-H, H, foot(u0, u1), side, 0, u0, u1);
    } else {
      // Its sides, torn open where breached, its roof over the tunnel, the back over that.
      const roof = high + RING.tunnel;
      for (const sd of [-1, 1] as const)
        for (const [u0, u1] of lengthsAlong) {
          const f = foot(u0, u1);
          let cur = u0;
          for (const g of (w.tunnel ?? []).filter((g) => g.side === sd && g.b > u0 && g.a < u1).sort((p, q) => p.a - q.a)) {
            if (g.a > cur) run(sd * (H - 1.8), sd * H, f, side, 0, cur, g.a);
            cur = Math.max(cur, g.b);
          }
          if (cur < u1) run(sd * (H - 1.8), sd * H, f, side, 0, cur, u1);
        }
      run(-H + 1.8, H - 1.8, roof, side);
    }
    run(-H + 1.5, H - 1.5, side, shoulder, 1.2);
    run(-H + 4, H - 4, shoulder, top, 2.5);
    // Darker ribs round it every 12 m.
    for (let u = w.a + 6; u + 0.8 < w.b - 2; u += 12) {
      const f = foot(u, u + 0.8);
      for (const sd of [-1, 1] as const) if (!torn(sd, u) && !torn(sd, u + 0.8)) out.push(R(u, sd * H, u + 0.8, sd * (H + 0.3), f, side + 0.3, "steel", 6));
      out.push(R(u, -H + 1.2, u + 0.8, H - 1.2, side, shoulder + 0.3, "steel", 6));
      out.push(R(u, -H + 3.7, u + 0.8, H - 3.7, shoulder, top + 0.3, "steel", 6));
    }
    // Rubble heaped against a side, stepping up to the top of its side: from there a climb of two
    // shoulders onto its back.
    for (const r of w.rubble ?? []) {
      const g0 = ground(r.u, r.side * (H + 4));
      const n = Math.max(1, Math.ceil((side - g0) / RING.rise));
      for (let k = 0; k < n; k++) {
        const out0 = H + (n - k) * RING.tread;
        const wob = ((k * 37) % 5) - 2;
        const lo = Math.min(ground(r.u, r.side * out0), ground(r.u - RING.heap / 2, r.side * out0), ground(r.u + RING.heap / 2, r.side * out0)) - 0.5;
        out.push(R(r.u - RING.heap / 2 + wob * 0.3, r.side * (H - 0.5), r.u + RING.heap / 2 + wob * 0.3, r.side * out0, lo, Math.min(side, g0 + (k + 1) * RING.rise), "rock", k % 2));
      }
    }
    // The leaning length: strides up from the ground to a little over the back, each a girder
    // `leanDepth` deep under its deck or down to the ground where that is nearer, so its low end
    // is solid and its high end an arch. It is crossed only by its deck.
    if (w.lean) {
      const { side: sd, u, length } = w.lean;
      const L = RING.leanHalf;
      const v1 = sd * (H + length);
      const g0 = Math.min(ground(u - L, v1), ground(u + L, v1));
      const end = top + 0.3;
      const n = Math.ceil((end - g0) / RING.leanRise);
      const stride = (length + H - 4) / n;
      for (let k = 0; k < n; k++) {
        const va = v1 - sd * k * stride;
        const vb = v1 - sd * (k + 1) * stride;
        const deck = g0 + (k + 1) * ((end - g0) / n);
        const under = Math.min(ground(u - L, va), ground(u + L, va), ground(u - L, vb), ground(u + L, vb)) - 0.5;
        const y0 = deck - RING.leanDepth < under + 2.6 ? under : deck - RING.leanDepth;
        out.push(R(u - L, va, u + L, vb, y0, deck, "steel", k % 6 === 5 ? 6 : 5));
        // Its webs standing a little over the deck along both edges, so it reads as a girder, not a stair.
        for (const e of [-1, 1]) out.push(R(u + e * L, va, u + e * (L - 0.5), vb, deck, deck + 1.1, "steel", 6));
      }
      // Its foot torn off and scorched where it broke.
      out.push(R(u - L - 0.3, v1, u + L + 0.3, v1 - sd * 1.6, g0 - 1, g0 + 0.9, "steel", 7));
    }
  }
  return out;
})();

/**
 * Plates of the ring node's skin (`NODE`) flung onto its crater's floor (`CRATERS`), laid on the
 * ground once it is built, each with its torn end scorched: between the ways in, low enough to
 * vault and to hide behind.
 */
const CRATER_FLOOR: Box[] = (() => {
  const out: Box[] = [];
  const { x: cx, z: cz } = NODE_AT;
  for (let k = 0; k < 9; k++) {
    const a = ((20 + 40 * k) * Math.PI) / 180;
    const [x, z] = [cx + 56 * Math.cos(a), cz + 56 * Math.sin(a)];
    if (offshore(x, z) > -6 || highGround(x, z) || steepAt(x, z)) continue;
    const [w, d] = k % 2 === 0 ? [7, 2.4] : [2.4, 7];
    const g = terrainHeight(x, z);
    const top = g + 0.9 + (k % 3) * 0.45;
    out.push(rect(x - w / 2, z - d / 2, x + w / 2, z + d / 2, g - 0.4, top, "steel", 5));
    out.push(k % 2 === 0 ? rect(x + w / 2, z - d / 2, x + w / 2 + 1.2, z + d / 2, g - 0.4, top - 0.3, "steel", 7) : rect(x - w / 2, z + d / 2, x + w / 2, z + d / 2 + 1.2, g - 0.4, top - 0.3, "steel", 7));
  }
  return out;
})();

/**
 * The town's spur where the node's fall broke it (`TOWN`), laid on the ground once it is built: its
 * deck lies fallen from where it stands broken down into the node's west corridor, in strides
 * walked up and down, each over a girder or down to the ground where that is nearer, its rails
 * left on one side and scorched where it broke.
 */
const TOWN_SPUR_FALL: Box[] = (() => {
  const out: Box[] = [];
  const top = floorLevel(TOWN_AT.x, TOWN_AT.z) + TOWN.deck;
  const x0 = TOWN_AT.x + TOWN.spur;
  const x1 = NODE_AT.x - NODE.r - 30;
  const foot = floorLevel(NODE_AT.x, NODE_AT.z);
  const n = Math.ceil((top - foot) / 0.38);
  const stride = (x1 - x0) / n;
  const [z0, z1] = [TOWN_AT.z - TOWN.half, TOWN_AT.z + TOWN.half];
  for (let k = 0; k < n; k++) {
    const xa = x0 + k * stride;
    const deck = top - ((k + 1) * (top - foot)) / n;
    const under = Math.min(terrainHeight(xa, z0), terrainHeight(xa + stride, z1), terrainHeight(xa, z1), terrainHeight(xa + stride, z0)) - 0.4;
    out.push(rect(xa, z0, xa + stride, z1, deck - 1.2 < under + 2.6 ? under : deck - 1.2, deck, "slab", 1));
    if (k % 7 !== 3) out.push(rect(xa, z0, xa + stride, z0 + 0.15, deck, deck + 0.6, "steel", k < 3 ? 7 : 2));
  }
  return out;
})();

/** Everything placed by hand or laid by rule before the streets are lined: what `scripts/ringfall-roads.ts` routes them round. */
export const PLACED: Box[] = [...AUTHORED, ...BRIDGE, ...RAILWAY, ...SPAN_BRIDGES, ...QUAY, ...LAID, ...WORKS_LINES, ...FENCE_RUNS, ...RING_RUNS, ...CRATER_FLOOR, ...TOWN_SPUR_FALL];
/**
 * What lines the streets (streets.ts), laid on the ground once it is built: lamp posts along every
 * length on alternate sides, a signpost where each street leaves its first junction, and traffic
 * left where it stopped on the day the ring fell, a queue of cars and lorries in one lane of a
 * street, the other lane left clear. Queues stand only on lengths that run along x or z (their
 * vehicles are boxes along the axes) and away from bends, junctions, authored points,
 * patrol legs and kept roads.
 */
const STREET_SIDE: Box[] = (() => {
  const out: Box[] = [];
  const near = PLACED;
  const free = (b: Box, gap: number) =>
    !steepAt((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2) &&
    near.every((o) => o.x1 + gap <= b.x0 || b.x1 + gap <= o.x0 || o.z1 + gap <= b.z0 || b.z1 + gap <= o.z0 || o.y0 > terrainHeight((o.x0 + o.x1) / 2, (o.z0 + o.z1) / 2) + 3) &&
    KEEP.points.every((q) => hypot2(Math.max(b.x0 - q.x, 0, q.x - b.x1), Math.max(b.z0 - q.z, 0, q.z - b.z1)) > q.r + 1) &&
    KEEP.segments.every((sg) => toSegment(sg, (b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2) > hypot2(b.x1 - b.x0, b.z1 - b.z0) / 2 + 2.5);
  const toSegment = (sg: Keep["segments"][number], x: number, z: number) => {
    const dx = sg.bx - sg.ax;
    const dz = sg.bz - sg.az;
    const t = Math.max(0, Math.min(1, ((x - sg.ax) * dx + (z - sg.az) * dz) / (dx * dx + dz * dz || 1)));
    return hypot2(x - sg.ax - dx * t, z - sg.az - dz * t);
  };
  // A vehicle stands on the lowest ground under its corners and keeps its height over the highest;
  // ground that rises more than half a metre under one is too rough to have stopped on.
  const underVehicle = (cx: number, cz: number, w: number, d: number): { lo: number; hi: number } | null => {
    let lo = Infinity;
    let hi = -Infinity;
    for (const [x, z] of [[cx - w / 2, cz - d / 2], [cx + w / 2, cz - d / 2], [cx - w / 2, cz + d / 2], [cx + w / 2, cz + d / 2], [cx, cz]]) {
      if (steepAt(x, z)) return null;
      const g = terrainHeight(x, z);
      lo = Math.min(lo, g);
      hi = Math.max(hi, g);
    }
    return hi - lo > 0.5 ? null : { lo, hi };
  };
  const bends = STREETS.flatMap((st) => st.line);
  const nearBend = (x: number, z: number, r: number) => bends.some(([bx, bz]) => hypot2(bx - x, bz - z) < r);
  let seed = 9_041;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (const l of LENGTHS) {
    const len = hypot2(l.bx - l.ax, l.bz - l.az);
    const ux = (l.bx - l.ax) / len;
    const uz = (l.bz - l.az) / len;
    const h = l.street.half;
    // Lamp posts every 40 m, alternate sides, their arms reaching over the road.
    for (let t = 20, k = 0; t < len - 10; t += 40, k++) {
      const s = k % 2 === 0 ? 1 : -1;
      const x = l.ax + ux * t - uz * s * (h + 0.9);
      const z = l.az + uz * t + ux * s * (h + 0.9);
      if (offStreet(x, z) < 0.4 || nearBend(x, z, h + 6)) continue;
      const g = terrainHeight(x, z);
      const post = box(x, z, 0.22, 0.22, g + 7, "steel", 2, g - 0.3);
      if (!free(post, 0.6)) continue;
      // The arm along whichever axis points most nearly across the road, toward it.
      const ax = Math.abs(uz) > Math.abs(ux);
      const toward = ax ? Math.sign(uz * s) : -Math.sign(ux * s);
      const arm = ax ? rect(Math.min(x, x + toward * 1.8), z - 0.08, Math.max(x, x + toward * 1.8), z + 0.08, g + 6.8, g + 7, "steel", 2) : rect(x - 0.08, Math.min(z, z + toward * 1.8), x + 0.08, Math.max(z, z + toward * 1.8), g + 6.8, g + 7, "steel", 2);
      const head = ax ? box(x + toward * 1.8, z, 0.6, 0.3, g + 6.9, "steel", 4, g + 6.6) : box(x, z + toward * 1.8, 0.3, 0.6, g + 6.9, "steel", 4, g + 6.6);
      out.push(post, arm, head);
    }
    // A queue of traffic: on lengths along an axis, one every 140 m or so, in one lane.
    const alongX = Math.abs(ux) > 0.94;
    const alongZ = Math.abs(uz) > 0.94;
    if (!alongX && !alongZ) continue;
    for (let t = 30 + rnd() * 40; t < len - 30; t += 120 + rnd() * 60) {
      const lane = (rnd() < 0.5 ? 1 : -1) * h * 0.45;
      const queue: Box[] = [];
      let at = t;
      const n = 3 + Math.floor(rnd() * 3);
      for (let i = 0; i < n && at < len - 20; i++) {
        const lorry = rnd() < 0.3;
        const long = lorry ? 7.4 : 4.5;
        const cx = l.ax + ux * (at + long / 2) - uz * lane;
        const cz = l.az + uz * (at + long / 2) + ux * lane;
        if (nearBend(cx, cz, h + 12)) break;
        const under = alongX ? underVehicle(cx, cz, long, 2.5) : underVehicle(cx, cz, 2.5, long);
        if (!under) break;
        const { lo, hi } = under;
        const piece = lorry
          ? alongX
            ? [box(cx - (2.55 * Math.sign(ux)), cz, 2.3, 2.5, hi + 3.0, "prop", PROP.cab, lo), box(cx + (1.15 * Math.sign(ux)), cz, 5, 2.5, hi + 2.3, "prop", PROP.bed, lo)]
            : [box(cx, cz - (2.55 * Math.sign(uz)), 2.5, 2.3, hi + 3.0, "prop", PROP.cab, lo), box(cx, cz + (1.15 * Math.sign(uz)), 2.5, 5, hi + 2.3, "prop", PROP.bed, lo)]
          : [alongX ? box(cx, cz, 4.5, 1.9, hi + 1.5, "prop", PROP.car, lo) : box(cx, cz, 1.9, 4.5, hi + 1.5, "prop", PROP.car, lo)];
        if (!piece.every((b) => free(b, 1.5))) break;
        queue.push(...piece);
        at += long + 1.5 + rnd() * 3;
      }
      if (queue.length >= 2) out.push(...queue);
    }
  }
  // A signpost at the start of each street, on its right.
  for (const st of STREETS) {
    const [[x0, z0], [x1, z1]] = st.line;
    const len = hypot2(x1 - x0, z1 - z0);
    const ux = (x1 - x0) / len;
    const uz = (z1 - z0) / len;
    const x = x0 + ux * (st.half + 8) - uz * (st.half + 1.6);
    const z = z0 + uz * (st.half + 8) + ux * (st.half + 1.6);
    const g = terrainHeight(x, z);
    const sign = [box(x, z, 0.16, 0.16, g + 3.2, "steel", 2, g - 0.3), Math.abs(ux) > Math.abs(uz) ? box(x, z, 0.1, 1.8, g + 3.3, "steel", 3, g + 2.3) : box(x, z, 1.8, 0.1, g + 3.3, "steel", 3, g + 2.3)];
    if (offStreet(x, z) > 0.3 && sign.every((b) => free(b, 0.5))) out.push(...sign);
  }
  return out;
})();

/** Everything placed by hand or laid by rule, before the scattered cover fills the ground round it. */
export const BUILT: Box[] = [...PLACED, ...STREET_SIDE];

/** The nodes of the front (docs/ringfall/island-v2.md): the POIs the player can take; the boss's (the titan's pad) is the enemy's for good. */
export type NodeId = Exclude<PoiId, BossId>;

/**
 * A node of the front: a freeable POI, where it stands (its middle), and its core (`FRONT`): the
 * pillar whose capture takes it, on the ground near the middle.
 */
export interface FrontNode {
  id: NodeId;
  name: string;
  region: RegionId;
  x: number;
  z: number;
  core: { x: number; y: number; z: number };
}

/**
 * Which nodes are next to which, along the roads between them, in loops from the camp's gate out
 * to the far end of each region; every node has one at least (checked as the map loads). Kept as
 * data, so routing the streets afresh does not move the front; the sim gate walks each link.
 */
export const FRONT_LINKS: readonly (readonly ["camp" | NodeId, NodeId])[] = [
  ["camp", "supply"],
  ["supply", "quarry"],
  ["supply", "relay"],
  ["supply", "station"],
  ["station", "quarry"],
  ["supply", "waterworks"],
  ["waterworks", "relay"],
  ["quarry", "lodge"],
  ["lodge", "yard"],
  ["lodge", "smelter"],
  ["relay", "smelter"],
  ["yard", "cannery"],
  ["cannery", "wreck"],
  ["smelter", "coldstore"],
  ["coldstore", "wreck"],
  ["relay", "carpark"],
  ["carpark", "terminal"],
  ["terminal", "robotworks"],
  ["smelter", "robotworks"],
  ["carpark", "highrise"],
  ["highrise", "terminal"],
  ["terminal", "powerplant"],
  ["powerplant", "robotworks"],
  ["quarry", "control"],
  ["control", "assembly"],
  ["assembly", "launchpad"],
  ["assembly", "fuel"],
  ["assembly", "radar"],
  ["station", "fuel"],
];
for (const id of POI_IDS) if (!POI_DEFS[id].boss && !FRONT_LINKS.some((l) => l.includes(id as NodeId))) throw new Error(`node ${id} has no link in FRONT_LINKS`);

/** The front's nodes with what `POI_DEFS` says of each as a node, in `POIS` order. */
const NODE_DEFS = POI_IDS.flatMap((id) => {
  const front = POI_DEFS[id].front;
  return front ? [{ id: id as NodeId, ...front }] : [];
});

/** Each node's tier (`POI_DEFS`). */
export const TIER = Object.fromEntries(NODE_DEFS.map((n) => [n.id, n.tier])) as Record<NodeId, number>;

/**
 * What holding each node opens (docs/ringfall/island-v2.md, 拠点の段), for as long as it is held:
 * `shop`, the best rarity of weapon (and tier of armour) the trader sells; `depart`, starts from
 * its depot; `squad`, more squads the factory keeps out at once in the battle; `scout`, the
 * direction reinforcements beam in from shown in the raid; `shore`, no enemy boats land on the
 * harbor's north shore; `heal`, one more heal of that kind issued to every raid; `ult`, the
 * leap's charge a raid starts with (summed, to 1); `mod`, a raid starts wearing one mod part the
 * profile knows; `turret`, more turrets at each node held as a battle starts. Every node opens
 * something, so which to take first is a choice and losing one is felt.
 */
export interface NodeUnlock {
  shop?: Rarity;
  depart?: true;
  squad?: number;
  scout?: true;
  shore?: true;
  heal?: HealKind;
  ult?: number;
  mod?: true;
  turret?: number;
}
/** What holding each node opens (`POI_DEFS`). */
export const UNLOCKS = Object.fromEntries(NODE_DEFS.map((n) => [n.id, n.unlocks])) as Record<NodeId, NodeUnlock>;

/**
 * The nodes next to ground the enemy never gives up, where its squads land in the battle however
 * much round them the player holds: those that border a landing ground (`POI_DEFS`).
 */
export const NET_EDGE: readonly NodeId[] = NODE_DEFS.filter((n) => n.landing).map((n) => n.id);

/** The nodes each landing ground borders (`POI_DEFS`), in `NODES` order. */
export const LANDING_NODES: Record<Landing, readonly NodeId[]> = {
  pad: NODE_DEFS.filter((n) => n.landing === "pad").map((n) => n.id),
  shore: NODE_DEFS.filter((n) => n.landing === "shore").map((n) => n.id),
};

/**
 * The core's spot of the node standing at (x, z): the open, level ground nearest its middle with
 * room round it and nothing overhead, clear of the authored points, the patrol legs, the kept
 * roads and the depots, so it closes no way a walker takes. Looked for on rings out from the middle.
 */
function coreSpot(x: number, z: number, near: Box[]): { x: number; y: number; z: number } {
  const ROOM = 3;
  const depots = POIS.map(depotSpot);
  const toSeg = (sg: Keep["segments"][number], px: number, pz: number) => {
    const dx = sg.bx - sg.ax;
    const dz = sg.bz - sg.az;
    const t = Math.max(0, Math.min(1, ((px - sg.ax) * dx + (pz - sg.az) * dz) / (dx * dx + dz * dz || 1)));
    return hypot2(px - sg.ax - dx * t, pz - sg.az - dz * t);
  };
  for (let r = 0; r <= 60; r += 3)
    for (let k = 0, n = r ? Math.max(8, Math.round((2 * Math.PI * r) / 3)) : 1; k < n; k++) {
      const a = (k / n) * 2 * Math.PI;
      const px = +(x + Math.sin(a) * r).toFixed(1);
      const pz = +(z - Math.cos(a) * r).toFixed(1);
      const g = terrainHeight(px, pz);
      if (offshore(px, pz) > -6 || highGround(px, pz)) continue;
      if ([[0, 0], [ROOM, 0], [-ROOM, 0], [0, ROOM], [0, -ROOM]].some(([dx, dz]) => steepAt(px + dx, pz + dz) || Math.abs(terrainHeight(px + dx, pz + dz) - g) > 0.6)) continue;
      if (near.some((b) => b.x1 > px - ROOM && b.x0 < px + ROOM && b.z1 > pz - ROOM && b.z0 < pz + ROOM && b.h > g + 0.15 && b.y0 < g + 8)) continue;
      if (KEEP.points.some((q) => hypot2(q.x - px, q.z - pz) < q.r + ROOM)) continue;
      if (KEEP.segments.some((sg) => toSeg(sg, px, pz) < ROOM + 1)) continue;
      if (depots.some((d) => hypot2(d.x - px, d.z - pz) < 8)) continue;
      if (deckAt(px, pz) !== null) continue;
      return { x: px, y: g, z: pz };
    }
  throw new Error(`no spot for a core near ${x},${z}`);
}

/** The front's nodes: the freeable POIs in `POIS` order. */
export const NODES: FrontNode[] = POIS.filter((p) => !p.boss).map((p): FrontNode => {
  const from = POI_DEFS[p.id].coreFrom;
  const [cx, cz] = from ? [POI_AT[p.id][0] + from.x, POI_AT[p.id][1] + from.z] : [p.x, p.z];
  return {
    id: p.id as NodeId,
    name: p.name,
    region: poiRegion(p.id).id,
    x: p.x,
    z: p.z,
    core: coreSpot(cx, cz, [...BUILT, ...CAMP_BOXES].filter((b) => b.x1 > cx - 70 && b.x0 < cx + 70 && b.z1 > cz - 70 && b.z0 < cz + 70)),
  };
});

/** A node's place in `NODES` (and in the run's per-node state), from its id; -1 for none. */
export const nodeIndex = (id: string) => NODES.findIndex((n) => n.id === id);

/** The cores, as boxes: standing pillars the player walks round and shoots past. */
const CORE_BOXES: Box[] = NODES.map((n) => box(n.core.x, n.core.z, 2 * FRONT.half, 2 * FRONT.half, n.core.y + FRONT.height, "steel", 2, n.core.y - 0.3));

/**
 * The spots a zipline mast may stand on near (x, z), at most `n`, each `apart` from the others:
 * open, level ground at least `ZIP.fromCore` from a core and out to `reach`, clear of the authored
 * points, the kept roads and patrol legs, the depots and anything built, looked for on rings out
 * from there as `coreSpot()` looks for a core's.
 */
function mastSpots(x: number, z: number, near: Box[], reach = 70, n = 12, apart = 12): { x: number; z: number; r: number }[] {
  const ROOM = 2;
  const depots = POIS.map(depotSpot);
  const toSeg = (sg: Keep["segments"][number], px: number, pz: number) => {
    const dx = sg.bx - sg.ax;
    const dz = sg.bz - sg.az;
    const t = Math.max(0, Math.min(1, ((px - sg.ax) * dx + (pz - sg.az) * dz) / (dx * dx + dz * dz || 1)));
    return hypot2(px - sg.ax - dx * t, pz - sg.az - dz * t);
  };
  const out: { x: number; z: number; r: number }[] = [];
  for (let r = ZIP.fromCore; r <= reach && out.length < n; r += 3)
    for (let k = 0, m = Math.max(8, Math.round((2 * Math.PI * r) / 3)); k < m && out.length < n; k++) {
      const a = (k / m) * 2 * Math.PI;
      const px = +(x + Math.sin(a) * r).toFixed(1);
      const pz = +(z - Math.cos(a) * r).toFixed(1);
      if (out.some((o) => hypot2(o.x - px, o.z - pz) < apart)) continue;
      const g = terrainHeight(px, pz);
      if (offshore(px, pz) > -6 || highGround(px, pz) || inCamp({ x: px, z: pz }, 2)) continue;
      if ([[0, 0], [ROOM, 0], [-ROOM, 0], [0, ROOM], [0, -ROOM]].some(([dx, dz]) => steepAt(px + dx, pz + dz) || Math.abs(terrainHeight(px + dx, pz + dz) - g) > 0.6)) continue;
      if (near.some((b) => b.x1 > px - ROOM - 1 && b.x0 < px + ROOM + 1 && b.z1 > pz - ROOM - 1 && b.z0 < pz + ROOM + 1 && b.h > g + 0.15 && b.y0 < g + 8)) continue;
      if (KEEP.points.some((q) => hypot2(q.x - px, q.z - pz) < q.r + ROOM)) continue;
      if (KEEP.segments.some((sg) => toSeg(sg, px, pz) < ROOM + 1)) continue;
      if (depots.some((d) => hypot2(d.x - px, d.z - pz) < 8)) continue;
      if (NODES.some((c) => hypot2(c.core.x - px, c.core.z - pz) < ZIP.fromCore)) continue;
      if (deckAt(px, pz) !== null) continue;
      out.push({ x: px, z: pz, r });
    }
  return out;
}

/** Where the ziplines' masts may stand: round each node's core, and outside the camp's gate. */
const ZIP_SPOTS: Record<string, { x: number; z: number; r: number }[]> = (() => {
  const built = [...BUILT, ...CAMP_BOXES, ...CORE_BOXES];
  const around = (x: number, z: number) => built.filter((b) => b.x1 > x - 90 && b.x0 < x + 90 && b.z1 > z - 90 && b.z0 < z + 90);
  const gx = (CAMP.gate.x0 + CAMP.gate.x1) / 2;
  const gz = CAMP.gate.z - 6;
  // The camp's mast stands off to the side of the way out of its gate, not in it.
  const camp = mastSpots(gx, gz, around(gx, gz), 36, 24, 6).filter((q) => Math.abs(q.x - gx) > CAMP_GATE + 8).slice(0, 6);
  return { camp, ...Object.fromEntries(NODES.map((c) => [c.id, mastSpots(c.core.x, c.core.z, around(c.core.x, c.core.z))])) };
})();
const ZIP_LAYOUT = layZips(ZIP_SPOTS, FRONT_LINKS, [...BUILT, ...CAMP_BOXES, ...CORE_BOXES], QUARRY_LIFTS);
/** The ziplines, one for each link of `FRONT_LINKS` that could carry one; up while both ends are the player's (zips.ts). */
export const ZIPS: readonly ZipLine[] = ZIP_LAYOUT.lines;
/** The links that carry no zipline, and why. */
export const ZIP_MISSING = ZIP_LAYOUT.missing;
/** The ziplines' masts, arms and pylons (in `BOXES`, last). */
export const ZIP_BOXES: readonly Box[] = ZIP_LAYOUT.boxes;
/** Under a cable the scattered cover keeps clear, so the hanging body passes over all of it. */
const ZIP_KEEP: Keep["segments"] = ZIPS.flatMap((l) => l.pts.slice(1).map((q, i) => ({ ax: l.pts[i].x, az: l.pts[i].z, bx: q.x, bz: q.z })));

// The camp comes last: what was laid before it keeps its place in the list (the cover spots, the walkers' grids).
// The cores keep the scattered cover off the ground they are taken from, and come after the camp; the ziplines' masts and pylons after them.
/** What the scattered cover keeps clear of. */
const COVER_AROUND: Box[] = [...BUILT, ...CAMP_BOXES, ...CORE_BOXES, ...ZIP_LAYOUT.boxes];
const COVER_KEEP: Keep = { points: [...KEEP.points, ...NODES.map((n) => ({ x: n.core.x, z: n.core.z, r: 6 }))], segments: [...KEEP.segments, ...ZIP_KEEP] };
/** The scattered cover, by `SCATTER` area. */
const COVER: Box[][] = scatterCover(COVER_AROUND, COVER_KEEP);

/**
 * For the sim gate: each region's scattered cover worked out from only what lies in or near its
 * own bounds is the same as worked out with the whole world, so nothing elsewhere moves it.
 * With the ground between settled apart by region (`checkBetweenApart()` in terrain.ts), adding to
 * one region leaves every other region's cover as it was. Null when they agree, else where not.
 */
export function checkScatterApart(): string | null {
  for (let a = 0; a < SCATTER.length; a++) {
    const area = SCATTER[a];
    const alone = scatterArea(clearance(COVER_AROUND, COVER_KEEP, area), area);
    const all = COVER[a];
    const key = (b: Box) => `${b.kind}${b.tint}:${b.x0},${b.z0},${b.x1},${b.z1},${b.y0},${b.h}`;
    if (alone.length !== all.length || alone.some((b, i) => key(b) !== key(all[i]))) return `scatter area ${a} (seed ${area.seed}): ${all.length} pieces with the world, ${alone.length} worked out alone`;
    const out = all.find((b) => b.x0 < area.x0 || b.x1 > area.x1 || b.z0 < area.z0 || b.z1 > area.z1);
    if (out) return `scatter area ${a} (seed ${area.seed}): a piece at ${out.x0},${out.z0} lies outside its bounds`;
  }
  return null;
}

/** A fingerprint of each scatter area's cover, for seeing which regions' cover a change moved. */
export const scatterPrints = (): string[] =>
  COVER.map((c) => {
    let h = 0;
    for (const b of c) for (const v of [b.x0, b.z0, b.x1, b.z1, b.y0, b.h]) h = (Math.imul(h, 31) + Math.round(v * 1000)) | 0;
    return `${SCATTER[COVER.indexOf(c)].region} ${c.length}:${(h >>> 0).toString(16)}`;
  });

export const BOXES: Box[] = [
  ...BUILT,
  ...COVER.flat(),
  ...CAMP_BOXES,
  ...CORE_BOXES,
  ...ZIP_LAYOUT.boxes,
];

/** The bridge deck's height at (x, z) when it lies on a deck that path finding walks (DECKS), else null. */
export function deckAt(x: number, z: number): number | null {
  for (const d of DECKS) if (x >= d.x0 && x <= d.x1 && z >= d.z0 && z <= d.z1) return d.y;
  return null;
}

