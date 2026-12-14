import * as T from "three";
import { lots, lot, center, yaw } from "./layout";
import { weather } from "./materials";

type Material = T.MeshStandardMaterial;
const cube = new T.BoxGeometry();
const pipe = new T.CylinderGeometry(1, 1, 1, 8);
function piece(
  g: T.Object3D,
  m: Material,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  geo: T.BufferGeometry = cube,
) {
  const obj = new T.Mesh(geo, m);
  obj.position.set(x, y, z);
  obj.scale.set(w, h, d);
  g.add(obj);
  return obj;
}
function group(g: T.Object3D, x: number, y: number, z: number, angle = 0) {
  const l = new T.Group();
  l.position.set(x, y, z);
  l.rotation.y = angle;
  g.add(l);
  return l;
}
function painted(w: number, h: number, paint: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  paint(canvas.getContext("2d")!);
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}
// Light fades behind the curtain pleats and at the bottom, where the sill blocks the interior.
function pane(lit: number) {
  const texture = painted(256, 256, (c) => {
    const wash = c.createRadialGradient(125, 49, 7, 136, 87, 197);
    wash.addColorStop(0, lit ? "#fffbe9" : "#afc3d4");
    wash.addColorStop(0.42, lit ? "#ffe6bb" : "#7c8991");
    wash.addColorStop(1, lit ? "#99725b" : "#373331");
    c.fillStyle = wash;
    c.fillRect(0, 0, 256, 256);
    for (let j = 0; j < 256; j++) {
      const a = j * 0.35 + Math.cos(j * 0.11);
      c.fillStyle = "rgba(38,22,17," + (0.1 + 0.08 * Math.sin(a) + 0.045 * Math.sin(a * 2)) + ")";
      c.fillRect(j, 0, 1, 256);
    }
    c.fillStyle = "#170c0940";
    c.fillRect(0, 0, 256, 14);
    c.fillStyle = "#28150e3d";
    c.fillRect(214, 0, 42, 256);
    if (lit === 1) {
      c.filter = "blur(8px)";
      c.fillStyle = "#23170d99";
      c.fillRect(0, 180, 98, 90);
      c.fillRect(25, 139, 30, 45);
    }
  });
  return new T.MeshStandardMaterial(
    lit
      ? {
          map: texture,
          color: 0x665751,
          emissive: lit === 1 ? 0xff944a : 0xffba76,
          emissiveMap: texture,
          emissiveIntensity: lit === 1 ? 2.7 : 1.38,
          roughness: 0.32,
        }
      : { map: texture, color: 0x617288, roughness: 0.19, metalness: 0.28 },
  );
}
function enamel(n: number) {
  const tex = painted(256, 192, (c) => {
    c.fillStyle = ["#14554c", "#155177", "#22435b"][n % 3];
    c.fillRect(0, 0, 256, 192);
    c.strokeStyle = "#cfd0bc";
    c.lineWidth = 3;
    c.strokeRect(6, 6, 244, 180);
    c.textAlign = "center";
    c.fillStyle = "#f8efda";
    c.font = "bold 34px sans-serif";
    c.fillText("夕 凪 二 丁 目", 128, 55);
    c.font = "bold 80px sans-serif";
    c.fillText("7−" + (n + 2), 128, 150);
    c.fillStyle = "#7c7c70";
    for (const x of [15, 241])
      for (const y of [15, 177]) {
        c.beginPath();
        c.arc(x, y, 5, 0, Math.PI * 2);
        c.fill();
      }
  });
  return new T.MeshStandardMaterial({ map: tex, roughness: 0.39 });
}

// Positive X runs into the property. Surfaces facing the street are on the negative X side.
export function houses(parent: T.Group, parcels = lots, placeLot = lot) {
  const frames = [0x332a24, 0x584b3b, 0x403d3e].map((c) => weather("metal", c));
  const plasters = [0xe0d7c4, 0xbdb5a3, 0xd4c8ae, 0xadb2ad, 0xd4cbbf].map((c) => weather("stucco", c));
  const blocks = [0xada99d, 0x97968d, 0xb9b5aa, 0xa6a49b].map((c) => weather("concrete", c));
  const earth = weather("concrete", 0x5c5a53),
    moss = weather("moss", 0x888575);
  const timber = weather("timber", 0x4a3524),
    wood = weather("wood", 0x593927),
    ash = weather("wood", 0x76614a);
  const tile = weather("tile", 0x42474d),
    ridge = weather("tile", 0x525860),
    rust = weather("tile", 0x834933);
  const gutter = weather("metal", 0x53483f),
    steel = weather("metal", 0x989493);
  const shadow = weather("metal", 0x1f1c1a);
  const panes = [pane(0), pane(1), pane(2)];
  const bulb = new T.MeshStandardMaterial({ color: 0xffefce, emissive: 0xffad58, emissiveIntensity: 6 });
  function window(g: T.Group, z: number, y: number, w: number, h: number, light: number, m: Material, slats = false) {
    const k = w > 2.8 ? 4 : 2;
    piece(g, shadow, -0.022, y, z, 0.048, h + 0.12, w + 0.12);
    for (let i = 0; i < k; i++) {
      const p = z - w * 0.5 + (w * (i + 0.5)) / k;
      piece(g, panes[light], -0.053, y, p, 0.022, h, w / k);
      piece(g, m, -0.079, y, p - (w / k) * 0.5, 0.055, h, 0.047);
      if (slats) piece(g, m, -0.079, y, p, 0.055, h, 0.024);
    }
    piece(g, m, -0.079, y, z + w * 0.5, 0.055, h, 0.05);
    for (const v of [-0.5, 0.5, -0.12]) piece(g, m, -0.083, y + v * h, z, 0.068, 0.045, w + 0.075);
    if (slats) for (const v of [0.17, -0.31]) piece(g, m, -0.077, y + v * h, z, 0.043, 0.019, w);
    piece(g, m, -0.103, y - h * 0.5 - 0.042, z, 0.206, 0.064, w + 0.21);
    piece(g, shadow, -0.105, y + h * 0.5 + 0.096, z, 0.22, 0.04, w + 0.27);
  }
  function fence(g: T.Group, n: number, side: number, close: boolean) {
    const boarded = n % 3 === 1;
    const levels = 4 + (n % 4),
      length = 6.02;
    const h = boarded ? 1.53 : levels * 0.2;
    piece(g, earth, 2.95, h * 0.5, -1.49, 0.15, h, length + 0.04);
    if (boarded) {
      piece(g, moss, 2.93, 0.18, -1.49, 0.206, 0.36, length);
      for (let i = 0; i < 36; i++)
        piece(g, (i + n) % 4 ? wood : ash, 2.838, 0.945, -4.42 + (i * length) / 36, 0.071, 1.17, 0.16);
      for (let i = 0; i <= 5; i++) piece(g, wood, 2.789, 0.97, -4.44 + i * 1.18, 0.092, 1.28, 0.097);
      for (const y of [0.48, 1.36]) piece(g, timber, 2.78, y, -1.49, 0.057, 0.082, length);
    } else {
      for (let row = 0; row < levels; row++) {
        const count = close ? 15 : 1;
        for (let i = 0; i < count; i++) {
          const z = -4.5 + (length * (i + 0.5)) / count;
          const mat = row === 0 ? moss : blocks[(n + (((i * 7 + row * 2) % 11) % 2)) % 4];
          if (row === levels - 1 && i % 3 === 1) {
            // Recessed perforated breeze blocks.
            piece(g, shadow, 2.87, 0.1 + row * 0.2, z, 0.03, 0.19, 0.394);
            for (const d of [-1, 1]) {
              piece(g, mat, 2.847, 0.1 + row * 0.2, z + d * 0.17, 0.057, 0.193, 0.051);
              piece(g, mat, 2.847, 0.1 + row * 0.2 + 0.075 * d, z, 0.057, 0.044, 0.3);
              piece(g, mat, 2.847, 0.1 + row * 0.2, z + d * 0.066, 0.059, 0.032, 0.202).rotation.x = d * 0.69;
            }
          } else piece(g, mat, 2.928, 0.1 + row * 0.2, z, 0.209, 0.193, length / count - 0.006);
        }
      }
    }
    piece(g, boarded ? tile : blocks[1], 2.926, h + 0.048, -1.49, 0.29, 0.095, length + 0.08);
    piece(g, blocks[n % 4], 2.928, 0.578, 4.08, 0.206, 1.156, 0.92);
    piece(g, blocks[1], 2.92, 1.196, 4.08, 0.26, 0.08, 0.94);
    for (const z of [1.52, 3.69]) {
      piece(g, blocks[n % 4], 2.915, 0.786, z, 0.345, 1.57, 0.349);
      piece(g, blocks[1], 2.914, 1.608, z, 0.409, 0.084, 0.434);
      piece(g, moss, 2.914, 0.104, z, 0.354, 0.21, 0.361);
    }
    piece(g, gutter, 2.71, 1.13, 1.52, 0.105, 0.255, 0.292);
    piece(g, shadow, 2.652, 1.188, 1.52, 0.021, 0.033, 0.238);
    piece(g, steel, 2.649, 1.207, 1.52, 0.046, 0.015, 0.256);
    piece(g, shadow, 2.73, 1.348, 3.69, 0.066, 0.159, 0.1);
    piece(g, steel, 2.69, 1.31, 3.69, 0.025, 0.022, 0.031);
    if (close) {
      const sign = piece(g, enamel(n), 2.725, 1.419, 1.52, 0.018, 0.192, 0.256);
      sign.scale.z *= side;
    }
    if (n % 3 === 0) {
      piece(g, frames[1], 2.943, 0.567, 2.602, 0.067, 0.05, 1.84);
      for (const h of [0.15, 0.94]) piece(g, gutter, 2.946, h, 2.602, 0.071, 0.056, 1.84);
      for (let i = 0; i <= 16; i++) piece(g, gutter, 2.948, 0.55, 1.703 + i * 0.112, 0.038, 0.892, 0.034);
    }
    if (n % 2) {
      piece(g, gutter, 2.914, 1.67, 1.52, 0.24, 0.046, 0.25);
      piece(g, bulb, 2.914, 1.775, 1.52, 0.162, 0.17, 0.169);
      piece(g, gutter, 2.914, 1.885, 1.52, 0.243, 0.05, 0.25);
    }
  }
  // Gables are a prism under two pitched eaves. Raised ceramic rolls run
  // downslope while shallow, overlapping tile lips break the specular highlight.
  function roof(g: T.Group, y: number, across: boolean, n: number, wall: Material, close: boolean) {
    const r = group(g, 3.6, y, 0, across ? Math.PI / 2 : 0);
    const a = [0.327, 0.388, 0.25, 0.43][n % 4],
      half = across ? 3.88 : 3.6,
      span = across ? 7.2 : 7.76;
    const top = half * Math.tan(a),
      mat = n % 5 === 3 ? rust : tile;
    const tri = new T.Shape();
    tri.moveTo(-half, 0);
    tri.lineTo(0, top);
    tri.lineTo(half, 0);
    tri.closePath();
    const gable = new T.ExtrudeGeometry(tri, { bevelEnabled: false, depth: span });
    piece(r, wall, 0, 0, -span * 0.5, 1, 1, 1, gable);
    for (const s of [-1, 1]) {
      const slope = group(r, 0, top, 0);
      slope.rotation.z = -s * a;
      const len = (half + (across ? 0.35 : 0.66)) / Math.cos(a),
        wide = span + (across ? 1.08 : 0.67);
      piece(slope, timber, (s * len) / 2, -0.045, 0, len, 0.11, wide);
      piece(slope, mat, (s * len) / 2, 0.046, 0, len, 0.084, wide + 0.086);
      for (const d of [-1, 1]) {
        piece(slope, wood, (s * len) / 2, -0.038, (d * wide) / 2, len, 0.186, 0.108);
        piece(slope, mat, (s * len) / 2, 0.107, d * (wide / 2 + 0.049), len + 0.08, 0.101, 0.146);
      }
      piece(slope, mat, s * len, 0.02, 0, 0.131, 0.176, wide + 0.21);
      if (close || s === -1 || across) {
        for (let i = 0; i <= 28; i++) {
          const roll = piece(slope, mat, s * len * 0.5, 0.098, wide * (i / 28 - 0.5), 0.066, len + 0.09, 0.068, pipe);
          roll.rotation.z = Math.PI / 2;
        }
        for (let i = 1; i <= 14; i++) piece(slope, mat, (s * len * i) / 14, 0.106, 0, 0.034, 0.042, wide);
      }
      piece(slope, gutter, s * (len + 0.1), -0.023, 0, 0.16, 0.145, wide + 0.11);
    }
    for (let j = 0; j < 3; j++) piece(r, mat, 0, top + 0.12 + j * 0.063, 0, 0.34 - j * 0.063, 0.065, span + 1.18);
    piece(r, ridge, 0, top + 0.31, 0, 0.104, span + 1.26, 0.105, pipe).rotation.x = Math.PI / 2;
    for (const s of [-1, 1]) piece(r, mat, 0, top + 0.245, s * (span / 2 + 0.57), 0.303, 0.39, 0.202);
    const drainZ = across ? -3.9 : -3.53;
    const drainX = across ? 0.19 : -0.114;
    piece(g, gutter, drainX, (y - 0.45) / 2, drainZ, 0.052, y - 0.45, 0.052, pipe);
    const bend = piece(g, gutter, drainX - 0.324, y - 0.343, drainZ, 0.052, 0.73, 0.052, pipe);
    bend.rotation.z = 1.21;
    for (const h of [0.46, 1.99, 3.15, 5.11]) piece(g, steel, drainX, h, drainZ, 0.065, 0.031, 0.065, pipe);
  }
  function balcony(g: T.Group, z: number, w: number, y: number, m: Material, type: number) {
    const base = y - 0.976;
    piece(g, m, -0.497, base, z, 1.03, 0.127, w);
    piece(g, steel, -1.022, base - 0.05, z, 0.049, 0.065, w);
    for (const s of [-1, 1]) {
      piece(g, m, -0.5, base + 0.977, z + s * (w * 0.5 - 0.018), 0.995, 0.051, 0.045);
      piece(g, m, -0.529, base - 0.292, z + s * (w * 0.5 - 0.15), 1.01, 0.049, 0.068).rotation.z = -0.46;
      piece(g, m, -0.94, base + 1.357, z + s * (w * 0.5 - 0.08), 0.052, 2.65, 0.052);
    }
    if (type === 1) piece(g, blocks[0], -0.955, base + 0.438, z, 0.119, 0.867, w);
    else for (let i = 0; i <= 24; i++) piece(g, m, -0.988, base + 0.53, z + w * (i / 24 - 0.5), 0.034, 0.9, 0.031);
    piece(g, m, -0.988, base + 0.977, z, 0.082, 0.065, w + 0.11);
    piece(g, steel, -0.802, base + 1.894, z, 0.018, w + 0.19, 0.018, pipe).rotation.x = Math.PI / 2;
    piece(g, m, -0.631, base + 2.506, z, 1.3, 0.054, w + 0.173).rotation.z = 0.086;
  }
  for (const [i, s] of parcels.entries())
    for (const side of [-1, 1]) {
      const n = i * 2 + (side === 1 ? 1 : 0);
      const close = s >= -6 && s <= 30;
      const site = placeLot(parent, s, side);
      const x = 4.7;
      // The tangents of neighbouring properties separate on the outside
      // of the bend. A short garden return closes the seam between fences.
      if (i > 0 && placeLot === lot) {
        const prev = parcels[i - 1],
          theta = yaw(prev);
        const end = new T.Vector3(
          center(prev) + side * 2.93 * Math.cos(theta) - 4.46 * Math.sin(theta),
          0,
          -prev - side * 2.93 * Math.sin(theta) - 4.46 * Math.cos(theta),
        );
        site.updateMatrix();
        end.applyMatrix4(site.matrix.clone().invert());
        const dz = end.z - 4.46,
          dx = end.x - 2.93;
        if (dz > 0.01) {
          const seam = group(site, 2.93 + 0.5 * dx, 0, 4.46 + 0.5 * dz, Math.atan2(dx, dz));
          const l = Math.hypot(dx, dz);
          piece(seam, moss, 0, 0.49, 0, 0.207, 0.98, l + 0.03);
          piece(seam, blocks[1], 0, 1.02, 0, 0.257, 0.082, l + 0.04);
          piece(seam, earth, 5, -0.21, 0, 10.15, 0.4, l + 3.5);
        }
      }
      const g = group(site, x, 0, 0);
      const h = [5.67, 5.98, 5.82, 6.16, 5.55][n % 5],
        story = h * 0.505;
      const m = frames[n % 3],
        upper = plasters[(n + 2) % 5],
        lower = n % 4 === 2 ? wood : plasters[n % 5];
      piece(site, earth, 8.1, -0.151, 0, 10.6, 0.3, 9.35);
      piece(site, blocks[0], 3.91, 0.026, 2.596, 2.286, 0.056, 1.97);
      piece(g, blocks[1], 3.6, 0.223, 0, 7.214, 0.446, 7.77);
      piece(g, lower, 3.6, (story + 0.446) / 2, 0, 7.2, story - 0.446, 7.76);
      const setback = [0.64, 0.17, 0, 0.84, 0.02, 0][n % 6];
      const loft = group(g, setback, 0, 0);
      piece(loft, upper, 3.6, (story + h) / 2, 0, 7.2, h - story, 7.76);
      if (n % 3 !== 1) {
        for (const z of [-3.84, 1.48, 3.84]) {
          piece(g, wood, -0.026, story * 0.5 + 0.16, z, 0.106, story - 0.33, 0.106);
          piece(loft, wood, -0.026, (h + story) / 2, z, 0.106, h - story, 0.106);
        }
        for (const y of [0.46, story, h - 0.13]) piece(y > story ? loft : g, timber, -0.044, y, 0, 0.118, 0.112, 7.76);
      }
      if (setback > 0.1) {
        piece(g, ridge, setback * 0.5, story + 0.032, 0, setback + 0.22, 0.076, 7.89).rotation.z = 0.12;
        for (let j = 0; j < 26; j++)
          piece(g, tile, setback * 0.5, story + 0.067, -3.773 + j * 0.3, setback + 0.24, 0.067, 0.074).rotation.z = 0.12;
      }
      if (n % 4 === 2) {
        for (let j = 0; j < 48; j++)
          piece(g, wood, -0.054, story * 0.5 + 0.22, -3.77 + j * 0.16, 0.039, story - 0.437, 0.024);
      }
      if (n % 3 === 0 || n % 3 === 2) {
        piece(g, tile, -0.409, story - 0.11, 0, 0.94, 0.094, 7.98).rotation.z = 0.136;
        piece(g, gutter, -0.885, story - 0.174, 0, 0.083, 0.117, 8);
        for (let j = 0; j < 27; j++)
          piece(g, wood, -0.437, story - 0.199, -3.84 + j * 0.295, 0.847, 0.067, 0.062).rotation.z = 0.136;
      }
      // Recessed sliding entrance with a bright frosted transom.
      piece(g, blocks[1], -0.443, 0.11, 2.6, 0.911, 0.133, 1.794);
      piece(g, blocks[0], -0.352, 0.195, 2.6, 0.775, 0.104, 1.733);
      piece(g, wood, -0.075, 1.337, 2.6, 0.16, 2.234, 1.697);
      piece(g, panes[n % 4 === 0 ? 0 : 1], -0.166, 1.28, 2.6, 0.038, 1.743, 1.46);
      piece(g, panes[2], -0.163, 2.304, 2.6, 0.049, 0.195, 1.473);
      for (let j = 0; j <= 16; j++)
        piece(g, wood, -0.196, 1.282, 1.872 + j * 0.091, 0.041, 1.835, j % 8 === 0 ? 0.081 : 0.031);
      piece(g, steel, -0.23, 1.117, 2.662, 0.032, 0.252, 0.025);
      piece(g, timber, -0.604, 2.62, 2.601, 1.245, 0.142, 2.238);
      piece(g, tile, -0.624, 2.721, 2.601, 1.343, 0.068, 2.34);
      piece(g, bulb, -0.398, 2.502, 2.6, 0.236, 0.105, 0.236);
      piece(g, m, -0.398, 2.433, 2.6, 0.272, 0.033, 0.272);
      window(g, -1.13, 1.57, 3.247, 1.616, n % 4 === 1 ? 0 : 1, m, n % 3 === 0);
      const hasBalcony = n % 4 !== 0;
      const upperY = story + 1.31;
      window(loft, -1.13, upperY, 3.186, hasBalcony ? 1.916 : 1.374, (n * 3 + 2) % 5 < 2 ? 2 : 0, m, n % 4 === 1);
      window(loft, 2.354, upperY, 1.789, 1.276, n % 3 === 0 ? 1 : 0, m);
      if (n % 5 === 0 || n % 5 === 3) {
        piece(loft, m, -0.136, upperY, 2.354, 0.121, 1.382, 1.891);
        for (let j = 0; j < 21; j++) piece(loft, gutter, -0.201, upperY - 0.619 + j * 0.061, 2.354, 0.038, 0.029, 1.823);
      }
      if (hasBalcony) balcony(loft, -1.16, 3.684, upperY, m, n % 3);
      for (const sign of [-1, 1]) {
        const sideWall = group(g, 3.6, 0, 3.88 * sign, (sign * Math.PI) / 2);
        for (const floor of [1.66, upperY])
          for (const z of [-1.88, 1.26]) window(sideWall, z, floor, 1.53, 1.16, n % 3 === 1 && floor > 2 ? 2 : 0, m);
      }
      fence(site, n, side, close);
      roof(loft, h, n % 3 === 1, n, upper, close);
    }
}
