import { rain, facade } from "./rain";
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { SPOTS } from "../keep/sim/spots";
import type { Kind } from "../keep/sim/kinds";

// Keep stable post IDs for existing saves and server snapshots.
const positions = [
  [0, 13],
  [4, 10],
  [-14, 4],
  [14, -4],
  [4, 3],
  [5, -9],
  [0, -8],
  [-5, -13],
  [-5, 10],
  [9, 13],
  [-14, 8],
  [-10, 2],
  [-13, -8],
  [13, 4],
  [12, -12],
  [-4, 3],
  [0, -4],
  [9, -9],
  [-5, -9],
  [-9, 13],
  [-13, 12],
  [14, 10],
  [-14, 0],
  [-13, -13],
  [14, 0],
  [11, -2],
  [7, 0],
  [-2, -13],
  [3, -13],
];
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
const sun = new T.DirectionalLight(0xffd3be, 0.81);
sun.position.set(-34, 48, -19);
sun.castShadow = true;
Object.assign(sun.shadow.camera, { left: -32, right: 32, top: 32, bottom: -32, far: 115 });
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.normalBias = 0.08;
sun.shadow.bias = -0.00085;
scene.add(new T.HemisphereLight(0x9ebdff, 0x9990ce, 1.45), sun, cam);
const stone = 0xb6a59e,
  base = 0x7b82a4,
  trim = 0xf3bd58,
  blue = 0x25324e,
  ink = 0x203353;
let seed = 54;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const batch: T.BufferGeometry[] = [];
const cube = new T.BoxGeometry(),
  rock = new T.DodecahedronGeometry(1),
  cone = new T.ConeGeometry(1, 1, 7).toNonIndexed();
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
const vista = new T.TextureLoader().load("/alley/clouds.webp");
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
const tip = new T.CylinderGeometry(0.06, 1, 1, 12).toNonIndexed();
const urn = new T.CylinderGeometry(1, 0.65, 1, 12).toNonIndexed();
const leaf = new T.IcosahedronGeometry(1, 0);
const chalk = 0x5e5357,
  brass = 0xac7242;
function disc(x: number, y: number, z: number, r: number, h: number, c: number, geo = shaft) {
  shape(x, y, z, r, h, r, c, geo);
}
function circ(x: number, y: number, z: number, r: number, width: number, c: number) {
  shape(x, y, z, 1, 1, 1, c, new T.TorusGeometry(r, width, 5, 48).rotateX(Math.PI / 2).toNonIndexed());
}
function needle(x: number, y: number, z: number, r: number, h: number) {
  disc(x, y + h * 0.5, z, r, h, stone);
  for (const [v, s, col] of [
    [0.03, 1.14, base],
    [0.09, 1.1, trim],
    [0.83, 1.06, trim],
    [0.9, 1.22, stone],
    [0.96, 1.29, trim],
  ]) {
    disc(x, y + h * v, z, r * s, r * 0.19, col);
  }
  disc(x, y + h + r * 1.35, z, r * 1.29, r * 2.8, blue, tip);
  disc(x, y + h + r * 3.3, z, r * 0.23, r * 1.8, trim, tip);
  disc(x, y + h + r * 0.15, z, r * 1.18, 0.1, trim);
  disc(x, y + h + r * 1.92, z, r * 0.43, 0.14, trim);
  disc(x, y + h + r * 2.65, z, r * 0.18, 0.16, trim);
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    const rib = block
      .clone()
      .scale(0.045, 3.03 * r, 0.046)
      .rotateX(-0.411)
      .rotateY(a);
    shape(x + Math.sin(a) * r * 0.688, y + h + r * 1.35, z + Math.cos(a) * r * 0.688, 1, 1, 1, trim, rib);
  }
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    shape(x + Math.sin(a) * r, y + h * 0.6, z + Math.cos(a) * r, r * 0.18, h * 0.43, r * 0.09, ink, prism, a);
  }
}
// The distant city frames the court without affecting the playable floor.
for (let i = 0; i < 12; i++) {
  const a = i * 2.399,
    r = 36 + rand() * 29,
    x = r * Math.sin(a),
    z = r * Math.cos(a),
    y = rand() * 20 - 15;
  disc(x, y - 6, z, 5, 12, base, urn);
  disc(x, y, z, 5.3, 0.5, stone);
  for (let j = 0; j < 3; j++) needle(x + j * 2 - 2, y, z + rand() * 2, 1 + rand() * 0.6, 3 + rand() * 14);
}
for (const s of [-1, 1])
  for (let i = 0; i < 5; i++) {
    needle(s * (i * 4 + 2), -4, -24, 1.6, 12 + rand() * 8);
  }
for (let i = 0; i < 3; i++)
  shape(0, 10, -25, 1, 1, 1, trim, new T.TorusGeometry(14 + i * 0.61, i === 1 ? 0.23 : 0.065, 8, 120).toNonIndexed());
for (let i = 0; i < 48; i++) {
  const a = (i * Math.PI) / 24;
  shape(
    14.65 * Math.cos(a),
    10 + 14.65 * Math.sin(a),
    -25,
    0.17,
    i % 4 ? 0.32 : 1.4,
    0.3,
    trim,
    prism.clone().rotateZ(a - Math.PI / 2),
  );
}
const district = bake(false);
shape(0, -1.88, 0, 64, 3.65, 64, ink);
shape(0, -0.21, 0, 64.2, 0.16, 64.2, brass);
export const walls: T.Box3[] = [];
function pillar(x: number, y: number, z: number, r: number, h: number) {
  disc(x, y + h / 2, z, r, h, stone);
  for (const [v, s, col] of [
    [0.04, 1.4, base],
    [0.13, 1.28, trim],
    [0.85, 1.11, trim],
    [0.91, 1.36, chalk],
    [0.96, 1.48, trim],
  ]) {
    disc(x, y + h * v, z, r * s, h * 0.048, col);
  }
}
function wall(x: number, z: number, w: number, d: number, h: number) {
  walls.push(new T.Box3(new T.Vector3(x - w / 2, 0, z - d / 2), new T.Vector3(x + w / 2, h, z + d / 2)));
  facade(x, z, w, d, h);
  for (const [y, o, t, c] of [
    [0.28, 0.18, 0.56, chalk],
    [0.57, 0.16, 0.065, trim],
    [0.69, 0.09, 0.09, base],
    [h - 0.37, 0.09, 0.13, brass],
    [h - 0.2, 0.28, 0.24, stone],
    [h, 0.36, 0.16, trim],
    [h + 0.1, 0.28, 0.1, stone],
  ]) {
    shape(x, y, z, w + o, t, d + o, c);
  }
  const n = Math.ceil(Math.max(w, d) / 3.1),
    wide = w > d;
  for (let i = 0; i <= n; i++) {
    const t = (i / n - 0.5) * (Math.max(w, d) - 0.28);
    for (const s of [-1, 1]) {
      const px = x + (wide ? t : (s * w) / 2),
        pz = z + (wide ? (s * d) / 2 : t);
      shape(px, h / 2, pz, 0.32, h, 0.32, chalk);
      shape(px, h - 0.55, pz, 0.4, 0.12, 0.4, trim);
      shape(px, h + 0.22, pz, 0.24, 0.16, 0.24, brass);
      if (i % 2 === 0) shape(px, h + 0.48, pz, 0.12, 0.38, 0.12, trim, prism);
    }
  }
}
function tower(x: number, z: number, h: number) {
  walls.push(new T.Box3(new T.Vector3(x - 1.72, 0, z - 1.72), new T.Vector3(x + 1.72, h, z + 1.72)));
  needle(x, 0, z, 1.84, h);
  for (const side of [-1, 1]) {
    pillar(x + side * 1.32, 0, z + 1.32, 0.26, h * 0.89);
  }
  shape(x, h * 0.5, z + 1.85, 1.05, h * 0.59, 0.08, blue);
  for (const s of [-1, 1]) shape(x + 0.46 * s, h * 0.5, z + 1.91, 0.04, h * 0.59, 0.04, trim);
  shape(x, h * 0.46, z + 1.96, 0.34, 0.86, 0.09, trim, prism);
  shape(x, h * 0.46, z + 2, 0.46, 0.12, 0.09, trim, prism);
  shape(x, h * 0.29, z + 1.93, 0.85, 0.06, 0.05, trim);
}
function garden(x: number, z: number, h: number) {
  disc(x, h * 0.36, z, 0.13, h * 0.72, brass);
  for (let j = 0; j < 32; j++) {
    const y = rand(),
      r = (1 - y * 0.76) * h * 0.14;
    shape(
      x + r * (rand() - 0.5),
      h * (y * 0.7 + 0.39),
      z + r * (rand() - 0.5),
      r,
      h * 0.22,
      r,
      [0x195070, 0x208370, 0x70aa6a, 0xb1d774][Math.floor(y * 4)],
      leaf,
      rand() * 6,
    );
  }
  for (let j = 0; j < 30; j++) {
    const a = rand() * 6.28,
      d = rand() * 1.4;
    shape(
      x + d * Math.sin(a),
      0.18,
      z + d * Math.cos(a),
      0.26,
      rand() * 0.4 + 0.1,
      0.24,
      j % 3 ? 0x488e6c : 0x9067ce,
      leaf,
      a,
    );
  }
}
for (let i = 0; i < 4; i++) {
  const s = i % 2 ? 1 : -1;
  for (let j = -18; j <= 18; j += 3) {
    const x = i < 2 ? 20 * s : j,
      z = i < 2 ? j : 20 * s;
    disc(x, -2.5, z, 0.74, 4, stone, urn);
    disc(x, -2.1, z, 0.69, 0.14, trim);
    shape(x, -4.48, z, 0.44, 1.35, 0.44, trim, prism);
  }
}
shape(0, -1.3, 0, 41, 2.3, 41, base);
shape(0, -0.28, 0, 41.4, 0.22, 41.4, trim);
for (const s of [-1, 1]) {
  shape(s * 2.74, 0.005, 0, 0.046, 0.008, 38, brass);
  shape(0, 0.005, 2 + s * 2.74, 38, 0.008, 0.046, brass);
  tower(16 * s, -16, 8);
  tower(16 * s, 16, 6.2);
  tower(4.6 * s, 16, 6);
  wall(s * 10, 16, 9, 1.6, 3);
  wall(16 * s, -8.6, 1.6, 13, 3.5);
  wall(16 * s, 10, 1.6, 9, 3);
  wall(s * 8, -4, 2.3, 5, 2.7);
  wall(s * 8, 7, 6, 1.8, 2.1);
  tower(s * 8, -13, 9);
  wall(s * 4.8, -5.5, 5, 1.4, 3.5);
  pillar(s * 2.62, 0, -5.5, 0.39, 4.7);
  for (const z of [-5, 7, 12]) garden(11.7 * s, z + 0.5, 3.8 + rand() * 2);
  for (let j = -17; j <= 17; j += 3) if (Math.abs(j - 2) > 3) garden(18.5 * s, j, 3 + rand() * 5);
  for (const z of [-12, -7, 10, 14]) pillar(s * 16, 3, z, 0.34, 3.3);
  wall(s * 20, -9, 0.18, 21, 0.85);
  wall(s * 20, 12, 0.18, 15, 0.85);
}
wall(0, -16, 30, 1.6, 4.2);
for (let j = -4; j <= 4; j++) pillar(j * 3.5, 4.2, -16, 0.51, 4.8);
shape(0, 9.15, -16, 30, 0.4, 2, stone);
shape(0, 9.44, -16, 30, 0.16, 2.22, trim);
function arch(z: number, y: number, r: number) {
  for (const [w, col] of [
    [0.31, stone],
    [0.12, trim],
  ]) {
    const geo = new T.TorusGeometry(r + (w === 0.31 ? 0 : -0.28), w, 8, 40, Math.PI).toNonIndexed();
    shape(0, y, z, 1, 1, 1, col, geo);
  }
  shape(0, y + r, z + 0.23, 0.39, 0.81, 0.4, trim, prism);
}
arch(16, 4.3, 3.2);
arch(-5.5, 4.36, 2.64);
for (const z of [2, coreZ]) {
  for (const r of [2.55, 3.21, 3.53]) circ(0, 0.052, z, r, 0.033, trim);
  for (let j = 0; j < 16; j++) {
    const a = (j * Math.PI) / 8;
    shape(Math.sin(a) * 2.5, 0.056, z + Math.cos(a) * 2.5, 0.17, 0.01, j % 2 ? 0.36 : 1.03, brass, prism, a);
  }
}
for (let i = 0; i < 3; i++) disc(0, 0.095 + i * 0.12, coreZ, 3.5 - i * 0.22, 0.13, [base, trim, blue][i]);
circ(0, 0.38, coreZ, 2.86, 0.043, 0xffefad);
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
const halo = new T.MeshBasicMaterial({ color: 0xffdc81 });
const rings = Array.from({ length: 3 }, (_, i) => {
  const torus = new T.Mesh(new T.TorusGeometry(2.03 + 0.19 * i, 0.035, 8, 80), halo);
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
  dome.visible = district.visible = raid;
  scene.background = raid ? null : vista;
  if (!raid) {
    const aspect = innerWidth / innerHeight;
    vista.repeat.set(Math.min(1, aspect / 2), Math.min(1, 2 / aspect));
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
const models = new Map<string, T.BufferGeometry>();
const shell = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.52 });
const light = new T.MeshBasicMaterial({ color: 0xffef95 });
const auraGeo = new T.TorusGeometry(0.39, 0.014, 6, 36);
const foot = new T.CircleGeometry(0.63, 24);
const footMat = new T.MeshBasicMaterial({ color: 0x231937, opacity: 0.28, transparent: true, depthWrite: false });
// Each portrait projects a floating armored familiar. Batch rigid plates by type.
function armor(k: Kind, enemy: boolean) {
  const id = k + enemy;
  if (models.has(id)) return models.get(id)!;
  const color = { rifle: 0x375bb1, heavy: 0x93661c, charger: 0xe13623, drone: 0x13afa5, sniper: 0x8831b0, turret: 0x494289 }[
    k
  ];
  const dark = 0x201c38,
    accent = enemy ? 0xec3753 : 0x37f7ff;
  const owl = k === "drone",
    tank = k === "heavy",
    caster = k === "sniper" || k === "turret";
  if (!owl) {
    shape(0, 1.06, 0, 0.42, 0.55, 0.27, dark, rock);
    shape(0, 1.28, 0.04, 0.51, 0.34, 0.31, stone, prism);
    shape(0, 1.22, 0.31, 0.18, 0.2, 0.085, trim, prism);
    shape(0, 1.22, 0.36, 0.11, 0.14, 0.08, accent, prism);
    disc(0, 0.74, 0, 0.33, 0.16, trim);
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      shape(0.31 * Math.sin(a), 0.55, 0.28 * Math.cos(a), 0.21, 0.44, 0.11, i % 2 ? color : dark, prism, a);
    }
  } else shape(0, 1.29, 0, 0.68, 0.64, 0.52, stone, rock);
  shape(0, 1.68, 0, 0.33, 0.36, 0.32, dark, rock);
  shape(0, 1.82, -0.04, 0.37, 0.29, 0.34, owl ? stone : color, rock);
  shape(0, 1.85, 0.25, 0.12, 0.29, 0.13, trim, prism);
  shape(0, 1.95, 0.35, 0.06, 0.15, 0.05, accent, prism);
  for (const s of [-1, 1]) {
    const tilt = (a: number) => prism.clone().rotateZ(a * s);
    shape(s * 0.235, 1.64, 0.15, 0.16, 0.34, 0.17, stone, tilt(-0.31));
    shape(s * 0.32, 1.93, 0.04, 0.093, 0.4, 0.1, trim, tilt(-0.5));
    if (!owl) {
      shape(0.48 * s, 1.31, 0, tank ? 0.38 : 0.245, tank ? 0.45 : 0.24, 0.33, stone, tilt(-0.69));
      shape(0.49 * s, 1.29, 0.21, 0.21, 0.064, 0.12, trim, tilt(-0.55));
      shape(0.55 * s, 0.96, 0.08, 0.16, 0.32, 0.19, ink, tilt(0.22));
      shape(0.56 * s, 0.87, 0.2, 0.155, 0.21, 0.14, trim, prism);
      shape(0.56 * s, 0.85, 0.28, 0.14, 0.16, 0.14, color, prism);
    }
    if (tank) {
      shape(s * 0.72, 1.04, 0.4, 0.34, 0.67, 0.15, trim, prism);
      shape(s * 0.72, 1.04, 0.45, 0.28, 0.58, 0.15, blue, prism);
      shape(s * 0.72, 1.04, 0.54, 0.08, 0.27, 0.11, accent, prism);
    }
    if (owl || caster || k === "charger") {
      for (let j = 0; j < 4; j++) {
        shape(
          s * (0.87 - 0.063 * j),
          1.55 - j * 0.18,
          -0.21,
          0.115,
          0.6 - j * 0.055,
          0.15,
          j === 0 ? trim : j === 1 ? stone : color,
          tilt(-0.88 - j * 0.26),
        );
      }
    }
    if (k === "turret") shape(s * 0.81, 1.54, 0.31, 0.19, 0.39, 0.16, trim, prism);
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
  const eye = new T.Mesh(prism, light);
  eye.scale.set(0.125, 0.15, 0.06);
  eye.position.set(0, 1.63, 0.306);
  body.add(eye);
  const crown = new T.Mesh(auraGeo, halo);
  crown.rotation.x = 1.29;
  crown.position.y = 2.17;
  body.add(crown);
  const shadow = new T.Mesh(foot, footMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.078;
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
  return { g, body, eye, bar, fill };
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
crystal.scale.set(0.062, 0.117, 0.062);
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
glint.scale.setScalar(0.48);
glint.position.z = 0.061;
focusStone.add(glint);
const beacon = glint.clone();
beacon.scale.setScalar(7);
beacon.position.set(0, 3, coreZ + 1);
scene.add(beacon);
const pivot = new T.Group();
focusStone.add(pivot);
for (let j = 0; j < 3; j++) {
  const r = new T.Mesh(auraGeo, halo);
  r.rotation.x = j * 0.9;
  r.rotation.y = j * 0.73;
  r.scale.setScalar(0.36 + j * 0.044);
  pivot.add(r);
}
for (let j = 0; j < 8; j++) {
  const a = (j * Math.PI) / 4,
    m = new T.Mesh(prism, halo);
  m.position.set(0.15 * Math.cos(a), 0.15 * Math.sin(a), 0);
  m.scale.set(0.012, j % 2 ? 0.024 : 0.055, 0.012);
  m.rotation.z = a - Math.PI / 2;
  pivot.add(m);
}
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
