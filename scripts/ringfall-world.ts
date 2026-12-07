/**
 * Measures the RINGFALL world as a whole, against the targets of docs/ringfall/world-rebuild.md:
 * how far apart the places are, what walking between them is like, and how much the ground
 * between them shapes the walk. `ringfall-field.ts` and `ringfall-variety.ts` measure one place;
 * this measures the ways between them. No browser, about a minute.
 *
 *   npx tsx scripts/ringfall-world.ts            the table, a line per link, a map in shots/ringfall/world/
 *   npx tsx scripts/ringfall-world.ts --brief    the summary lines alone
 *
 * Each link of `FRONT_LINKS` is walked from one end's middle to the other's by the bot's ground
 * path finding (`findPath()` in nav.ts), and the path is measured every `STEP` metres:
 * - length: the straight distance between the two ends, and the walk against it.
 * - open: the stretch of the walk that is exposed as `ringfall-field.ts` reckons it (no cover
 *   within 8 m, half the looks past a grunt's engaged sight), counted only `INSIDE` metres or more
 *   from every POI's middle: the ground between, where nothing but the terrain and the scatter shape
 *   the walk. The longest run of it is the longest the player crosses in the open.
 * - loot gap: the longest run of the walk with no bin within `BIN_NEAR` metres.
 * - second way: whether a walk round the middle of the first (`findPath()` asked to go round a
 *   disk of `DETOUR` metres there) is no more than `DETOUR_LONG` times as long and keeps
 *   `APART` metres from the first along its middle third: a second way, as a flank or a rotation.
 * - width: how wide the walkable ground is across the walk (out to `WIDE_FAR` metres each side,
 *   stopped by a cliff, high ground, the sea or something built), every `WIDE_EVERY` metres on the
 *   ground between; the median. A way the terrain makes is narrow (a pass, a valley, a street);
 *   open fields read as the full 300 m.
 * And for the world: the land's area, the relief (the rise and fall within a 120 m window on the
 * ground between, `REL_FAR` metres or more from every POI), and the share of that ground exposed.
 * No pass or fail; the targets are in docs/ringfall/world-rebuild.md.
 */
import { mkdirSync } from "node:fs";
import { WORLD } from "../src/ringfall/sim/config";
import { CAMP, EXTRA_BINS, FRONT_LINKS, POIS } from "../src/ringfall/sim/map";
import { findPath } from "../src/ringfall/sim/nav";
import { offshore, terrainHeight } from "../src/ringfall/sim/terrain";
import { isExposed, measurePoint, walkable, type FieldPoint } from "./ringfall-field";
import { writePng } from "./png";

/** Metres between the points measured along a walk. */
const STEP = 4;
/** The ground between: this far from every POI's middle. */
const INSIDE = 100;
/** A bin this near a point of the walk is loot by the way. */
const BIN_NEAR = 30;
/** The disk a second way goes round, at the first walk's middle. */
const DETOUR = 60;
/** A second way is at most this many times the first's length. */
const DETOUR_LONG = 1.35;
/** And keeps this far from the first along its middle third. */
const APART = 40;
/** Relief is read this far from every POI's middle. */
const REL_FAR = 200;
/** The width of the way is read every this many metres of the walk, out to `WIDE_FAR` each side. */
const WIDE_EVERY = 40;
const WIDE_FAR = 150;
/** A way this narrow or less is one the terrain or the buildings make. */
const NARROW = 120;

type P = { x: number; z: number };

const ends: Record<string, P> = { camp: { x: (CAMP.gate.x0 + CAMP.gate.x1) / 2, z: CAMP.gate.z - 6 } };
/**
 * Where a walk to a POI ends when none reaches its middle, because that stands in something (the
 * launch pad's middle is the deflector's wedge in its flame trench): the nearest point round it
 * one stands on.
 */
function standAt(x: number, z: number): P {
  if (walkable(x, z) !== null) return { x, z };
  for (let r = 2; r <= 40; r += 2)
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      const q = { x: x + Math.cos(a) * r, z: z + Math.sin(a) * r };
      if (walkable(q.x, q.z) !== null) return q;
    }
  return { x, z };
}
for (const p of POIS) ends[p.id] = { x: p.x, z: p.z };
const bins: P[] = [...POIS.flatMap((p) => p.bins), ...EXTRA_BINS];
const nearPoi = (x: number, z: number) => Math.min(...POIS.map((q) => Math.hypot(q.x - x, q.z - z)));

/** The walk resampled every STEP metres. */
function resample(path: P[]): P[] {
  const out: P[] = [path[0]];
  let carry = 0;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    let t = STEP - carry;
    while (t <= d) {
      out.push({ x: a.x + ((b.x - a.x) * t) / d, z: a.z + ((b.z - a.z) * t) / d });
      t += STEP;
    }
    carry = d - (t - STEP);
  }
  return out;
}

const median = (v: number[]) => {
  const s = [...v].sort((x, y) => x - y);
  return s.length ? s[s.length >> 1] : 0;
};

const walkLength = (path: P[]) => path.reduce((s, p, i) => (i ? s + Math.hypot(p.x - path[i - 1].x, p.z - path[i - 1].z) : 0), 0);

/** The longest run of consecutive samples for which `on` holds, in metres. */
function longestRun(n: number, on: (i: number) => boolean): number {
  let best = 0;
  let run = 0;
  for (let i = 0; i < n; i++) {
    run = on(i) ? run + 1 : 0;
    if (run > best) best = run;
  }
  return best * STEP;
}

export interface LinkLine {
  a: string;
  b: string;
  straight: number;
  walked: number;
  /** Share of the walk's samples on the ground between that are exposed. */
  open: number;
  /** Longest exposed run on the ground between, metres. */
  openRun: number;
  lootGap: number;
  second: boolean;
  /** Median width of the way across the walk on the ground between, metres. */
  width: number;
  samples: { p: P; m: FieldPoint | null; between: boolean }[];
  path: P[];
  alt: P[] | null;
}

function secondWay(path: P[], a: P, b: P): P[] | null {
  const s = resample(path);
  const mid = s[s.length >> 1];
  const way = findPath(a.x, a.z, b.x, b.z, { x: mid.x, z: mid.z, r: DETOUR });
  // findPath() leaves out the start (and may stop short of the end), so both are added as for the first walk.
  const alt = way && [a, ...way, b];
  if (!alt || walkLength(alt) > DETOUR_LONG * walkLength(path)) return null;
  const altS = resample(alt);
  const third = altS.slice(Math.floor(altS.length / 3), Math.ceil((2 * altS.length) / 3));
  const apart = third.filter((q) => Math.min(...s.map((p) => Math.hypot(p.x - q.x, p.z - q.z))) >= APART).length;
  return apart >= third.length / 2 ? alt : null;
}

/** Walkable metres across the walk at sample i, both sides, each out to WIDE_FAR. */
function widthAt(s: P[], i: number): number {
  const a = s[Math.max(0, i - 1)];
  const b = s[Math.min(s.length - 1, i + 1)];
  const d = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  const nx = -(b.z - a.z) / d;
  const nz = (b.x - a.x) / d;
  let w = 0;
  for (const side of [1, -1])
    for (let t = STEP; t <= WIDE_FAR; t += STEP) {
      if (walkable(s[i].x + side * nx * t, s[i].z + side * nz * t) === null) break;
      w += STEP;
    }
  return w;
}

export function measureLink(aId: string, bId: string): LinkLine | null {
  let a = ends[aId];
  let b = ends[bId];
  let path = findPath(a.x, a.z, b.x, b.z);
  if (!path) {
    a = standAt(a.x, a.z);
    b = standAt(b.x, b.z);
    path = findPath(a.x, a.z, b.x, b.z);
  }
  if (!path) return null;
  const full = [a, ...path, b];
  const samples = resample(full).map((p) => {
    const between = nearPoi(p.x, p.z) >= INSIDE;
    return { p, m: between ? measurePoint(Math.round(p.x), Math.round(p.z)) : null, between };
  });
  const btw = samples.filter((s) => s.between && s.m);
  const alt = secondWay(full, a, b);
  const pts = samples.map((s) => s.p);
  const widths: number[] = [];
  for (let i = 0; i < samples.length; i += WIDE_EVERY / STEP) if (samples[i].between) widths.push(widthAt(pts, i));
  return {
    a: aId,
    b: bId,
    straight: Math.hypot(b.x - a.x, b.z - a.z),
    walked: walkLength(full),
    open: btw.length ? btw.filter((s) => isExposed(s.m!)).length / btw.length : 0,
    openRun: longestRun(samples.length, (i) => samples[i].between && !!samples[i].m && isExposed(samples[i].m!)),
    lootGap: longestRun(samples.length, (i) => !bins.some((q) => Math.hypot(q.x - samples[i].p.x, q.z - samples[i].p.z) <= BIN_NEAR)),
    second: !!alt,
    width: median(widths),
    samples,
    path: full,
    alt,
  };
}

/** Land in square kilometres, on a 10 m grid. */
function landArea(): number {
  let n = 0;
  for (let x = WORLD.x0; x < WORLD.x1; x += 10) for (let z = WORLD.z0; z < WORLD.z1; z += 10) if (offshore(x, z) <= 0) n++;
  return (n * 100) / 1e6;
}

/** The rise and fall within 120 m windows on the ground between, metres: median and the 90th. */
function relief(): { median: number; p90: number } {
  const r: number[] = [];
  for (let x = WORLD.x0 + 60; x < WORLD.x1 - 60; x += 40)
    for (let z = WORLD.z0 + 60; z < WORLD.z1 - 60; z += 40) {
      if (offshore(x, z) > 0 || nearPoi(x, z) < REL_FAR) continue;
      let lo = Infinity;
      let hi = -Infinity;
      for (let dx = -60; dx <= 60; dx += 20)
        for (let dz = -60; dz <= 60; dz += 20) {
          if (offshore(x + dx, z + dz) > 0) continue;
          const h = terrainHeight(x + dx, z + dz);
          lo = Math.min(lo, h);
          hi = Math.max(hi, h);
        }
      r.push(hi - lo);
    }
  r.sort((p, q) => p - q);
  return { median: median(r), p90: r[Math.floor(r.length * 0.9)] ?? 0 };
}

export interface WorldNumbers {
  land: number;
  pois: number;
  links: number;
  straightMedian: number;
  straightMax: number;
  over400: number;
  walkRatio: number;
  open: number;
  openRunMedian: number;
  openRunMax: number;
  lootGapMedian: number;
  lootGapMax: number;
  second: number;
  width: number;
  narrow: number;
  relief: number;
  reliefP90: number;
}

export function measureWorld(): { lines: LinkLine[]; numbers: WorldNumbers; unwalked: string[] } {
  const lines: LinkLine[] = [];
  const unwalked: string[] = [];
  for (const [a, b] of FRONT_LINKS) {
    const l = measureLink(a, b);
    if (l) lines.push(l);
    else unwalked.push(`${a}-${b}`);
  }
  const poiLinks = lines.filter((l) => l.a !== "camp");
  const btw = lines.flatMap((l) => l.samples.filter((s) => s.between && s.m));
  const rel = relief();
  return {
    lines,
    unwalked,
    numbers: {
      land: +landArea().toFixed(2),
      pois: POIS.length,
      links: lines.length,
      straightMedian: Math.round(median(poiLinks.map((l) => l.straight))),
      straightMax: Math.round(Math.max(...poiLinks.map((l) => l.straight))),
      over400: poiLinks.filter((l) => l.straight > 400).length,
      walkRatio: +median(poiLinks.map((l) => l.walked / l.straight)).toFixed(2),
      open: +(btw.filter((s) => isExposed(s.m!)).length / Math.max(1, btw.length)).toFixed(3),
      openRunMedian: median(lines.map((l) => l.openRun)),
      openRunMax: Math.max(...lines.map((l) => l.openRun)),
      lootGapMedian: median(lines.map((l) => l.lootGap)),
      lootGapMax: Math.max(...lines.map((l) => l.lootGap)),
      second: lines.filter((l) => l.second).length,
      width: median(lines.filter((l) => l.width > 0).map((l) => l.width)),
      narrow: lines.filter((l) => l.width > 0 && l.width <= NARROW).length,
      relief: +rel.median.toFixed(1),
      reliefP90: +rel.p90.toFixed(1),
    },
  };
}

export const worldSummary = (n: WorldNumbers) => [
  `land ${n.land} km², ${n.pois} POIs, ${n.links} links`,
  `links (straight): median ${n.straightMedian} m, longest ${n.straightMax} m, ${n.over400} over 400 m; walked / straight median ${n.walkRatio}`,
  `open on the walks between POIs: ${Math.round(n.open * 100)}%, longest open run median ${n.openRunMedian} m, worst ${n.openRunMax} m`,
  `loot gap along the walks: median ${n.lootGapMedian} m, worst ${n.lootGapMax} m`,
  `second way within ${DETOUR_LONG}x: ${n.second} of ${n.links} links`,
  `width of the ways on the ground between: median ${n.width} m, ${n.narrow} links ${NARROW} m wide or less`,
  `relief on the ground between (120 m window): median ${n.relief} m, 90th ${n.reliefP90} m`,
];

/** The walks on the world: exposed red, covered green, the rest yellow; second ways blue; POIs white. */
function drawWorld(path: string, lines: LinkLine[]) {
  const M = 4;
  const W = Math.ceil((WORLD.x1 - WORLD.x0) / M);
  const H = Math.ceil((WORLD.z1 - WORLD.z0) / M);
  const img = new Uint8Array(W * H * 3);
  for (let py = 0; py < H; py++)
    for (let px = 0; px < W; px++) {
      const x = WORLD.x0 + px * M;
      const z = WORLD.z0 + py * M;
      const sea = offshore(x, z) > 0;
      const h = sea ? 0 : Math.max(0, Math.min(1, (terrainHeight(x, z) + 30) / 70));
      img.set(sea ? [22, 32, 48] : [50 + h * 90, 50 + h * 85, 46 + h * 70].map(Math.round), (py * W + px) * 3);
    }
  const dot = (x: number, z: number, c: number[], r = 1) => {
    const px = Math.floor((x - WORLD.x0) / M);
    const py = Math.floor((z - WORLD.z0) / M);
    for (let dx = -r; dx <= r; dx++)
      for (let dy = -r; dy <= r; dy++)
        if (px + dx >= 0 && py + dy >= 0 && px + dx < W && py + dy < H) img.set(c, ((py + dy) * W + px + dx) * 3);
  };
  for (const l of lines) if (l.alt) for (const p of resample(l.alt)) dot(p.x, p.z, [90, 140, 240], 0);
  for (const l of lines)
    for (const s of l.samples) dot(s.p.x, s.p.z, !s.between || !s.m ? [200, 200, 200] : isExposed(s.m) ? [235, 60, 50] : s.m.cover <= 8 ? [70, 190, 90] : [220, 190, 70]);
  for (const q of POIS) dot(q.x, q.z, [255, 255, 255], 4);
  writePng(path, W, H, img);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const brief = process.argv.includes("--brief");
  const { lines, numbers, unwalked } = measureWorld();
  if (!brief) {
    console.log("link                       straight  walked  open  open run  loot gap  width  second");
    for (const l of lines)
      console.log(
        `${`${l.a}-${l.b}`.padEnd(26)} ${String(Math.round(l.straight)).padStart(6)} m ${String(Math.round(l.walked)).padStart(5)} m ${String(Math.round(l.open * 100)).padStart(4)}% ${String(l.openRun).padStart(6)} m ${String(l.lootGap).padStart(7)} m ${(l.width ? `${l.width} m` : "-").padStart(6)}  ${l.second ? "yes" : "-"}`,
      );
    console.log("");
  }
  for (const s of worldSummary(numbers)) console.log(s);
  if (unwalked.length) console.log(`no ground path (left out): ${unwalked.join(", ")}`);
  if (!brief) {
    const OUT = "shots/ringfall/world";
    mkdirSync(OUT, { recursive: true });
    drawWorld(`${OUT}/walks.png`, lines);
    console.log(`map: ${OUT}/walks.png (walks: red open, green covered, yellow neither, grey inside a POI; blue second ways; white POIs)`);
  }
}
