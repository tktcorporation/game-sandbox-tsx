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
function bake(parent) {
  for (const child of parent.children) bake(child);
  for (const layer of ["body", "lit"])
    if (parent[layer]) {
      const m = new T.Mesh(mergeGeometries(parent[layer]), null);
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
export function robot(type, friendly = false) {
  if (!rigs.has(type)) rigs.set(type, design(type));
  const root = rigs.get(type).clone(),
    links = {};
  const armor = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.3 });
  const lamp = new T.MeshBasicMaterial({ toneMapped: false });
  root.traverse((o) => {
    if (o.isMesh) {
      o.material = o.name === "lit" ? lamp : armor;
      o.castShadow = true;
      o.receiveShadow = true;
    } else links[o.name] = o;
  });
  const { torso, head } = links;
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
  let last = 0,
    speed = 0,
    prev = 0,
    forward = 0,
    sideways = 0;
  root.update = (e, t) => {
    root.visible = (e.hp ?? 1) > 0;
    if (!root.visible) return;
    const walk = e.walk || 0,
      dt = Math.max(0.001, t - prev);
    speed = T.MathUtils.damp(speed, Math.min(1, (walk - last) / (dt * 1.7)), 16, dt);
    prev = t;
    last = walk;
    const stride = dog ? 1.16 : 1;
    const phase = walk * ((Math.PI * 2) / stride);
    const yaw = e.yaw || 0,
      dx = e.x - root.position.x,
      dz = e.z - root.position.z;
    const travel = Math.hypot(dx, dz);
    if (travel > 0.0001) {
      forward = T.MathUtils.damp(forward, (Math.cos(yaw) * dz + Math.sin(yaw) * dx) / travel, 21, dt);
      sideways = T.MathUtils.damp(sideways, (Math.cos(yaw) * dx - Math.sin(yaw) * dz) / travel, 21, dt);
    }
    shadow.position.y = 0.014 - (drone ? e.y || 0 : 0);
    const warning = e.warn > 0,
      disabled = e.state === "disabled",
      flash = e.flash || 0;
    const pulse = warning ? 0.8 + 0.2 * Math.sin(t * 42) : 0.55 + 0.05 * Math.sin(t * 3);
    root.position.set(e.x, e.y || 0, e.z);
    root.rotation.y = e.yaw || 0;
    lamp.color.setHex(disabled ? 0x303443 : warning ? 0xffbd21 : friendly ? 0x2efaff : 0xff1637);
    flare.material.color.copy(lamp.color);
    flare.scale.setScalar(warning ? 1.35 : 0.77);
    flare.material.opacity = disabled ? 0 : pulse;
    armor.emissive.setHex(0xffab79).multiplyScalar(flash * 15);
    torso.position.y =
      height +
      (drone ? 0.123 : 0.013) * Math.sin(t * 2.6) +
      speed * 0.025 * Math.sin(phase * 2) -
      (warning ? 0.04 : 0);
    torso.rotation.x = flash * 1.9 - (warning ? 0.091 : 0) - speed * 0.064;
    torso.rotation.z = flash * 0.61 + speed * 0.053 * Math.sin(phase);
    if (head) {
      head.rotation.y =
        e.state === "idle" || e.state === "patrol" || friendly ? 0.275 * Math.sin(t * 1.61) : 0;
      head.rotation.x = 0.044 * Math.sin(t * 1.84) + (warning ? 0.073 : 0);
    }
    for (const s of sides) {
      if (drone) {
        links["fan" + s].rotation.y = s * t * 29;
        continue;
      }
      if (!dog && head)
        links["arm" + s].rotation.x =
          -(warning ? 0.96 : 0.087) + s * (0.032 * Math.cos(t * 2.6) + speed * 0.45 * Math.cos(phase));
      if (!head) continue;
      for (const q of dog ? sides : [0]) {
        const key = s + "_" + q;
        const hip = links["hip" + key],
          knee = links["knee" + key],
          foot = links["foot" + key];
        // Stance travels backwards over half a stride. Use a two-link solve to
        // keep the sole on the ground until the return arc starts.
        const cycle = (walk / stride + (s * (q || 1) > 0 ? 0.5 : 0)) % 1;
        const swing = Math.max(0, 2 * cycle - 1);
        const offset = (0.25 - cycle + swing) * speed * stride;
        const x = sideways * offset * 0.75,
          z = forward * offset;
        const y = (dog ? 0.451 : 0.666) - speed * 0.125 * Math.sin(swing * Math.PI);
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
        hip.position.y = dog ? 0.56 : 0.775;
      }
    }
  };
  root.update({ x: 0, z: 0 }, 0);
  return root;
}
