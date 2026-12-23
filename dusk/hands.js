import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { gear } from "./combat.js";
import { forms } from "./forms.js";

const ink = 0x151c29,
  rubber = 0x080e19,
  steel = 0x566279,
  bone = 0xe0ddd2,
  flare = 0xff5318,
  light = 0x49edff;
const pi = Math.PI,
  v = (...args) => new T.Vector3(...args);

// Combine individual shells, rivets, knuckles etc. per moving part.
function batch(parent, materials) {
  const sets = materials.map(() => []);
  function add(g, col, x = 0, y = 0, z = 0, ax = 0, ay = 0, az = 0) {
    if (g.index) g = g.toNonIndexed();
    g.rotateX(ax).rotateY(ay).rotateZ(az).translate(x, y, z);
    const count = g.attributes.position.count,
      colors = new Float32Array(count * 3);
    const c = new T.Color(col);
    for (let i = 0; i < count; i++) c.toArray(colors, 3 * i);
    g.setAttribute("color", new T.BufferAttribute(colors, 3));
    sets[col === light ? 1 : col === rubber ? 2 : 0].push(g);
  }
  function box(col, x, y, z, w, h, d, r = 0.16, ...rot) {
    add(new RoundedBoxGeometry(w, h, d, 1, r), col, x, y, z, ...rot);
  }
  function ring(col, x, y, z, r, width) {
    add(new T.TorusGeometry(r, width, 6, 22), col, x, y, z);
  }
  function rod(col, a, b, r, r2 = r, sides = 12) {
    const A = v(...a),
      B = v(...b),
      mid = A.clone().lerp(B, 0.5);
    const q = new T.Quaternion().setFromUnitVectors(v(0, 1, 0), B.sub(A).normalize());
    add(new T.CylinderGeometry(r2, r, A.distanceTo(v(...b)), sides).applyQuaternion(q), col, ...mid);
  }
  function hose(col, r, ...points) {
    const path = new T.CatmullRomCurve3(points.map((p) => v(...p)));
    add(new T.TubeGeometry(path, points.length > 8 ? points.length : points.length * 4, r, 7, false), col);
  }
  function flush() {
    sets.forEach((geos, i) => {
      if (geos.length) parent.add(new T.Mesh(mergeGeometries(geos), materials[i]));
    });
  }
  return { add, box, ring, rod, hose, flush };
}

export function glove(parent, mats, left) {
  const { add, box, rod, hose, flush } = batch(parent, mats);
  const z = left ? -18 : 4;
  const A = left ? [-29, -26, 10] : [18, -27, 23],
    B = left ? [-8, -10, z + 3] : [4, -10, z + 5];
  const side = left ? -1 : 1;
  const at = (t) =>
    v(...A)
      .lerp(v(...B), t)
      .toArray();
  // Construct the rain shell around the forearm axis. Wrinkles taper into
  // the cuff, and the contrasting piping follows the actual cloth surface.
  const axis = v(...B)
    .sub(v(...A))
    .normalize();
  const across = v(0, 1, 0).cross(axis).normalize();
  const up = axis.clone().cross(across);
  function stitch(t, a) {
    const fold = Math.sin(29 * t + 2.8 * Math.cos(a * 2) + 0.5 * Math.cos(5 * a));
    const radius = 6.8 - 2 * t + 0.39 * fold + 0.14 * Math.sin(t * 92 + a * 3);
    return v(...at(t))
      .addScaledVector(up, Math.cos(a) * radius)
      .addScaledVector(across, Math.sin(a) * radius * 0.94)
      .toArray();
  }
  const sleeve = new T.BufferGeometry();
  const xyz = [],
    uv = [],
    indices = [];
  for (let j = 0; j <= 32; j++)
    for (let i = 0; i <= 20; i++) {
      xyz.push(...stitch(j / 40, (i * pi) / 10));
      uv.push(i / 20, j / 32);
      const k = j * 21 + i;
      if (j && i) indices.push(k - 22, k - 1, k, k - 22, k, k - 21);
    }
  sleeve.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
  sleeve.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  sleeve.setIndex(indices);
  sleeve.computeVertexNormals();
  add(sleeve, 0x364158);
  for (const offset of [-0.36, 0.44]) {
    const path = Array.from({ length: 26 }, (_, i) => stitch(0.03 * i, offset));
    hose(ink, 0.16, ...path);
    for (let i = 2; i < 25; i += 2) rod(steel, path[i], path[i + 1], 0.068, 0.068, 4);
  }
  rod(rubber, at(0.67), at(0.84), 5.75, 5.65, 20);
  rod(ink, at(0.7), at(0.79), 5.92, 5.78, 20);
  rod(flare, at(0.72), at(0.755), 5.95, 5.93, 20);
  rod(rubber, at(0.81), at(1.06), 5.13, 3.9, 18);
  for (let i = 0; i < 4; i++) {
    const a = 0.83 + i * 0.044;
    rod(ink, at(a), at(a + 0.029), 5.25 - i * 0.22, 5.15 - i * 0.22, 18);
  }
  const panel = v(...at(0.735)).addScaledVector(up, 5.68);
  box(steel, ...panel, 4.5, 1.1, 3, 0.36, -0.42, side * 0.44, side * 0.43);
  box(ink, panel.x, panel.y + 0.38, panel.z + 0.14, 4.1, 0.8, 2.7, 0.28, -0.42, side * 0.44, side * 0.43);
  for (let i = -1; i <= 1; i++)
    box(
      i === 0 ? light : bone,
      panel.x + i * 0.87,
      panel.y + 0.84 + side * 0.37 * i,
      panel.z + 0.08 - side * 0.32 * i,
      0.33,
      0.22,
      1.39,
      0.09,
      -0.42,
      side * 0.44,
      side * 0.43,
    );
  box(rubber, side * 3.7, -7, z, 5, 9, 8, 1.9, 0, 0, -side * 0.5);
  box(ink, side * 5.5, -6.5, z, 2, 6, 6, 1, 0, 0, -side * 0.4);
  box(steel, side * 6, -6, z, 1, 4, 4, 0.5, 0, 0, -side * 0.4);
  for (let i = 0; i < 4; i++) {
    const f = z - 3 + i * 1.92;
    const x = left ? -1 : 0;
    hose(rubber, 0.95, [side * 3, -8, f], [x, -9, f], [-side * 2, -7, f], [-side * 2.4, -4, f]);
    box(ink, -side * 2.45, -5.6, f, 2.1, 2.9, 1.72, 0.65);
    box(steel, -side * 3.45, -5.8, f, 0.24, 1.6, 1.2, 0.1);
  }
  hose(
    rubber,
    1.28,
    [side * 4, -8, z + 2],
    [side * 5, -4, z + 1.5],
    [side * 5, -2, z - 2],
    [side * 4, -1.6, z - 5],
  );
  box(ink, side * 5, -1.5, z - 3, 2.4, 2.3, 3.8, 0.95);
  for (let i = 0; i < 5; i++) box(steel, side * 5.75, -0.79, z - 4.3 + i * 0.56, 0.31, 0.23, 0.3, 0.06);
  flush();
}

function model(slot, mats, screen) {
  const rig = new T.Group(),
    body = new T.Group(),
    left = new T.Group();
  rig.add(body, left);
  glove(rig, mats, false);
  glove(left, mats, true);
  const { box, rod, ring, hose, flush } = batch(body, mats);
  const alt = slot === 2,
    end = alt ? -25 : -35;
  // A replaceable lateral power cell, moved along its own guide during reload.
  const cell = new T.Group();
  const pack = batch(cell, mats);
  pack.box(ink, 0, 0, 0, 3.9, 6.2, 9.4, 0.6);
  pack.box(bone, -1.88, 0.2, 0, 1, 4.8, 8.8, 0.42);
  pack.box(steel, -2.34, 0.28, -0.6, 0.35, 2.8, 6, 0.13);
  for (let j = 0; j < 4; j++) pack.box(light, -2.53, 0.32, -2.7 + 1.4 * j, 0.16, 1.92, 0.52, 0.07, 0.21);
  pack.box(flare, -2.36, 0, 3.45, 0.32, 3.8, 0.8, 0.15);
  pack.flush();
  rig.add(cell);
  const rotor = new T.Group();
  const vanes = batch(rotor, mats);
  const n = alt ? 6 : 4;
  const radius = alt ? 6.9 : 4.32;
  for (let i = 0; i < n; i++) {
    const a = (i * 2 * pi) / n;
    const x = Math.cos(a),
      y = Math.sin(a);
    vanes.box(
      alt ? bone : steel,
      x * radius,
      y * radius,
      0,
      1.2,
      alt ? 3.8 : 2.6,
      alt ? 9.4 : 4,
      0.34,
      0,
      0,
      a,
    );
    vanes.box(ink, x * radius, y * radius, alt ? 4.74 : 2, 0.88, alt ? 3.1 : 2, 0.26, 0.1, 0, 0, a);
    vanes.box(light, x * radius, y * radius, alt ? 4.93 : 2.18, 0.46, alt ? 2.45 : 1.3, 0.25, 0.11, 0, 0, a);
    if (alt) vanes.box(flare, x * (radius + 0.57), y * (radius + 0.57), 1.1, 0.27, 2.9, 2, 0.07, 0, 0, a);
  }
  vanes.flush();
  body.add(rotor);
  rod(rubber, [0, -1, 3], [0, -13, 7], 2, 2.7);
  rod(ink, [0, 0, end], [0, 0, 11], 3.7, 4.45, 8);
  box(rubber, 0, 0, 1, 9, 8, 19, 1.6);
  box(bone, 0, 0, 2, 9.6, 8.6, 14, 1.3);
  box(ink, 0, 0.25, 8, 8.9, 7.5, 5.5, 1.1);
  box(steel, 0, 0, 10.45, 7.9, 6.9, 0.65, 0.32);
  box(rubber, 0, 0.3, 10.8, 7.5, 5.9, 0.7, 0.35);
  const lcd = new T.Mesh(new T.PlaneGeometry(6.7, 4.8), screen);
  lcd.position.set(0, 0.3, 11.18);
  body.add(lcd);
  for (const side of [-1, 1]) {
    box(ink, side * 4.72, 0, 1, 1.1, 6.2, 12, 0.5);
    box(steel, side * 5.21, 0, 1, 0.3, 4.6, 11);
    box(bone, side * 5.35, 0.35, 1, 0.4, 4.3, 10);
    for (let j = 0; j < 6; j++) box(ink, side * 5.57, 0.3, 4 - j * 1.25, 0.12, 3, 0.72, 0.05, 0.3);
    for (const z of [-4.5, 6.3]) {
      rod(steel, [side * 4.6, 2.8, z], [side * 5.14, 2.8, z], 0.44, 0.44, 6);
      rod(rubber, [side * 5.14, 2.8, z], [side * 5.16, 2.8, z], 0.22, 0.22, 6);
    }
    hose(flare, 0.31, [side * 3, 1, 6], [side * 4.7, 1.8, 7.4], [side * 4.7, 1, 9.6], [side * 3.4, -3, 10.2]);
    box(light, side * 4.35, 3.6, 1, 0.5, 0.48, 6, 0.2, 0, 0, side * -0.7);
    box(ink, side * 2.95, 4.2, 1, 1.35, 0.65, 13);
    box(flare, side * 2.95, 4.56, 3, 1, 0.15, 6);
    for (let j = 0; j < 3; j++) box(bone, side * 2.95, 4.58, 3 + j, 1, 0.18, 0.27, 0.05);
    box(bone, side * 4, 0, -18, 2.1, 5, 10, 1);
    box(ink, side * 4.98, 0.4, -18, 0.4, 2, 8);
    box(light, side * 5.17, 0.4, -18, 0.25, 0.46, 6);
  }
  // Suspended energy chamber
  rod(light, [0, 0, -14], [0, 0, -5], 3.76);
  for (let j = 0; j < 5; j++) ring(ink, 0, 0, -13 + j * 1.7, 3.8, 0.49);
  for (const z of [-14, -5, -23]) ring(steel, 0, 0, z, 4, 0.46);
  if (alt) {
    for (const z of [-25, -22, -19]) {
      ring(flare, 0, 0, z, 5.4, 1.2);
      ring(light, 0, 0, z + 1, 5.4, 0.33);
    }
  } else {
    for (let j = 0; j < 7; j++) ring(j === 4 ? flare : ink, 0, 0, -34 + j * 1.48, 3.8, 0.55);
    box(bone, 0, 3.8, -27, 4, 1.75, 10, 0.7);
    box(ink, 0, 4.6, -27, 2, 0.35, 7);
    box(light, 0, 4.86, -27, 0.5, 0.2, 5);
  }
  // Open reflex frame centred on local (0,10,0).
  box(ink, 0, 4.8, 0, 6.6, 2, 7, 0.6);
  box(steel, 0, 5.7, 0, 5.5, 0.65, 6);
  for (const side of [-1, 1]) {
    box(ink, side * 3.28, 8.4, 0, 0.87, 6.5, 2.7, 0.38, 0, 0, -side * 0.17);
    box(ink, side * 2.89, 12.35, 0, 0.86, 2.7, 2.7, 0.37, 0, 0, side * 0.8);
    box(light, side * 3.4, 9.95, 1.39, 0.4, 0.26, 0.12, 0.05);
    box(flare, side * 3.07, 7, 1.36, 0.64, 0.68, 0.15, 0.05);
  }
  for (const side of [-1, 1]) {
    // Recessed optic surrounds and locking pins on the back of the housing.
    box(steel, side * 3.28, 8.35, 1.35, 0.58, 5.65, 0.12, 0.05, 0, 0, -side * 0.17);
    for (const y of [7.69, 8.12, 8.55])
      box(ink, side * (3.28 + (y - 8.35) * 0.17), y, 1.46, 0.53, 0.18, 0.12, 0.05);
    box(light, side * 3.55, 10, 1.5, 0.46, 0.13, 0.2, 0.05);
    for (const y of [-2.6, 2.85]) {
      rod(steel, [side * 3.55, y, 10.78], [side * 3.55, y, 11.18], 0.28, 0.28, 8);
      rod(rubber, [side * 3.55, y, 11.18], [side * 3.55, y, 11.2], 0.14, 0.14, 6);
    }
    box(steel, side * 2.7, 5, 3.45, 0.65, 1.05, 0.48, 0.1);
    box(flare, side * 2.7, 5, 3.71, 0.34, 0.58, 0.15, 0.06);
    for (let i = 0; i < 5; i++) box(steel, side * 0.96, 4.39, 4.1 + 0.87 * i, 1.56, 0.32, 0.39, 0.14);
  }
  box(ink, 0, 13.18, 0, 4.5, 0.83, 2.7, 0.36);
  box(light, 0, 6.02, 2.94, 1, 0.24, 0.15, 0.07);
  flush();
  return { rig, body, left, end, cell, rotor };
}

// The run's parts on the gun (dusk/forms.js): each its own piece in its own colour, so that the gun
// shows what was picked and grows with every gate.
const pieces = {
  split({ rod, box }) {
    for (const x of [-7.2, 7.2]) {
      rod(ink, [x, 0.6, -14], [x * 0.9, 0.6, -35], 1.7, 1.35);
      rod(light, [x * 0.9, 0.6, -34.6], [x * 0.89, 0.6, -36.4], 1.5);
      box(light, x * 1.16, 1.6, -21, 0.5, 0.7, 9);
      box(steel, x * 0.72, 0.6, -17, 4, 1.4, 3);
    }
  },
  lance({ rod, ring, box }) {
    rod(light, [0, 0, -34], [0, 0, -58], 0.95, 0.5);
    for (let i = 0; i < 4; i++) ring(steel, 0, 0, -38 - i * 5, 2.5 - i * 0.4, 0.45);
    for (const x of [-2.6, 2.6]) box(ink, x, 0, -44, 0.7, 1.5, 20);
  },
  arc({ ring, rod }) {
    for (const z of [-19, -24, -29]) {
      ring(ink, 0, 0, z, 7.4, 0.95);
      ring(light, 0, 0, z + 0.9, 7.4, 0.5);
    }
    for (const x of [-7.4, 7.4]) rod(light, [x, 0, -18], [x, 0, -30], 0.42);
  },
  blast({ rod, ring, box }) {
    rod(ink, [-8.6, -4.6, -9], [-8.6, -4.6, 3], 4.3);
    for (const z of [-7.5, -3, 1.5]) ring(light, -8.6, -4.6, z, 4.35, 0.6);
    for (let i = 0; i < 6; i++) box(light, -8.6 + 2.6 * Math.cos(i * 1.05), -4.6 + 2.6 * Math.sin(i * 1.05), 3.3, 1.5, 1.5, 0.6);
  },
  frost({ rod, box }) {
    for (const [x, y] of [[-6.6, 5.6], [-6.6, 2.2]]) {
      rod(light, [x, y, -11], [x, y, 4], 1.35);
      for (const z of [-11, -3.5, 4]) rod(steel, [x, y, z - 0.7], [x, y, z + 0.7], 1.65);
    }
    box(bone, -5.4, 3.9, -3.5, 1.2, 5, 3);
  },
  thief({ rod, ring, box }) {
    rod(steel, [-3.4, 5, 6], [-6.4, 12, 7], 0.5);
    ring(light, -6.6, 13.2, 7, 2.3, 0.5);
    box(light, -6.6, 13.2, 7, 1.2, 1.2, 1.2);
    rod(ink, [-3.4, 4.6, 4.5], [-3.4, 4.6, 8], 1.3);
  },
};
const install = 0.75;

export function hands() {
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(61, 1, 0.1, 160);
  const mats = [
    new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.29, roughness: 0.38 }),
    new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
    new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.91 }),
  ];
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 184;
  const ctx = canvas.getContext("2d"),
    map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  const screen = new T.MeshBasicMaterial({ map, toneMapped: false });
  const models = [null, model(1, mats, screen), model(2, mats, screen)];
  const fitted = {};
  // Pieces are made when first picked, and hang from the gun in the hand.
  function fit(p, t, body) {
    const on = p.forms ?? [];
    for (const k in fitted) fitted[k].visible = on.includes(k);
    on.forEach((k, i) => {
      const piece = (fitted[k] ??= (() => {
        const g = new T.Group();
        const colour = new T.MeshBasicMaterial({ color: new T.Color(forms[k].colour).multiplyScalar(1.25), toneMapped: false });
        const made = batch(g, [mats[0], colour, mats[2]]);
        pieces[k](made);
        made.flush();
        return g;
      })());
      if (piece.parent !== body) body.add(piece);
      const age = i === on.length - 1 ? t - (p.fitted ?? -9) : 9;
      const u = Math.min(1, Math.max(0, age / install));
      // It slams home from the front, bright, then settles.
      piece.position.z = -26 * (1 - Math.min(1, u * 1.8)) ** 2;
      piece.scale.setScalar(1 + 0.5 * (1 - u) ** 2);
    });
    const age = (t - (p.fitted ?? -9)) / install;
    return on.length && age < 1.35 ? Math.sin(Math.PI * Math.min(1, Math.max(0, age / 1.35))) : 0;
  }
  const rim = new T.DirectionalLight(0xffb591, 3),
    sun = new T.DirectionalLight(0xc8dcff, 2.3);
  rim.position.set(-4, 2, -4);
  sun.position.set(-1, 4, 2);
  const glow = new T.PointLight(0x29edff, 40, 36);
  scene.add(new T.HemisphereLight(0xc3d6ff, 0x644c75, 1.65), rim, sun, glow, models[1].rig, models[2].rig);
  let last = "",
    run = 0,
    slide = 0,
    aside = 0,
    dash = 0,
    swap = 0,
    prev = 0,
    old = 1,
    recoil = 0,
    lagX = 0,
    lagY = 0,
    yaw = 0,
    pitch = 0,
    spin = 0,
    previousPlayer;
  const smooth = (a, b, x) => {
    const u = T.MathUtils.clamp((x - a) / (b - a), 0, 1);
    return u * u * (3 - 2 * u);
  };
  return (renderer, p, t, aspect, settings = {}, choosing = false) => {
    const slot = p.slot || 1,
      { rig, body, left, cell, rotor } = models[slot],
      g = gear[slot];
    models[3 - slot].rig.visible = false;
    rig.visible = true;
    const ammo = p.ammo ?? g.capacity,
      chargeBars = Math.round((p.charge || 0) * 15),
      key = slot + ":" + ammo + ":" + chargeBars;
    if (last !== key) {
      last = key;
      ctx.fillStyle = "#061520";
      ctx.fillRect(0, 0, 256, 184);
      ctx.fillStyle = ammo / g.capacity < 0.25 ? "#ff713f" : "#82faff";
      ctx.textAlign = "center";
      ctx.font = "bold 24px monospace";
      ctx.fillText(slot === 1 ? "K / PULSE" : "K / FLUX", 128, 32);
      ctx.font = "bold 112px monospace";
      ctx.fillText(String(ammo).padStart(2, "0"), 128, 133);
      if (chargeBars) ctx.fillStyle = chargeBars > 12 ? "#fffad8" : "#ff9160";
      for (let i = 0; i < (chargeBars || (ammo / g.capacity) * 15); i++)
        ctx.fillRect(18 + i * 15, 151, 11, 14);
      map.needsUpdate = true;
    }
    const show = p.forms ? fit(p, t, body) : 0;
    if (!p.forms) for (const k in fitted) fitted[k].visible = false;
    const dt = Math.min(0.1, Math.max(0, t - prev)),
      blend = 1 - Math.exp(-14 * dt);
    prev = t;
    const charge = p.charge || 0;
    if (previousPlayer !== p) {
      previousPlayer = p;
      recoil = run = dash = slide = aside = swap = lagX = lagY = spin = 0;
      old = slot;
      yaw = p.yaw || 0;
      pitch = p.pitch || 0;
    }
    const lookX = (p.yaw || 0) - yaw,
      lookY = (p.pitch || 0) - pitch;
    yaw += lookX;
    pitch += lookY;
    const damping = Math.exp(-17 * dt);
    lagX = T.MathUtils.clamp(lagX * damping - lookX * 4.8, -1.45, 1.45);
    lagY = T.MathUtils.clamp(lagY * damping - lookY * 5.3, -1.22, 1.22);
    if (old !== slot) {
      swap = 1;
      old = slot;
    }
    swap *= Math.exp(-13 * dt);
    const ready = p.noise > 0 || p.ads > 0.05 || charge > 0 || p.reload > 0;
    run += ((p.sprint && !ready ? 1 : 0) - run) * (ready ? 1 - Math.exp(-36 * dt) : blend);
    slide += ((p.slide ? 1 : 0) - slide) * blend;
    // At the gates the gun is lowered, clear of what they show.
    aside += ((choosing && !ready ? 1 : 0) - aside) * (1 - Math.exp(-7 * dt));
    dash += ((p.dash ? 1 : 0) - dash) * blend;
    const phase = 1 - (p.reload || 0) / g.refill;
    const reload = smooth(0, 0.24, phase) * (1 - smooth(0.75, 1, phase));
    const reach = smooth(0.08, 0.28, phase) * (1 - smooth(0.75, 0.94, phase));
    const pull = smooth(0.28, 0.47, phase) * (1 - smooth(0.56, 0.72, phase));
    const seat = Math.sin(pi * smooth(0.7, 0.8, phase));
    const hip = 1 - smooth(0, 0.94, p.ads || 0) * (1 - reload);
    const shake = hip * (settings.shake ?? 1);
    const sway = hip * Math.min(1, Math.hypot(p.vx || 0, p.vz || 0) / 5) * (settings.shake ?? 1);
    const wave = Math.sin(p.bob || 0) * sway,
      beat = Math.cos(2 * (p.bob || 0)) * sway;
    // Smooth the recovery separately from the sharp leading edge. ADS keeps
    // the frame fixed on the reticle and only displaces it along the view axis.

    const impulse = (p.kick || 0) ** 2 * (slot === 1 ? 1 : 2);
    recoil += (impulse - recoil) * (1 - Math.exp(-dt * (impulse > recoil ? 62 : 25)));
    const kick = 0.35 * impulse + 0.65 * recoil;
    const drop = (aside * 0.95 + swap + dash * 0.5 + Math.sin((p.heal || 0) * 2.33) * 0.75) * hip;
    const carry = Math.min(1, aspect / 1.34);
    rig.position.set(
      (17 + wave * (0.8 + run) - run * 1.6) * hip * carry - reload * 2 + lagX * shake,
      -10 -
        hip * (8.1 + run * 4 + beat * 0.55 + Math.sin(t * 2) * 0.19 + (p.land || 0) * 14) -
        drop * 12 +
        lagY * shake +
        reload * 2.6 -
        seat * 0.8,
      -53 + hip * 4 + kick * 1.8 - charge * 1.9 - reload * 5,
    );
    rig.rotation.set(
      hip * (0.115 + wave * 0.016 - (p.vy || 0) * 0.005) - drop * 0.28 + reload * 0.07 + lagY * shake * 0.013,
      hip * (0.176 * carry + run * 0.31 + slide * 0.13) + reload * 0.37 - lagX * shake * 0.018,
      hip * (-0.06 - 0.2 * run + 0.28 * slide) - reload * 0.65 - lagX * shake * 0.021,
    );
    body.rotation.x = kick * 0.037 * hip;
    // A new part: the gun is turned to the eye for a moment.
    if (show) {
      rig.position.x -= 7 * show;
      rig.position.y += 5 * show;
      rig.position.z -= 6 * show;
      rig.rotation.y += 0.42 * show;
      rig.rotation.z += 0.22 * show;
    }
    left.position.set(-reach * 6 - pull * 7, reach * 3 - pull * 15, reach * 10 + pull * 5);
    left.rotation.z = reach * 0.58;
    cell.position.set(-4.4 - pull * 7, -1.7 - pull * 15, -9.6 + pull * 5);
    cell.rotation.z = -pull * 0.18;
    spin += dt * (charge * 8 + kick * 11);
    rotor.rotation.z = spin;
    rotor.position.z = (slot === 1 ? -30 : -22) + kick * 1.12 - charge * 3.1;
    const width = 1 + charge * 0.25 + kick * 0.09;
    const deployed = slot === 2 ? width * (0.87 + 0.13 * hip) : width;
    rotor.scale.set(deployed, deployed, 1);
    glow.position.copy(rig.position);
    glow.position.z -= 9;
    glow.position.y += 6;
    glow.color.setHex(charge > 0 ? 0xff7434 : p.forms?.length ? forms[p.forms.at(-1)].colour : 0x29edff);
    glow.intensity = 260 * show + 35 + impulse * 220 + charge * (210 + 42 * Math.sin(charge * 31));
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    const clear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(scene, camera);
    renderer.autoClear = clear;
  };
}
