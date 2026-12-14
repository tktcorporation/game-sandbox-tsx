import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { gear } from "./combat.js";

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
    add(new T.TubeGeometry(path, points.length * 4, r, 7, false), col);
  }
  function flush() {
    sets.forEach((geos, i) => {
      if (geos.length) parent.add(new T.Mesh(mergeGeometries(geos), materials[i]));
    });
  }
  return { add, box, ring, rod, hose, flush };
}

function glove(parent, mats, left) {
  const { box, rod, hose, flush } = batch(parent, mats);
  const z = left ? -18 : 4;
  const A = left ? [-29, -26, 10] : [18, -27, 23],
    B = left ? [-8, -10, z + 3] : [4, -10, z + 5];
  const side = left ? -1 : 1;
  const at = (t) =>
    v(...A)
      .lerp(v(...B), t)
      .toArray();
  rod(ink, A, B, 6, 4.5, 16);
  for (let j = 0; j < 11; j++) {
    const a = 0.09 * j;
    rod(j === 8 ? flare : j > 8 ? rubber : 0x293242, at(a), at(a + 0.065), 6.4 - 1.6 * a, 5.8 - 1.6 * a, 14);
  }
  for (const offset of [-1, 1]) {
    const path = [0.05, 0.5, 0.92].map((a) =>
      at(a).map((n, i) => n + (i === 1 ? 4.9 - a : i === 2 ? offset * 2 : 0)),
    );
    hose(steel, 0.12, ...path);
  }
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
  box(ink, 0, 13.18, 0, 4.5, 0.83, 2.7, 0.36);
  box(light, 0, 6.02, 2.94, 1, 0.24, 0.15, 0.07);
  flush();
  return { rig, body, left, end };
}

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
  const rim = new T.DirectionalLight(0xffb591, 3),
    sun = new T.DirectionalLight(0xc8dcff, 2.3);
  rim.position.set(-4, 2, -4);
  sun.position.set(-1, 4, 2);
  const glow = new T.PointLight(0x29edff, 40, 36);
  scene.add(new T.HemisphereLight(0xc3d6ff, 0x644c75, 1.65), rim, sun, glow, models[1].rig, models[2].rig);
  let last = "",
    run = 0,
    slide = 0,
    dash = 0,
    swap = 0,
    prev = 0,
    old = 1,
    recoil = 0,
    previousPlayer;
  return (renderer, p, t, aspect, settings = {}) => {
    const slot = p.slot || 1,
      { rig, body, left } = models[slot],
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
    const dt = Math.min(0.1, Math.max(0, t - prev)),
      blend = 1 - Math.exp(-14 * dt);
    prev = t;
    if (old !== slot) {
      swap = 1;
      old = slot;
    }
    swap *= Math.exp(-13 * dt);
    run += ((p.sprint && !p.noise ? 1 : 0) - run) * blend;
    slide += ((p.slide ? 1 : 0) - slide) * blend;
    dash += ((p.dash ? 1 : 0) - dash) * blend;
    const reload = Math.sin((pi * (p.reload || 0)) / g.refill);
    const hip = 1 - (p.ads || 0) * (1 - reload);
    const sway = hip * Math.min(1, Math.hypot(p.vx || 0, p.vz || 0) / 5) * (settings.shake ?? 1);
    const wave = Math.sin(p.bob || 0) * sway,
      beat = Math.cos(2 * (p.bob || 0)) * sway;
    // Smooth the recovery separately from the sharp leading edge. ADS keeps
    // the frame fixed on the reticle and only displaces it along the view axis.
    if (previousPlayer !== p) {
      previousPlayer = p;
      recoil = 0;
    }
    const impulse = (p.kick || 0) ** 2 * (slot === 1 ? 1 : 2);
    recoil += (impulse - recoil) * (1 - Math.exp(-dt * (impulse > recoil ? 62 : 25)));
    const kick = 0.35 * impulse + 0.65 * recoil;
    const drop = swap + dash * 0.5 + Math.sin((p.heal || 0) * 2.33) * 0.75;
    rig.position.set(
      (17 + wave * (0.8 + run) - run * 3) * hip * Math.min(1, aspect / 1.34) - reload * 5,
      -10 - hip * (9 + run * 2 + beat * 0.55 + Math.sin(t * 2) * 0.19 + (p.land || 0) * 14) - drop * 12,
      -53 + hip * 4 + kick * 1.8,
    );
    rig.rotation.set(
      hip * (0.115 + wave * 0.016 - (p.vy || 0) * 0.005) - drop * 0.28 + reload * 0.22,
      hip * (0.176 + run * 0.45 + slide * 0.2) + reload * 0.31,
      hip * (-0.06 - 0.2 * run + 0.28 * slide) + reload * 0.86,
    );
    body.rotation.x = kick * 0.037 * hip;
    left.position.set(-reload * 5, -reload * 6, reload * 23);
    glow.position.copy(rig.position);
    glow.position.z -= 9;
    glow.position.y += 6;
    const charge = p.charge || 0;
    glow.color.setHex(charge > 0 ? 0xff7434 : 0x29edff);
    glow.intensity = 35 + impulse * 220 + charge * (210 + 42 * Math.sin(charge * 31));
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    const clear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(scene, camera);
    renderer.autoClear = clear;
  };
}
