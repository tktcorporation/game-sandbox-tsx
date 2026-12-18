import { wrist } from "./wrist.js";
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { glow } from "./atmosphere.js";

// The maintenance bay opens toward -Z. Its steelwork is outside the playfield
// hierarchy and is hidden before drawing either a live raid or a scout view.
function workshop(scene) {
  const bay = new T.Group();
  const pieces = [];
  const tubes = [];
  const steel = 0x323b4b,
    dark = 0x111621,
    zinc = 0x84919a,
    hazard = 0xf97f28;
  function part(x, y, z, w, h, d, color, angle = 0) {
    const geo = new T.BoxGeometry(w, h, d);
    geo.rotateZ(angle);
    geo.translate(x, y, z);
    const tint = new T.Color(color);
    const attr = new T.BufferAttribute(new Float32Array(72), 3);
    for (let i = 0; i < 24; i++) attr.setXYZ(i, tint.r, tint.g, tint.b);
    geo.setAttribute("color", attr);
    (color === 0xffffff ? tubes : pieces).push(geo);
  }
  // Sliding shutter, motor, overlapping lip and recessed light rails.
  const z = 29.88;
  part(0, 3.83, z, 10, 1.2, 0.32, steel);
  for (let i = 0; i < 8; i++) {
    part(0, 3.29 + i * 0.135, z + 0.181, 10, 0.037, 0.065, dark);
    part(0, 3.3 + i * 0.135, z + 0.214, 10, 0.012, 0.018, zinc);
  }
  part(0, 3.18, z, 10, 0.12, 0.53, dark);
  part(0, 3.13, z + 0.28, 10, 0.019, 0.07, zinc);
  for (const x of [-3.72, 4.12]) {
    const s = Math.sign(x);
    part(x, 1.76, z, 0.325, 3.52, 0.44, steel);
    part(x - s * 0.126, 1.65, z + 0.23, 0.069, 3.3, 0.11, dark);
    part(x - s * 0.172, 1.65, z + 0.24, 0.022, 3.3, 0.061, zinc);
    part(x, 0.31, z, 0.43, 0.62, 0.56, dark);
    for (let i = 0; i < 5; i++) part(x, 0.11 + 0.106 * i, z + 0.284, 0.312, 0.054, 0.018, hazard, s * 0.31);
    part(x, 1.86, z + 0.29, 0.17, 1.1, 0.135, dark);
    part(x, 1.86, z + 0.365, 0.055, 0.95, 0.03, 0xffffff);
    for (let i = 0; i < 3; i++)
      part(x + 0.14 * s, 1.6, z + 0.264 + i * 0.05, 0.046, 3.2, 0.04, i ? dark : hazard);
    for (let i = 0; i < 9; i++) part(x, 0.53 + i * 0.29, z + 0.238, 0.058, 0.056, 0.04, zinc);
    part(x - 0.36 * s, 2.86, z, 0.95, 0.13, 0.29, steel, -s * 0.71);
    part(x - 0.36 * s, 2.86, z + 0.149, 0.93, 0.025, 0.018, hazard, -s * 0.71);
    part(x - 0.51 * s, 3.03, z + 0.38, 1.6, 0.14, 0.34, steel);
    part(x - 0.51 * s, 2.96, z + 0.496, 1.37, 0.066, 0.08, 0xffffff);
    glow(bay, x - 0.51 * s, 2.94, z + 0.56, 1.26, 0x9aeaff, 0.42);
  }
  for (const [parts, mat] of [
    [pieces, new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.51, roughness: 0.48 })],
    [tubes, new T.MeshBasicMaterial({ color: new T.Color(1.7, 3.3, 4.3) })],
  ]) {
    bay.add(new T.Mesh(mergeGeometries(parts), mat));
    parts.forEach((g) => g.dispose());
  }

  // Distressed paint, translucent so the street and reflections show through.
  const stamp = document.createElement("canvas");
  stamp.width = stamp.height = 768;
  const c = stamp.getContext("2d");
  c.translate(384, 384);
  c.strokeStyle = "#fff2ce";
  c.fillStyle = "#ff7629";
  for (let i = 0; i < 72; i++) {
    c.rotate(Math.PI / 36);
    if (i % 18 === 0) {
      c.beginPath();
      c.arc(0, 0, 279, 0.06, Math.PI * 0.5 - 0.06);
      c.lineWidth = 8;
      c.stroke();
      c.fillRect(-13, 247, 26, 63);
    } else if (i % 3 === 0) c.fillRect(-5, 293, 10, 18);
    else c.fillRect(-2, 296, 4, 9);
  }
  c.fillStyle = "#f4e2b9";
  for (const s of [-1, 1]) {
    c.fillRect(342 * s - 4, -223, 8, 446);
    c.fillRect(s * 313 - 33, 219, 66, 8);
    c.fillRect(s * 313 - 33, -227, 66, 8);
  }
  let seed = 385;
  const noise = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 13000; i++)
    c.clearRect(noise() * 768 - 384, noise() * 768 - 384, noise() * 6, noise() * 4);
  const map = new T.CanvasTexture(stamp);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 8;
  const paint = new T.Mesh(
    new T.PlaneGeometry(2.87, 2.87),
    new T.MeshBasicMaterial({ map, transparent: true, opacity: 0.72, depthWrite: false, toneMapped: false }),
  );
  paint.rotation.order = "YXZ";
  paint.rotation.x = -Math.PI / 2;
  paint.rotation.y = -0.42;
  bay.add(paint);
  const response = new T.Mesh(
    new T.RingGeometry(1.098, 1.122, 96),
    new T.MeshBasicMaterial({ color: 0x58eeff, transparent: true, depthWrite: false, toneMapped: false }),
  );
  response.rotation.x = -Math.PI / 2;
  bay.add(response);
  bay.visible = false;
  scene.add(bay);
  return { bay, paint, response };
}

export function garage(scene, cam, edge, flash) {
  const { bay, paint, response } = workshop(scene);
  const original = edge.color.clone();
  const turns = new Map();
  let mode = "home",
    reduced = false,
    focus = 0,
    pressed = 0,
    close = 0,
    zoom = 0;
  let reaction = 0,
    notice = 0,
    last,
    lean = 0,
    age = 0,
    targetZoom = 0;
  function stage(next, quiet) {
    reduced = !!quiet;
    if (mode === next) return;
    mode = next;
    if (mode === "units") react("confirm");
    else {
      focus = pressed = targetZoom = 0;
    }
  }
  function react(action) {
    if (action === "focus") focus = 1;
    if (action === "cancel") focus = pressed = 0;
    if (action === "press") pressed = 1;
    if (action === "notice") notice = 0.52;
    if (action === "confirm") {
      pressed = focus = 0;
      reaction = 0.4;
    }
  }
  function turn(amount) {
    if (!last || !Number.isFinite(amount)) return;
    turns.set(last, (turns.get(last) || 0) + amount);
  }
  let tester;
  function training(course, rank, play) {
    tester ??= wrist(scene, cam);
    tester.set(course, rank, play);
  }
  function hide() {
    tester?.hide();
    if (!bay.visible) return;
    bay.visible = false;
    edge.color.copy(original);
    edge.intensity = 1.28;
    flash.intensity = 0;
    flash.color.setHex(0x74efff);
  }
  function frame(hero, pose, t, elapsed) {
    bay.visible = true;
    const type = pose.type;
    const narrow = cam.aspect < 1.05;
    const editing = mode === "units";
    const dt = Math.min(0.1, elapsed);
    if (last !== type) {
      if (last) react("confirm");
      last = type;
      age = 0;
    }
    const progress = (value, target, speed) =>
      reduced ? target : T.MathUtils.damp(value, target, speed, dt);
    close = progress(close, +editing, editing ? 13 : 22);
    zoom = progress(zoom, targetZoom, 17);
    lean = progress(lean, pressed, 38);
    const pulse = reduced ? 0 : Math.sin((reaction / 0.4) * Math.PI);
    const light = Math.max(
      reaction / 0.4,
      focus * 0.58,
      pressed,
      notice > 0 ? (reduced ? 1 : Math.sin((notice / 0.52) * Math.PI * 2) ** 2) : 0,
    );
    const clock = reduced ? 0 : t;
    const homeX = narrow ? 0.82 : T.MathUtils.lerp(0.1, Math.min(1.52, cam.aspect * 0.77), close);
    const step = type === "Anchor" ? 0 : close * (type === "Hound" ? 0.22 : 0.13);
    pose.x = homeX - step * 0.38;
    pose.z = 31.36 + step;
    pose.walk = step * 2;
    pose.yaw = 2.11 + (turns.get(type) || 0) + close * 0.23;
    pose.state = type === "Bastion" && editing ? "guard" : "idle";
    // Use the actual folding leg pose on the stand. No attack is simulated.
    pose.warn = type === "Hound" && editing && !reduced ? reaction : 0;
    if (type === "Wisp" && editing && !reduced) pose.y = 0.7 + 0.09 * pulse;
    hero.update(pose, clock);
    hero.visible = !tester?.visible;
    // Motion is applied only to the friendly preview rig, after its idle pose.
    const head = hero.getObjectByName("head");
    const body = hero.getObjectByName("torso");
    if (body) {
      body.rotation.x -= 0.078 * lean + 0.035 * pulse;
      body.position.y -= 0.026 * lean;
      if (type === "Anchor" && !reduced) body.rotation.y += 0.45 * Math.sin(age * 1.54);
      if (type === "Hound") body.position.y -= pulse * 0.072;
    }
    if (head) head.rotation.y = T.MathUtils.lerp(head.rotation.y, 0.45, Math.min(1, light + close * 0.35));
    paint.position.set(homeX, 0.012, 31.36);
    response.position.set(homeX, 0.021, 31.36);
    response.material.opacity = 0.16 * close + 0.82 * light;
    edge.color.setHex(0xd8f2ff);
    edge.intensity = 1.4;
    flash.color.setHex(0x75daff);
    flash.position.set(homeX + 1.21, 2.38, 30.58);
    flash.intensity = 3.2 + light * 4.8;

    // Track a point in the body while dollying. Preserve screen space for
    // prices and controls; the camera never rolls on selection or drag.
    const big = type === "Bastion";
    const low = type === "Hound" || type === "Anchor";
    const distance = big ? 4.13 : low ? 3.07 : 3.35;
    const targetY = big ? 1.19 : low ? 0.74 : 1;
    const dolly = distance * (1 - 0.097 * zoom) * (narrow ? Math.max(1, 0.49 / cam.aspect) : 1);
    const fov = narrow ? (big ? 77 : 67) : big ? 52 : 46;
    const tan = Math.tan((fov * Math.PI) / 360);
    const sx = narrow ? (big ? 0.54 : 0.59) : 0.73;
    const sy = narrow ? 0.302 : 0.456;
    const yaw = -0.5 + Math.atan((sx * 2 - 1) * cam.aspect * tan);
    const pitch = Math.atan2(targetY - 1.05, dolly) + Math.atan((sy * 2 - 1) * tan);
    cam.fov = fov;
    cam.position.set(
      T.MathUtils.lerp((narrow ? -0.44 : -1.46) + 0.1 * Math.sin(clock * 0.12), pose.x - dolly * Math.sin(0.5), close),
      T.MathUtils.lerp(1.06 + 0.025 * Math.sin(clock * 0.21), 1.05, close),
      T.MathUtils.lerp(
        narrow ? 34.55 : 34.78,
        31.36 + (type === "Anchor" ? 0 : type === "Hound" ? 0.22 : 0.13) + dolly * Math.cos(0.5),
        close,
      ),
    );
    cam.rotation.set(
      T.MathUtils.lerp(narrow ? -0.26 : -0.021, pitch, close),
      T.MathUtils.lerp(narrow ? -0.311 : -0.4, yaw, close),
      0,
      "YXZ",
    );
    tester?.frame(reduced);
    age += dt;
    reaction = Math.max(0, reaction - dt);
    notice = Math.max(0, notice - dt);
  }
  return {
    get shown() {
      return bay.visible;
    },
    frame,
    training,
    hide,
    stage,
    react,
    turn,
    zoom: (value) => {
      targetZoom = T.MathUtils.clamp(value, 0, 1);
    },
  };
}
