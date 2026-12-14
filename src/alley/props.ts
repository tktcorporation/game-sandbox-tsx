import { weather } from "./materials";
import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { center, yaw, lot } from "./layout";

export const headlights: T.Vector3[] = [];
export const carStation = 24;
type Host = T.Object3D;
type Mat = T.Material;
const v = (x: number, y: number, z: number) => new T.Vector3(x, y, z);
const paint = (color: number, roughness = 0.65, metalness = 0) =>
  new T.MeshStandardMaterial({ color, roughness, metalness });
const rubber = paint(0x191b1c, 0.87),
  black = paint(0x171920, 0.32),
  chrome = paint(0xc6c7c4, 0.21, 0.77);
const steel = paint(0x65686c, 0.44, 0.54),
  gray = paint(0x343a3a),
  rust = paint(0x835537),
  cream = paint(0xc5c2ac);
const cube = new T.BoxGeometry();
function mesh(g: Host, geo: T.BufferGeometry, m: Mat, x = 0, y = 0, z = 0) {
  const a = new T.Mesh(geo, m);
  a.position.set(x, y, z);
  g.add(a);
  return a;
}
function box(g: Host, m: Mat, x: number, y: number, z: number, w: number, h: number, d: number, r = 0) {
  const a = mesh(g, r ? new RoundedBoxGeometry(w, h, d, 1, r) : cube, m, x, y, z);
  if (!r) a.scale.set(w, h, d);
  return a;
}
function pipe(g: Host, m: Mat, a: number[], b: number[], r: number, n = 6, r2 = r) {
  const from = new T.Vector3(...a),
    delta = new T.Vector3(...b).sub(from);
  const p = mesh(g, new T.CylinderGeometry(r2, r, delta.length(), n, 1, true), m);
  p.position.copy(from).addScaledVector(delta, 0.5);
  p.quaternion.setFromUnitVectors(v(0, 1, 0), delta.normalize());
  return p;
}
function disc(g: Host, m: Mat, x: number, y: number, z: number, r: number, d: number, n = 16) {
  const a = mesh(g, new T.CylinderGeometry(r, r, d, n), m, x, y, z);
  a.rotation.z = Math.PI / 2;
  return a;
}
function hoop(g: Host, m: Mat, x: number, y: number, z: number, r: number, d: number, n = 24) {
  const a = mesh(g, new T.TorusGeometry(r, d, 5, n), m, x, y, z);
  a.rotation.y = Math.PI / 2;
  return a;
}
function label(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!);
  const map = new T.CanvasTexture(c);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return new T.MeshStandardMaterial({ map, roughness: 0.45 });
}
// Contact penumbra under objects smaller than a GI cell.
const contactMaterial = (() => {
  const tile = document.createElement("canvas");
  tile.width = tile.height = 96;
  const ctx = tile.getContext("2d")!;
  const gradient = ctx.createRadialGradient(48, 48, 0, 48, 48, 48);
  gradient.addColorStop(0, "#09071bdf");
  gradient.addColorStop(0.48, "#09071b90");
  gradient.addColorStop(1, "#09071b00");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 96, 96);
  return new T.MeshBasicMaterial({
    map: new T.CanvasTexture(tile),
    depthWrite: false,
    transparent: true,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
})();
const plane = new T.PlaneGeometry().rotateX(-Math.PI / 2);
function contact(g: Host, x: number, z: number, w: number, d: number) {
  mesh(g, plane, contactMaterial, x, 0.003, z).scale.set(w, 1, d);
}
// A short, upright Japanese city car. Vary the width and shoulder radius along the body.
function car(parent: Host, parked?: T.Vector3) {
  const g = new T.Group();
  parent.add(g);
  g.position.set(center(carStation) + 0.45, 0, -carStation);
  g.rotation.y = yaw(carStation);
  if (parked) {
    g.position.copy(parked);
    g.rotation.y = 0;
  }
  contact(g, 0, 0, 2.76, 5.18);
  const silver = paint(0xc2c9c7, 0.24, 0.36);
  const glass = paint(0x26313a, 0.065, 0.34);
  const lamp = (color: number, emissiveIntensity: number) =>
    new T.MeshStandardMaterial({ color, emissive: color, emissiveIntensity, roughness: 0.15 });
  const warm = lamp(0xffd69b, 22),
    dim = lamp(0xffc980, 3),
    tail = lamp(0xef1807, 2),
    amber = paint(0xffb324, 0.26);
  // Closed convex elliptical sections with relatively flat panels.
  function shell(m: Mat, sections: number[][], power: number) {
    const pos: number[] = [],
      index: number[] = [];
    const shape = (t: number) => Math.sign(t) * Math.pow(Math.abs(t), power);
    const count = 36;
    sections.forEach(([z, base, top, w, taper], i) => {
      for (let j = 0; j < count; j++) {
        const angle = (j * 2 * Math.PI) / count,
          h = 0.5 + 0.5 * shape(Math.sin(angle));
        pos.push((w - h * taper) * shape(Math.cos(angle)), base + (top - base) * h, z);
        if (i) {
          const a = (i - 1) * count + j,
            b = (i - 1) * count + ((j + 1) % count);
          index.push(a, b, a + count, b, b + count, a + count);
        }
      }
    });
    const end = (sections.length - 1) * count;
    for (let j = 1; j < count - 1; j++) index.push(0, j + 1, j, end, end + j, end + j + 1);
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    geo.setAttribute("uv", new T.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
    geo.setIndex(index);
    geo.computeVertexNormals();
    mesh(g, geo, m);
  }
  shell(
    silver,
    [
      [-1.66, 0.27, 0.91, 0.61, 0.035],
      [-1.55, 0.23, 0.95, 0.721, 0.018],
      [-1.24, 0.22, 0.96, 0.742, 0.029],
      [0.52, 0.22, 0.94, 0.746, 0.024],
      [1.25, 0.23, 0.86, 0.734, 0.027],
      [1.54, 0.25, 0.78, 0.699, 0.066],
      [1.67, 0.28, 0.68, 0.576, 0.04],
    ],
    0.37,
  );
  shell(
    glass,
    [
      [-1.59, 0.85, 0.94, 0.682, 0.04],
      [-1.51, 0.85, 1.44, 0.688, 0.071],
      [-1.4, 0.85, 1.53, 0.695, 0.082],
      [-1.06, 0.855, 1.57, 0.704, 0.08],
      [0.11, 0.868, 1.549, 0.705, 0.081],
      [0.38, 0.86, 1.503, 0.706, 0.099],
      [0.957, 0.86, 0.92, 0.697, 0.076],
    ],
    0.24,
  );
  box(g, silver, 0, 1.538, -0.516, 1.22, 0.077, 1.786, 0.038);
  box(g, black, 0, 0.408, 1.662, 1.088, 0.207, 0.057, 0.027);
  box(g, black, 0, 0.664, 1.653, 0.79, 0.131, 0.05, 0.021);
  for (let i = 0; i < 4; i++) box(g, steel, 0, 0.351 + i * 0.041, 1.694, 0.985, 0.009, 0.006);
  box(g, chrome, 0, 0.69, 1.685, 0.82, 0.022, 0.01);
  box(g, chrome, 0, 0.654, 1.7, 0.122, 0.069, 0.026, 0.012);
  const plate = label(330, 165, (c) => {
    c.fillStyle = "#ffc94b";
    c.fillRect(0, 0, 330, 165);
    c.fillStyle = "#231b18";
    c.textAlign = "center";
    c.font = "bold 40px sans-serif";
    c.fillText("練 馬  ５８０", 165, 48);
    c.font = "bold 92px sans-serif";
    c.fillText("７２−０６", 174, 144, 260);
    c.font = "32px sans-serif";
    c.fillText("め", 26, 120);
  });
  for (const s of [-1, 1]) {
    box(g, plate, 0, 0.435, s * 1.706, 0.33, 0.165, 0.017);
    box(g, gray, s * 0.725, 0.245, 0, 0.041, 0.066, 1.66);
    for (const z of [-1.085, 1.075]) {
      contact(g, 0.68 * s, z, 0.56, 0.66);
      disc(g, rubber, s * 0.688, 0.277, z, 0.286, 0.178, 32);
      hoop(g, rubber, s * 0.77, 0.277, z, 0.223, 0.042, 32);
      disc(g, steel, s * 0.783, 0.277, z, 0.177, 0.013, 24);
      hoop(g, chrome, s * 0.791, 0.277, z, 0.164, 0.012);
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        box(g, chrome, s * 0.796, 0.277 + 0.098 * Math.sin(a), z + 0.098 * Math.cos(a), 0.015, 0.037, 0.139).rotation.x = -a;
      }
      disc(g, chrome, s * 0.802, 0.277, z, 0.051, 0.018);
    }
    pipe(g, silver, [s * 0.677, 0.913, 0.926], [s * 0.574, 1.534, 0.324], 0.04, 10);
    pipe(g, silver, [s * 0.68, 0.91, -1.55], [s * 0.557, 1.51, -1.366], 0.064, 10);
    for (const z of [-1.023, -0.224]) {
      box(g, black, s * 0.664, 1.202, z, 0.048, 0.646, 0.098).rotation.z = s * 0.14;
      box(g, steel, s * 0.746, 0.59, z, 0.005, 0.546, 0.008);
      box(g, chrome, s * 0.744, 0.836, z + 0.163, 0.035, 0.036, 0.146, 0.016);
    }
    box(g, chrome, 0.704 * s, 0.94, -0.29, 0.018, 0.02, 2.39);
    pipe(g, black, [s * 0.655, 1, 0.66], [s * 0.835, 1.056, 0.625], 0.032);
    box(g, silver, s * 0.852, 1.075, 0.638, 0.185, 0.104, 0.142, 0.051);
    box(g, glass, s * 0.852, 1.075, 0.567, 0.154, 0.083, 0.007);
    pipe(g, black, [s * 0.53, 0.966, 0.908], [s * 0.03, 0.974, 0.907], 0.01);
    box(g, black, 0.52 * s, 0.677, 1.581, 0.407, 0.212, 0.123, 0.053).rotation.y = s * 0.39;
    box(g, dim, 0.52 * s, 0.681, 1.605, 0.383, 0.182, 0.125, 0.057).rotation.y = s * 0.39;
    box(g, warm, 0.501 * s, 0.677, 1.662, 0.185, 0.121, 0.049, 0.024).rotation.y = s * 0.39;
    box(g, amber, 0.68 * s, 0.668, 1.599, 0.044, 0.103, 0.038).rotation.y = s * 0.39;
    headlights.push(g.localToWorld(v(0.501 * s, 0.69, 1.738)));
    box(g, tail, s * 0.591, 0.781, -1.63, 0.156, 0.317, 0.084, 0.036);
  }
}
function bicycle(g: Host, z: number) {
  const bike = new T.Group();
  g.add(bike);
  bike.position.set(2.38, 0.005, z);
  bike.rotation.z = -0.115;
  const wheel = 0.329,
    blue = paint(0x39444d, 0.33, 0.51);
  for (const t of [-0.542, 0.542]) {
    hoop(bike, rubber, 0, wheel, t, wheel - 0.02, 0.02, 36);
    hoop(bike, chrome, 0, wheel, t, wheel - 0.046, 0.011, 36);
    disc(bike, steel, 0, wheel, t, 0.03, 0.122);
    for (let j = 0; j < 22; j++) {
      const a = (j * 2 * Math.PI) / 22;
      pipe(
        bike,
        chrome,
        [j % 2 ? 0.044 : -0.044, wheel, t],
        [0, wheel + 0.28 * Math.cos(a), t + 0.28 * Math.sin(a)],
        0.00175,
        3,
      );
    }
    for (const s of [-1, 1]) {
      pipe(bike, blue, [s * 0.052, wheel, t], [s * 0.028, 0.787, t > 0 ? 0.395 : -0.149], 0.011);
    }
  }
  pipe(bike, blue, [0, 0.279, -0.05], [0, 0.736, 0.376], 0.021);
  pipe(bike, blue, [0, 0.279, -0.05], [0, 0.787, -0.149], 0.017);
  pipe(bike, chrome, [0, 0.787, -0.149], [0, 0.928, -0.172], 0.012);
  pipe(bike, blue, [0, 0.279, -0.05], [0, wheel, -0.542], 0.017);
  pipe(bike, chrome, [0, 0.739, 0.395], [0, 1.076, 0.315], 0.017);
  pipe(bike, chrome, [-0.264, 1.076, 0.315], [0.264, 1.076, 0.315], 0.013);
  box(bike, rubber, 0, 0.948, -0.177, 0.17, 0.063, 0.227, 0.03);
  disc(bike, steel, -0.05, 0.279, -0.05, 0.094, 0.024);
  for (const s of [-1, 1]) {
    pipe(bike, steel, [s * 0.086, 0.279, -0.05], [s * 0.086, 0.279 + 0.129 * s, -0.05], 0.013);
    box(bike, rubber, 0.117 * s, 0.279 + 0.129 * s, -0.05, 0.092, 0.027, 0.068);
    pipe(bike, rubber, [s * 0.25, 1.076, 0.315], [s * 0.25, 1.076, 0.173], 0.021);
  }
  for (let i = 0; i <= 6; i++) {
    const r = 0.154 + i * 0.006;
    for (const s of [-1, 1]) {
      box(bike, steel, 0, 0.739 + i * 0.04, 0.603 + r * s, r * 2, 0.006, 0.007);
      box(bike, steel, r * s, 0.739 + i * 0.04, 0.603, 0.007, 0.006, r * 2);
    }
  }
  for (let j = -5; j <= 5; j++)
    for (const s of [-1, 1]) {
      pipe(bike, steel, [s * 0.154, 0.739, 0.603 + j * 0.03], [s * 0.19, 0.979, 0.603 + j * 0.037], 0.0035, 4);
      pipe(bike, steel, [j * 0.03, 0.739, 0.603 + s * 0.154], [j * 0.037, 0.979, 0.603 + s * 0.19], 0.0035, 4);
    }
}
function compressor(g: Host, z: number, sticker: Mat) {
  const housing = weather("metal", 0xdedbc6),
    stand = weather("concrete", 0x958e83);
  contact(g, 2.58, z, 0.85, 1.58);
  const y = 0.378;
  box(g, housing, 2.574, y, z, 0.36, 0.594, 0.853, 0.032);
  for (const s of [-1, 1]) {
    box(g, stand, 2.584, 0.039, z + s * 0.284, 0.389, 0.078, 0.12);
    box(g, steel, 2.58, 0.081, z + s * 0.284, 0.338, 0.012, 0.111);
  }
  disc(g, gray, 2.392, y, z - 0.099, 0.248, 0.02, 36);
  for (let i = 0; i < 4; i++) {
    const a = (Math.PI * i) / 2 + 0.29;
    const fan = box(g, black, 2.373, y + 0.136 * Math.cos(a), z - 0.099 + 0.136 * Math.sin(a), 0.016, 0.208, 0.092);
    fan.rotation.x = a + 0.34;
  }
  disc(g, rubber, 2.356, y, z - 0.099, 0.056, 0.018);
  for (let j = 0; j < 10; j++) hoop(g, cream, 2.352, y, z - 0.099, 0.052 + j * 0.022, 0.0034, 24);
  for (let j = 0; j < 6; j++) {
    const a = (j * Math.PI) / 6;
    box(g, cream, 2.347, y, z - 0.099, 0.008, 0.502, 0.007).rotation.x = a;
  }
  for (let i = 0; i < 9; i++) box(g, gray, 2.526, 0.186 + i * 0.038, z + 0.427, 0.164, 0.015, 0.008);
  box(g, steel, 2.392, y, z + 0.198, 0.008, 0.572, 0.006);
  box(g, sticker, 2.391, 0.551, z + 0.309, 0.008, 0.103, 0.171).scale.z *= g.scale.x;
  for (let j = 0; j < 2; j++) {
    const a = z + 0.5 + 0.043 * j;
    pipe(g, rust, [2.65, 0.2 + 0.12 * j, z + 0.39], [2.65, 0.2 + 0.12 * j, a], 0.015);
    pipe(g, cream, [2.65, 0.2 + 0.12 * j, a], [2.65, 1.75, a], 0.021);
    pipe(g, cream, [2.65, 1.75, a], [4.73, 1.75, a], 0.021);
  }
  for (let i = 0; i < 3; i++) box(g, steel, 2.696, 0.374 + i * 0.512, z + 0.521, 0.154, 0.024, 0.117);
}
function pots(parent: Host, placeLot: typeof lot) {
  let seed = 525;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pots = [0xad603b, 0x78452e, 0x965132, 0x827565, 0x475e62, 0xbca586].map((c) => paint(c, 0.81));
  const soil = paint(0x2d241b);
  const leaves = [0x21562f, 0x487035, 0x547f46, 0x6d892f, 0x2e4921, 0x789349, 0x456937].map((c) => {
    const m = paint(c, 0.52);
    m.side = T.DoubleSide;
    return m;
  });
  const petals = [0xe89eb3, 0x8995db, 0xa664a1, 0xf9e3d0].map((c) => paint(c));
  const bud = new T.IcosahedronGeometry(0.016);
  function plant(g: Host, z: number) {
    const h = 0.1 + rand() * 0.204,
      r = h * 0.534 + 0.035,
      x = 2.537 + (rand() - 0.5) * 0.093;
    contact(g, x, z, r * 3.2, r * 3.2);
    const pot = pots[Math.floor(rand() * pots.length)];
    mesh(g, new T.CylinderGeometry(r, r * 0.743, h, 18), pot, x, h * 0.5, z);
    mesh(g, new T.CylinderGeometry(r * 1.065, r * 1.04, h * 0.14, 18), pot, x, h * 0.885, z);
    mesh(g, new T.CylinderGeometry(r * 0.94, r * 0.94, 0.011, 18), soil, x, h - 0.002, z);
    const broad = rand() > 0.4,
      flower = rand() > 0.59,
      petal = petals[Math.floor(rand() * 4)];
    const tip = h * (1.6 + rand() * 1.88);
    for (let j = 0; j < 4; j++) {
      const c = rand() * Math.PI * 2;
      const a = x + 0.47 * r * Math.cos(c),
        b = z + 0.47 * r * Math.sin(c),
        top = tip * (0.69 + rand() * 0.31);
      pipe(g, leaves[0], [x, h, z], [a, top, b], 0.005, 4);
      if (flower)
        for (let n = 0; n < 11; n++)
          mesh(g, bud, petal, a + 0.062 * (rand() - 0.5), top + 0.062 * (rand() - 0.5), b + 0.062 * (rand() - 0.5));
      const points: number[] = [];
      for (let i = 0; i < 12; i++) {
        const angle = i * 2.399 + c,
          t = i / 12,
          dx = Math.cos(angle),
          dz = Math.sin(angle);
        const start = v(x + (a - x) * t, h + (top - h) * t, z + (b - z) * t);
        const len = r * (0.8 + rand()) * (1 - 0.47 * t);
        const end = start.clone().addScaledVector(v(dx, rand() * (broad ? 0.75 : 1.8) - 0.4, dz), len);
        const mid = start.clone().lerp(end, 0.5);
        mid.y += 0.26 * len;
        const side = v(-dz, -0.14, dx).multiplyScalar((broad ? 0.28 : 0.095) * len);
        for (const sign of [-1, 1]) {
          const rim = mid.clone().addScaledVector(side, sign);
          for (const pt of [start, mid, rim, rim, mid, end]) points.push(pt.x, pt.y, pt.z);
        }
      }
      const geo = new T.BufferGeometry();
      geo.setAttribute("position", new T.Float32BufferAttribute(points, 3));
      geo.setAttribute("uv", new T.Float32BufferAttribute(new Float32Array((points.length / 3) * 2), 2));
      geo.computeVertexNormals();
      mesh(g, geo, leaves[Math.floor(rand() * leaves.length)]);
    }
  }
  for (const [s, side, start, count] of [
    [-6, 1, -2, 6],
    [-6, -1, -3, 3],
    [3, 1, -2.6, 9],
    [3, -1, 0.12, 3],
    [3, -1, -3.44, 3],
    [12, 1, -2, 7],
    [12, -1, -1.5, 5],
    [21, -1, -1.4, 4],
    [30, 1, -1.6, 4],
    [39, 1, 0.01, 3],
  ]) {
    const g = placeLot(parent, s, side);
    for (let j = 0; j < count; j++) plant(g, start + j * 0.422);
  }
}
export function props(parent: T.Group, placeLot = lot, parked?: T.Vector3) {
  headlights.length = 0;
  car(parent, parked);
  const sticker = label(218, 116, (c) => {
    c.fillStyle = "#ecdcbc";
    c.fillRect(0, 0, 218, 116);
    c.fillStyle = "#184673";
    c.fillRect(0, 0, 218, 34);
    c.fillStyle = "#ffffff";
    c.font = "bold 22px sans-serif";
    c.fillText("エアコン  室外機", 10, 25);
    c.fillStyle = "#313434";
    c.font = "13px sans-serif";
    c.fillText("50/60 Hz   100V   2011年製", 9, 55);
    for (let n = 0; n < 4; n++) c.fillRect(9, 64 + n * 12, 186 - n * 7, 4);
  });
  for (const [s, side, z] of [
    [3, -1, -0.65],
    [3, 1, -3.54],
    [12, 1, -3.19],
    [12, -1, 0.87],
    [21, 1, 0.47],
    [-6, -1, 0.59],
    [30, -1, -0.64],
  ])
    compressor(placeLot(parent, s, side), z, sticker);
  bicycle(placeLot(parent, 12, -1), -3.07);
  pots(parent, placeLot);
}
