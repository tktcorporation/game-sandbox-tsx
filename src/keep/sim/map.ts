/*
 * The one area: a walled fort whose core stands deep inside its keep (docs/keep/design.md).
 * Metres; x east, z south, y up; the ground is flat at 0 and everything on it is an axis-aligned
 * box spanning y0..h (floors and roofs float). North (-z) is the cliff at the fort's back.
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

export const BOXES: readonly Box[] = boxes;
