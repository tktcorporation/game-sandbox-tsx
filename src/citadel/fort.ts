import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { rain, blocks, positions } from "./rain";
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { SPOTS } from "../keep/sim/spots";
import type { Kind } from "../keep/sim/kinds";

// Keep stable post IDs for existing saves and server snapshots.
export const posts = SPOTS.map(({ id }, i) => ({ id, x: positions[i][0], z: positions[i][1] }));
export const coreZ = -10;
export const scene = new T.Scene(),
  cam = new T.PerspectiveCamera(72, 1, 0.05, 220),
  overview = new T.OrthographicCamera(-40, 40, 30, -30, 0.1, 300);
export const renderer = new T.WebGLRenderer({ antialias: true });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.shadowMap.needsUpdate = true;
scene.background = new T.Color(0xcbe6ff);
scene.fog = new T.FogExp2(0xc2daff, 0.007);
const sun = new T.DirectionalLight(0xd7d6ff, 0.46);
sun.position.set(-34, 48, -19);
sun.castShadow = true;
Object.assign(sun.shadow.camera, { left: -32, right: 32, top: 32, bottom: -32, far: 115 });
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.normalBias = 0.08;
sun.shadow.bias = -0.00085;
const fill = new T.HemisphereLight(0x90b1ff, 0x9192ce, 1.22);
scene.add(fill, sun, cam);
const stone = 0xd8dccf,
  base = 0x2e4146,
  trim = 0xff6c24,
  blue = 0x213235,
  ink = 0x152127;
let seed = 54;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const batch: T.BufferGeometry[] = [];
const cube = new T.BoxGeometry();
const block = cube.toNonIndexed();
function shape(x: number, y: number, z: number, w: number, h: number, d: number, color: number, geo = block, rotation = 0) {
  const g = geo.clone().scale(w, h, d).rotateY(rotation).translate(x, y, z);
  const c = new T.Color(color),
    a = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < a.length; i += 3) c.toArray(a, i);
  g.setAttribute("color", new T.BufferAttribute(a, 3));
  g.deleteAttribute("uv");
  batch.push(g);
}
function bake(shadow: boolean) {
  const mesh = new T.Mesh(mergeGeometries(batch), new T.MeshStandardMaterial({ vertexColors: true, flatShading: false }));
  mesh.receiveShadow = mesh.castShadow = shadow;
  scene.add(mesh);
  batch.length = 0;
  return mesh;
}
// Blueprint grid under the orthographic planning view.
const grid = document.createElement("canvas");
grid.width = grid.height = 192;
const pen = grid.getContext("2d")!;
pen.fillStyle = "#121d22";
pen.fillRect(0, 0, 192, 192);
for (let i = 0; i < 192; i += 24) {
  pen.fillStyle = i ? "#1b2a30" : "#26373c";
  pen.fillRect(i, 0, 1, 192);
  pen.fillRect(0, i, 192, 1);
}
pen.fillStyle = "#698182";
pen.fillRect(0, 0, 5, 1);
pen.fillRect(0, 0, 1, 5);
pen.fillRect(188, 0, 4, 1);
pen.fillRect(0, 188, 1, 4);
const vista = new T.CanvasTexture(grid);
vista.wrapS = vista.wrapT = T.RepeatWrapping;
vista.colorSpace = T.SRGBColorSpace;
const cloudMap = new T.TextureLoader().load("/alley/clouds.webp");
cloudMap.colorSpace = T.SRGBColorSpace;
cloudMap.wrapS = T.MirroredRepeatWrapping;
// The panorama is authored in display space. Reconstruct a linear high-range
// source with a hot horizon and cooler diffuse radiance above the clouds.
const dome = new T.Mesh(
  new T.SphereGeometry(110, 48, 24),
  new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    uniforms: { clouds: { value: cloudMap } },
    vertexShader: `varying vec3 dir;void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `uniform sampler2D clouds;varying vec3 dir;
 void main(){
 vec3 d=normalize(dir);float a=atan(d.x,-d.z);
 vec2 uv=vec2(.478+a*.315,.262+asin(clamp(d.y,-1.,1.))*.88);
 vec3 sky=texture2D(clouds,uv).rgb;
 float sun=pow(max(dot(d,normalize(vec3(.12,.09,-1.))),0.),32.);
 vec3 c=sky*(.99+sun*1.89)+vec3(.045,.10,.225)*smoothstep(0.,.52,d.y);
 c=mix(vec3(.04,.038,.069),c,smoothstep(-.19,.015,d.y));
 gl_FragColor=vec4(mix(c,vec3(.025,.058,.14),smoothstep(.62,.96,d.y)),1.);
 }`,
  }),
);
dome.renderOrder = -1;
scene.add(dome);
const prism = new T.OctahedronGeometry(1);
const shaft = new T.CylinderGeometry(1, 1, 1, 16).toNonIndexed();
function disc(x: number, y: number, z: number, r: number, h: number, c: number, geo = shaft) {
  shape(x, y, z, r, h, r, c, geo);
}
function circ(x: number, y: number, z: number, r: number, width: number, c: number) {
  shape(x, y, z, 1, 1, 1, c, new T.TorusGeometry(r, width, 5, 48).rotateX(Math.PI / 2).toNonIndexed());
}
// Apartment blocks and rooftop tanks behind the playable streets.
for (const side of [-1, 1])
  for (let i = 0; i < 11; i++) {
    const x = (i - 5) * 6.5,
      z = side * (33 + rand() * 11),
      h = 3 + rand() * 8;
    shape(x, h / 2 - 1, z, 6.3, h + 2, 6, 0x3c4957);
    shape(x, h, z, 6.6, 0.22, 6.2, ink);
    if (i % 3 === 0) disc(x, h + 0.8, z, 1, 1.6, 0x747474);
    for (let j = 2; j < h - 0.5; j += 2.65)
      for (let t = -2; t <= 2; t += 2) shape(x + t, j, z - side * 3.02, 1.25, 1, 0.1, rand() < 0.33 ? 0xffb667 : ink);
  }
const district = bake(false);
export const walls = blocks;
shape(0, -1.26, 0, 41, 2.48, 41, ink);
shape(0, -0.25, 0, 41.1, 0.09, 41.1, trim);
for (const z of [coreZ]) {
  for (const r of [2.55, 3.21, 3.53]) circ(0, 0.052, z, r, 0.033, trim);
  for (let j = 0; j < 16; j++) {
    const a = (j * Math.PI) / 8;
    shape(Math.sin(a) * 2.5, 0.056, z + Math.cos(a) * 2.5, 0.17, 0.01, j % 2 ? 0.36 : 1.03, stone, block, a);
  }
}
for (let i = 0; i < 3; i++) disc(0, 0.095 + i * 0.12, coreZ, 3.5 - i * 0.22, 0.13, [base, trim, blue][i]);
circ(0, 0.38, coreZ, 2.86, 0.043, 0xf9be61);
bake(true);
export const drawRaid = rain(scene, renderer, cam, dome);
export const gem = new T.Mesh(
  new T.OctahedronGeometry(1.13),
  new T.MeshStandardMaterial({ color: 0x14ddff, emissive: 0x006cff, flatShading: true }),
);
gem.scale.y = 1.7;
gem.position.set(0, 3, coreZ);
scene.add(gem);
const glow = new T.PointLight(0x20faff, 34, 8);
glow.position.set(0, 2, coreZ);
scene.add(glow);
const halo = new T.MeshBasicMaterial({ color: 0x9afaf7 });
const rings = Array.from({ length: 3 }, (_, i) => {
  const torus = new T.Mesh(new T.TorusGeometry(1.65 + 0.19 * i, 0.024, 8, 80, 4.5), halo);
  scene.add(torus);
  return torus;
});
const dust = new T.BufferGeometry();
const motes = Float32Array.from({ length: 1152 }, () => rand() * 44 - 22);
dust.setAttribute("position", new T.BufferAttribute(motes, 3));
const stars = new T.Points(
  dust,
  new T.PointsMaterial({ color: 0xfff1ad, size: 0.055, transparent: true, depthWrite: false, blending: T.AdditiveBlending }),
);
scene.add(stars);
export function animateCourt(t: number, raid: boolean) {
  fill.intensity = raid ? 1.22 : 4.6;
  sun.intensity = raid ? 0.46 : 2.25;
  dome.visible = district.visible = raid;
  scene.background = raid ? null : vista;
  if (!raid) {
    const aspect = innerWidth / innerHeight;
    vista.repeat.set(aspect * 5, 5);
    vista.offset.set((1 - vista.repeat.x) / 2, (1 - vista.repeat.y) / 2);
  }
  dome.position.copy(cam.position);
  scene.fog = raid ? mist : null;
  rings.forEach((ring, i) => {
    ring.position.copy(gem.position);
    ring.rotation.set(0.4 + i * 0.65, t * 0.37 + i, Math.PI / 4);
  });
  stars.rotation.y = t * 0.033;
  stars.position.y = Math.sin(t * 0.25) * 3;
}
const mist = new T.FogExp2(0x655f87, 0.019);
const paints = new Map<number, T.Material>();
export function part(g: T.Object3D, x: number, y: number, z: number, w: number, h: number, d: number, c: number) {
  if (!paints.has(c)) paints.set(c, new T.MeshLambertMaterial({ color: c }));
  const m = new T.Mesh(cube, paints.get(c));
  m.scale.set(w, h, d);
  m.position.set(x, y, z);
  g.add(m);
  m.castShadow = false;
  return m;
}
const legs = new Map<string, T.BufferGeometry>();
const models = new Map<string, T.BufferGeometry>();
const shell = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.46, metalness: 0.18 });
const light = new T.MeshBasicMaterial({ color: new T.Color(5, 1.3, 0.09) });
const friendly = new T.MeshBasicMaterial({ color: new T.Color(0.1, 2, 2) });
const foot = new T.CircleGeometry(0.55, 24);
const footMat = new T.MeshBasicMaterial({ color: 0x05090c, opacity: 0.58, transparent: true, depthWrite: false });
const rounded = new RoundedBoxGeometry(1, 1, 1, 2, 0.16);
const joint = new T.SphereGeometry(1, 14, 9).toNonIndexed();
const hub = shaft.clone().rotateX(Math.PI / 2);
const rotor = new T.TorusGeometry(0.305, 0.054, 6, 24).rotateX(Math.PI / 2).toNonIndexed();
// Each static assembly is batched once. The visor remains separate for warning pulses.
function armor(k: Kind, enemy: boolean) {
  const id = k + enemy;
  if (models.has(id)) return models.get(id)!;
  const color = { rifle: stone, heavy: 0xeaaa2b, charger: 0xd34426, drone: stone, sniper: 0x5180a4, turret: 0x708259 }[k];
  const black = 0x141b24,
    steel = 0x68767a,
    stripe = enemy ? trim : 0x31eacc;
  const tank = k === "heavy",
    drone = k === "drone",
    turret = k === "turret",
    scope = k === "sniper";
  const plate = (x: number, y: number, z: number, w: number, h: number, d: number, c: number) =>
    shape(x, y, z, w, h, d, c, rounded);
  if (drone) {
    plate(0, 1.66, 0, 0.84, 0.43, 0.76, color);
    for (const a of [-1, 1])
      for (const b of [-1, 1]) {
        plate(0.43 * a, 1.7, 0.25 * b, 0.52, 0.08, 0.18, black);
        shape(0.645 * a, 1.73, 0.39 * b, 1, 1, 1, steel, rotor);
        disc(0.645 * a, 1.73, 0.39 * b, 0.084, 0.14, black);
        shape(0.645 * a, 1.74, 0.39 * b, 0.51, 0.02, 0.052, ink, block, a * 0.52);
      }
  } else if (turret) {
    disc(0, 0.14, 0, 0.63, 0.26, black);
    disc(0, 0.52, 0, 0.47, 0.65, color);
    disc(0, 0.98, 0, 0.33, 0.42, steel);
    for (let i = 0; i < 4; i++) disc(0, 0.85 + 0.09 * i, 0, 0.42, 0.042, black);
    disc(0, 1.31, 0, 0.58, 0.29, color);
    disc(0, 1.6, 0, 0.55, 0.32, black);
    shape(0, 1.8, 0, 0.57, 0.36, 0.57, color, joint);
  } else {
    const width = tank ? 0.96 : scope ? 0.54 : 0.73;
    for (const side of [-1, 1]) {
      const x = side * width * 0.32;
      const start = batch.length;
      plate(x, 0.11, 0.04, 0.3, 0.21, 0.46, black);
      plate(x, 0.31, 0, 0.24, 0.38, 0.26, color);
      plate(x, 0.52, 0, 0.27, 0.19, 0.28, black);
      plate(x, 0.53, 0.14, 0.19, 0.12, 0.05, steel);
      plate(x, 0.694, 0, 0.19, 0.29, 0.22, steel);
      plate(x, 0.33, 0.137, 0.16, 0.04, 0.018, steel);
      const limb = mergeGeometries(batch.splice(start));
      legs.set(id + side, limb);
      const arm = side * (width * 0.5 + 0.115);
      plate(arm, 1.15, 0, tank ? 0.36 : 0.24, tank ? 0.54 : 0.34, 0.43, color);
      plate(arm, 1.16, 0.22, 0.18, 0.068, 0.02, stripe);
      plate(arm, 0.736, 0.192, 0.15, 0.11, 0.032, steel);
      plate(arm, 0.736, 0.213, 0.11, 0.055, 0.014, black);
      plate(arm, 1.245, 0.218, 0.11, 0.025, 0.021, steel);
      for (const dx of [-1, 1]) shape(arm + dx * 0.072, 1.064, 0.21, 0.014, 0.035, 0.014, black, hub);
      plate(arm, 0.92, 0, 0.2, 0.31, 0.24, black);
      plate(arm, 0.736, 0.045, 0.22, 0.34, 0.31, color);
      plate(arm, 0.55, 0.093, 0.19, 0.16, 0.23, black);
    }
    plate(0, 0.836, 0, width * 0.8, 0.22, 0.34, black);
    plate(0, 1.124, 0, width, 0.44, 0.5, color);
    plate(0, 1.14, 0.25, 0.28, 0.19, 0.06, black);
    plate(0, 0.986, 0.239, width * 0.89, 0.045, 0.02, steel);
    for (const side of [-1, 1]) {
      plate(side * 0.236, 1.26, 0.254, 0.091, 0.032, 0.019, stripe);
      shape(side * 0.255, 1.076, 0.247, 0.022, 0.03, 0.022, steel, hub);
    }
    for (let i = 0; i < 3; i++) shape(0, 1.08 + i * 0.06, 0.282, 0.19, 0.018, 0.01, steel);
    disc(0, 1.38, 0, 0.16, 0.22, black);
    for (let i = 0; i < 3; i++) disc(0, 1.35 + i * 0.052, 0, 0.18, 0.021, steel);
    plate(0, 1.67, 0, scope ? 0.54 : 0.72, 0.47, 0.55, color);
    for (const side of [-1, 1]) {
      plate(0.35 * side, 1.65, 0, 0.085, 0.26, 0.23, black);
      if (k === "charger") shape(0.28 * side, 1.9, -0.15, 0.084, 0.11, 0.56, color, block, -side * 0.4);
    }
    if (scope || k === "rifle") {
      disc(-0.29, 1.99, -0.1, 0.017, 0.49, black);
      disc(-0.29, 2.22, -0.1, 0.026, 0.05, stripe);
    }
  }
  if (scope || drone) {
    shape(0, 1.63, 0.31, 0.245, 0.38, 0.245, black, hub);
    shape(0, 1.63, 0.5, 0.205, 0.04, 0.205, steel, hub);
    shape(0, 1.63, 0.526, 0.169, 0.025, 0.169, black, hub);
  } else if (!turret) {
    plate(0, 1.63, 0.257, 0.63, 0.246, 0.114, black);
    plate(0, 1.789, 0.28, 0.64, 0.045, 0.08, color);
    for (const side of [-1, 1]) plate(0.264 * side, 1.628, 0.319, 0.028, 0.096, 0.02, steel);
  }
  const geo = mergeGeometries(batch);
  batch.length = 0;
  models.set(id, geo);
  return geo;
}
export function bot(k: Kind, enemy: boolean) {
  const g = new T.Group(),
    body = new T.Group();
  g.add(body);
  body.add(new T.Mesh(armor(k, enemy), shell));
  const feet: T.Mesh[] = [];
  for (const side of [-1, 1]) {
    const limb = legs.get(k + enemy + side);
    if (limb) {
      const shoe = new T.Mesh(limb, shell);
      body.add(shoe);
      feet.push(shoe);
    }
  }
  const eye = new T.Mesh(rounded, enemy ? light : friendly);
  const lens = k === "drone" || k === "sniper";
  eye.scale.set(lens ? 0.225 : 0.36, 0.055, 0.032);
  eye.position.set(0, 1.63, lens ? 0.55 : k === "turret" ? 0.552 : 0.327);
  body.add(eye);
  const shadow = new T.Mesh(foot, footMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.012;
  g.add(shadow);
  if (k === "heavy") g.scale.setScalar(1.25);
  if (k === "charger") g.scale.setScalar(0.88);
  if (k === "drone") {
    g.scale.setScalar(0.73);
    shadow.visible = false;
  }
  const bar = new T.Group();
  bar.position.y = 2.52;
  bar.visible = false;
  g.add(bar);
  part(bar, 0, 0, 0, 1.7, 0.12, 0.05, ink);
  const fill = part(bar, 0, 0, 0.05, 1.62, 0.075, 0.04, 0xff4551);
  return { g, body, eye, bar, fill, feet };
}
const rayPaint = new T.MeshBasicMaterial({
  color: 0x9fffff,
  transparent: true,
  depthWrite: false,
  blending: T.AdditiveBlending,
});
const streak = new T.Mesh(cube, rayPaint);
streak.visible = false;
scene.add(streak);
export const focusStone = new T.Group();
cam.add(focusStone);
const crystal = new T.Mesh(prism, gem.material);
crystal.scale.set(0.04, 0.064, 0.04);
focusStone.add(crystal);
// Additive light is kept local to the active crystal.
const swatch = document.createElement("canvas");
swatch.width = swatch.height = 128;
const brush = swatch.getContext("2d")!;
const gradient = brush.createRadialGradient(64, 64, 0, 64, 64, 64);
gradient.addColorStop(0, "white");
gradient.addColorStop(0.19, "#65f6ff88");
gradient.addColorStop(0.63, "#5cdfff30");
gradient.addColorStop(1, "#329fff00");
brush.fillStyle = gradient;
brush.fillRect(0, 0, 128, 128);
const shine = new T.SpriteMaterial({
  map: new T.CanvasTexture(swatch),
  transparent: true,
  depthWrite: false,
  blending: T.AdditiveBlending,
});
const glint = new T.Sprite(shine);
glint.scale.setScalar(0.157);
glint.position.z = 0.061;
focusStone.add(glint);
const beacon = glint.clone();
beacon.scale.setScalar(4.5);
beacon.position.set(0, 3, coreZ + 1);
scene.add(beacon);
const pivot = new T.Group();
focusStone.add(pivot);
// Portable receiver matching the orange casing on the survey uniform.
const casing = new T.MeshStandardMaterial({ color: 0xea5e1c, roughness: 0.42 });
const rubber = new T.MeshStandardMaterial({ color: 0x202a30 });
const dial = new T.Mesh(new T.TorusGeometry(0.096, 0.018, 10, 40), rubber);
focusStone.add(dial);
for (let i = 0; i < 4; i++) {
  const rim = new T.Mesh(new T.TorusGeometry(0.097, 0.014, 8, 18, 1.24), casing);
  rim.rotation.z = (i * Math.PI) / 2;
  rim.position.z = 0.011;
  focusStone.add(rim);
}
for (let i = 0; i < 16; i++) {
  const a = (i * Math.PI) / 8,
    m = new T.Mesh(cube, halo);
  m.scale.set(0.003, i % 4 ? 0.007 : 0.02, 0.005);
  m.rotation.z = a;
  m.position.set(-Math.sin(a) * 0.076, Math.cos(a) * 0.076, 0.016);
  pivot.add(m);
}
for (const [x, y, w, h, m] of [
  [0, -0.235, 0.123, 0.32, rubber],
  [0, -0.144, 0.137, 0.116, casing],
  [0, -0.146, 0.105, 0.067, rubber],
  [0.053, 0.091, 0.018, 0.117, rubber],
] as const) {
  const part = new T.Mesh(rounded, m);
  part.position.set(x, y, m === rubber ? 0.014 : 0);
  part.scale.set(w, h, 0.053);
  focusStone.add(part);
}
for (let i = 0; i < 5; i++) part(focusStone, -0.038 + i * 0.019, -0.147, 0.044, 0.011, 0.036, 0.004, 0x68ffea);
const specks = new T.BufferGeometry();
const pos = new T.BufferAttribute(new Float32Array(3 * 120), 3);
specks.setAttribute("position", pos);
const sparks = new T.Points(
  specks,
  new T.PointsMaterial({ color: 0xffdf80, size: 0.11, depthWrite: false, blending: T.AdditiveBlending }),
);
sparks.frustumCulled = false;
scene.add(sparks);
let cursor = 0;
const bits = Array.from({ length: 120 }, () => ({ v: new T.Vector3(), life: 0 }));
export function cast(end: T.Vector3, impact: number) {
  const origin = focusStone.getWorldPosition(new T.Vector3());
  streak.position.lerpVectors(origin, end, 0.5);
  streak.lookAt(end);
  streak.scale.set(0.034, 0.034, origin.distanceTo(end));
  streak.visible = true;
  rayPaint.opacity = 0.94;
  for (let i = 0; i < impact; i++) {
    cursor = (cursor + 1) % bits.length;
    const b = bits[cursor];
    pos.setXYZ(cursor, end.x, end.y, end.z);
    b.v.randomDirection().multiplyScalar(1 + rand() * 6);
    b.life = 0.15 + rand() * 0.43;
  }
}
export function magic(dt: number, t: number) {
  pivot.rotation.set(0.34 * Math.sin(t), 0.42 * Math.cos(t), t);
  crystal.rotation.y = t * 2;
  rayPaint.opacity -= dt * 12;
  streak.visible = rayPaint.opacity > 0;
  bits.forEach((b, i) => {
    b.life -= dt;
    if (b.life <= 0) pos.setXYZ(i, 0, -50, 0);
    else {
      b.v.y -= dt * 7;
      pos.setXYZ(i, pos.getX(i) + b.v.x * dt, pos.getY(i) + b.v.y * dt, pos.getZ(i) + b.v.z * dt);
    }
  });
  pos.needsUpdate = true;
}
