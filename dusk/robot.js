import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// Each rigid link uses one baked shell mesh and optionally a shared status light.
const shapes = new Map(),
  rigs = new Map();
const ceramic = 0xe2e3da,
  seam = 0x18222e,
  coat = 0xa9b7bd,
  carbon = 0x344452,
  metal = 0x728390,
  orange = 0xff5521,
  black = 0x080f17,
  light = -1;
const sides = [-1, 1];
const scanStates = new Set(["idle", "patrol", "lost", "investigate"]);
function group(parent, x = 0, y = 0, z = 0) {
  const g = new T.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}
function part(parent, shape, color, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) {
  const key = [shape, w, h, d].join();
  if (!shapes.has(key)) {
    let geo =
      shape === "disc"
        ? new T.CylinderGeometry(w, w, h, d)
        : shape === "plate"
          ? new RoundedBoxGeometry(w, h, d, 1, Math.min(w, h, d) * 0.18)
          : new T.BoxGeometry(w, h, d);
    if (geo.index) geo = geo.toNonIndexed();
    geo.deleteAttribute("uv");
    shapes.set(key, geo);
  }
  const geo = shapes.get(key).clone();
  geo.rotateX(rx);
  geo.rotateY(ry);
  geo.rotateZ(rz);
  geo.translate(x, y, z);
  const layer = color === light ? "lit" : "body";
  if (layer === "body") {
    const rgb = new T.Color(color);
    const arr = new Float32Array(geo.attributes.position.count * 3);
    for (let i = 0; i < arr.length; i += 3) {
      const ao = 0.77 + 0.23 * geo.attributes.normal.getY(i / 3);
      arr[i] = ao * rgb.r;
      arr[i + 1] = ao * rgb.g;
      arr[i + 2] = ao * rgb.b;
    }
    geo.setAttribute("color", new T.BufferAttribute(arr, 3));
  }
  (parent[layer] ??= []).push(geo);
}
const box = (p, ...a) => part(p, "plate", ...a);
const bar = (p, ...a) => part(p, "bar", ...a);
const disk = (p, c, x, y, z, r, h, axis = "y", n = 12) =>
  part(p, "disc", c, x, y, z, r, h, n, axis === "z" ? Math.PI / 2 : 0, 0, axis === "x" ? Math.PI / 2 : 0);
// A packed surface map shared by every hostile shell. The green channel varies
// roughness, the blue exposes metal along fine scratches. No extra draw calls.
let finish;
function weathering() {
  if (finish) return finish;
  const size = 256;
  const texels = new Uint8Array(size * size * 4);
  let seed = 91;
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (let i = 0; i < texels.length; i += 4) {
    texels[i + 1] = 140 + 58 * rand();
    texels[i + 2] = 88 + 26 * rand();
    texels[i + 3] = 255;
  }
  for (let n = 0; n < 660; n++) {
    const x = rand() * size,
      y = rand() * size;
    const scratch = n < 70,
      length = scratch ? 6 + rand() * 21 : 1 + 2 * rand();
    const angle = rand() * Math.PI;
    for (let j = 0; j < length; j++) {
      const u = Math.floor(x + Math.cos(angle) * j) & 255;
      const v = Math.floor(y + Math.sin(angle) * j) & 255;
      const k = 4 * (v * size + u);
      texels[k + 1] = scratch ? 97 : 43;
      texels[k + 2] = scratch ? 235 : 54;
    }
  }
  finish = new T.DataTexture(texels, size, size);
  finish.wrapS = finish.wrapT = T.RepeatWrapping;
  finish.magFilter = T.LinearFilter;
  finish.minFilter = T.LinearMipmapLinearFilter;
  finish.generateMipmaps = true;
  finish.needsUpdate = true;
  return finish;
}
function projectSurface(geometry) {
  const pos = geometry.attributes.position;
  const uv = new Float32Array(pos.count * 2);
  // Rigid links are baked as independent triangles. A dominant-plane projection
  // keeps marks the same size on curved bevels and flat armour.
  for (let i = 0; i < pos.count; i += 3) {
    const normal = geometry.attributes.normal;
    const nx = Math.abs(normal.getX(i)),
      ny = Math.abs(normal.getY(i)),
      nz = Math.abs(normal.getZ(i));
    for (let j = i; j < i + 3; j++) {
      uv[j * 2] = (nx > ny && nx > nz ? pos.getZ(j) : pos.getX(j)) * 2.1;
      uv[j * 2 + 1] = (ny > nx && ny > nz ? pos.getZ(j) : pos.getY(j)) * 2.1;
    }
  }
  geometry.setAttribute("uv", new T.BufferAttribute(uv, 2));
}

function bake(parent) {
  for (const child of parent.children) bake(child);
  for (const layer of ["body", "lit"])
    if (parent[layer]) {
      const m = new T.Mesh(mergeGeometries(parent[layer]), null);
      if (layer === "body") projectSurface(m.geometry);
      m.name = layer;
      parent.add(m);
      delete parent[layer];
    }
}
function swivel(g, x, y, z, r, d) {
  disk(g, seam, x, y, z, r, d, "x");
  for (const s of sides) {
    disk(g, metal, x + s * d * 0.48, y, z, r * 0.8, d * 0.16, "x");
    disk(g, carbon, x + s * d * 0.57, y, z, r * 0.57, d * 0.05, "x");
    disk(g, orange, x + s * d * 0.6, y, z, r * 0.22, d * 0.05, "x", 6);
  }
}
function optic(g, x, y, z, r) {
  for (const [radius, depth, c] of [
    [1, 0, black],
    [0.88, 0.15, metal],
    [0.77, 0.19, seam],
    [0.66, 0.22, light],
    [0.44, 0.24, black],
    [0.28, 0.27, light],
  ])
    disk(g, c, x, y, z - r * depth, r * radius, r * 0.16, "z", 20);
}
function shell(head) {
  box(head, seam, 0, 0, 0, 0.41, 0.32, 0.39);
  box(head, black, 0, 0, -0.146, 0.48, 0.21, 0.22, -0.07);
  box(head, ceramic, 0, 0.137, -0.025, 0.47, 0.115, 0.468, -0.13);
  box(head, ceramic, 0, 0.052, 0.145, 0.43, 0.24, 0.16, -0.2);
  box(head, coat, 0, -0.109, -0.12, 0.32, 0.065, 0.27, -0.16);
  for (let j = 0; j < 5; j++) bar(head, seam, -0.148 + j * 0.019, 0.115, -0.259, 0.009, 0.04, 0.008, -0.13);
  for (const s of sides) {
    disk(head, carbon, s * 0.225, 0, 0.018, 0.122, 0.048, "x");
    disk(head, ceramic, s * 0.257, 0, 0.018, 0.101, 0.03, "x");
    disk(head, orange, s * 0.275, 0, 0.018, 0.05, 0.017, "x");
    disk(head, seam, s * 0.287, 0, 0.018, 0.032, 0.018, "x", 6);
    bar(head, light, s * 0.26, 0, -0.106, 0.024, 0.024, 0.092);
    bar(head, light, s * 0.15, 0.042, -0.26, 0.107, 0.014, 0.009);
    box(head, coat, s * 0.201, -0.092, -0.146, 0.062, 0.109, 0.19, 0.12, 0, 0.3 * s);
  }
  optic(head, 0.04, 0, -0.258, 0.105);
  optic(head, -0.106, -0.014, -0.259, 0.037);
  bar(head, orange, 0, 0.182, -0.09, 0.07, 0.015, 0.3, -0.13);
  for (let i = 0; i < 3; i++) bar(head, seam, 0.117, 0.176, -0.08 + i * 0.044, 0.065, 0.014, 0.018, -0.13);
  disk(head, seam, -0.196, 0.226, 0.129, 0.016, 0.32);
  disk(head, light, -0.196, 0.398, 0.129, 0.014, 0.025);
}
function arm(torso, s, heavy) {
  const a = group(torso, s * 0.39, 0.3, 0);
  a.name = "arm" + s;
  swivel(a, 0, 0, 0, 0.123, 0.24);
  disk(a, metal, 0, -0.2, 0, 0.08, 0.26);
  for (let i = 0; i < 4; i++) disk(a, seam, 0, -0.15 - i * 0.036, 0, 0.085, 0.021);
  box(a, s === 1 ? orange : ceramic, s * 0.036, 0.062, 0, 0.324, 0.223, 0.357, 0, 0, -s * 0.23);
  box(a, s === 1 ? orange : coat, s * 0.142, -0.04, 0, 0.107, 0.22, 0.36, 0, 0, 0.08 * s);
  bar(a, carbon, s * 0.037, 0.015, -0.181, 0.192, 0.053, 0.014, 0, 0, -s * 0.23);
  for (let i = 0; i < 3; i++)
    bar(a, ceramic, s * (0.085 - i * 0.05), 0.005 + i * 0.012, -0.19, 0.022, 0.038, 0.012, 0, 0, -s * 0.28);
  for (const z of [-0.12, 0.12]) disk(a, seam, s * 0.194, -0.1, z, 0.024, 0.02, "x", 6);
  swivel(a, 0, -0.339, 0, 0.089, 0.19);
  const fore = group(a, 0, -0.339, 0);
  fore.name = "fore" + s;
  fore.rotation.x = 0.48;
  box(fore, carbon, 0, -0.19, 0, 0.2, 0.316, 0.21, 0.05);
  box(fore, ceramic, s * 0.028, -0.184, -0.042, 0.216, 0.322, 0.189, -0.11, 0, -0.05 * s);
  bar(fore, carbon, s * 0.03, -0.171, -0.14, 0.066, 0.221, 0.014, -0.11);
  bar(fore, light, s * 0.03, -0.15, -0.151, 0.021, 0.108, 0.01, -0.11);
  disk(fore, seam, 0, -0.36, 0, 0.078, 0.083);
  box(fore, seam, 0, -0.421, -0.005, 0.168, 0.14, 0.183);
  for (let i = 0; i < 3; i++) {
    box(fore, carbon, s * 0.033, -0.485, -0.066 + i * 0.064, 0.099, 0.104, 0.057, 0, 0, -s * 0.26);
    bar(fore, metal, s * 0.033, -0.483, -0.068 + i * 0.064, 0.102, 0.013, 0.058, 0, 0, -s * 0.26);
  }
  box(fore, carbon, -s * 0.069, -0.44, -0.095, 0.064, 0.11, 0.082, 0.33);
  if (heavy) {
    box(a, orange, s * 0.14, -0.168, -0.17, 0.22, 0.76, 0.37, -0.12);
    box(a, carbon, s * 0.14, -0.178, -0.29, 0.3, 0.68, 0.21, -0.12);
    box(a, coat, s * 0.14, -0.245, -0.405, 0.251, 0.427, 0.077, 0.12);
    for (let j = 0; j < 5; j++)
      bar(a, carbon, s * 0.14, -0.102 - j * 0.071, -0.419 - j * 0.0085, 0.176, 0.033, 0.041, 0.12);
    for (const q of sides) disk(a, metal, s * 0.14 + q * 0.075, 0.057, -0.375, 0.022, 0.032, "z", 6);
    bar(a, light, s * 0.14, 0.014, -0.383, 0.122, 0.014, 0.045, 0.12);
  }
}
function leg(parent, s, q, dog) {
  const g = group(parent, s * (dog ? 0.21 : 0.155), dog ? 0.56 : 0.825, dog ? 0.33 * q : 0.018);
  g.name = "hip" + s + "_" + q;
  swivel(g, 0, 0, 0, 0.103, 0.22);
  box(g, carbon, 0, -0.165, 0, 0.171, 0.267, 0.171);
  box(g, coat, s * 0.022, -0.194, -0.052, 0.174, 0.235, 0.161, 0.09);
  disk(g, metal, s * 0.082, -0.18, 0.096, 0.024, 0.23);
  bar(g, seam, s * 0.022, -0.183, -0.133, 0.128, 0.036, 0.009, 0.09);
  for (let i = 0; i < 4; i++)
    bar(g, coat, s * (i * 0.025 - 0.017), -0.183, -0.139, i === 1 ? 0.014 : 0.006, 0.024, 0.006, 0.09);

  const k = group(g, 0, -0.327, 0);
  k.name = "knee" + s + "_" + q;
  swivel(k, 0, 0, 0, 0.093, 0.214);
  box(k, seam, 0, -0.205, 0, 0.157, 0.337, 0.159, -0.06);
  box(k, ceramic, 0, -0.184, -0.072, 0.188, 0.347, 0.147, -0.09);
  box(k, carbon, 0, 0, -0.077, 0.172, 0.147, 0.12, -0.25);
  bar(k, orange, 0, -0.118, -0.153, 0.172, 0.038, 0.014, -0.09);
  for (let j = 0; j < 3; j++) bar(k, seam, s * 0.073, -0.191 - j * 0.03, -0.129, 0.055, 0.012, 0.04, -0.09);
  disk(k, metal, 0, -0.208, 0.104, 0.04, 0.322);
  const foot = group(k, 0, -0.39, 0);
  foot.name = "foot" + s + "_" + q;
  swivel(foot, 0, 0, 0, 0.079, 0.187);
  box(foot, black, 0, -0.063, -0.045, 0.239, 0.088, 0.375);
  box(foot, coat, 0, -0.012, -0.135, 0.23, 0.096, 0.19, -0.235);
  for (let i = 0; i < 3; i++) bar(foot, carbon, 0, -0.075, -0.235 + i * 0.13, 0.245, 0.04, 0.062);
}
function design(type) {
  const g = new T.Group(),
    body = group(g);
  body.name = "torso";
  if (type === "Wisp") {
    body.position.y = 0.403;
    box(body, seam, 0, 0, 0, 0.348, 0.39, 0.472);
    box(body, ceramic, 0, 0.105, 0, 0.416, 0.269, 0.455, -0.22);
    optic(body, 0, -0.04, -0.238, 0.154);
    for (const s of sides) {
      const wing = group(body, s * 0.361, 0.059, 0);
      wing.rotation.z = s * 0.39;
      disk(wing, carbon, 0, 0, 0, 0.24, 0.103);
      disk(wing, orange, 0, 0.043, 0, 0.215, 0.042);
      disk(wing, black, 0, 0.059, 0, 0.196, 0.04);
      disk(wing, light, 0, -0.059, 0, 0.149, 0.04);
      const rotor = group(wing);
      rotor.name = "fan" + s;
      for (let i = 0; i < 4; i++) bar(rotor, metal, 0, 0.086, 0, 0.38, 0.022, 0.024, 0, i * 0.785);
      disk(rotor, seam, 0, 0.108, 0, 0.068, 0.059);
      box(body, coat, s * 0.116, 0.181, 0.177, 0.047, 0.38, 0.108, 0.59);
    }
  } else if (type === "Anchor") {
    for (const [y, r, h, c] of [
      [0.12, 0.61, 0.24, carbon],
      [0.31, 0.449, 0.201, metal],
      [0.58, 0.27, 0.48, seam],
      [0.67, 0.295, 0.07, orange],
      [0.89, 0.386, 0.154, coat],
      [0.975, 0.31, 0.116, light],
    ])
      disk(g, c, 0, y, 0, r, h);
    for (let i = 0; i < 6; i++) {
      const fin = group(g);
      fin.rotation.y = (i * Math.PI) / 3;
      box(fin, coat, 0, 0.345, 0.423, 0.19, 0.593, 0.183, -0.44);
    }
    body.position.y = 1.32;
    box(body, seam, 0, 0, 0, 0.712, 0.568, 0.663);
    optic(body, 0, 0, -0.338, 0.248);
    for (const s of sides) {
      box(body, orange, s * 0.413, 0.028, 0, 0.184, 0.823, 0.682, 0.18);
      for (let j = 0; j < 6; j++)
        bar(body, black, s * 0.417, 0.28 - j * 0.087, -0.316 - j * 0.016, 0.129, 0.048, 0.07, 0.18);
    }
  } else if (type === "Hound") {
    body.position.y = 0.624;
    box(body, seam, 0, 0, 0, 0.41, 0.36, 0.952);
    box(body, ceramic, 0, 0.113, 0.04, 0.484, 0.276, 0.719);
    box(body, orange, 0, 0.112, -0.399, 0.565, 0.275, 0.26, 0.26);
    const head = group(body, 0, 0.045, -0.579);
    head.name = "head";
    shell(head);
    for (const s of sides) for (const q of sides) leg(g, s, q, true);
  } else {
    const heavy = type === "Bastion";
    body.position.y = 1.035;
    disk(body, carbon, 0, -0.13, 0, 0.206, 0.21);
    disk(body, seam, 0, 0, 0, 0.167, 0.31);
    for (const side of sides) {
      disk(body, metal, side * 0.137, -0.018, -0.061, 0.038, 0.239);
      disk(body, black, side * 0.137, -0.024, -0.061, 0.043, 0.058);
    }
    box(body, seam, 0, -0.173, 0, 0.39, 0.22, 0.325);
    box(body, carbon, 0, 0.17, 0, 0.545, 0.437, 0.368);
    box(body, coat, 0, 0.25, 0.191, 0.446, 0.486, 0.21);
    for (let j = 0; j < 4; j++) bar(body, seam, 0, 0.124 + j * 0.064, 0.299, 0.312, 0.034, 0.018);
    for (let i = 0; i < 3; i++)
      box(body, metal, 0, -0.091 + i * 0.069, -0.146, 0.302 + i * 0.04, 0.054, 0.144, -0.18);
    for (const s of sides) {
      box(body, ceramic, s * 0.162, 0.262, -0.103, 0.288, 0.266, 0.283, -0.257, s * 0.139, -s * 0.178);
      box(body, coat, s * 0.203, 0.142, -0.104, 0.146, 0.197, 0.224, 0.12, 0.18 * s, -s * 0.292);
      for (let i = 0; i < 3; i++)
        bar(
          body,
          seam,
          s * 0.217,
          0.247 + i * 0.034,
          -0.239,
          0.097,
          0.017,
          0.039,
          -0.257,
          0.139 * s,
          -s * 0.178,
        );
      bar(body, light, s * 0.177, 0.383, -0.209, 0.119, 0.018, 0.022, -0.257, 0.139 * s, -s * 0.178);
      box(body, ceramic, s * 0.191, -0.186, -0.089, 0.123, 0.206, 0.245, 0, 0, s * 0.322);
      box(body, orange, s * 0.19, 0.406, 0.192, 0.159, 0.22, 0.22, 0.29);
      if (heavy) box(body, carbon, s * 0.29, 0.518, 0.128, 0.23, 0.451, 0.37, 0.16);
      leg(g, s, 0, false);
      arm(body, s, heavy);
    }
    box(body, seam, 0, 0.236, -0.244, 0.166, 0.253, 0.101, -0.23);
    optic(body, 0, 0.243, -0.304, 0.058);
    disk(body, seam, 0, 0.45, 0, 0.138, 0.192);
    const head = group(body, 0, 0.641, -0.098);
    head.name = "head";
    shell(head);
  }
  bake(g);
  return g;
}
const unlit = new T.MeshBasicMaterial({ color: 0x20262e });
let halo;
function glow() {
  if (!halo) {
    const bytes = new Uint8Array(64 * 64 * 4);
    for (let i = 0; i < 4096; i++) {
      const r = Math.hypot((i % 64) - 31.5, Math.floor(i / 64) - 31.5) / 32;
      bytes.set([255, 255, 255, Math.round(255 * Math.max(0, 1 - r) ** 3)], i * 4);
    }
    halo = new T.DataTexture(bytes, 64, 64);
    halo.magFilter = T.LinearFilter;
    halo.needsUpdate = true;
  }
  return new T.Sprite(
    new T.SpriteMaterial({ map: halo, transparent: true, blending: T.AdditiveBlending, depthWrite: false }),
  );
}
// What falls off with each limb, and where the bare joint is left.
const pieces = { guard: ["guard"], gun: ["arm1"], head: ["head"], legs: ["knee1_0", "knee1_-1", "knee-1_-1"] };
const mending = 0x4dff9a;
const frosted = new T.Color(0.42, 0.82, 1.05);
function outfit(type, links, lamp) {
  const add = (parent, geometry, material, x, y, z) => {
    const m = new T.Mesh(geometry, material);
    m.position.set(x, y, z);
    m.castShadow = true;
    parent.add(m);
    return m;
  };
  const shell = new T.MeshStandardMaterial({ color: orange, roughness: 0.55, metalness: 0.5 });
  const steel = new T.MeshStandardMaterial({ color: carbon, roughness: 0.5, metalness: 0.7 });
  if (type === "Hound") return;
  if (type === "Wisp") {
    // The mender's lamp is green, and it carries a cross under its hull.
    for (const [w, d] of [[0.34, 0.1], [0.1, 0.34]]) add(links.torso, new T.BoxGeometry(w, 0.05, d), lamp, 0, -0.24, 0);
    for (const s of sides) add(links.torso, new T.CylinderGeometry(0.02, 0.03, 0.26, 8), steel, s * 0.14, -0.3, -0.1).rotation.x = 0.5;
    return;
  }
  if (type === "Bastion") {
    // A slab from shin to chin: feet and head show past it. Its lit slit dims as it wears.
    const guard = group(links.torso, 0, -0.08, -0.63);
    guard.name = "guard";
    links.guard = guard;
    add(guard, new RoundedBoxGeometry(1.02, 1.06, 0.1, 1, 0.035), steel, 0, 0, 0);
    add(guard, new RoundedBoxGeometry(0.9, 0.4, 0.05, 1, 0.02), shell, 0, 0.27, -0.055);
    add(guard, new RoundedBoxGeometry(0.9, 0.42, 0.05, 1, 0.02), shell, 0, -0.24, -0.055);
    links.slit = add(guard, new T.BoxGeometry(0.62, 0.05, 0.03), new T.MeshBasicMaterial({ color: 0xffa030, toneMapped: false }), 0, 0.02, -0.06);
    for (const s of sides) add(guard, new T.BoxGeometry(0.07, 0.5, 0.16), steel, s * 0.3, 0.05, 0.12);
    return;
  }
  const cannon = new T.CylinderGeometry(0.075, 0.095, 0.62, 10),
    muzzle = new T.CylinderGeometry(0.05, 0.05, 0.03, 10);
  add(links.fore1, cannon, steel, 0, -0.52, -0.02);
  add(links.fore1, new T.CylinderGeometry(0.115, 0.115, 0.13, 10), shell, 0, -0.4, -0.02);
  add(links.fore1, muzzle, lamp, 0, -0.84, -0.02);
  const plate = add(links.torso, new RoundedBoxGeometry(0.44, 0.4, 0.09, 1, 0.03), shell, 0, 0.13, -0.33);
  plate.rotation.x = -0.1;
  const core = add(links.torso, new T.OctahedronGeometry(0.13, 1), new T.MeshBasicMaterial({ color: new T.Color(3.2, 1.5, 0.25), toneMapped: false }), 0, 0.12, -0.27);
  const heat = glow();
  heat.material.color.setHex(0xffa030);
  heat.scale.setScalar(1.1);
  core.add(heat);
  core.visible = false;
  links.plate = plate;
  links.core = core;
}
export function robot(type, friendly = false, comesApart = false) {
  if (!rigs.has(type)) rigs.set(type, design(type));
  const root = rigs.get(type).clone(),
    links = {};
  const armor = new T.MeshStandardMaterial(
    friendly
      ? { vertexColors: true, roughness: 0.45, metalness: 0.3 }
      : {
          vertexColors: true,
          roughness: 0.69,
          metalness: 0.78,
          roughnessMap: weathering(),
          metalnessMap: weathering(),
        },
  );
  const lamp = new T.MeshBasicMaterial({ toneMapped: false });
  root.traverse((o) => {
    if (o.isMesh) {
      o.material = o.name === "lit" ? lamp : armor;
      o.castShadow = true;
      o.receiveShadow = true;
    } else links[o.name] = o;
  });
  const { torso, head } = links;
  if (comesApart) outfit(type, links, lamp);
  const height = torso.position.y;
  const dog = type === "Hound",
    drone = type === "Wisp",
    tank = type === "Bastion";
  if (tank) root.scale.set(1.46, 1.235, 1.27);
  const flare = glow();
  flare.position.set(head ? 0.04 : 0, 0, head ? -0.302 : drone ? -0.31 : -0.43);
  (head || torso).add(flare);
  const shadow = new T.Mesh(
    new T.PlaneGeometry(1, 1),
    new T.MeshBasicMaterial({
      map: halo,
      transparent: true,
      opacity: drone ? 0.36 : 0.95,
      depthWrite: false,
      color: 0x020916,
    }),
  );
  shadow.scale.set(type === "Anchor" ? 3.6 : 2.45, dog ? 3.2 : 2.35, 1);
  shadow.rotation.x = -Math.PI / 2;
  root.add(shadow);
  const limbs = [];
  for (const s of sides) {
    if (!head) break;
    for (const q of dog ? sides : [0]) {
      const key = s + "_" + q;
      limbs.push({ s, q, hip: links["hip" + key], knee: links["knee" + key], foot: links["foot" + key] });
    }
  }
  let last = 0,
    speed = 0,
    prev = 0,
    forward = 0,
    sideways = 0;
  let brace = 0,
    load = 0,
    spring = 0,
    rest = 0,
    cover = 0,
    peek = 0,
    alert = 0,
    shutdown = 0,
    kneel = 0;
  let hit = 0,
    hitSide = 1,
    priorHealth,
    downAt;
  const anchor = type === "Anchor";
  const stride = dog ? 1.5 : 1;
  const damp = T.MathUtils.damp;
  // Take a limb off the body and hand it over as a loose object in world space.
  const pieceOf = (part) => (pieces[part] || [part]).map((k) => links[k]).filter(Boolean);
  root.shed = (part) => {
    const [link, ...rest] = pieceOf(part);
    if (!link?.visible) return null;
    link.updateWorldMatrix(true, true);
    const loose = link.clone();
    link.matrixWorld.decompose(loose.position, loose.quaternion, loose.scale);
    const dark = armor.clone();
    dark.emissive.setHex(0);
    loose.traverse((o) => {
      if (o.isSprite) o.visible = false;
      if (o.isMesh) o.material = o.name === "lit" || o.material === lamp ? unlit : o.material === armor ? dark : o.material;
    });
    link.visible = false;
    for (const other of rest) other.visible = false;
    return loose;
  };
  // World position of the joint a limb left, for its sparks.
  root.joint = (part, out) => pieceOf(part)[0].getWorldPosition(out);
  root.update = (e, t) => {
    const dt = Math.max(0.001, t - prev);
    const walk = e.walk || 0;
    const health = (e.hp ?? 1) + (e.shield || 0);
    const dead = e.hp <= 0;
    if (dead) downAt ??= t;
    else downAt = undefined;
    // Collapse in place at the end of a hit. Never move the visual past cover.
    const collapse = dead ? Math.min(1, (t - downAt) / 0.19) : 0;
    // A wave drops in from above and takes the landing in its knees.
    const falling = e.state === "landing" ? Math.max(0, e.ready - t - 0.35) : 0;
    root.visible = collapse < 1;
    if (!root.visible) return;
    speed = damp(speed, Math.min(1, Math.max(0, (walk - last) / (dt * 1.7))), 16, dt);
    prev = t;
    last = walk;
    const phase = walk * ((Math.PI * 2) / stride);
    const yaw = e.yaw || 0,
      dx = e.x - root.position.x,
      dz = e.z - root.position.z;
    const travel = Math.hypot(dx, dz);
    if (travel > 0.0001) {
      forward = damp(forward, (Math.cos(yaw) * dz + Math.sin(yaw) * dx) / travel, 21, dt);
      sideways = damp(sideways, (Math.cos(yaw) * dx - Math.sin(yaw) * dz) / travel, 21, dt);
    }
    shadow.position.y = 0.014 - (drone ? e.y || 0 : 0);
    const warning = e.warn > 0 && !dead;
    const disabled = e.state === "disabled";
    const winding = warning ? 1 - Math.min(1, e.warn / (e.windup || 0.65)) : 0;
    const lunge = (dog || e.charge) && e.state === "lunge";
    const crippled = !!e.lost?.includes("legs");
    kneel = damp(kneel, crippled && !dead ? 1 : 0, 9, dt);
    if (e.parts) {
      for (const part in e.parts) for (const link of pieceOf(part)) link.visible = !e.lost.includes(part);
      if (links.slit) links.slit.scale.x = Math.max(0.08, e.parts.guard / e.wholes.guard);
      if (links.plate) links.plate.visible = !e.lost.length;
      if (links.core) {
        links.core.visible = !!e.lost.length;
        links.core.rotation.y = t * 3;
        links.core.scale.setScalar(1 + 0.12 * Math.sin(t * 11));
      }
    }
    const guarding = tank && (e.state === "guard" || (!!e.parts && !e.lost.includes("guard")));
    const recovering = e.state === "recover";
    const scan = friendly || scanStates.has(e.state);
    const mobile = speed * sideways;
    alert = damp(alert, warning ? 1 : 0, 17, dt);
    brace = damp(brace, guarding ? 1 : 0, 14, dt);
    load = damp(load, (dog || e.charge) && warning ? 0.5 + winding * 0.5 : 0, lunge ? 44 : 13, dt);
    spring = damp(spring, lunge ? 1 : 0, lunge ? 40 : 21, dt);
    rest = damp(rest, recovering ? 1 : 0, 12, dt);
    cover = damp(cover, e.state === "cover" ? 1 : 0, 13, dt);
    peek = damp(peek, e.state === "peek" ? sideways : 0, 16, dt);
    shutdown = damp(shutdown, disabled ? 1 : 0, 7, dt);
    hit *= Math.exp(-dt * 16);
    if (health < priorHealth) {
      hit = Math.min(1.35, 0.7 + (priorHealth - health) * 0.018);
      hitSide *= -1;
    }
    priorHealth = health;
    const pulse = warning ? 0.8 + 0.2 * Math.sin(t * 42) : 0.55 + 0.05 * Math.sin(t * 3);
    root.position.set(e.x, (e.y || 0) + 26 * falling, e.z);
    root.rotation.y = yaw;
    lamp.color.setHex(
      disabled || dead
        ? 0x303443
        : e.mends
          ? mending
          : warning || lunge
          ? 0xffbd21
          : friendly
            ? 0x2efaff
            : guarding
              ? 0xff6825
              : recovering
                ? 0x9c2442
                : 0xff1637,
    );
    flare.material.color.copy(lamp.color);
    flare.scale.setScalar(warning ? 1.1 + winding * 0.65 : lunge ? 1.55 : 0.77);
    flare.material.opacity = disabled || dead ? 0 : pulse;
    armor.emissive.setHex(0xff9160).multiplyScalar(hit * 0.26 + (e.flash || 0) * 2.6 + winding * 0.055);
    // The colder the hull, the whiter; frozen, its lamp is out as well.
    if (e.chill && !dead) {
      armor.emissive.lerp(frosted, e.chill * (e.chill < 1 ? 0.6 : 1));
      if (e.chill === 1) lamp.color.copy(frosted), flare.material.color.copy(frosted);
    }
    const stagger = hit * (tank ? 0.55 : 1);
    const crouch = 0.116 * load + 0.08 * rest + 0.081 * brace + 0.087 * cover + 0.3 * kneel;
    const lift = 0.11 * spring - crouch;
    torso.position.set(
      0.059 * mobile * (1 + cover) + peek * 0.057 + 0.035 * stagger * hitSide,
      height +
        (drone ? 0.123 : 0.013) * Math.sin(t * 2.6) +
        speed * 0.025 * Math.sin(phase * 2) +
        lift -
        alert * 0.04 -
        shutdown * 0.09 -
        collapse * 0.26,
      0.09 * load - 0.06 * spring + 0.038 * stagger,
    );
    torso.rotation.x =
      stagger * 0.19 -
      alert * 0.091 -
      speed * 0.064 -
      load * 0.092 +
      spring * 0.12 -
      rest * 0.19 -
      brace * 0.08 -
      cover * 0.17 -
      shutdown * 0.57 -
      collapse * 0.92;
    torso.rotation.z =
      stagger * hitSide * 0.14 +
      speed * 0.053 * Math.sin(phase) +
      kneel * (0.2 + 0.05 * Math.sin(t * 5)) -
      mobile * (drone ? 0.32 : 0.085) -
      peek * 0.155 +
      collapse * 0.39;
    torso.rotation.y =
      stagger * hitSide * 0.11 + (anchor && scan && !friendly ? 0.25 * Math.sin(t * 1.3) : 0);
    if (head) {
      head.rotation.y =
        (scan ? 0.275 * Math.sin(t * 1.61) : 0) - mobile * 0.16 - stagger * hitSide * 0.23 - peek * 0.21;
      head.rotation.x =
        0.044 * Math.sin(t * 1.84) +
        alert * 0.073 +
        cover * 0.19 +
        load * 0.16 -
        rest * 0.32 -
        stagger * 0.16;
    }
    for (const s of sides) {
      if (drone) {
        const fan = links["fan" + s];
        fan.rotation.y = s * t * 29;
        fan.parent.rotation.z = s * (0.39 + 0.26 * alert) - 0.21 * mobile;
      } else if (head && !dog) {
        const arm = links["arm" + s];
        arm.rotation.x =
          -0.087 +
          alert * 0.87 +
          brace * 0.29 +
          0.48 * cover +
          0.3 * s * peek +
          s * (0.032 * Math.cos(t * 2.6) + speed * 0.45 * Math.cos(phase)) +
          stagger * 0.21;
        if (e.charge) arm.rotation.x += 1.15 * load + 0.9 * spring;
        arm.rotation.z = -s * (0.49 * brace + 0.14 * alert);
        arm.rotation.y = s * (0.41 * brace + 0.14 * cover);
        links["fore" + s].rotation.x = 0.48 + 0.42 * alert + 0.55 * brace + 0.61 * cover;
      }
    }
    for (const { s, q, hip, knee, foot } of limbs) {
      // The local hip follows the body, while both feet stay planted under load.
      // During a lunge, extend the front pair and trail the hind pair.
      const cycle = (walk / stride + (s * (q || 1) > 0 ? 0.5 : 0)) % 1;
      const swing = Math.max(0, 2 * cycle - 1);
      const gait = speed * (1 - spring);
      const offset = (0.25 - cycle + swing) * gait * stride;
      const x = sideways * offset * 0.75 + s * (0.12 * brace + 0.046 * load);
      const z = forward * offset + q * spring * 0.36 - 0.09 * load;
      const y = (dog ? 0.451 : 0.666) - crouch - gait * 0.125 * Math.sin(swing * Math.PI) - collapse * 0.23;
      const bend =
        (dog ? q : -1) *
        Math.acos(
          T.MathUtils.clamp((x * x + y * y + z * z - 0.327 ** 2 - 0.39 ** 2) / (2 * 0.327 * 0.39), -1, 1),
        );
      const roll = Math.atan2(x, y);
      const tilt =
        Math.atan2(-z, Math.hypot(x, y)) - Math.atan2(0.39 * Math.sin(bend), 0.327 + 0.39 * Math.cos(bend));
      hip.rotation.set(tilt, 0, roll, "ZXY");
      knee.rotation.x = bend;
      foot.rotation.set(-tilt - bend, 0, -roll, "XYZ");
      hip.position.y = (dog ? 0.56 : 0.775) + lift - collapse * 0.23;
      hip.position.z = dog ? 0.33 * q + 0.09 * load : 0.018;
    }
  };
  root.update({ x: 0, z: 0 }, 0);
  return root;
}
