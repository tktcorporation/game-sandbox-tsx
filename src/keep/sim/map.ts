import { CLEAR, duneOver } from "./terrain";

/*
 * The one area: a walled fort whose core stands deep inside its keep (docs/keep/design.md).
 * Metres; x east, z south, y up; the ground is at 0 but on the dunes outside the walls
 * (terrain.ts), and everything on it is an axis-aligned box spanning y0..h (floors and roofs
 * float). North (-z) is the cliff at the fort's back.
 *
 * The layers, outside in: the open ground round the fort (`apron`), the outer wall with three
 * ways in (the south gate, the west breach, the east culvert), the courts behind it (the front
 * court, the west and east courts, the keep's yard) and the keep, two storeys, whose inner hall
 * holds the core. No way in looks straight at the core: the measure (scripts/keep-measure.ts)
 * checks that nothing outside the keep sees it.
 */

export type BoxKind = "ground" | "rock" | "wall" | "floor" | "roof" | "stair" | "cover" | "rail" | "core";

/**
 * What a piece of cover is, for the view only (view/scenery.ts draws it as that thing inside its
 * box): no rule reads it. Cover is the fort's own things (docs/ringfall/field-design.md), not the
 * same block everywhere.
 */
export type Look = "sandbags" | "barrier" | "crates" | "pallets" | "container" | "truck" | "drums" | "pipes" | "rubble" | "planter" | "lip";

export interface Box {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  y0: number;
  h: number;
  kind: BoxKind;
  look?: Look;
}

export interface Point {
  x: number;
  z: number;
}

/**
 * Rock is kept this much higher than anything stood on beside it, so it is not climbed from
 * there: a jump's rise (5.4² / (2 × 15) = 0.97 m) and the mantle's reach (1.9 m) above it, and a
 * hand's breadth more (player.ts MOVE; scripts/keep-check.ts keeps the sum).
 */
export const MANTLE_TOP = 3;

/** The world's walkable bounds. */
export const WORLD = { x0: -120, x1: 120, z0: -100, z1: 100 };

/** The core: a pillar in the keep's inner hall. */
export const CORE = { x: 0, z: -70, r: 1, h: 2.2 };

/** Where an attack starts, at the edge of the open ground, facing the fort. */
export const ENTRIES: (Point & { name: string; yaw: number })[] = [
  { name: "南", x: 0, z: 94, yaw: 0 },
  { name: "西", x: -114, z: 2, yaw: Math.PI / 2 },
  { name: "東", x: 114, z: -12, yaw: -Math.PI / 2 },
];

/** The keep's footprint (its walls' outer faces), the ground floor's height and the upper floor's. */
export const KEEP = { x0: -30, x1: 30, z0: -86, z1: -32, storey: 5, wall: 0.8 };

/** The inner hall round the core. */
export const HALL = { x0: -14, x1: 14, z0: -85.2, z1: -44 };

/** The layers the measure counts openings in, as rectangles a way in crosses. */
/** The layers an attacker goes through, outside in; `y1` caps a layer that is one storey. */
export const LAYERS: { name: string; x0: number; x1: number; z0: number; z1: number; y1?: number }[] = [
  { name: "外壁", x0: -76, x1: 76, z0: -88, z1: 40 },
  { name: "奥の建物", x0: KEEP.x0, x1: KEEP.x1, z0: KEEP.z0, z1: KEEP.z1 },
  { name: "核の広間", x0: HALL.x0, x1: HALL.x1, z0: HALL.z0, z1: HALL.z1, y1: KEEP.storey },
];

const boxes: Box[] = [];
const add = (x0: number, z0: number, x1: number, z1: number, y0: number, h: number, kind: BoxKind, look?: Look) => {
  const b: Box = { x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1), y0, h, kind };
  if (look) b.look = look;
  boxes.push(b);
};
/** A piece of cover drawn as `look`. */
const cover = (x0: number, z0: number, x1: number, z1: number, y0: number, h: number, look: Look) => add(x0, z0, x1, z1, y0, h, "cover", look);

/** Cuts the span a..b by the gaps in it, giving the solid pieces. */
function pieces(a: number, b: number, gaps: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  let at = a;
  for (const [g0, g1] of [...gaps].sort((p, q) => p[0] - q[0])) {
    if (g0 > at) out.push([at, g0]);
    at = Math.max(at, g1);
  }
  if (at < b) out.push([at, b]);
  return out;
}

/** An opening in a wall: along the wall from..to, from the floor up to `top` (a door), or from `sill` up (a window). */
interface Hole {
  from: number;
  to: number;
  sill?: number;
  top?: number;
}

/**
 * A wall along x (at z) or along z (at x), y0..y1 high, with holes. A hole with no sill and no
 * top is open to the wall's full height (a gap); a door keeps the wall over its top.
 */
function wall(axis: "x" | "z", at: number, a: number, b: number, y0: number, y1: number, thick: number, holes: Hole[] = [], kind: BoxKind = "wall") {
  const put = (s0: number, s1: number, h0: number, h1: number) => {
    if (s1 - s0 < 1e-6 || h1 - h0 < 1e-6) return;
    if (axis === "x") add(s0, at - thick / 2, s1, at + thick / 2, h0, h1, kind);
    else add(at - thick / 2, s0, at + thick / 2, s1, h0, h1, kind);
  };
  for (const [s0, s1] of pieces(a, b, holes.map((h) => [h.from, h.to]))) put(s0, s1, y0, y1);
  for (const h of holes) {
    const sill = h.sill ?? y0;
    const top = h.top ?? y1;
    put(h.from, h.to, y0, sill);
    put(h.from, h.to, top, y1);
  }
}

/**
 * A straight stair from (x, z) climbing `rise` metres, `width` wide, running toward +x, -x, +z
 * or -z. Each step is a solid box from the ground up, so nothing walks under it.
 */
function stairs(x: number, z: number, dir: "+x" | "-x" | "+z" | "-z", width: number, y0: number, rise: number) {
  const step = 0.3;
  const run = 0.6;
  const n = Math.ceil(rise / step);
  for (let i = 0; i < n; i++) {
    const top = y0 + Math.min(rise, (i + 1) * step);
    const s0 = i * run;
    const s1 = (i + 1) * run;
    if (dir === "+x") add(x + s0, z - width / 2, x + s1, z + width / 2, y0, top, "stair");
    else if (dir === "-x") add(x - s1, z - width / 2, x - s0, z + width / 2, y0, top, "stair");
    else if (dir === "+z") add(x - width / 2, z + s0, x + width / 2, z + s1, y0, top, "stair");
    else add(x - width / 2, z - s1, x + width / 2, z - s0, y0, top, "stair");
  }
  return n * run;
}

/** A floor slab with rectangular holes cut out of it (stairwells, the atrium). */
function slab(x0: number, z0: number, x1: number, z1: number, y: number, holes: { x0: number; x1: number; z0: number; z1: number }[], kind: BoxKind = "floor") {
  const t = 0.3;
  // Split along z at every hole's edges, then along x within each band.
  const zs = [...new Set([z0, z1, ...holes.flatMap((h) => [h.z0, h.z1])])].filter((v) => v >= z0 && v <= z1).sort((a, b) => a - b);
  for (let i = 0; i + 1 < zs.length; i++) {
    const a = zs[i];
    const b = zs[i + 1];
    const mid = (a + b) / 2;
    const gaps = holes.filter((h) => h.z0 < mid && h.z1 > mid).map((h) => [h.x0, h.x1] as [number, number]);
    for (const [p, q] of pieces(x0, x1, gaps)) add(p, a, q, b, y - t, y, kind);
  }
}

// --- The cliff at the back and the world's edge -------------------------------------------------

add(-120, -100, 120, -88, 0, 32, "rock");
// Spurs of the cliff that close the open ground's north corners.
add(-120, -88, -96, -60, 0, 24, "rock");
add(96, -88, 120, -66, 0, 22, "rock");

// --- The open ground round the fort (the apron) ----------------------------------------------

// South: berms and rocks a long way out, closer cover near the gate.
add(-46, 74, -18, 78, 0, 1.8, "ground");
add(14, 66, 44, 70, 0, 1.6, "ground");
add(-70, 58, -58, 72, 0, 4.5, "rock"); // the first step up the south-west table
add(60, 52, 72, 60, 0, 3.6, "rock");
cover(-30, 54, -24, 58, 0, 1.2, "pallets");
cover(22, 50, 28, 53, 0, 1.2, "sandbags");
cover(-12, 58, -6, 60, 0, 2.6, "truck"); // a wrecked truck
add(-90, 40, -82, 52, 0, 5, "rock");
add(84, 30, 92, 42, 0, 6, "rock");
// West: a dry stream bed's banks and boulders.
add(-112, 20, -100, 24, 0, 1.6, "ground");
add(-104, -24, -96, -16, 0, 4, "rock");
add(-94, 8, -88, 14, 0, 2.2, "rock");
cover(-90, -40, -84, -34, 0, 1.2, "rubble");
// East: a fallen pylon and a shed.
cover(92, -4, 110, -1, 0, 1.4, "pipes");
add(86, -36, 96, -28, 0, 3.2, "wall");
add(98, 10, 104, 20, 0, 4.4, "rock");
cover(78, -50, 84, -46, 0, 1.2, "drums");

// --- The outer wall ------------------------------------------------------------------------------

const OUTER_H = 6;
// South, with the gate in its middle and towers either side of it.
wall("x", 40, -76.6, 76.6, 0, OUTER_H, 1.2, [{ from: -5, to: 5 }]);
add(-10, 37.5, -5, 42.5, 0, 9, "wall");
add(5, 37.5, 10, 42.5, 0, 9, "wall");
// West, broken open over a few metres, the rubble a ramp of low blocks.
wall("z", -76, -88, 40, 0, OUTER_H, 1.2, [{ from: -4, to: 6 }]);
cover(-80, -2, -78, 4, 0, 0.4, "rubble");
cover(-78, -3, -76.6, 5, 0, 0.8, "rubble");
cover(-75.4, -1, -73, 3, 0, 0.4, "rubble");
// East, with the culvert: a guard house on the wall that the way in tunnels through.
wall("z", 76, -88, 40, 0, OUTER_H, 1.2, [{ from: -40, to: -28 }]);
add(72, -40, 82, -36, 0, OUTER_H, "wall");
add(72, -32, 82, -28, 0, OUTER_H, "wall");
add(72, -36, 82, -32, 2.4, OUTER_H, "wall");

// --- The front court (south) ---------------------------------------------------------------------

// The inner wall: the gate faces solid wall, the ways on are well to the sides.
wall("x", 12, -76, 76, 0, 5, 1, [{ from: -50, to: -43 }, { from: 43, to: 50 }]);
// A watchtower west of the gate's line: a deck on legs, stairs up from the south.
add(-24, 22, -16, 30, 6.4, 6.8, "floor");
for (const [x, z] of [[-24, 22], [-16.4, 22], [-24, 29.6], [-16.4, 29.6]]) add(x, z, x + 0.4, z + 0.4, 0, 6.4, "wall");
add(-24, 22, -16, 22.2, 6.8, 7.8, "rail");
add(-24, 22, -23.8, 30, 6.8, 7.8, "rail");
add(-16.2, 24, -16, 30, 6.8, 7.8, "rail");
stairs(-16 + 23 * 0.6, 23, "-x", 2, 0, 6.8); // climbs west onto the deck's east edge
// Low cover across the court.
cover(-6, 26, 6, 27, 0, 1.1, "barrier");
cover(-40, 30, -34, 32, 0, 1.2, "sandbags");
cover(30, 24, 36, 30, 0, 2.6, "container"); // a cargo container
cover(48, 30, 54, 32, 0, 1.2, "sandbags");
cover(-62, 20, -56, 26, 0, 2.6, "container");
cover(12, 16, 22, 18, 0, 1.1, "barrier");
cover(-30, 16, -22, 18, 0, 1.1, "barrier");
cover(60, 16, 66, 22, 0, 2.6, "crates");

// --- The west court ------------------------------------------------------------------------------

// The wall between it and the keep's yard, a door in its middle.
wall("z", -30, -32, 12, 0, 5, 1, [{ from: -14, to: -8 }]);
// A storehouse: one tall storey, doors on its south and east faces, a window to the west.
{
  const x0 = -66, x1 = -46, z0 = -46, z1 = -22, h = 5, t = 0.6;
  wall("x", z1, x0, x1, 0, h, t, [{ from: -60, to: -56, top: 3 }]);
  wall("x", z0, x0, x1, 0, h, t);
  wall("z", x0, z0, z1, 0, h, t, [{ from: -36, to: -32, sill: 1.1, top: 2.6 }]);
  wall("z", x1, z0, z1, 0, h, t, [{ from: -40, to: -36, top: 3 }]);
  add(x0, z0, x1, z1, h, h + 0.3, "roof");
  cover(-62, -44, -58, -40, 0, 1.6, "crates");
  cover(-52, -30, -49, -26, 0, 1.6, "crates");
}
cover(-70, -8, -64, -2, 0, 2.6, "container");
cover(-44, 0, -38, 2, 0, 1.2, "sandbags");
cover(-40, -60, -36, -54, 0, 1.6, "pallets");
cover(-70, -70, -62, -66, 3.6, 4.8, "crates"); // on the west terrace
cover(-54, -80, -48, -76, 0, 1.2, "drums");

// --- The east court ------------------------------------------------------------------------------

wall("z", 30, -32, 12, 0, 5, 1, [{ from: -24, to: -18 }]);
// A barracks: one storey, doors west and south.
{
  const x0 = 46, x1 = 68, z0 = -14, z1 = 2, h = 4.5, t = 0.6;
  wall("x", z1, x0, x1, 0, h, t, [{ from: 54, to: 58, top: 2.8 }]);
  wall("x", z0, x0, x1, 0, h, t, [{ from: 60, to: 64, sill: 1.1, top: 2.4 }]);
  wall("z", x0, z0, z1, 0, h, t, [{ from: -8, to: -4, top: 2.8 }]);
  wall("z", x1, z0, z1, 0, h, t);
  add(x0, z0, x1, z1, h, h + 0.3, "roof");
  cover(50, -12, 54, -10, 0, 1.0, "crates");
  cover(60, -2, 64, 0, 0, 1.0, "crates");
}
// A water tank, tall enough to be seen over the walls.
add(52, -72, 62, -62, 0, 14, "wall");
cover(40, -40, 46, -34, 0, 2.6, "container");
cover(62, -46, 68, -44, 0, 1.2, "sandbags");
cover(40, -82, 46, -78, 0, 1.6, "pallets");
cover(66, -24, 72, -18, 0, 1.2, "drums");

// --- High ground ----------------------------------------------------------------------------------
// Sizes after Apex's Skull Town (docs/keep/design.md): tables of rock 8 to 15 m high round the
// place, climbed in steps; inside, ground a storey up that looks over a way in.

// South-west of the gate: a table 9 m high, up from its west by a step of 4.5 m. It looks over the
// outer wall into the front court, and the watchtower looks back at it.
add(-58, 56, -38, 72, 0, 9, "rock");
stairs(-79, 65, "+x", 3, 0, 4.5);
stairs(-67, 65, "+x", 3, 4.5, 4.5);
cover(-46, 56, -38, 57, 9, 10.1, "lip"); // a lip on its north edge

// North-east, outside the east wall: a table 10 m high on a step of 5 m, up from the south.
add(86, -62, 110, -50, 0, 5, "rock");
add(88, -86, 110, -62, 0, 10, "rock");
stairs(104, -39.8, "-z", 3, 0, 5);
stairs(94, -51.8, "-z", 3, 5, 5);
cover(88, -64, 96, -62, 10, 11.1, "lip"); // a lip toward the culvert

// The south rampart: a walk along the inside of the outer wall, its top a parapet.
for (const side of [-1, 1]) {
  add(side * 10.5, 37.4, side * 70, 39.4, 4.7, 5, "floor");
  stairs(side * 64, 27.2, "+z", 2, 0, 5);
}

// The barracks' roof, up an outside stair on its west: it looks down the culvert's way in.
stairs(36.4, -10, "+x", 2, 0, 4.8);

// The west court's north end is a terrace 3.6 m up over the keep's west door and the breach's
// way in, climbed from the south and from the east; a low wall along its south edge.
add(-75.4, -87.4, -56, -52, 0, 3.6, "ground");
stairs(-68, -44.8, "-z", 3, 0, 3.6);
stairs(-48.8, -70, "-x", 3, 0, 3.6);
cover(-64, -52, -56, -51.4, 3.6, 4.7, "sandbags");
cover(-75.4, -52, -70, -51.4, 3.6, 4.7, "sandbags");

// --- The keep's yard -------------------------------------------------------------------------

cover(-4, -12, 4, -4, 0, 1.2, "planter"); // a planter in the middle
cover(-20, -2, -14, 0, 0, 1.1, "barrier");
cover(14, -22, 20, -20, 0, 1.1, "sandbags");
cover(-22, -24, -16, -22, 0, 1.1, "sandbags");
cover(16, 2, 22, 4, 0, 1.1, "barrier");

// --- The keep --------------------------------------------------------------------------------

{
  const { x0, x1, z0, z1, storey: s, wall: t } = KEEP;
  const top = 2 * s;
  const half = t / 2;
  // Outer walls. South: the front door, windows on the upper floor. West and east: a ground
  // door at the back, an upper door onto the outside stair's landing.
  wall("x", z1 - half, x0, x1, 0, top, t, [
    { from: -2, to: 2, top: 3 },
    { from: -22, to: -18, sill: s + 1.2, top: s + 2.4 },
    { from: 18, to: 22, sill: s + 1.2, top: s + 2.4 },
  ]);
  wall("x", z0 + half, x0, x1, 0, top, t);
  wall("z", x0 + half, z0, z1, 0, top, t, [
    { from: -76, to: -72, top: 3 },
    { from: -66, to: -63, sill: s, top: s + 3 },
  ]);
  wall("z", x1 - half, z0, z1, 0, top, t, [
    { from: -80, to: -76, top: 3 },
    { from: -66, to: -63, sill: s, top: s + 3 },
  ]);
  add(x0, z0, x1, z1, top, top + 0.4, "roof");

  // Ground floor: the lobby behind the front door, a baffle so the door sees no further, the
  // wings either side, the hall in the middle. The hall's doors: west at the back, east near the
  // front, and one from the lobby round a second baffle.
  wall("x", -38, -6, 6, 0, s, 0.6); // the lobby's baffle
  wall("x", HALL.z1, HALL.x0, HALL.x1, 0, s, 0.6, [{ from: 8, to: 11, top: 3 }]); // lobby | hall
  wall("x", -48, 3, 14, 0, s, 0.6); // the hall's baffle behind that door
  wall("z", HALL.x0, HALL.z1, z1 - t, 0, s, 0.6, [{ from: -42, to: -38, top: 3 }]); // lobby | west wing
  wall("z", HALL.x1, HALL.z1, z1 - t, 0, s, 0.6, [{ from: -42, to: -38, top: 3 }]); // lobby | east wing
  wall("z", HALL.x0, HALL.z0, HALL.z1, 0, s, 0.6, [{ from: -80, to: -76, top: 3 }]); // west wing | hall
  wall("z", HALL.x1, HALL.z0, HALL.z1, 0, s, 0.6, [{ from: -56, to: -52, top: 3 }]); // east wing | hall
  // Cover in the wings and the hall.
  cover(-24, -50, -20, -48, 0, 1.2, "crates");
  cover(-22, -80, -18, -78, 0, 1.2, "crates");
  cover(18, -76, 22, -72, 0, 1.6, "crates");
  cover(20, -48, 24, -46, 0, 1.2, "sandbags");
  cover(-10, -60, -6, -58, 0, 1.2, "sandbags");
  cover(6, -80, 10, -78, 0, 1.2, "crates");
  cover(-10, -82, -6, -80, 0, 1.6, "crates");

  // Stairs inside each wing up to the upper floor, along the outer wall, climbing north.
  const climb = s;
  const runW = stairs(-27, -50, "-z", 3, 0, climb);
  const runE = stairs(27, -50, "-z", 3, 0, climb);
  // The upper floor, open over the stairwells and over the core (the atrium).
  const atrium = { x0: -6, x1: 6, z0: -76, z1: -64 };
  slab(x0 + t, z0 + t, x1 - t, z1 - t, s, [
    { x0: -28.6, x1: -25.4, z0: -50 - runW, z1: -50 },
    { x0: 25.4, x1: 28.6, z0: -50 - runE, z1: -50 },
    atrium,
  ]);
  // A railing round the atrium, open on its south side to drop in.
  add(atrium.x0 - 0.2, atrium.z0 - 0.2, atrium.x1 + 0.2, atrium.z0, s, s + 1, "rail");
  add(atrium.x0 - 0.2, atrium.z0, atrium.x0, atrium.z1, s, s + 1, "rail");
  add(atrium.x1, atrium.z0, atrium.x1 + 0.2, atrium.z1, s, s + 1, "rail");
  add(atrium.x0, atrium.z1, -2, atrium.z1 + 0.2, s, s + 1, "rail");
  add(2, atrium.z1, atrium.x1, atrium.z1 + 0.2, s, s + 1, "rail");
  // Rails round the stairwells.
  add(-25.4, -50 - runW, -25.2, -50, s, s + 1, "rail");
  add(25.2, -50 - runE, 25.4, -50, s, s + 1, "rail");
  // Upper floor: partitions and cover.
  wall("x", -46, -24, -10, s, top, 0.6, [{ from: -18, to: -15, top: s + 3 }]);
  wall("x", -46, 10, 24, s, top, 0.6, [{ from: 15, to: 18, top: s + 3 }]);
  cover(-12, -60, -8, -58, s, s + 1.2, "sandbags");
  cover(8, -82, 12, -78, s, s + 1.6, "crates");
  cover(-20, -70, -16, -66, s, s + 1.2, "crates");
  cover(16, -62, 20, -60, s, s + 1.2, "sandbags");
  cover(-4, -40, 4, -38, s, s + 1.2, "sandbags");
}

// Outside stairs up the keep's west and east faces to a walkway along each face, which reaches
// the upper floor's side doors past the inner stairwells.
{
  const s = KEEP.storey;
  for (const side of [-1, 1]) {
    const x = side * 32.5;
    const run = stairs(x, -40, "-z", 3, 0, s);
    const out = side * 34;
    add(side * 30, -66, out, -40 - run, s - 0.3, s, "floor");
    add(out, -66.2, out + side * 0.2, -40, s, s + 1, "rail");
    add(side * 30, -66.2, out, -66, s, s + 1, "rail");
  }
}

// The core.
add(CORE.x - CORE.r, CORE.z - CORE.r, CORE.x + CORE.r, CORE.z + CORE.r, 0, CORE.h, "core");

// --- The rock's own shape -----------------------------------------------------------------------
// Each rock written above as one block is broken up the way Apex's rock is (docs/keep/look.md,
// 岩の形): columns stand out of its open faces as buttresses, a few of them only part way up as
// a ledge or hanging out over a hollow at the foot, the high cliff's top steps up in tiers, and
// fallen blocks lie at the foot. All of it is solid, so what is seen is what stops a body or a
// shot. Inside the walls only the back cliff's face is broken, in a band 3.5 m deep along it;
// nothing reaches onto a way in or near anything built: the faces by a stair, a wall or cover
// are left as they were. A buttress stands as high as its rock,
// so a rock climbed only by its stairs stays so, and a fallen block is low enough that nobody
// climbs onto a rock from it.
{
  const hash = (a: number, b: number, c = 0) => {
    const v = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
    return v - Math.floor(v);
  };
  const FORT = { x0: -77, x1: 77, z0: -88, z1: 41 };
  const authored = boxes.filter((b) => b.kind === "rock" && b.y0 === 0);
  const built = boxes.filter((b) => b.kind !== "rock" && b.kind !== "core");
  const gapTo = (a: Box, b: Box) => Math.max(b.x0 - a.x1, a.x0 - b.x1, b.z0 - a.z1, a.z0 - b.z1);
  const fits = (n: Box, gap: number) =>
    n.x0 >= WORLD.x0 && n.x1 <= WORLD.x1 && n.z0 >= WORLD.z0 && n.z1 <= WORLD.z1 &&
    // Inside the walls only the cliff's own face is broken, in a band along it.
    (!(n.x1 > FORT.x0 && n.x0 < FORT.x1 && n.z1 > FORT.z0 && n.z0 < FORT.z1) || n.z1 <= FORT.z0 + 3.5) &&
    built.every((b) => gapTo(n, b) >= gap) &&
    ENTRIES.every((e) => Math.max(n.x0 - e.x, e.x - n.x1, n.z0 - e.z, e.z - n.z1) >= 10) &&
    boxes.every((b) => b.kind !== "rock" || gapTo(n, b) >= 0) &&
    // Nor on the dunes, which keep clear of every box on the ground.
    duneOver(n.x0 - CLEAR, n.z0 - CLEAR, n.x1 + CLEAR, n.z1 + CLEAR) === 0;
  const out: Box[] = [];
  authored.forEach((r, i) => {
    const big = r.h >= 18;
    const faces = [
      { axis: "x", at: r.x0, dir: -1, from: r.z0, to: r.z1 },
      { axis: "x", at: r.x1, dir: 1, from: r.z0, to: r.z1 },
      { axis: "z", at: r.z0, dir: -1, from: r.x0, to: r.x1 },
      { axis: "z", at: r.z1, dir: 1, from: r.x0, to: r.x1 },
    ] as const;
    const box = (f: (typeof faces)[number], a: number, b: number, near: number, far: number, y0: number, h: number): Box => {
      const p = f.at + f.dir * near, q = f.at + f.dir * far;
      return f.axis === "x"
        ? { x0: Math.min(p, q), x1: Math.max(p, q), z0: a, z1: b, y0, h, kind: "rock" }
        : { x0: a, x1: b, z0: Math.min(p, q), z1: Math.max(p, q), y0, h, kind: "rock" };
    };
    const place = (n: Box, gap: number) => {
      if (n.x1 - n.x0 < 0.5 || n.z1 - n.z0 < 0.5 || !fits(n, gap) || !out.every((o) => gapTo(n, o) >= 0 || (n.y0 >= o.h || o.y0 >= n.h))) return false;
      out.push(n);
      boxes.push(n);
      return true;
    };
    faces.forEach((f, k) => {
      // Buttresses: the face cut into lengths, every other one or so standing out.
      for (let a = f.from, j = 0; a < f.to - 1; j++) {
        const len = Math.min(f.to - a, (big ? 4 : 2.2) + (big ? 6 : 3) * hash(i, k, j));
        const roll = hash(i + 0.5, k, j + 9);
        if (roll < 0.62) {
          const reach = (big ? 2 : 0.9) + (big ? 4.5 : 1.8) * hash(i, j, k + 3);
          // On the high rock, some stand only part way up (a ledge nobody reaches from the ground)
          // and a few hang out from high up over a hollow at the foot.
          const hang = big && roll < 0.1;
          const part = big && !hang && roll > 0.48;
          const y0 = hang ? Math.round(r.h * (0.45 + 0.15 * hash(i, j, 21))) : 0;
          const h = part ? Math.round(r.h * (0.5 + 0.2 * hash(i, j, 22))) : r.h;
          place(box(f, a, a + len, 0, reach, y0, h), 2);
        }
        a += len;
      }
      // Fallen blocks at the foot, out past the buttresses, low enough to cover but not to climb from.
      const n = big ? 4 : 2;
      for (let j = 0; j < n; j++) {
        if (hash(i, k, j + 30) < 0.35) continue;
        const along = f.from + (f.to - f.from) * hash(i, k, j + 31);
        const w = 1.4 + 2.2 * hash(i, k, j + 32), d = 1.2 + 1.6 * hash(i, k, j + 33);
        const off = (big ? 4.2 : 2) + 3 * hash(i, k, j + 34);
        const h = Math.min(1.1 + 0.9 * hash(i, k, j + 35), r.h - MANTLE_TOP);
        if (h < 0.6) continue;
        place(box(f, along - w / 2, along + w / 2, off, off + d, 0, Math.round(h * 10) / 10), 2.5);
      }
    });
    // The high cliff's skyline: tiers over its top, set back from the faces that look onto the
    // open ground. Nobody climbs there; they close the sky where the cliff ran level.
    if (big) {
      const along = r.x1 - r.x0 >= r.z1 - r.z0;
      const [from, to] = along ? [r.x0, r.x1] : [r.z0, r.z1];
      const [w0, w1] = along ? [r.z0, r.z1] : [r.x0, r.x1];
      for (let a = from, j = 0; a < to - 2; j++) {
        const len = Math.min(to - a, 8 + 14 * hash(i, j, 50));
        const rise = Math.round(4 + 10 * hash(i, j, 51));
        if (hash(i, j, 52) > 0.25 && w1 - w0 > 8) {
          const back = 2 + 3 * hash(i, j, 53);
          const t = along
            ? { x0: a, x1: a + len, z0: w0 + 0.5, z1: w1 - back }
            : { x0: w0 + back, x1: w1 - back, z0: a, z1: a + len };
          boxes.push({ ...t, y0: r.h, h: r.h + rise, kind: "rock" });
        }
        a += len;
      }
    }
  });
}

export const BOXES: readonly Box[] = boxes;
