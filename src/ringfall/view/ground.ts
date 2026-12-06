import * as THREE from "three";
import { cliffGround, DAM_FACE, floorLevel, groundOf, highGround, landformAt, LEVEL, steepAt, surfaceAt, type Ground } from "../sim/terrain";
import { CITY_LANES } from "../sim/map";
import { PAL } from "./models";

/*
 * How the ground is painted, by the kind of ground under each point: the chunks' terrain mesh
 * colours its triangles with it, and the scatter of stones, stains and tufts near the camera
 * (scatter.ts) takes its colours from the same place, so what lies on the ground belongs to it.
 */

export const hash = (x: number, z: number) => {
  const v = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return v - Math.floor(v);
};
/** Smooth value noise in 0..1 for colouring the ground. */
export function noise(x: number, z: number): number {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const u = (x - xi) * (x - xi) * (3 - 2 * (x - xi));
  const v = (z - zi) * (z - zi) * (3 - 2 * (z - zi));
  const a = hash(xi, zi);
  const b = hash(xi + 1, zi);
  const c = hash(xi, zi + 1);
  const d = hash(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export const COL = {
  sand: new THREE.Color(PAL.sand),
  dark: new THREE.Color(PAL.sandDark),
  rock: new THREE.Color(PAL.rock),
  rockDark: new THREE.Color(PAL.rockDark),
  mud: new THREE.Color(PAL.mud),
  mudDark: new THREE.Color(PAL.mudDark),
  tide: new THREE.Color(PAL.tide),
  concrete: new THREE.Color(PAL.concrete),
  concreteDark: new THREE.Color(PAL.concreteDark),
};
/**
 * How a cliff's rock is drawn, per pixel, over the colour its triangle carries (`groundColour()`):
 * the ground mesh is a 2 m grid, so a cliff 9 m high is one flat triangle from its foot to its
 * lip, and without this it reads as a painted sheet. Its rock is laid in beds (`bed` metres
 * thick, waving along the face) whose lips catch the sun and whose seams are dark, split by
 * upright joints, and darker at the foot than at the lip, under a paler cap. The ground mesh marks each
 * vertex of a face of rock with 1 and how far up the face it stands (`rock` = 1 + 0..1). It is
 * light and colour only: the cliff's shape, and what is walked and shot, stay the sim's.
 */
export const CLIFF = {
  /** Thickness of one bed of rock, in metres. */
  bed: 1.7,
  /** How far the beds wave up and down along the face, in metres. */
  wave: 1.4,
  /** Light kept by the darkest and the lightest bed. */
  bedDark: 0.84,
  bedLight: 1.07,
  /** Light kept in a seam between beds and in a joint. */
  seam: 0.66,
  joint: 0.62,
  /** How deep the beds' lips and the joints read to the light, in metres. */
  relief: 0.22,
  /** Light kept at a cliff's foot, rising to full nearly halfway up. */
  foot: 0.72,
  /** The share of the face under its lip that is a paler cap of weathered rock, and its light. */
  cap: 0.1,
  capLight: 1.12,
  /** A face whose normal is this upright or less is all rock; this much and more, none. */
  steepFull: 0.5,
  steepNone: 0.8,
} as const;

export const groundMat = new THREE.MeshLambertMaterial({ vertexColors: true });
groundMat.onBeforeCompile = (sh) => {
  sh.vertexShader = sh.vertexShader
    .replace("#include <common>", "#include <common>\nattribute float rock;\nvarying float vRock;\nvarying vec3 vWPos;\nvarying vec3 vWNorm;")
    .replace(
      "#include <begin_vertex>",
      "#include <begin_vertex>\nvRock = rock;\nvWPos = (modelMatrix * vec4(position, 1.0)).xyz;\nvWNorm = normalize(mat3(modelMatrix) * normal);",
    );
  const f = (v: number) => v.toFixed(4);
  sh.fragmentShader = sh.fragmentShader
    .replace(
      "#include <common>",
      `#include <common>
varying float vRock;
varying vec3 vWPos;
varying vec3 vWNorm;
float cliffHash(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
float cliffNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 u = fract(p);
  u = u * u * (3.0 - 2.0 * u);
  float a = cliffHash(i.x + i.y * 57.0);
  float b = cliffHash(i.x + 1.0 + i.y * 57.0);
  float c = cliffHash(i.x + (i.y + 1.0) * 57.0);
  float d = cliffHash(i.x + 1.0 + (i.y + 1.0) * 57.0);
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float cliffAmt;
float cliffH;`,
    )
    .replace(
      "#include <color_fragment>",
      `#include <color_fragment>
cliffAmt = step(0.5, vRock) * (1.0 - smoothstep(${f(CLIFF.steepFull)}, ${f(CLIFF.steepNone)}, vWNorm.y));
cliffH = 0.0;
if (cliffAmt > 0.0) {
  // Everything is read off the world's position, not the face's direction, so the beds run on
  // unbroken across the grid's facets.
  vec2 w = vWPos.xz;
  float y = vWPos.y + ${f(CLIFF.wave)} * (cliffNoise(w * 0.035) - 0.5) * 2.0 + 0.45 * (cliffNoise(w * 0.17 + 9.0) - 0.5);
  float b = y / ${f(CLIFF.bed)};
  float layer = floor(b);
  float t = fract(b);
  // Far off, a bed is a few pixels thick: its seams and joints fade out rather than flicker.
  float aa = fwidth(b);
  float near = 1.0 - smoothstep(0.12, 0.4, aa);
  cliffAmt *= mix(0.55, 1.0, near);
  // Beds come in sets of a few, alike within a set.
  float set = floor(layer / 3.0);
  float shade = mix(${f(CLIFF.bedDark)}, ${f(CLIFF.bedLight)}, 0.65 * cliffHash(set + 31.0) + 0.35 * cliffHash(layer + 5.0));
  // A dark seam under each bed, deeper under each set; the lip just over it lit.
  float seamDepth = mod(layer, 3.0) < 0.5 ? 1.0 : 0.45;
  shade *= mix(1.0, ${f(CLIFF.seam)}, seamDepth * near * (1.0 - smoothstep(0.0, max(0.1, aa * 1.5), t)));
  // Upright joints: where the face crosses a contour of a slow noise over the ground, through a
  // whole set of beds, and only in some sets.
  float j = abs(cliffNoise(w * 0.09 + set * 3.7) - 0.5);
  float joint = (1.0 - smoothstep(0.01, 0.035, j)) * step(0.55, cliffHash(set + 7.0)) * near;
  shade *= mix(1.0, ${f(CLIFF.joint)}, joint);
  // Up the face from its foot (0) to its lip (1): damp and shaded at the foot, a weathered cap
  // of paler rock along the lip with a dark seam under it.
  float up = clamp(vRock - 1.0, 0.0, 1.0);
  shade *= mix(${f(CLIFF.foot)}, 1.0, smoothstep(0.0, 0.45, up));
  float cap = smoothstep(${f(1 - CLIFF.cap - 0.02)}, ${f(1 - CLIFF.cap)}, up);
  shade = mix(shade, ${f(CLIFF.capLight)}, cap) * mix(1.0, ${f(CLIFF.seam)}, smoothstep(${f(1 - CLIFF.cap - 0.08)}, ${f(1 - CLIFF.cap - 0.02)}, up) * (1.0 - cap));
  diffuseColor.rgb *= mix(1.0, shade, cliffAmt);
  // The height the light reads: each bed stands out from its seam, a joint is cut in.
  // It must be continuous: a step in it would light a dashed line along every seam.
  cliffH = near * (seamDepth * smoothstep(0.0, 0.12, t) * (1.0 - smoothstep(0.82, 1.0, t)) - joint * smoothstep(0.0, 0.08, t) * (1.0 - smoothstep(0.92, 1.0, t))) * ${f(CLIFF.relief)} * cliffAmt;
}`,
    )
    .replace(
      "#include <normal_fragment_maps>",
      `#include <normal_fragment_maps>
if (cliffAmt > 0.0) {
  // The beds' and joints' relief bends the normal, as a bump map would (three's perturbNormalArb).
  vec3 sx = dFdx(-vViewPosition);
  vec3 sy = dFdy(-vViewPosition);
  vec3 r1 = cross(sy, normal);
  vec3 r2 = cross(normal, sx);
  float det = dot(sx, r1) * faceDirection;
  vec3 grad = sign(det) * (dFdx(cliffH) * r1 + dFdy(cliffH) * r2);
  normal = normalize(abs(det) * normal - grad);
}`,
    );
};

/**
 * How each kind of ground (`Ground`, given to the shapes in terrain.ts) is painted: its colour, a
 * darker one, and how much of the darker shows where, from the noise `k` at (x, z).
 */
export const GROUND: Record<Ground, { base: THREE.Color; dark: THREE.Color; mix: (x: number, z: number, k: number) => number }> = {
  // Salt crust split by darker cracks.
  salt: { base: new THREE.Color(PAL.salt), dark: new THREE.Color(PAL.saltDark), mix: (x, z, k) => (noise(x * 0.35, z * 0.35) > 0.62 ? 0.8 : k * 0.25) },
  // Pale blown sand, ripples running across it.
  dune: { base: new THREE.Color(PAL.dune), dark: new THREE.Color(PAL.duneDark), mix: (x, z, k) => (Math.sin(x * 0.9 + z * 0.35 + noise(x * 0.05, z * 0.05) * 6) > 0.7 ? 0.45 : k * 0.3) },
  paved: { base: new THREE.Color(PAL.paved), dark: new THREE.Color(PAL.pavedDark), mix: (x, z, k) => (noise(x * 0.5, z * 0.5) > 0.66 ? 0.6 : k * 0.25) },
  // Cracked grey clay.
  mud: { base: new THREE.Color(PAL.mud), dark: new THREE.Color(PAL.mudDark), mix: (x, z, k) => (noise(x * 0.4, z * 0.4) > 0.6 ? 0.6 : k * 0.3) },
  // Red bedrock, in bands along the benches it was cut in.
  quarry: { base: new THREE.Color(PAL.quarry), dark: new THREE.Color(PAL.quarryDark), mix: (x, z, k) => (noise(x * 0.25, z * 0.6) > 0.64 ? 0.7 : k * 0.35) },
  sandstone: { base: new THREE.Color(PAL.sandstone), dark: new THREE.Color(PAL.sandstoneDark), mix: (x, z, k) => (noise(x * 0.12, z * 0.3) > 0.6 ? 0.55 : k * 0.3) },
  // Sage-green scrub in clumps over dry soil.
  scrub: { base: new THREE.Color(PAL.scrub), dark: new THREE.Color(PAL.scrubDark), mix: (x, z) => (noise(x * 0.45, z * 0.45) > 0.55 ? 0.75 : 0.15) },
  // Concrete with black oil stains.
  oiled: { base: new THREE.Color(PAL.oiled), dark: new THREE.Color(PAL.oiledDark), mix: (x, z, k) => (noise(x * 0.2, z * 0.2) > 0.68 ? 0.85 : k * 0.2) },
  concrete: { base: new THREE.Color(PAL.concrete), dark: new THREE.Color(PAL.concreteDark), mix: (x, z, k) => (noise(x * 0.3, z * 0.3) > 0.7 ? 0.4 : k * 0.2) },
  // The launch site's pale caliche crust, in wide blotches of the darker under it.
  caliche: { base: new THREE.Color(PAL.caliche), dark: new THREE.Color(PAL.calicheDark), mix: (x, z, k) => (noise(x * 0.08, z * 0.08) > 0.64 ? 0.55 : k * 0.25) },
  // The crawlerway's river gravel, a fine speckle of darker stones.
  gravel: { base: new THREE.Color(PAL.gravel), dark: new THREE.Color(PAL.gravelDark), mix: (x, z, k) => (noise(x * 0.9, z * 0.9) > 0.6 ? 0.6 : k * 0.25) },
  // The machine city's charcoal asphalt, patched darker; its lane paint is laid by `laneMark()`.
  asphalt: { base: new THREE.Color(PAL.cityAsphalt), dark: new THREE.Color(PAL.cityAsphaltDark), mix: (x, z, k) => (noise(x * 0.18, z * 0.18) > 0.66 ? 0.7 : k * 0.3) },
};

const LANE = new THREE.Color(PAL.laneMark);
/**
 * The city's lane paint over its asphalt (`CITY_LANES`): a dashed line along each street's middle
 * and a solid one 9 m out either side, faded, so the grid reads from a tower without glaring. Each
 * line fills one row of the ground mesh's 2 m cells, so its edges run straight.
 */
function laneMark(c: THREE.Color, x: number, z: number) {
  for (const l of CITY_LANES) {
    const alongX = l.az === l.bz;
    const [u, v, u0, u1, v0] = alongX ? [x, z, Math.min(l.ax, l.bx), Math.max(l.ax, l.bx), l.az] : [z, x, Math.min(l.az, l.bz), Math.max(l.az, l.bz), l.ax];
    if (u < u0 || u > u1) continue;
    const off = v - v0;
    if (Math.abs(off - 1) < 0.5 && Math.floor(u / 4) % 2 === 0) c.lerp(LANE, 0.55);
    else if (Math.abs(Math.abs(off) - 9) < 0.5) c.lerp(LANE, 0.35);
  }
}

/** East of the dried strait (the city's region), the open ground is the city's broken grey paving, not soil. */
const CITY_WEST = 620;
const LOT = new THREE.Color(PAL.cityLot);
const LOT_DARK = new THREE.Color(PAL.cityLotDark);
/** West of the dry canyon's line (the launch site's plateau), the open ground is its pale caliche, not soil. */
const PLATEAU_EAST = -605;

/** Scratch colour for the plateau's landforms. */
const GRAVEL = new THREE.Color();
/**
 * The colour of a ground triangle centred on (x, z), spanning heights lo..hi. Returns whether it is
 * a face of rock, whose beds the material draws (`CLIFF`); a dam's concrete face and the ground are not.
 */
export function groundColour(c: THREE.Color, x: number, z: number, lo: number, hi: number): boolean {
  const h = (lo + hi) / 2;
  const cliff = steepAt(x, z) || hi - lo > 2.2;
  const k = noise(x * 0.08, z * 0.08);
  const rock = cliff ? cliffGround(x, z) : undefined;
  if (cliff && DAM_FACE(x, z)) {
    c.copy(COL.concrete).lerp(COL.concreteDark, noise(x * 0.5, h * 0.3) * 0.35);
    return false;
  }
  // The quarry's and the mesa's cliffs show their own rock, in bands along the height.
  else if (rock) c.copy(GROUND[rock].base).lerp(GROUND[rock].dark, 0.35 + noise(x * 0.3, h * 0.5) * 0.5);
  // Below the old waterline the walls are bleached in bands; above it, bare red rock.
  else if (cliff && h < LEVEL.shore) c.copy(COL.tide).lerp(COL.rock, Math.max(0, Math.min(1, (h - LEVEL.shore) / 3 + 1)) * 0.5 + noise(x * 0.3, h * 0.6) * 0.2);
  else if (cliff) c.copy(COL.rock).lerp(COL.rockDark, noise(x * 0.3, z * 0.1 + h * 0.2));
  if (cliff) return true;
  // The unclimbable high ground: weathered rock, darker than anything walked on.
  if (highGround(x, z)) c.copy(COL.rockDark).lerp(COL.rock, k * 0.6);
  else {
    const at = surfaceAt(x, z);
    const ground = groundOf(at) ?? (at === "水路" || floorLevel(x, z) <= LEVEL.lakebed + 0.5 ? "mud" : undefined);
    if (ground) {
      c.copy(GROUND[ground].base).lerp(GROUND[ground].dark, GROUND[ground].mix(x, z, k));
      if (ground === "asphalt") laneMark(c, x, z);
    } else if (x > CITY_WEST) c.copy(LOT).lerp(LOT_DARK, noise(x * 0.25, z * 0.25) > 0.6 ? 0.75 : k * 0.4);
    else if (x < PLATEAU_EAST) {
      c.copy(GROUND.caliche.base).lerp(GROUND.caliche.dark, GROUND.caliche.mix(x, z, k));
      // The plateau's washes floored with the gravel the runoff left, its banks grown over with
      // scrub, so the ways the ground makes read from afar (terrain.ts, LANDFORMS).
      const f = landformAt(x, z);
      if (f < 0) c.lerp(GRAVEL.copy(GROUND.gravel.base).lerp(GROUND.gravel.dark, GROUND.gravel.mix(x, z, k)), -f * 0.7);
      else if (f > 0) c.lerp(GRAVEL.copy(GROUND.scrub.base).lerp(GROUND.scrub.dark, GROUND.scrub.mix(x, z, k)), f * 0.5);
    }
    else {
      c.copy(COL.sand).lerp(COL.dark, k > 0.62 ? 0.7 : k * 0.3);
      // The ground between the areas in broad patches of redder soil, so the basins read as clearings.
      if (at === "野") c.lerp(COL.rock, Math.max(0, noise(x * 0.015 + 3, z * 0.015) - 0.4) * 0.45);
      // Higher levels a touch lighter, so the steps read from afar.
      c.offsetHSL(0, 0, Math.max(-0.05, Math.min(0.05, h * 0.006)));
    }
  }
  return false;
}
