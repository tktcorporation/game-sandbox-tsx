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
const brass = 0xac7242;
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
// The star ring rises over the roofs beyond the core.
for (let j = -2; j <= 2; j++) needle(j * 4, -2, -29, 1.35, 7 + rand() * 6);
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
export const walls = blocks;
shape(0, -1.26, 0, 41, 2.48, 41, ink);
shape(0, -0.25, 0, 41.1, 0.09, 41.1, trim);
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
  fill.intensity = raid ? 1.22 : 4.6;
  sun.intensity = raid ? 0.46 : 2.25;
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
