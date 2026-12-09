import * as THREE from "three";
import { buildStatic, mergeStatic, PAL, PROP_PAL } from "../../ringfall/view/models";
import { trimBox, type TrimPiece, type TrimSite } from "../../ringfall/view/trim";
import type { Box as RBox } from "../../ringfall/sim/map";
import { PROP } from "../../ringfall/sim/props";
import { BOXES, KEEP, WORLD, type Box } from "../sim/map";
import { DUNES, duneAt, WASH, washDistance } from "../sim/terrain";

/*
 * The fort as it is seen (docs/keep/look.md): the light, sky and haze of Ringfall's desert, the
 * ground painted by what it is (sand and scrub outside, packed earth in the courts, concrete tiles
 * in the keep), rock built up in beds and stepped blocks with a skyline over the cliff, the walls
 * in masonry or concrete with Ringfall's trim, and each piece of cover drawn as the thing it is
 * (map.ts `look`). Every shape stays inside its box, but for a few centimetres of trim and the
 * crests over rock no one can reach; the rules read the boxes alone, so nothing here changes what
 * is walked, seen or shot.
 */

/** Ringfall's light (view/world.ts LIGHT), so the two games sit in the same desert. */
export const LIGHT = { exposure: 1.05, sun: 3.2, sky: 0.72, haze: 0xdcd2c0, fogNear: 110, fogFar: 560 } as const;
/** Where the sun stands, as a direction from the ground. */
export const SUN_DIR = new THREE.Vector3(-80, 140, 60).normalize();

const C = (hex: number) => new THREE.Color(hex);
const mix = (a: number, b: number, t: number) => C(a).lerp(C(b), t);

const hash = (a: number, b = 0, c = 0) => {
  const v = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719) * 43758.5453;
  return v - Math.floor(v);
};
function noise(x: number, z: number): number {
  const xi = Math.floor(x), zi = Math.floor(z);
  const u = (x - xi) * (x - xi) * (3 - 2 * (x - xi));
  const v = (z - zi) * (z - zi) * (3 - 2 * (z - zi));
  const a = hash(xi, zi), b = hash(xi + 1, zi), c = hash(xi, zi + 1), d = hash(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/** Colours of the fort's own materials, from Ringfall's palette. */
const COL = {
  sand: mix(PAL.sand, PAL.stone, 0.3),
  sandDark: mix(PAL.sandDark, PAL.stone, 0.2),
  scrub: C(PAL.scrub),
  earth: mix(PAL.paved, PAL.sandDark, 0.35),
  earthDark: C(PAL.pavedDark),
  stone: mix(PAL.stone, PAL.sandstone, 0.22),
  stoneTop: mix(PAL.stone, PAL.paint, 0.35),
  concrete: C(PAL.concrete),
  concreteDark: C(PAL.concreteDark),
  floor: mix(PAL.concrete, PAL.oiled, 0.3),
  steel: C(PAL.steel),
  steelDark: C(PAL.steel).multiplyScalar(0.72),
  rust: C(PAL.rust),
  teal: C(PAL.teal),
  wood: C(PROP_PAL.wood),
  rockTop: mix(PAL.sandstone, PAL.sand, 0.55),
  rockUnder: mix(PAL.rock, PAL.sandstone, 0.3).multiplyScalar(0.55),
  dune: mix(PAL.dune, PAL.sand, 0.45),
  duneDark: mix(PAL.duneDark, PAL.sandDark, 0.4),
  gravel: mix(PAL.gravel, PAL.sandDark, 0.25),
  gravelDark: mix(PAL.gravelDark, PAL.sandDark, 0.15),
};

// --- What covers a point, for the light left under roofs ------------------------------------------

const CELL = 8;
const buckets = new Map<number, Box[]>();
const key = (i: number, j: number) => i * 4096 + j;
for (const b of BOXES) {
  if (b.kind === "rail" || b.kind === "core") continue;
  for (let i = Math.floor(b.x0 / CELL); i <= Math.floor(b.x1 / CELL); i++)
    for (let j = Math.floor(b.z0 / CELL); j <= Math.floor(b.z1 / CELL); j++) {
      const k = key(i, j);
      const list = buckets.get(k);
      if (list) list.push(b);
      else buckets.set(k, [b]);
    }
}
const near = (x: number, z: number) => buckets.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? [];
/** 1 under open sky; less under a roof or a floor over the point. */
function coverAt(x: number, y: number, z: number): number {
  for (const b of near(x, z)) if (x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1 && b.y0 >= y + 0.05 && b.h - b.y0 < 2 && b.x1 - b.x0 > 3 && b.z1 - b.z0 > 3) return 0.74;
  return 1;
}
/** The top of what a face standing at `bottom` rests on at (x, z): a box's top, or the ground. */
function floorAt(x: number, z: number, bottom: number): number {
  let top = 0;
  for (const b of near(x, z)) if (x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1 && b.h <= bottom + 0.05 && b.h > top) top = b.h;
  return top;
}
const SITE: TrimSite = { floor: floorAt, cover: coverAt, ground: () => 0 };

// --- The mesh every solid thing goes into ---------------------------------------------------------

/**
 * How a face is painted per pixel, carried in the `surf` attribute: 0 plain, 1 + how far up a
 * face of rock the point is (beds, joints, a dark foot and a pale cap; exactly 1 on rock's top),
 * -2 floor tiles, and for a wall a code less its top: -20 masonry out in the weather (courses of
 * blocks), -60 masonry indoors, -100 cast concrete in the weather (shuttered panels), -140 cast
 * concrete indoors. A face out in the weather is streaked down from its top.
 */
const TILES = -2;
const MASON = -20;
const CAST = -100;
/** How much lower a wall's code is for a face indoors. */
const INDOORS = -40;

interface Paint {
  side: THREE.Color;
  top?: THREE.Color;
  under?: THREE.Color;
  /** A face of rock from `foot` to `lip`. */
  rock?: [number, number];
  mason?: boolean;
  /** Cast concrete, in shuttered panels. */
  cast?: boolean;
  /** The top of the wall the face belongs to, where its streaks start (its own top by default). */
  crown?: number;
  tiles?: boolean;
  /** Rock that hangs over open air: its underside is drawn. */
  hangs?: boolean;
}

class Mesher {
  pos: number[] = [];
  nor: number[] = [];
  col: number[] = [];
  surf: number[] = [];

  private quad(v: number[][], n: number[], c: THREE.Color, s: (y: number, open: boolean) => number) {
    // Whether the face looks out under the sky, or into a room or under a roof.
    const mx = (v[0][0] + v[2][0]) / 2 + n[0] * 0.4, my = (v[0][1] + v[2][1]) / 2, mz = (v[0][2] + v[2][2]) / 2 + n[2] * 0.4;
    const open = !indoors(mx, mz) && coverAt(mx, my, mz) === 1;
    for (const i of [0, 1, 2, 0, 2, 3]) {
      const p = v[i];
      this.pos.push(p[0], p[1], p[2]);
      this.nor.push(n[0], n[1], n[2]);
      const light = coverAt(p[0] + n[0] * 0.2, p[1] + n[1] * 0.2 + 0.02, p[2] + n[2] * 0.2);
      this.col.push(c.r * light, c.g * light, c.b * light);
      this.surf.push(s(p[1], open));
    }
  }

  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, p: Paint) {
    if (x1 - x0 < 1e-3 || y1 - y0 < 1e-3 || z1 - z0 < 1e-3) return;
    const top = p.top ?? p.side;
    const under = p.under ?? p.side;
    const crown = p.crown ?? y1;
    const side = p.rock
      ? (y: number) => 1 + Math.min(1, Math.max(0, (y - p.rock![0]) / Math.max(0.5, p.rock![1] - p.rock![0])))
      : p.mason
        ? (_: number, open: boolean) => MASON + (open ? 0 : INDOORS) - crown
        : p.cast
          ? (_: number, open: boolean) => CAST + (open ? 0 : INDOORS) - crown
          : () => 0;
    const flat = p.tiles ? () => TILES : p.rock ? () => 1 : () => 0;
    this.quad([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [0, 1, 0], top, flat);
    // Nothing looks up at a face lying on the ground or on the bed under it.
    if (y0 > 0.01 && (!p.rock || p.hangs)) this.quad([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0], under, () => 0);
    this.quad([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], p.side, side);
    this.quad([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, -1], p.side, side);
    this.quad([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [1, 0, 0], p.side, side);
    this.quad([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0], p.side, side);
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute("surf", new THREE.Float32BufferAttribute(this.surf, 1));
    g.computeBoundingSphere();
    return g;
  }
}

/** The fort's material: vertex colours, and per pixel the rock's beds, masonry, tiles and grime. */
export function fortMaterial(): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  const dust = COL.sandDark;
  const pale = mix(PAL.sand, PAL.stone, 0.45);
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float surf;\nvarying float vSurf;\nvarying vec3 vWPos;\nvarying vec3 vWNorm;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvSurf = surf;\nvWPos = (modelMatrix * vec4(position, 1.0)).xyz;\nvWNorm = normalize(mat3(modelMatrix) * normal);");
    sh.fragmentShader = sh.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
varying float vSurf;
varying vec3 vWPos;
varying vec3 vWNorm;
float kHash(float n) { n = fract(n * 0.1031); n *= n + 33.33; n *= n + n; return fract(n); }
float kNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 u = fract(p);
  u = u * u * (3.0 - 2.0 * u);
  float a = kHash(i.x + i.y * 57.0);
  float b = kHash(i.x + 1.0 + i.y * 57.0);
  float c = kHash(i.x + (i.y + 1.0) * 57.0);
  float d = kHash(i.x + 1.0 + (i.y + 1.0) * 57.0);
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
// The gap between the nearest two of points scattered one to a cell: near 0 on the line
// between two cells, so the lines net the plane into plates.
float kEdge(vec2 p) {
  vec2 i = floor(p);
  float d1 = 9.0, d2 = 9.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 c = i + vec2(float(x), float(y));
    vec2 q = c + vec2(kHash(c.x * 7.1 + c.y * 113.0), kHash(c.x * 31.7 + c.y * 17.0 + 4.0)) * 0.8 + 0.1;
    float d = length(p - q);
    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
  }
  return d2 - d1;
}
float rockAmt;
float rockH;`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
bool upright = abs(vWNorm.y) < 0.5;
// Along a face: x on one facing north or south, z on one facing east or west; the ground's own two.
float along = abs(vWNorm.x) > 0.5 ? vWPos.z : vWPos.x;
vec2 face = upright ? vec2(along, vWPos.y) : vWPos.xz;
// Grime: a slow and a quick mottle, so no surface is one flat colour.
float grime = kNoise(face * 0.35 + 3.0);
diffuseColor.rgb *= upright ? mix(0.9, 1.06, grime) : mix(0.85, 1.08, grime);
// Sand blown up against the foot of everything standing on the ground.
if (upright) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${dust.r.toFixed(3)}, ${dust.g.toFixed(3)}, ${dust.b.toFixed(3)}), 0.55 * (1.0 - smoothstep(0.0, 0.7 + 0.6 * grime, vWPos.y)));
rockAmt = 0.0;
rockH = 0.0;
if (vSurf > 0.5 && upright) {
  // Rock in beds 1.6 m thick that wave along the face, seams dark and lips lit, upright joints
  // through some sets, darker at the foot and a pale cap under the lip (Ringfall's ground.ts CLIFF).
  rockAmt = 1.0;
  vec2 w = vWPos.xz;
  float y = vWPos.y + 1.2 * (kNoise(w * 0.035) - 0.5) * 2.0 + 0.45 * (kNoise(w * 0.17 + 9.0) - 0.5);
  float b = y / 3.4;
  float layer = floor(b);
  float t = fract(b);
  float aa = fwidth(b);
  float nearBy = 1.0 - smoothstep(0.12, 0.4, aa);
  float set = floor(layer / 3.0);
  float shade = mix(0.88, 1.06, 0.65 * kHash(set + 31.0) + 0.35 * kHash(layer + 5.0));
  float seamDepth = mod(layer, 3.0) < 0.5 ? 1.0 : 0.3;
  shade *= mix(1.0, 0.78, seamDepth * nearBy * (1.0 - smoothstep(0.0, max(0.1, aa * 1.5), t)));
  float j = abs(kNoise(vec2(along * 0.09 + set * 3.7, set)) - 0.5);
  float joint = (1.0 - smoothstep(0.01, 0.035, j)) * step(0.7, kHash(set + 7.0)) * nearBy;
  shade *= mix(1.0, 0.62, joint);
  float up = clamp(vSurf - 1.0, 0.0, 1.0);
  shade *= mix(0.74, 1.0, smoothstep(0.0, 0.4, up));
  float cap = smoothstep(0.88, 0.9, up);
  shade = mix(shade, 1.12, cap) * mix(1.0, 0.66, smoothstep(0.82, 0.88, up) * (1.0 - cap));
  diffuseColor.rgb *= shade;
  rockH = nearBy * (seamDepth * smoothstep(0.0, 0.12, t) * (1.0 - smoothstep(0.82, 1.0, t)) - joint * smoothstep(0.0, 0.08, t) * (1.0 - smoothstep(0.92, 1.0, t))) * 0.22;
} else if (vSurf > 0.5 && !upright) {
  // The top of rock: bare stone washed pale, sand lying in its hollows, dark cracks wandering
  // across it, and pits where the softer beds weathered out.
  vec2 w = vWPos.xz;
  float aa = fwidth(w.x * 0.4);
  float nearBy = 1.0 - smoothstep(0.1, 0.35, aa);
  float drift = smoothstep(0.5, 0.68, kNoise(w * 0.07 + 17.0) * 0.65 + kNoise(w * 0.5) * 0.35);
  diffuseColor.rgb *= mix(0.84, 1.08, kNoise(w * 0.6 + 4.0)) * mix(0.94, 1.04, kNoise(w * 2.3 + 1.0));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${pale.r.toFixed(3)}, ${pale.g.toFixed(3)}, ${pale.b.toFixed(3)}), drift * 0.8);
  // Cracks: the stone parted into plates a few metres across, the lines bent a little, and a
  // finer net inside some plates; fading out far off and under the sand.
  // The nets cost the most of any surface, so only near and where no sand lies over them.
  float bare = nearBy * (1.0 - drift) * (1.0 - smoothstep(45.0, 70.0, distance(vWPos, cameraPosition)));
  if (bare > 0.01) {
    vec2 wq = w + 1.2 * vec2(kNoise(w * 0.3), kNoise(w * 0.3 + 5.0));
    float crack = 1.0 - smoothstep(0.03, 0.09, kEdge(wq / 4.5) * 4.5);
    if (kNoise(w * 0.18 + 9.0) > 0.55) crack = max(crack, 0.55 * (1.0 - smoothstep(0.02, 0.05, kEdge(wq / 1.6 + 7.0) * 1.6)));
    diffuseColor.rgb *= mix(1.0, 0.6, crack * bare);
    // Pits where softer stone weathered out: small dark hollows.
    float pit = kNoise(w * 1.7 + 7.0) * 0.7 + kNoise(w * 5.0) * 0.3;
    diffuseColor.rgb *= mix(1.0, 0.8, smoothstep(0.74, 0.8, pit) * bare);
  }
} else if (vSurf < -19.5 && upright) {
  // Which wall (the code in steps of 40 under -20) and its top.
  float code = floor((-vSurf - 20.0) / 40.0 + 0.001);
  float top = -vSurf - 20.0 - 40.0 * code;
  float below = top - vWPos.y;
  if (code < 1.5) {
    // Masonry: courses 0.6 m high of blocks 1.4 m long, every other course set over by half.
    float course = floor(vWPos.y / 0.6);
    float a = along / 1.4 + 0.5 * mod(course, 2.0);
    float block = floor(a);
    float aa = max(fwidth(vWPos.y / 0.6), fwidth(a));
    float seam = max(1.0 - smoothstep(0.0, max(0.06, aa * 1.5), fract(vWPos.y / 0.6)), 1.0 - smoothstep(0.0, max(0.04, aa * 1.5), fract(a)));
    diffuseColor.rgb *= mix(0.9, 1.06, kHash(block * 7.1 + course * 13.3)) * mix(1.0, 0.72, seam * (1.0 - smoothstep(0.2, 0.5, aa)));
    // A few blocks spalled or patched in a paler stone.
    diffuseColor.rgb *= mix(1.0, 1.1, step(0.93, kHash(block * 3.7 + course * 5.9 + 2.0)));
  } else {
    // Cast concrete: shuttered in panels 2.4 m by 1.2 m, each poured a shade apart, a faint joint
    // between them and the form ties' holes in rows across each panel.
    vec2 pnl = vec2(along / 2.4, vWPos.y / 1.2);
    vec2 cell = floor(pnl);
    vec2 f = fract(pnl);
    float aa = max(fwidth(pnl.x), fwidth(pnl.y));
    float nearBy = 1.0 - smoothstep(0.05, 0.2, aa);
    diffuseColor.rgb *= mix(0.95, 1.04, kHash(cell.x * 5.3 + cell.y * 11.9));
    float jt = max(1.0 - smoothstep(0.0, max(0.008, aa * 1.5), min(f.x, 1.0 - f.x)), 1.0 - smoothstep(0.0, max(0.016, aa * 1.5), min(f.y, 1.0 - f.y)));
    diffuseColor.rgb *= mix(1.0, 0.86, jt * nearBy);
    vec2 tie = abs(fract(vec2(along / 0.6, vWPos.y / 0.6) + 0.5) - 0.5) * 0.6;
    diffuseColor.rgb *= mix(1.0, 0.62, (1.0 - smoothstep(0.016, 0.026, length(tie))) * nearBy);
  }
  if (mod(code, 2.0) < 0.5) {
    // Out in the weather: a darker band under the top, and streaks run down from it where the
    // rain came off, each its own length, soft at its sides.
    float sx = along / 0.45;
    float sCol = floor(sx);
    float fx = fract(sx);
    float sAA = fwidth(sx);
    float wet = step(0.5, kHash(sCol * 1.7 + floor(top) * 3.1)) * smoothstep(0.0, 0.35, fx) * (1.0 - smoothstep(0.55, 1.0, fx));
    float len = 1.0 + 5.0 * kHash(sCol * 3.3 + top);
    float run = wet * (1.0 - smoothstep(0.2, len, below)) * (0.55 + 0.45 * kNoise(vec2(sx, vWPos.y * 0.8)));
    diffuseColor.rgb *= 1.0 - 0.36 * run * (1.0 - smoothstep(0.3, 1.0, sAA));
    // A broad wash of the same under each top, and the top's own shadow line.
    diffuseColor.rgb *= mix(0.9, 1.0, smoothstep(0.0, 2.5 + 2.0 * kNoise(vec2(along * 0.15, top)), below));
    diffuseColor.rgb *= mix(0.84, 1.0, smoothstep(0.04, 0.4, below));
  }
} else if (vSurf < -1.5 && vSurf > -2.5 && !upright) {
  // Floor tiles 2 m square, each a shade apart, dark joints between them.
  vec2 g = vWPos.xz / 2.0;
  vec2 cell = floor(g);
  vec2 f = fract(g);
  float aa = max(fwidth(g.x), fwidth(g.y));
  float jt = max(1.0 - smoothstep(0.0, max(0.02, aa * 1.5), min(f.x, 1.0 - f.x)), 1.0 - smoothstep(0.0, max(0.02, aa * 1.5), min(f.y, 1.0 - f.y)));
  diffuseColor.rgb *= mix(0.93, 1.04, kHash(cell.x * 3.1 + cell.y * 17.7)) * mix(1.0, 0.78, jt);
}`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
if (rockAmt > 0.0) {
  vec3 sx = dFdx(-vViewPosition);
  vec3 sy = dFdy(-vViewPosition);
  vec3 r1 = cross(sy, normal);
  vec3 r2 = cross(normal, sx);
  float det = dot(sx, r1) * faceDirection;
  vec3 grad = sign(det) * (dFdx(rockH) * r1 + dFdy(rockH) * r2);
  normal = normalize(abs(det) * normal - grad);
}`,
      );
  };
  return m;
}

// --- Rock ------------------------------------------------------------------------------------------

interface Area {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  y0: number;
  h: number;
}

/** Cuts a..b into pieces about `size` long, at points that wander a little. */
function cuts(a: number, b: number, size: number, seed: number): number[] {
  const n = Math.max(1, Math.round((b - a) / size));
  const out = [a];
  for (let i = 1; i < n; i++) out.push(a + ((b - a) * (i + (hash(seed, i) - 0.5) * 0.5)) / n);
  out.push(b);
  return out;
}

/**
 * A mass of rock in its box: columns along each long side (buttresses and grooves, 10 to 20 m
 * wide), each stacked in beds 3 to 6 m thick that step in from the face by a little each, the top
 * flat at the box's top. `crest` (only over rock no one climbs) raises a skyline over the top in
 * wide tiers, each set back from the face, rising and falling slowly along the cliff.
 */
function rock(m: Mesher, b: Area, seed: number, opts: { crest?: number; reach?: number; size?: number; hangs?: boolean } = {}) {
  const size = opts.size ?? 1;
  const w = b.x1 - b.x0, d = b.z1 - b.z0, H = b.h - b.y0;
  const reach = opts.reach ?? Math.min(2, 0.08 * Math.min(w, d) + 0.2);
  const beds = [b.y0];
  for (let y = b.y0, i = 0; y < b.h; i++) {
    y += H < 5 * size ? H : size * (5 + 4 * hash(seed, i, 1));
    if (b.h - y < 3 * size) y = b.h;
    beds.push(Math.min(y, b.h));
  }
  const xs = w > 16 * size ? cuts(b.x0, b.x1, size * (10 + 10 * hash(seed, 2)), seed + 1) : [b.x0, b.x1];
  const zs = d > 16 * size ? cuts(b.z0, b.z1, size * (10 + 10 * hash(seed, 3)), seed + 2) : [b.z0, b.z1];
  const tone = (k: number, c: number) => mix(PAL.sandstone, PAL.rock, 0.15 + 0.2 * hash(seed, k, 7) + 0.15 * hash(seed + c, 3)).lerp(C(PAL.stone), 0.12);
  const rockOf = (top: number): Paint => ({ side: C(PAL.sandstone), top: COL.rockTop, rock: [b.y0, top] });
  for (let i = 0; i + 1 < xs.length; i++)
    for (let j = 0; j + 1 < zs.length; j++) {
      const c = i * 31 + j;
      // How far this column stands back from each face it is on: some forward as buttresses, some back as grooves.
      const col = (face: number) => reach * (0.15 + 0.85 * hash(seed + i * 13.7, j * 7.3, face));
      const base = [i === 0 ? col(0) : 0, i === xs.length - 2 ? col(1) : 0, j === 0 ? col(2) : 0, j === zs.length - 2 ? col(3) : 0];
      // A column inside the mass shows only its top: one block for the whole of it.
      if (!base.some((v) => v)) m.box(xs[i], xs[i + 1], b.y0, b.h, zs[j], zs[j + 1], { ...rockOf(b.h), side: tone(0, c), hangs: opts.hangs, under: COL.rockUnder });
      else for (let k = 0; k + 1 < beds.length; k++) {
        const last = k === beds.length - 2;
        // The foot bed stands nearly flush; the top one is kept near the edge one walks to.
        const f = k === 0 ? 0.2 : last ? 0.3 : 0.55 + 0.5 * hash(seed + i, j + k, 9);
        const ins = base.map((v) => (v ? Math.min(reach, v * f) : 0));
        m.box(xs[i] + ins[0], xs[i + 1] - ins[1], beds[k], beds[k + 1], zs[j] + ins[2], zs[j + 1] - ins[3], { ...rockOf(b.h), side: tone(k, c), hangs: opts.hangs && k === 0, under: COL.rockUnder });
      }
      if (!opts.crest || Math.min(w, d) < 10) continue;
      // The skyline: up to three tiers over this column, each set back further from the open faces.
      const mid = ((xs[i] + xs[i + 1]) / 2) * 0.7 + ((zs[j] + zs[j + 1]) / 2) * 0.7;
      const rise = opts.crest * Math.max(0, noise(mid * 0.018 + seed * 0.37, seed * 0.11) * 1.5 - 0.3);
      const tiers = Math.min(3, Math.floor(rise / 4));
      let y = b.h;
      for (let t = 0; t < tiers; t++) {
        const back = (t + 1) * (2 + 2.5 * hash(seed, c, t + 40));
        const top = b.h + (rise * (t + 1)) / tiers;
        const sx0 = i === 0 ? back : 0.6 * hash(c, t, 1), sx1 = i === xs.length - 2 ? back : 0.6 * hash(c, t, 2);
        const sz0 = j === 0 ? back : 0.6 * hash(c, t, 3), sz1 = j === zs.length - 2 ? back : 0.6 * hash(c, t, 4);
        if (xs[i + 1] - sx1 - xs[i] - sx0 < 3 || zs[j + 1] - sz1 - zs[j] - sz0 < 3) break;
        m.box(xs[i] + sx0, xs[i + 1] - sx1, y, top, zs[j] + sz0, zs[j + 1] - sz1, { ...rockOf(b.h + rise), side: tone(beds.length + t, c) });
        y = top;
      }
    }
}

/** The ridges beyond the world's edge that close the view round the fort; drawn only, never reached. */
const RIDGES: Area[] = [
  // South, behind where the attack starts.
  { x0: -260, x1: -150, z0: 150, z1: 205, y0: 0, h: 34 },
  { x0: -150, x1: -60, z0: 168, z1: 215, y0: 0, h: 22 },
  { x0: 40, x1: 150, z0: 160, z1: 210, y0: 0, h: 28 },
  { x0: 150, x1: 270, z0: 140, z1: 200, y0: 0, h: 40 },
  // West and east.
  { x0: -250, x1: -175, z0: -90, z1: 20, y0: 0, h: 46 },
  { x0: -235, x1: -165, z0: 30, z1: 120, y0: 0, h: 26 },
  { x0: 170, x1: 245, z0: -100, z1: 0, y0: 0, h: 38 },
  { x0: 165, x1: 240, z0: 20, z1: 110, y0: 0, h: 30 },
  // Behind the cliff at the back: higher ground climbing away.
  { x0: -200, x1: 220, z0: -170, z1: -100, y0: 0, h: 44 },
];

// --- The pieces of the fort ------------------------------------------------------------------------

const inside = (b: Box, r: { x0: number; x1: number; z0: number; z1: number }, m = 0) => b.x0 >= r.x0 - m && b.x1 <= r.x1 + m && b.z0 >= r.z0 - m && b.z1 <= r.z1 + m;
const STORE = { x0: -66, x1: -46, z0: -46, z1: -22 };
const BARRACKS = { x0: 46, x1: 68, z0: -14, z1: 2 };
const WATCH = { x0: -24.1, x1: -15.9, z0: 21.9, z1: 30.1 };
const TANK = { x0: 52, x1: 62, z0: -72, z1: -62 };

/** A Ringfall box for its models and trim. */
const rbox = (b: Area, kind: RBox["kind"], tint: number): RBox => ({ x0: b.x0, x1: b.x1, z0: b.z0, z1: b.z1, y0: b.y0, h: b.h, kind, tint });

function isMasonry(b: Box): boolean {
  const thick = Math.min(b.x1 - b.x0, b.z1 - b.z0);
  return b.kind === "wall" && b.y0 < 3 && (thick >= 1.1 || b.h >= 8.5) && !inside(b, TANK, 0.1) && b.x1 - b.x0 < 200;
}

function wall(m: Mesher, b: Box, trim: TrimPiece[]) {
  const w = b.x1 - b.x0, d = b.z1 - b.z0;
  if (Math.max(w, d) <= 0.6) {
    // A post: the watchtower's legs.
    m.box(b.x0 + 0.05, b.x1 - 0.05, b.y0, b.h, b.z0 + 0.05, b.z1 - 0.05, { side: COL.steel });
    return;
  }
  if (inside(b, TANK, 0.1)) {
    // The water tower: a concrete shaft, a riveted rust tank over it, a ladder up its south face.
    const cx = (b.x0 + b.x1) / 2;
    // The shaft fills the whole footprint, so what is seen stops bodies and shots where the box does.
    m.box(b.x0, b.x1, 0, 9, b.z0, b.z1, { side: COL.concrete });
    m.box(b.x0, b.x1, 9, 9.5, b.z0, b.z1, { side: COL.concreteDark });
    m.box(b.x0 + 0.3, b.x1 - 0.3, 9.5, 14, b.z0 + 0.3, b.z1 - 0.3, { side: COL.rust.clone().lerp(COL.concreteDark, 0.3), top: COL.steelDark });
    for (let y = 10.4; y < 14; y += 1.2) m.box(b.x0 + 0.25, b.x1 - 0.25, y, y + 0.12, b.z0 + 0.25, b.z1 - 0.25, { side: COL.rust.clone().multiplyScalar(0.78) });
    for (const x of [cx - 0.3, cx + 0.3]) m.box(x - 0.04, x + 0.04, 0, 9, b.z1, b.z1 + 0.1, { side: COL.steel });
    for (let y = 0.4; y < 9; y += 0.4) m.box(cx - 0.3, cx + 0.3, y, y + 0.04, b.z1 + 0.02, b.z1 + 0.08, { side: COL.steel });
    return;
  }
  if (isMasonry(b)) {
    // The fort's own walls and towers: courses of sandstone block, a paler coping on top.
    m.box(b.x0, b.x1, b.y0, b.h, b.z0, b.z1, { side: COL.stone, top: COL.stoneTop, mason: true });
    if (b.h >= 5) m.box(b.x0 - 0.08, b.x1 + 0.08, b.h, b.h + 0.14, b.z0 - 0.08, b.z1 + 0.08, { side: COL.stoneTop });
    return;
  }
  const shed = b.x0 >= 85 && b.z1 <= -27;
  m.box(b.x0, b.x1, b.y0, b.h, b.z0, b.z1, { side: COL.concrete, top: shed ? COL.rust : COL.concreteDark, cast: true });
  if (shed) {
    for (let x = b.x0 + 0.3; x < b.x1; x += 0.6) m.box(x - 0.05, x + 0.05, b.h, b.h + 0.06, b.z0 - 0.1, b.z1 + 0.1, { side: COL.rust.clone().multiplyScalar(0.8) });
    return;
  }
  trimBox(rbox(b, "wall", 0), trim, SITE);
}

/**
 * The keep's slabs seen from below: downstand beams every 4 m across the room, a hand's span in
 * from the slab's edge, and a light fitting hung between every other pair. They hang 0.45 m under
 * a ceiling 4.7 m up, far over any head or shot across the room.
 */
function beams(m: Mesher, b: Box) {
  if (b.y0 < 3.5) return;
  const w = b.x1 - b.x0, d = b.z1 - b.z0;
  if (Math.min(w, d) < 2) return;
  const across = w >= d;
  const len = across ? w : d;
  const n = Math.max(1, Math.round(len / 4));
  const y = b.y0;
  const beam = mix(PAL.concrete, PAL.concreteDark, 0.55);
  for (let k = 1; k < n; k++) {
    const at = (across ? b.x0 : b.z0) + (len * k) / n;
    if (across) m.box(at - 0.18, at + 0.18, y - 0.45, y, b.z0 + 0.6, b.z1 - 0.6, { side: beam, under: beam });
    else m.box(b.x0 + 0.6, b.x1 - 0.6, y - 0.45, y, at - 0.18, at + 0.18, { side: beam, under: beam });
    if (k % 2 || (across ? d : w) < 5) continue;
    // A strip light between this beam and the last, its diffuser lit.
    const mid = at - len / n / 2;
    const c = across ? (b.z0 + b.z1) / 2 : (b.x0 + b.x1) / 2;
    const lamp = { side: COL.steelDark, under: C(0xfff3d8).multiplyScalar(1.6) };
    if (across) m.box(mid - 0.2, mid + 0.2, y - 0.3, y - 0.22, c - 1.2, c + 1.2, lamp);
    else m.box(c - 1.2, c + 1.2, y - 0.3, y - 0.22, mid - 0.2, mid + 0.2, lamp);
  }
}

function floor(m: Mesher, b: Box) {
  const t = b.h - b.y0;
  if (inside(b, WATCH)) {
    // The watchtower's deck: planks on a steel frame.
    m.box(b.x0, b.x1, b.y0, b.y0 + 0.14, b.z0, b.z1, { side: COL.steelDark });
    for (let x = b.x0; x < b.x1 - 0.05; x += 0.3) m.box(x + 0.02, Math.min(b.x1, x + 0.28), b.y0 + 0.14, b.h, b.z0, b.z1, { side: COL.wood.clone().multiplyScalar(0.92 + 0.12 * hash(x)) });
    return;
  }
  if (inside(b, KEEP) && t >= 0.25) {
    m.box(b.x0, b.x1, b.y0, b.h, b.z0, b.z1, { side: COL.concreteDark, top: COL.floor, under: COL.concrete, tiles: true });
    beams(m, b);
    return;
  }
  // Walkways and the rampart: a steel deck on a darker frame, a rust edge.
  m.box(b.x0, b.x1, b.y0, b.h, b.z0, b.z1, { side: COL.rust.clone().multiplyScalar(0.75), top: COL.steel.clone().multiplyScalar(1.12), under: COL.steelDark });
}

function roof(m: Mesher, b: Box) {
  const store = inside(b, STORE, 0.5), barracks = inside(b, BARRACKS, 0.5);
  if (store || barracks) {
    // Corrugated sheet: rust on the storehouse, teal paint on the barracks, its ribs running down the fall.
    const c = store ? COL.rust : COL.teal;
    m.box(b.x0 - 0.3, b.x1 + 0.3, b.y0, b.h, b.z0 - 0.3, b.z1 + 0.3, { side: c.clone().multiplyScalar(0.82), top: c });
    for (let x = b.x0; x <= b.x1; x += 0.7) m.box(x - 0.06, x + 0.06, b.h, b.h + 0.07, b.z0 - 0.3, b.z1 + 0.3, { side: c.clone().multiplyScalar(0.78) });
    return;
  }
  // The keep's flat roof: gravel over the slab, a parapet coping and a plant room's hatches.
  m.box(b.x0, b.x1, b.y0, b.h, b.z0, b.z1, { side: COL.concreteDark, top: mix(PAL.gravel, PAL.concrete, 0.5), under: COL.concrete });
  const c = COL.concrete;
  m.box(b.x0 - 0.1, b.x1 + 0.1, b.h, b.h + 0.25, b.z0 - 0.1, b.z0 + 0.5, { side: c });
  m.box(b.x0 - 0.1, b.x1 + 0.1, b.h, b.h + 0.25, b.z1 - 0.5, b.z1 + 0.1, { side: c });
  m.box(b.x0 - 0.1, b.x0 + 0.5, b.h, b.h + 0.25, b.z0, b.z1, { side: c });
  m.box(b.x1 - 0.5, b.x1 + 0.1, b.h, b.h + 0.25, b.z0, b.z1, { side: c });
  if (inside(b, KEEP)) {
    beams(m, { ...b, x0: b.x0 + 0.8, x1: b.x1 - 0.8, z0: b.z0 + 0.8, z1: b.z1 - 0.8 });
    for (const [x, z] of [[-18, -74], [-6, -52], [14, -80], [20, -56]]) m.box(x - 1.4, x + 1.4, b.h, b.h + 0.9, z - 1, z + 1, { side: COL.steel, top: COL.steelDark });
  }
}

function stair(m: Mesher, b: Box, rocky: boolean) {
  if (rocky) {
    m.box(b.x0, b.x1, b.y0, b.h, b.z0, b.z1, { side: mix(PAL.sandstone, PAL.rock, 0.4), top: COL.rockTop, rock: [b.y0, b.h] });
    return;
  }
  if (inside(b, KEEP, 0.5)) {
    m.box(b.x0, b.x1, b.y0, b.h, b.z0, b.z1, { side: COL.concreteDark, top: COL.concrete });
    return;
  }
  // Outside stairs: steel treads with a yellow-grey nosing over a rust stringer.
  m.box(b.x0, b.x1, Math.max(b.y0, b.h - 0.6), b.h, b.z0, b.z1, { side: COL.steelDark, top: COL.steel.clone().multiplyScalar(1.1) });
  if (b.h - 0.6 > b.y0) m.box(b.x0 + 0.08, b.x1 - 0.08, b.y0, b.h - 0.6, b.z0 + 0.08, b.z1 - 0.08, { side: COL.steelDark });
}

/** The ground boxes: berms of earth, and the west terrace's retaining wall. */
function ground(m: Mesher, b: Box, seed: number) {
  if (b.h > 3) {
    m.box(b.x0, b.x1, b.y0, b.h, b.z0, b.z1, { side: COL.stone, top: COL.earth, mason: true });
    m.box(b.x0 - 0.06, b.x1 + 0.06, b.h - 0.2, b.h + 0.04, b.z0 - 0.06, b.z1 + 0.06, { side: COL.stoneTop, top: COL.earth });
    return;
  }
  // A berm: banked earth in three steps, scrub over its top.
  const H = b.h - b.y0;
  for (let k = 0; k < 3; k++) {
    const i = 0.22 * k * (0.7 + 0.6 * hash(seed, k));
    m.box(b.x0 + i, b.x1 - i, b.y0 + (H * k) / 3, b.y0 + (H * (k + 1)) / 3, b.z0 + i, b.z1 - i, { side: COL.sandDark.clone().lerp(COL.sand, k * 0.3), top: k === 2 ? COL.scrub : COL.sand });
  }
}

// --- Cover, as the thing it is -------------------------------------------------------------------

/** A piece of cover drawn by Ringfall's models, merged with the rest. */
function rprop(group: THREE.Group, b: Area, tint: number, i: number) {
  group.add(buildStatic(rbox(b, "prop", tint), i));
}

function crates(m: Mesher, b: Box, i: number) {
  const w = b.x1 - b.x0, d = b.z1 - b.z0, H = b.h - b.y0;
  const nx = Math.max(1, Math.round(w / 1.4)), nz = Math.max(1, Math.round(d / 1.4));
  const tiers = Math.max(1, Math.round(H / 1.05));
  for (let a = 0; a < nx; a++)
    for (let c = 0; c < nz; c++)
      for (let t = 0; t < tiers; t++) {
        const s = hash(i + a * 3.1, c * 5.7, t);
        const ins = 0.03 + 0.09 * s;
        const x0 = b.x0 + (w * a) / nx + ins, x1 = b.x0 + (w * (a + 1)) / nx - ins;
        const z0 = b.z0 + (d * c) / nz + ins, z1 = b.z0 + (d * (c + 1)) / nz - ins;
        const y0 = b.y0 + (H * t) / tiers, y1 = b.y0 + (H * (t + 1)) / tiers - (t < tiers - 1 ? 0.02 : 0);
        const wood = C(PAL.crate).multiplyScalar(0.86 + 0.2 * s);
        const green = s > 0.78;
        m.box(x0, x1, y0, y1, z0, z1, { side: green ? C(0x6f7a52) : wood });
        // Bands and corner posts read as a crate, not a block.
        const band = green ? C(0x56603f) : C(PAL.ochre);
        m.box(x0 - 0.02, x1 + 0.02, y1 - 0.16, y1 - 0.06, z0 - 0.02, z1 + 0.02, { side: band });
        if (!green) m.box(x0 - 0.015, x1 + 0.015, (y0 + y1) / 2 - 0.05, (y0 + y1) / 2 + 0.05, z0 - 0.015, z1 + 0.015, { side: band });
      }
}

function drums(m: Mesher, b: Box, i: number) {
  // Oil drums standing on a pallet, in rows; the box's height is the drums'.
  const w = b.x1 - b.x0, d = b.z1 - b.z0;
  m.box(b.x0 + 0.05, b.x1 - 0.05, b.y0, b.y0 + 0.14, b.z0 + 0.05, b.z1 - 0.05, { side: COL.wood });
  const nx = Math.max(1, Math.floor(w / 0.66)), nz = Math.max(1, Math.floor(d / 0.66));
  const colours = [COL.rust, COL.teal, C(PAL.ochre), C(PAL.hazard), COL.steel];
  for (let a = 0; a < nx; a++)
    for (let c = 0; c < nz; c++) {
      const s = hash(i + a, c, 3);
      if (s < 0.12) continue;
      const x = b.x0 + (w * (a + 0.5)) / nx, z = b.z0 + (d * (c + 0.5)) / nz;
      const k = colours[Math.floor(hash(i, a + c * 7) * colours.length)];
      const r = 0.29;
      // Two boxes crossed read as round enough at a glance, a darker hoop round the middle.
      m.box(x - r, x + r, b.y0 + 0.14, b.h, z - r * 0.6, z + r * 0.6, { side: k, top: k.clone().multiplyScalar(0.8) });
      m.box(x - r * 0.6, x + r * 0.6, b.y0 + 0.14, b.h, z - r, z + r, { side: k, top: k.clone().multiplyScalar(0.8) });
      const hoop = (b.y0 + b.h) / 2;
      m.box(x - r * 1.02, x + r * 1.02, hoop - 0.03, hoop + 0.03, z - r * 0.62, z + r * 0.62, { side: k.clone().multiplyScalar(0.7) });
    }
}

function truck(m: Mesher, b: Box) {
  // A wrecked flatbed along its box's longer side: wheels, frame, a cab with dusty glass, a tarped load.
  const alongX = b.x1 - b.x0 >= b.z1 - b.z0;
  const L = alongX ? b.x1 - b.x0 : b.z1 - b.z0;
  const W = alongX ? b.z1 - b.z0 : b.x1 - b.x0;
  const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
  const part = (a0: number, a1: number, y0: number, y1: number, wd: number, c: THREE.Color, top?: THREE.Color) => {
    const s0 = -L / 2 + a0, s1 = -L / 2 + a1;
    if (alongX) m.box(cx + s0, cx + s1, b.y0 + y0, b.y0 + y1, cz - wd / 2, cz + wd / 2, { side: c, top });
    else m.box(cx - wd / 2, cx + wd / 2, b.y0 + y0, b.y0 + y1, cz + s0, cz + s1, { side: c, top });
  };
  const tyre = C(PROP_PAL.tyre);
  for (const a of [0.9, L - 1.5, L - 0.6]) part(a - 0.45, a + 0.45, 0, 0.9, W, tyre);
  part(0.1, L - 0.1, 0.5, 0.95, W * 0.62, C(PROP_PAL.chassis));
  part(0, 1.9, 0.95, 1.8, W, C(PROP_PAL.cab));
  part(0.08, 1.82, 1.8, 2.45, W - 0.1, C(PROP_PAL.glass));
  part(0, 1.9, 2.45, 2.6, W, C(PROP_PAL.cab));
  part(2.0, L, 0.95, 1.2, W, COL.steel);
  part(2.1, L - 0.1, 1.2, 2.2, W - 0.12, C(PROP_PAL.tarp), C(PROP_PAL.tarp).multiplyScalar(1.05));
  for (let a = 2.5; a < L - 0.2; a += 1.1) part(a, a + 0.1, 1.2, 2.25, W - 0.08, C(PROP_PAL.tarp).multiplyScalar(0.86));
}

function pipes(m: Mesher, b: Box) {
  // Sections of a big pipeline dropped off their supports, side by side on timber saddles.
  const alongX = b.x1 - b.x0 >= b.z1 - b.z0;
  const W = alongX ? b.z1 - b.z0 : b.x1 - b.x0;
  const n = Math.max(1, Math.round(W / 1.45));
  const r = Math.min((b.h - b.y0 - 0.15) / 2, W / n / 2 - 0.04);
  for (let k = 0; k < n; k++) {
    const mid = (alongX ? b.z0 : b.x0) + (W * (k + 0.5)) / n;
    const c = k % 2 ? COL.rust : C(PAL.ochre).lerp(COL.rust, 0.4);
    // A pipe as three boxes, round enough at a glance, a darker flange every section.
    const y = b.y0 + 0.15 + r;
    for (const [a, h] of [[r, r * 0.42], [r * 0.42, r], [r * 0.72, r * 0.72]] as const) {
      if (alongX) m.box(b.x0 + 0.1, b.x1 - 0.1, y - h, y + h, mid - a, mid + a, { side: c });
      else m.box(mid - a, mid + a, y - h, y + h, b.z0 + 0.1, b.z1 - 0.1, { side: c });
    }
    const len = (alongX ? b.x1 - b.x0 : b.z1 - b.z0) - 0.2;
    for (let s = 0.1; s <= len; s += 6) {
      const at = (alongX ? b.x0 : b.z0) + 0.1 + Math.min(s, len - 0.2);
      if (alongX) m.box(at, at + 0.2, y - r * 1.05, y + r * 1.05, mid - r * 1.05, mid + r * 1.05, { side: c.clone().multiplyScalar(0.7) });
      else m.box(mid - r * 1.05, mid + r * 1.05, y - r * 1.05, y + r * 1.05, at, at + 0.2, { side: c.clone().multiplyScalar(0.7) });
    }
  }
  const len = alongX ? b.x1 - b.x0 : b.z1 - b.z0;
  for (const t of [len * 0.2, len * 0.8]) {
    const at = (alongX ? b.x0 : b.z0) + t;
    if (alongX) m.box(at - 0.3, at + 0.3, b.y0, b.y0 + 0.2, b.z0, b.z1, { side: COL.wood });
    else m.box(b.x0, b.x1, b.y0, b.y0 + 0.2, at - 0.3, at + 0.3, { side: COL.wood });
  }
}

function planter(m: Mesher, b: Box) {
  // A concrete planter: a rim, dry soil, scrub and stones in it.
  const r = 0.35;
  m.box(b.x0, b.x1, b.y0, b.h, b.z0, b.z0 + r, { side: COL.concrete });
  m.box(b.x0, b.x1, b.y0, b.h, b.z1 - r, b.z1, { side: COL.concrete });
  m.box(b.x0, b.x0 + r, b.y0, b.h, b.z0 + r, b.z1 - r, { side: COL.concrete });
  m.box(b.x1 - r, b.x1, b.y0, b.h, b.z0 + r, b.z1 - r, { side: COL.concrete });
  m.box(b.x0 + r, b.x1 - r, b.y0, b.h - 0.2, b.z0 + r, b.z1 - r, { side: COL.earthDark, top: COL.earthDark });
  for (let k = 0; k < 14; k++) {
    const x = b.x0 + r + 0.4 + hash(k, 1) * (b.x1 - b.x0 - 2 * r - 0.8), z = b.z0 + r + 0.4 + hash(k, 2) * (b.z1 - b.z0 - 2 * r - 0.8);
    const s = 0.2 + 0.25 * hash(k, 3);
    m.box(x - s, x + s, b.h - 0.2, b.h - 0.2 + s * 1.4, z - s, z + s, { side: k % 3 ? COL.scrub.clone().multiplyScalar(0.85) : COL.stone });
  }
}

function barrier(group: THREE.Group, b: Box, i: number) {
  // Concrete road barriers in lengths of about 3 m, a hand's width apart.
  const alongX = b.x1 - b.x0 >= b.z1 - b.z0;
  const len = alongX ? b.x1 - b.x0 : b.z1 - b.z0;
  const n = Math.max(1, Math.round(len / 3));
  for (let k = 0; k < n; k++) {
    const a0 = (alongX ? b.x0 : b.z0) + (len * k) / n + 0.04, a1 = (alongX ? b.x0 : b.z0) + (len * (k + 1)) / n - 0.04;
    const piece: Area = alongX ? { ...b, x0: a0, x1: a1 } : { ...b, z0: a0, z1: a1 };
    // A run two wide is two barriers side by side.
    const across = alongX ? b.z1 - b.z0 : b.x1 - b.x0;
    const m = across > 1.4 ? 2 : 1;
    for (let s = 0; s < m; s++) {
      const c0 = (alongX ? b.z0 : b.x0) + (across * s) / m, c1 = (alongX ? b.z0 : b.x0) + (across * (s + 1)) / m;
      rprop(group, alongX ? { ...piece, z0: c0 + 0.02, z1: c1 - 0.02 } : { ...piece, x0: c0 + 0.02, x1: c1 - 0.02 }, PROP.barrier, i + k);
    }
  }
}

function container(group: THREE.Group, b: Box, i: number) {
  // Shipping containers 2.4 m across, as many side by side as the box holds.
  const alongX = b.x1 - b.x0 >= b.z1 - b.z0;
  const across = alongX ? b.z1 - b.z0 : b.x1 - b.x0;
  const n = Math.max(1, Math.round(across / 2.6));
  for (let k = 0; k < n; k++) {
    const c0 = (alongX ? b.z0 : b.x0) + (across * k) / n + 0.05, c1 = (alongX ? b.z0 : b.x0) + (across * (k + 1)) / n - 0.05;
    group.add(buildStatic(rbox(alongX ? { ...b, z0: c0, z1: c1, h: b.h - 0.12 } : { ...b, x0: c0, x1: c1, h: b.h - 0.12 }, "container", i + k), i + k));
  }
}

function coverPiece(m: Mesher, group: THREE.Group, b: Box, i: number) {
  switch (b.look) {
    case "sandbags":
      rprop(group, b, PROP.sandbags, i);
      return;
    case "pallets":
      rprop(group, b, PROP.pallets, i);
      return;
    case "rubble":
      rprop(group, b, PROP.rubble, i);
      return;
    case "barrier":
      barrier(group, b, i);
      return;
    case "container":
      container(group, b, i);
      return;
    case "crates":
      crates(m, b, i);
      return;
    case "drums":
      drums(m, b, i);
      return;
    case "truck":
      truck(m, b);
      return;
    case "pipes":
      pipes(m, b);
      return;
    case "planter":
      planter(m, b);
      return;
    case "lip":
      rock(m, b, i * 3.3, { reach: 0.15 });
      return;
    default:
      rprop(group, b, PROP.sandbags, i);
  }
}

/** A railing as what it is, a bar on posts with a mid rail: sight and shots pass it (sim/raid.ts). */
function rail(m: Mesher, b: Box) {
  const alongX = b.x1 - b.x0 >= b.z1 - b.z0;
  const len = alongX ? b.x1 - b.x0 : b.z1 - b.z0;
  const c = COL.steel;
  const bar = (y0: number, y1: number) => m.box(b.x0, b.x1, y0, y1, b.z0, b.z1, { side: c });
  bar(b.h - 0.06, b.h);
  bar(b.y0 + 0.48, b.y0 + 0.52);
  const n = Math.max(1, Math.round(len / 1.5));
  for (let i = 0; i <= n; i++) {
    const t = Math.min(len - 0.06, (len - 0.06) * (i / n));
    if (alongX) m.box(b.x0 + t, b.x0 + t + 0.06, b.y0, b.h, b.z0, b.z1, { side: c });
    else m.box(b.x0, b.x1, b.y0, b.h, b.z0 + t, b.z0 + t + 0.06, { side: c });
  }
}

// --- The ground ----------------------------------------------------------------------------------

const OUTER = { x0: -76, x1: 76, z0: -88, z1: 40 };
const indoors = (x: number, z: number) =>
  (x > KEEP.x0 && x < KEEP.x1 && z > KEEP.z0 && z < KEEP.z1) || (x > STORE.x0 && x < STORE.x1 && z > STORE.z0 && z < STORE.z1) || (x > BARRACKS.x0 && x < BARRACKS.x1 && z > BARRACKS.z0 && z < BARRACKS.z1);
const courts = (x: number, z: number) => x > OUTER.x0 && x < OUTER.x1 && z > OUTER.z0 && z < OUTER.z1;

/** How near (x, z) is to the foot of rock, 0 far off to 1 at it. */
const ROCKS = BOXES.filter((b) => b.kind === "rock" && b.y0 === 0);
function byRock(x: number, z: number): number {
  let best = 1e9;
  for (const b of ROCKS) best = Math.min(best, Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.z0 - z, 0, z - b.z1)));
  return Math.max(0, 1 - best / 9);
}

/** The ground's colour at (x, z): sand and scrub outside, packed earth in the courts, tiles indoors. */
function groundColour(x: number, z: number, out: THREE.Color): THREE.Color {
  if (indoors(x, z)) return out.copy(COL.floor);
  const k = 0.6 * noise(x * 0.06, z * 0.06) + 0.4 * noise(x * 0.25 + 7, z * 0.25);
  if (courts(x, z)) {
    out.copy(COL.earth).lerp(COL.earthDark, k * 0.7);
    // The worn ways: from the gate to the inner wall's openings and on to the keep's door.
    const path = Math.min(Math.abs(x) - 3, Math.abs(z - 26) * 0.4 + 9) < 0 || (z < 14 && z > -32 && Math.abs(x) < 4) ? 1 : 0;
    return path ? out.lerp(COL.sandDark, 0.35) : out;
  }
  out.copy(COL.sand).lerp(COL.sandDark, k * 0.8);
  // A dune is clean blown sand, paler toward its crest, rippled across the wind (sim/terrain.ts).
  const h = duneAt(x, z);
  if (h > 0) {
    const d = DUNES.reduce((a, b) => (Math.hypot(b.x - x, b.z - z) < Math.hypot(a.x - x, a.z - z) ? b : a));
    const v = -(x - d.x) * Math.sin(d.a) + (z - d.z) * Math.cos(d.a);
    const ripple = 0.5 + 0.5 * Math.sin(v * 1.1 + noise(x * 0.3, z * 0.3) * 3);
    const rise = Math.min(1, h / 0.8);
    // The lee side (+v), its sand loose and steeper, a shade darker than the windward slope.
    const lee = v > 0 ? Math.min(1, v / d.rz[1] * 2) * 0.35 : 0;
    out.lerp(COL.dune, rise * rise * (3 - 2 * rise) * (0.6 + 0.4 * (h / d.h))).lerp(COL.duneDark, rise * (ripple * 0.3 + lee));
    return out;
  }
  // The dry wash: gravel down its bed, its banks blurred into the sand.
  const w = washDistance(x, z) + (noise(x * 0.4, z * 0.4) - 0.5) * 1.6;
  if (w < WASH.half + 1) {
    const bed = 1 - Math.max(0, Math.min(1, (w - WASH.half + 1) / 2));
    const g = noise(x * 0.9 + 11, z * 0.9);
    return out.lerp(COL.gravel, bed).lerp(COL.gravelDark, bed * g * 0.6);
  }
  const s = noise(x * 0.11 + 31, z * 0.11);
  if (s > 0.62) out.lerp(COL.scrub, Math.min(1, (s - 0.62) * 4) * 0.55);
  const r = byRock(x, z);
  if (r > 0) out.lerp(C(PAL.rockDark), r * r * 0.45);
  return out;
}

/**
 * The ground as a plane painted vertex by vertex: every 1.5 m over the world, raised over the
 * dunes, and every 16 m out to the haze a hand's breadth under it, flat, since its long triangles
 * would cut across a dune's foot and stand out of the ground near it (the dunes all lie inside
 * the world, scripts/keep-check.ts).
 */
function groundMesh(mat: THREE.Material, x0: number, x1: number, z0: number, z1: number, step: number, y: number, dunes: boolean): THREE.Mesh {
  const nx = Math.round((x1 - x0) / step), nz = Math.round((z1 - z0) / step);
  const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0, nx, nz).rotateX(-Math.PI / 2);
  g.translate((x0 + x1) / 2, y, (z0 + z1) / 2);
  const p = g.attributes.position;
  const col = new Float32Array(p.count * 3);
  const surf = new Float32Array(p.count);
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    if (dunes) p.setY(i, y + duneAt(x, z));
    groundColour(x, z, c);
    const light = coverAt(x, 0.02, z);
    col.set([c.r * light, c.g * light, c.b * light], i * 3);
    surf[i] = indoors(x, z) ? TILES : 0;
  }
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.setAttribute("surf", new THREE.BufferAttribute(surf, 1));
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat);
  m.receiveShadow = true;
  return m;
}

// --- What lies on the ground: stones and dry tufts --------------------------------------------

function scatter(): THREE.Group {
  const out = new THREE.Group();
  const stones: THREE.Matrix4[] = [], stoneCol: THREE.Color[] = [];
  const tufts: THREE.Matrix4[] = [], tuftCol: THREE.Color[] = [];
  const blocked = (x: number, z: number) => near(x, z).some((b) => b.y0 < 1 && x > b.x0 - 0.5 && x < b.x1 + 0.5 && z > b.z0 - 0.5 && z < b.z1 + 0.5);
  const q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), s = new THREE.Vector3();
  const lo = { x: WORLD.x0 - 60, z: WORLD.z0 }, hi = { x: WORLD.x1 + 60, z: WORLD.z1 + 70 };
  for (let x = lo.x; x < hi.x; x += 2.2)
    for (let z = lo.z; z < hi.z; z += 2.2) {
      const px = x + hash(x, z, 1) * 2.2, pz = z + hash(x, z, 2) * 2.2;
      if (indoors(px, pz) || blocked(px, pz)) continue;
      const inCourt = courts(px, pz);
      const r = byRock(px, pz);
      const roll = hash(px, pz, 3);
      const y = duneAt(px, pz);
      const wash = !inCourt && washDistance(px, pz) < WASH.half;
      // Stones: thick at the foot of rock and down the wash, a few on the open ground, fewer in the
      // swept courts, and none on the blown sand of a dune.
      if (y > 0.05 ? roll < 0.01 : roll < (inCourt ? 0.05 : wash ? 0.22 : 0.08 + r * 0.6)) {
        const size = (0.12 + 0.3 * hash(px, pz, 4) ** 2) * (1 + r * 1.2);
        e.set(hash(px, pz, 5) * 3, hash(px, pz, 6) * 6, 0);
        q.setFromEuler(e);
        stones.push(new THREE.Matrix4().compose(v.set(px, y + size * 0.25, pz), q, s.set(size * (0.9 + hash(px, 7) * 0.6), size * 0.7, size)));
        stoneCol.push(r > 0.3 ? mix(PAL.sandstone, PAL.rock, hash(px, pz, 8)) : wash ? mix(PAL.gravel, PAL.stone, hash(px, pz, 8)) : mix(PAL.stone, PAL.sandDark, hash(px, pz, 8)));
      } else if (!inCourt && !wash && roll > (y > 0.05 ? 0.93 : 0.78) && noise(px * 0.11 + 31, pz * 0.11) > 0.4) {
        const size = 0.35 + 0.45 * hash(px, pz, 9);
        e.set(0, hash(px, pz, 10) * 6, 0);
        q.setFromEuler(e);
        tufts.push(new THREE.Matrix4().compose(v.set(px, y - 0.05, pz), q, s.set(size, size * (0.8 + hash(px, 11) * 0.5), size)));
        tuftCol.push(C(PAL.scrub).lerp(C(PAL.scrubDark), hash(px, pz, 12)).lerp(COL.sand, 0.15 * hash(pz, 13)));
      }
    }
  const stoneGeo = new THREE.OctahedronGeometry(1, 0);
  // A tuft: blades as thin wedges splayed from the middle.
  const blades: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 4; k++) {
    const b = new THREE.ConeGeometry(0.08, 0.7, 3, 1, true).translate(0, 0.35, 0);
    b.rotateZ(0.35 + 0.2 * hash(k)).rotateY((k / 4) * Math.PI * 2);
    blades.push(b.toNonIndexed());
  }
  const tuftGeo = mergeGeoms(blades);
  for (const [geo, list, cols, shadow] of [[stoneGeo, stones, stoneCol, true], [tuftGeo, tufts, tuftCol, false]] as const) {
    const mesh = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ flatShading: true, side: shadow ? THREE.FrontSide : THREE.DoubleSide }), list.length);
    list.forEach((mtx, i) => {
      mesh.setMatrixAt(i, mtx);
      mesh.setColorAt(i, cols[i]);
    });
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    out.add(mesh);
  }
  return out;
}

function mergeGeoms(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [];
  for (const g of list) pos.push(...(g.attributes.position.array as Float32Array));
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  out.computeVertexNormals();
  return out;
}

// --- The sky -------------------------------------------------------------------------------------

function sky(): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: { top: { value: C(PAL.skyTop) }, horizon: { value: C(PAL.skyHorizon) }, haze: { value: C(LIGHT.haze) }, sun: { value: SUN_DIR } },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform vec3 top; uniform vec3 horizon; uniform vec3 haze; uniform vec3 sun; varying vec3 vDir;
      void main(){
        float h = clamp(vDir.y, 0.0, 1.0);
        vec3 c = mix(horizon, top, pow(h, 0.55));
        c = mix(haze, c, smoothstep(0.0, 0.12, h));
        float s = max(dot(vDir, sun), 0.0);
        c += vec3(1.0, 0.92, 0.75) * (pow(s, 600.0) * 1.2 + pow(s, 12.0) * 0.18);
        if (vDir.y < 0.0) c = haze;
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(800, 32, 16), mat);
  m.renderOrder = -1;
  return m;
}

// --- All of it -------------------------------------------------------------------------------------

/** Builds the fort's scenery into `scene`: sky, light, ground, everything built, and what lies about. */
export function buildScenery(scene: THREE.Scene): { sun: THREE.DirectionalLight } {
  scene.background = C(LIGHT.haze);
  scene.fog = new THREE.Fog(LIGHT.haze, LIGHT.fogNear, LIGHT.fogFar);
  scene.add(sky());
  scene.add(new THREE.HemisphereLight(0xcfe9ff, 0xb98a55, LIGHT.sky));
  const sun = new THREE.DirectionalLight(0xfff1d6, LIGHT.sun);
  sun.position.copy(SUN_DIR).multiplyScalar(180);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  const sc = sun.shadow.camera;
  sc.left = -160;
  sc.right = 160;
  sc.top = 140;
  sc.bottom = -140;
  sc.near = 10;
  sc.far = 420;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.05;
  scene.add(sun, sun.target);

  const mat = fortMaterial();
  scene.add(groundMesh(mat, WORLD.x0 - 10, WORLD.x1 + 10, WORLD.z0 - 10, WORLD.z1 + 10, 1.5, 0, true));
  scene.add(groundMesh(mat, WORLD.x0 - 300, WORLD.x1 + 300, WORLD.z0 - 300, WORLD.z1 + 300, 16, -0.03, false));

  const m = new Mesher();
  const props = new THREE.Group();
  const trim: TrimPiece[] = [];
  const rocks = BOXES.filter((b) => b.kind === "rock");
  const byRockBox = (b: Box) => rocks.some((r) => b.x1 > r.x0 - 3.5 && b.x0 < r.x1 + 3.5 && b.z1 > r.z0 - 3.5 && b.z0 < r.z1 + 3.5);
  BOXES.forEach((b, i) => {
    switch (b.kind) {
      case "rock":
        // The rock's shape is the sim's own boxes (sim/map.ts, 岩の形): drawn close to them, never
        // set back far enough to leave a stop in the open, and a block that hangs shows its underside.
        rock(m, b, i * 1.7 + 0.3, { reach: 0.25, hangs: b.y0 > 0.01 && !rocks.some((r) => r.h === b.y0 && r.x0 < b.x1 && r.x1 > b.x0 && r.z0 < b.z1 && r.z1 > b.z0) });
        break;
      case "wall":
        wall(m, b, trim);
        break;
      case "floor":
        floor(m, b);
        break;
      case "roof":
        roof(m, b);
        break;
      case "stair":
        stair(m, b, byRockBox(b));
        break;
      case "ground":
        ground(m, b, i);
        break;
      case "cover":
        coverPiece(m, props, b, i);
        break;
      case "rail":
        rail(m, b);
        break;
      case "core":
        break;
    }
  });
  RIDGES.forEach((r, i) => rock(m, r, 90 + i * 7.7, { crest: 14, reach: 3, size: 2.2 }));
  for (const t of trim) m.box(t.x - t.sx / 2, t.x + t.sx / 2, t.y - t.sy / 2, t.y + t.sy / 2, t.z - t.sz / 2, t.z + t.sz / 2, { side: C(t.color) });

  const fort = new THREE.Mesh(m.geometry(), mat);
  fort.castShadow = fort.receiveShadow = true;
  scene.add(fort, mergeStatic(props), scatter());
  return { sun };
}
