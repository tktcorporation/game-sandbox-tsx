import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { entries, boxes } from "./map.js";
import { sites } from "./raid.js";
import { unit } from "./ai.js";
import { lineClear } from "./combat.js";
import { problem } from "./base.js";

const aqua = "#53f9e3",
  gold = "#ffd176",
  red = "#ff735c",
  fog = "#a4c4d9";
const v = (x, y, z) => new T.Vector3(x, y, z);
const copy = (a) => a.map((s) => ({ ...s }));
function dispose(root) {
  root.traverse((o) => {
    o.geometry?.dispose();
    o.material?.dispose();
  });
  root.clear();
}

// The board canvas is independent of the pointer-locked FPS canvas. Only one
// board is active, and the same context and town survive screen transitions.
let table;
function tableTop() {
  if (table) return table;
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
  const base = new T.Group(),
    buildings = [];
  const cube = new T.BoxGeometry(),
    ball = new T.IcosahedronGeometry(1, 0);
  const paint = new T.MeshLambertMaterial();
  const lamp = new T.MeshBasicMaterial();
  const parts = [];
  function stamp(x, y, z, w, h, d, tint, rx = 0, ry = 0, rz = 0, geo = cube, mat = paint) {
    const matrix = new T.Matrix4().compose(
      v(x, y, z),
      new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)),
      v(w, h, d),
    );
    parts.push({ matrix, tint, geo, mat });
  }
  function flush(parent) {
    for (const [geo, mat] of [
      [cube, paint],
      [cube, lamp],
      [ball, paint],
    ]) {
      const subset = parts.filter((o) => o.geo === geo && o.mat === mat);
      if (!subset.length) continue;
      const mesh = new T.InstancedMesh(geo, mat, subset.length);
      subset.forEach(({ matrix, tint }, i) => {
        mesh.setMatrixAt(i, matrix);
        mesh.setColorAt(i, new T.Color(tint));
      });
      parent.add(mesh);
    }
    parts.length = 0;
  }
  const lit = (x, y, z, w, h, d, color) => stamp(x, y, z, w, h, d, color, 0, 0, 0, cube, lamp);
  const tar = 0x223143,
    shadow = 0x111b2a,
    glass = 0x152936,
    stripe = 0x9ab3be;
  stamp(0, -1.15, 0, 80, 2.25, 80, tar);
  stamp(0, -2.38, 0, 80.6, 0.42, 80.6, 0x42546b);
  for (const side of [-1, 1]) {
    lit(40 * side, -0.32, 0, 0.05, 0.11, 80, 0x579ba2);
    lit(0, -0.32, 40 * side, 80, 0.11, 0.05, 0x579ba2);
    for (const x of [0, 22, -22]) {
      // Interrupted edge stripes follow cross-streets rather than drawing
      // a suggested route over the obstacles.
      for (const [z, d] of [
        [27, 24],
        [1, 17],
        [-19, 14],
      ])
        stamp(x + side * 4.28, 0.018, z, 0.135, 0.04, d, 0x8193a0);
      for (let j = 0; j < 6; j++) stamp(x + side * (0.45 + 0.63 * j), 0.03, 14, 0.33, 0.04, 1.65, stripe);
      for (let j = 0; j < 8; j++) stamp(x, 0.02, 19 + j * 2.6, 0.15, 0.045, 1.32, 0xbda069);
    }
    for (const z of [-12, 12])
      for (let x = -38; x <= 38; x += 3) stamp(x, 0.01, z + side * 1.74, 1.32, 0.04, 0.11, 0x657e8f);
  }
  for (const [i, b] of boxes.entries()) {
    const { x, z, w, d, h, kind } = b;
    const house = kind === "house" || kind === "shop";
    if (kind !== "step") {
      stamp(x, 0.014, z, w + 0.37, 0.055, d + 0.37, shadow);
      stamp(x + 0.34, 0.012, z + 0.25, w + 0.45, 0.042, d + 0.38, 0x192633);
    }
    if (house) {
      stamp(x, 0.19, z, w, 0.38, d, 0x778699);
      stamp(x, 0.45, z, w, 0.23, d, shadow);
      if (i % 3 === 0)
        for (const side of [-1, 1]) {
          const tx = x + side * (w * 0.5 - 0.32),
            tz = z + 0.39 * d;
          stamp(tx, 1.18, tz, 0.26, 2.3, 0.26, 0x5c4140);
          for (let j = 0; j < 4; j++)
            stamp(
              tx + Math.cos(j * 1.9) * 0.52,
              2 + j * 0.28,
              tz + Math.sin(j * 1.9) * 0.42,
              1.1,
              1.3,
              1.05,
              [0x39746e, 0x366754, 0x587e61, 0x679365][j],
              0.2,
              j,
              0.45,
              ball,
            );
        }
      continue;
    }
    if (kind === "car") {
      const car = [0xa96c63, 0xe0d8bf, 0x7194bb][i % 3];
      const long = w > d;
      stamp(x, 0.5, z, w, 0.8, d, car);
      stamp(x, 1.02, z, w * (long ? 0.68 : 0.89), 0.52, d * (long ? 0.89 : 0.68), glass);
      stamp(x, 1.4, z, w * (long ? 0.48 : 0.82), 0.2, d * (long ? 0.82 : 0.48), car);
      for (const end of [-1, 1])
        for (const side of [-1, 1]) {
          lit(
            x + (long ? end * 0.5 : side * 0.32) * w,
            0.7,
            z + (long ? side * 0.32 : end * 0.5) * d,
            long ? 0.09 : 0.44,
            0.23,
            long ? 0.44 : 0.09,
            end === 1 ? 0xff795b : 0xffebb9,
          );
        }
    } else {
      stamp(x, h / 2, z, w, h, d, kind === "wall" ? 0x97a4ad : 0x53667d);
      if (kind === "deck") {
        for (let j = -1; j <= 1; j++) stamp(x + j * 2.6, h + 0.04, z - 0.5, 0.12, 0.06, 4.4, stripe);
        stamp(x, h + 0.04, z - 2.66, 5.28, 0.06, 0.11, stripe);
      }
      if (kind === "step") stamp(x, h + 0.02, z + 0.19, w, 0.05, 0.11, i % 4 === 0 ? 0xffbc60 : stripe);
      if (kind === "wall")
        for (const side of [-1, 1])
          stamp(x + side * (w / 2 - 0.2), h + 0.06, z, 0.41, 0.14, d + 0.07, 0xedbc72);
    }
  }
  const spill = document.createElement("canvas");
  spill.width = spill.height = 96;
  const ctx = spill.getContext("2d");
  const grad = ctx.createRadialGradient(48, 48, 0, 48, 48, 48);
  grad.addColorStop(0, "#ffe4a5b0");
  grad.addColorStop(0.4, "#ff9a503f");
  grad.addColorStop(1, "#ff6d2800");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 96, 96);
  const lampAt = [
    [-17, 28],
    [-26, 12],
    [-17, -14],
    [4, 25],
    [-4, 13],
    [5, -6],
    [-5, -22],
    [17, 24],
    [26, 8],
    [17, -14],
    [11, -30],
  ];
  const lightPool = new T.InstancedMesh(
    new T.PlaneGeometry(7, 9).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({
      map: new T.CanvasTexture(spill),
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
    lampAt.length,
  );
  lampAt.forEach(([x, z], i) => {
    const sign = i % 2 ? 1 : -1;
    stamp(x, 1.72, z, 0.12, 3.4, 0.12, 0x26303c);
    stamp(x + sign * 0.55, 3.43, z, 1.26, 0.15, 0.18, 0x8192a2);
    lit(x + sign * 1.05, 3.48, z, 0.68, 0.22, 0.42, 0xffcb89);
    lightPool.setMatrixAt(i, new T.Matrix4().makeTranslation(x + sign * 0.9, 0.081, z));
  });
  base.add(lightPool);
  flush(base);
  // Each block's upper floors use local coordinates so just the one obscuring
  // a selected guard can retract, leaving the collision footprint visible.
  for (const [i, b] of boxes.entries()) {
    const { x, z, w, d, h, kind } = b;
    if (kind !== "house" && kind !== "shop") continue;
    const house = new T.Group();
    house.position.set(x, 0, z);
    const shop = kind === "shop",
      wall = [0xb2a998, 0x7a8895, 0xb3ada7, 0x8397a6][i % 4];
    const tile = [0x506887, 0x485871, 0x835d58, 0x384962, 0x54707c][i % 5];
    stamp(0, h / 2, 0, w, h, d, wall);
    stamp(0, h * 0.5, 0, w + 0.24, 0.22, d + 0.2, shadow);
    for (const side of [-1, 1])
      for (const f of [0.29, 0.73]) {
        for (const face of [-1, 1]) {
          const cx = face * w * 0.23;
          stamp(cx, h * f, side * d * 0.5, w * 0.31, 1.34, 0.13, glass);
          stamp(side * w * 0.5, h * f, face * d * 0.23, 0.14, 1.28, d * 0.28, glass);
          if ((i + side + face + Math.round(2 * f)) % 3 !== 0) {
            lit(cx, h * f, side * (d * 0.5 + 0.08), w * 0.25, 0.93, 0.06, i % 2 ? 0xffc27e : 0xffddab);
            lit(side * (w * 0.5 + 0.08), h * f, face * d * 0.23, 0.08, 0.89, d * 0.22, 0xffba75);
          }
          stamp(cx, h * f, side * (d * 0.5 + 0.13), 0.12, 1.24, 0.09, shadow);
        }
      }
    stamp(0, h, 0, w + 0.55, 0.29, d + 0.55, shadow);
    if (shop) {
      stamp(0, h + 0.18, 0, w + 0.3, 0.22, d + 0.3, 0x617b8f);
      stamp(0, h + 0.36, 0, w - 0.58, 0.16, d - 0.58, 0x435467);
      for (const side of [-1, 1]) {
        stamp(side * 2, h + 0.77, -1, 2, 0.9, 2.5, 0xa5b2b8);
        for (let j = 0; j < 4; j++) stamp(side * 2, h + 1.25, -1.68 + 0.42 * j, 1.4, 0.07, 0.16, shadow);
      }
      lit(0, 2.45, d / 2 + 0.21, w * 0.8, 0.61, 0.32, 0xff8155);
    } else {
      const slope = 0.31;
      for (const side of [-1, 1]) {
        stamp(
          0,
          h + 0.24 + d * 0.078,
          side * d * 0.25,
          w + 0.6,
          0.36,
          (d * 0.5 + 0.32) / Math.cos(slope),
          tile,
          slope * side,
        );
        for (let j = 1; j <= 8; j++) {
          const dz = (j * d) / 16;
          stamp(0, h + 0.45 + ((d * 0.5 - dz) * 0.16) / 0.5, side * dz, w + 0.63, 0.105, 0.1, 0x36485a);
        }
      }
      stamp(0, h + 0.55 + d * 0.16, 0, w + 0.7, 0.36, 0.56, 0x899aae);
      stamp(w * 0.31, h + 0.9, d * 0.19, 0.82, 1.95, 0.76, 0x87919a);
      stamp(w * 0.31, h + 1.92, d * 0.19, 0.92, 0.18, 0.86, 0x37475b);
    }
    flush(house);
    base.add(house);
    buildings.push({ b, house });
  }
  for (const s of sites) {
    const gem = new T.Mesh(
      new T.OctahedronGeometry(s.name === "CORE" ? 1.52 : 1.04),
      new T.MeshBasicMaterial({ color: aqua, wireframe: true }),
    );
    gem.position.set(s.x, 1.8, s.z);
    base.add(gem);
    const pad = new T.Mesh(
      new T.RingGeometry(s.name === "CORE" ? 3.76 : 2.79, s.name === "CORE" ? 4 : 3, 60),
      new T.MeshBasicMaterial({ color: aqua }),
    );
    pad.rotation.x = -Math.PI / 2;
    pad.position.set(s.x, 0.08, s.z);
    base.add(pad);
  }
  table = { renderer, base, buildings };
  return table;
}

// Miniatures intentionally enlarge the individual housings, feet and lamps
// while keeping the placement origin on the exact map coordinates.
const pieces = new Map();
function figure(type, color) {
  const key = type + color;
  if (!pieces.has(key)) {
    const body = new T.Group(),
      shell = 0xe0dbcf,
      trim = 0x26354b;
    const bits = [];
    const part = (c, x, y, z, w, h, d, r = 0) => {
      const geom = new T.BoxGeometry(w, h, d).rotateX(r).translate(x, y, z);
      const colors = new Float32Array(geom.attributes.position.count * 3);
      const tint = new T.Color(c);
      for (let i = 0; i < colors.length; i += 3) tint.toArray(colors, i);
      geom.setAttribute("color", new T.BufferAttribute(colors, 3));
      bits.push(geom);
    };
    const dog = type === "Hound",
      fly = type === "Wisp",
      tank = type === "Bastion",
      fixed = type === "Anchor";
    const h = dog ? 0.89 : tank ? 1.83 : fly ? 0.44 : 1.55;
    part(trim, 0, h, 0, 1.31, 0.74, dog ? 2.5 : 1.33);
    part(shell, 0, h + 0.29, 0, 1.16, 0.38, dog ? 2.4 : 1.25);
    if (!fly) {
      if (fixed) part(trim, 0, 0.58, 0, 1.05, 1.24, 1.05);
      else {
        part(trim, 0, h + 0.79, dog ? -1.07 : -0.24, 0.86, 0.64, 0.72);
        part(color, 0, h + 0.81, dog ? -1.44 : -0.62, 0.74, 0.25, 0.1);
      }
    }
    for (const side of [-1, 1]) {
      if (fly || fixed) {
        for (const a of [-1, 1]) {
          part(trim, side * 0.85, fly ? h : 0.2, a * 0.74, 0.7, 0.32, 0.67);
          part(color, side * 0.91, fly ? h + 0.19 : 0.4, a * 0.77, 0.51, 0.16, 0.48);
        }
        if (fixed) part(color, side * 0.46, h, -0.88, 0.42, 0.31, 1.4);
      } else {
        for (const z of dog ? [-0.86, 0.86] : [0]) {
          part(trim, side * 0.56, h * 0.46, z, 0.41, h * 0.9, 0.48, 0.13);
          part(shell, side * 0.62, h * 0.4, z - 0.13, 0.45, h * 0.51, 0.44, -0.22);
          part(trim, side * 0.61, 0.13, z - 0.22, 0.58, 0.24, 0.71);
        }
        if (!dog)
          part(
            tank ? color : shell,
            side * (tank ? 1.03 : 0.87),
            h,
            0.08,
            tank ? 0.9 : 0.52,
            tank ? 1.48 : 0.99,
            tank ? 1.56 : 1.04,
          );
      }
      part(color, side * 0.38, h + 0.52, 0.02, 0.24, 0.08, 0.92);
    }
    const mesh = new T.Mesh(mergeGeometries(bits), new T.MeshLambertMaterial({ vertexColors: true }));
    mesh.position.y = fly ? 2.1 : 0;
    body.add(mesh);
    const beacon = new T.Mesh(new T.BoxGeometry(0.79, 0.31, 0.26), new T.MeshBasicMaterial({ color }));
    beacon.position.set(0, h + mesh.position.y + 0.32, dog ? -1.26 : -0.74);
    body.add(beacon);
    const foot = new T.Mesh(new T.RingGeometry(1.42, 1.67, 36), beacon.material);
    foot.rotation.x = -Math.PI / 2;
    foot.position.y = 0.11;
    body.add(foot);
    const arrow = new T.Mesh(new T.ConeGeometry(0.58, 0.86, 3), beacon.material);
    arrow.position.set(0, 0.18, -2.07);
    arrow.rotation.x = -Math.PI / 2;
    body.add(arrow);
    pieces.set(key, body);
  }
  return pieces.get(key).clone();
}

export function board(
  el,
  specs,
  {
    edit = false,
    change = () => {},
    entry,
    onEntry,
    path,
    events = [],
    time,
    session = {},
    cameraState = session.camera,
    onSelect,
    onPreview,
    onPlace,
    compare = false,
    reducedMotion = false,
  } = {},
) {
  const root = document.createElement("div");
  root.style.cssText =
    "position:absolute;inset:0;overflow:hidden;touch-action:none;background:radial-gradient(ellipse,#19374b,#081420 80%)";
  el.append(root);
  const { renderer, base, buildings } = tableTop();
  const quiet = () =>
    reducedMotion || !!root.closest(".still") || matchMedia("(prefers-reduced-motion: reduce)").matches;
  const north = document.createElement("div");
  north.style.cssText =
    "pointer-events:none;position:absolute;right:12px;top:10px;font:700 12px monospace;text-align:center;color:#e8f7ff;z-index:1;text-shadow:0 1px 4px #031224";
  north.innerHTML = 'N<div style="font:22px/1 sans-serif;color:#74f5ed">↑</div>';
  const hint = document.createElement("div");
  hint.style.cssText =
    "position:absolute;pointer-events:none;background:#061927ee;color:white;border-left:3px solid #ffc66a;padding:5px 8px;z-index:3;font:bold 12px/1.4 sans-serif";
  hint.hidden = true;
  hint.role = "status";
  const rotate = document.createElement("div");
  rotate.style.cssText =
    "position:absolute;top:0;left:0;width:28px;height:28px;line-height:26px;border-radius:50%;border:1px solid #ffd176;font-size:20px;text-align:center;cursor:pointer;z-index:2;color:#ffd176;background:#122236dd";
  rotate.hidden = true;
  rotate.title = "方向を45°変更";
  rotate.textContent = "↻";
  rotate.setAttribute("aria-hidden", "true");
  rotate.onpointerdown = (e) => e.stopPropagation();
  rotate.onclick = () => {
    if (!edit || selected < 0 || moving) return;
    checkpoint();
    const s = specs[selected];
    s.yaw = (s.yaw - Math.PI / 4) % (2 * Math.PI);
    refresh();
    change("");
  };
  root.append(north, hint, rotate);
  const listeners = new AbortController();
  const canvas = renderer.domElement;
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;cursor:grab";
  root.append(canvas);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-45, 45, 45, -45, 0.1, 500);
  camera.position.set(0, 126, 51);
  const controls = new OrbitControls(camera, canvas);
  controls.minZoom = 0.72;
  controls.maxZoom = 5;
  controls.maxPolarAngle = 1.07;
  controls.minPolarAngle = 0.015;
  controls.screenSpacePanning = false;
  controls.maxTargetRadius = 42;
  if (cameraState) {
    camera.position.fromArray(cameraState.position);
    camera.zoom = cameraState.zoom;
    controls.target.fromArray(cameraState.target);
    controls.update();
  }
  const getCameraState = () => ({
    position: camera.position.toArray(),
    target: controls.target.toArray(),
    zoom: camera.zoom,
  });
  const sun = new T.DirectionalLight("#ffe2c8", 2.85);
  sun.position.set(-44, 39, -28);
  scene.add(sun, new T.HemisphereLight("#accfff", "#526483", 1.7));
  const overlay = new T.Group(),
    cast = new T.Group(),
    live = new T.Group();
  const field = new T.Group();
  scene.add(base, overlay, cast, live, field);
  let selected = session.selected ?? -1,
    width = 0,
    height = 0,
    labels = [],
    history = edit ? (session.undo ??= []) : [],
    down,
    ghost,
    moving,
    animation,
    dead = false;
  function line(group, points, color, opacity = 1) {
    const mesh = new T.Line(
      new T.BufferGeometry().setFromPoints(points),
      new T.LineBasicMaterial({ color, opacity, transparent: true, depthWrite: false }),
    );
    group.add(mesh);
    return mesh;
  }
  function ring(group, { x, z }, r, color, y = 0.1) {
    line(
      group,
      Array.from({ length: 81 }, (_, j) =>
        v(x + r * Math.cos((j * Math.PI) / 40), y, z + r * Math.sin((j * Math.PI) / 40)),
      ),
      color,
    );
  }
  // Recorded positions are sampled at 2 Hz. Events carry whole seconds and
  // actor indices, so only the attacker's motion is interpolated.
  const duration = time ?? Math.max(0, ((path?.length || 1) - 1) / 2);
  let playhead = duration;
  const defeated = new Set(),
    captured = new Set();
  function syncEvents() {
    defeated.clear();
    captured.clear();
    for (const [when, title, id] of events) {
      if (when > playhead) continue;
      if (Number.isInteger(id) && title.endsWith(" 撃破")) defeated.add(id);
      else if (title.endsWith(" 制圧")) captured.add(title.split(" ")[0]);
    }
  }
  const firstHit = events.find(([, title]) => title.endsWith(" 被弾"));
  let renderPath, visibleSamples;
  if (path?.length) {
    syncEvents();
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.style.cssText =
      "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:hidden";
    svg.innerHTML = `
      <g fill="none" stroke-linecap="round" stroke-linejoin="round">
        <path stroke="#061522" stroke-width="5" opacity=".75"/>
        <path stroke="${gold}" stroke-width="2.5"/>
        <path stroke="${aqua}" stroke-width="6" opacity=".96" stroke-dasharray="3 6"/>
        <rect width="8" height="8" x="-4" y="-4" fill="#061522" stroke="${gold}" stroke-width="2"/>
        <g stroke="#061522" stroke-width="1.5">
          <circle r="10" fill="${gold}" opacity=".35"/>
          <circle r="6" fill="${gold}" stroke="#fff6db"/>
          <circle r="2.3" fill="#061522"/>
        </g>
      </g>`;
    root.append(svg);
    const [outline, stroke, estimate, origin, marker] = svg.firstElementChild.children;
    const point = v(0, 0, 0);
    const project = ([x, z]) => {
      point.set(x, 0.4, z).project(camera);
      return [((point.x + 1) * width) / 2, ((1 - point.y) * height) / 2];
    };
    renderPath = () => {
      const sample = playhead >= duration ? path.length - 1 : Math.min(playhead * 2, path.length - 1);
      const index = Math.floor(sample),
        next = path[index + 1] || path[index];
      const current = path[index].map((value, i) => value + (next[i] - value) * (sample - index));
      const pos = project(current);
      const d =
        "M" +
        path
          .slice(0, index + 1)
          .map(project)
          .join("L") +
        "L" +
        pos;
      outline.setAttribute("d", d);
      stroke.setAttribute("d", d);
      if (visibleSamples) {
        // Never bridge an unseen sample, even when the projected path overlaps.
        const ranges = [];
        visibleSamples.forEach((seen, i) => {
          if (seen)
            ranges.push(
              (visibleSamples[i - 1] ? "L" : "M") +
                project(path[i]) +
                (visibleSamples[i - 1] ? "" : "l.01 0"),
            );
        });
        estimate.setAttribute("d", ranges.join(""));
      }
      origin.setAttribute("transform", "translate(" + project(path[0]) + ")");
      marker.setAttribute("transform", "translate(" + pos + ")");
      marker.lastElementChild.setAttribute("r", playhead >= duration ? "3.6" : "2");
    };
  }
  function seek(seconds) {
    if (dead || !renderPath || !Number.isFinite(seconds)) return;
    const previous = playhead;
    playhead = Math.max(0, Math.min(seconds, duration));
    if (events.some(([when]) => when <= playhead !== when <= previous)) {
      syncEvents();
      refresh();
    } else renderPath();
  }
  function label(point, text, color, priority, action, index) {
    const node = document.createElement("span");
    node.textContent = text;
    node.style.cssText =
      "position:absolute;left:0;top:0;white-space:nowrap;user-select:none;line-height:1.2;font-size:11px;font-weight:750;letter-spacing:.045em;padding:3px 6px;border:1px solid currentColor;background:#061522ef;box-shadow:0 2px 7px #0006;pointer-events:none";
    node.style.color = color;
    if (action) {
      node.style.pointerEvents = "auto";
      node.style.cursor = "pointer";
      node.onpointerdown = action;
      node.tabIndex = 0;
      node.role = "button";
      node.setAttribute("aria-label", text);
      node.onkeydown = (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          e.stopPropagation();
          if (index == null) action(e);
          else select(index);
        }
      };
      node.onfocus = () => (node.style.outline = "2px solid white");
      node.onblur = () => (node.style.outline = "");
      if (index != null) {
        node.dataset.boardUnit = index;
        node.setAttribute("aria-pressed", String(index === selected));
        node.title = text;
        node.onpointerenter = () => (node.style.background = "#264c5f");
        node.onpointerleave = () => (node.style.background = "#061522ef");
      }
    }
    root.append(node);
    const tether = document.createElement("i");
    tether.style.cssText =
      "position:absolute;pointer-events:none;opacity:.8;height:1px;transform-origin:0 0;background:" + color;
    root.insertBefore(tether, node);
    labels.push({ node, point, priority, tether, index });
  }
  function draw() {
    if (dead || !width || !height) return;
    const focus = moving?.spec || specs[selected];
    for (const { house, b } of buildings) {
      const top = focus && v(focus.x, 1.7, focus.z);
      const hidden =
        top && !lineClear(top, top.clone().add(camera.position).sub(controls.target), [{ ...b, h: b.h + 2 }]);
      house.scale.y = hidden ? 0.105 : 1;
    }
    north.lastElementChild.style.transform = "rotate(" + controls.getAzimuthalAngle() + "rad)";
    session.camera = getCameraState();
    session.selected = selected;
    renderer.render(scene, camera);
    renderPath?.();
    const taken = [];
    if (edit && selected >= 0 && !moving) {
      const s = specs[selected];
      const pt = v(s.x, 0.2, s.z).project(camera);
      // Foot-ring control stays on the screen-space right even after orbiting.
      const dx = ((pt.x + 1) * width) / 2 + Math.max(28, (Math.min(width, height) * camera.zoom * 2.4) / 90);
      const dy = ((1 - pt.y) * height) / 2;
      rotate.hidden = dx > width - 14 || dx < 14 || dy < 14 || dy > height - 14;
      if (!rotate.hidden) {
        rotate.style.transform = "translate(" + (dx - 14) + "px," + (dy - 14) + "px)";
        taken.push({ l: dx - 14, t: dy - 14, r: dx + 14, b: dy + 14 });
      }
    } else rotate.hidden = true;
    const compact = (compare || !edit || specs.length > 6 || width < 480) && camera.zoom < 1.7;
    for (const l of labels) {
      const small = compact && l.index != null && l.index !== selected;
      const key = small ? "short" : "full";
      if (l.size !== key) {
        if (small) {
          l.node.textContent = l.point.type[0] + String(l.index + 1).padStart(2, "0");
        } else if (l.node.title) l.node.textContent = l.node.title;
        l.node.style.padding = small ? "2px 3px" : "4px 6px";
        l.size = key;
        l.w = 0;
      }
      if (!l.w) l.node.hidden = false;
    }
    for (const l of labels)
      if (!l.w) {
        l.w = l.node.offsetWidth;
        l.h = l.node.offsetHeight;
      }
    for (const { point, node, tether, w, h, index } of labels) {
      const vec = v(point.x, 1, point.z).project(camera);
      const x = ((vec.x + 1) * width) / 2,
        y = ((1 - vec.y) * height) / 2;
      if (Math.abs(vec.x) > 1 || Math.abs(vec.y) > 1) {
        node.hidden = tether.hidden = true;
        continue;
      }
      node.hidden = tether.hidden = false;

      let l, t;
      outer: for (let i = 0; i < 14; i++) {
        for (const offset of [0, -w, w]) {
          l = Math.max(2, Math.min(width - w - 2, x + offset - w / 2));
          t = Math.max(
            2,
            Math.min(
              height - h - 2,
              y -
                h -
                (index != null ? Math.min(38, 11 * camera.zoom) : 5) +
                (i % 2 ? 1 : -1) * Math.ceil(i / 2) * (h + 2),
            ),
          );
          if (!taken.some((b) => l + w + 2 > b.l && t + h + 2 > b.t && l < b.r + 2 && t < b.b + 2))
            break outer;
        }
      }
      taken.push({ l, t, r: l + w, b: t + h });
      node.style.transform = "translate(" + Math.round(l) + "px," + Math.round(t) + "px)";
      tether.style.width = Math.hypot(l + w / 2 - x, t + h / 2 - y) + "px";
      tether.style.transform =
        "translate(" + x + "px," + y + "px) rotate(" + Math.atan2(t + h / 2 - y, l + w / 2 - x) + "rad)";
    }
  }
  const resize = new ResizeObserver(() => {
    width = root.clientWidth;
    height = root.clientHeight;
    if (!width || !height || dead) return;
    renderer.setSize(width, height, false);
    const scale = 45 / Math.min(width, height);
    camera.left = -width * scale;
    camera.right = -camera.left;
    camera.top = height * scale;
    camera.bottom = -camera.top;
    camera.updateProjectionMatrix();
    draw();
  });
  resize.observe(root);
  controls.addEventListener("change", draw);
  const ray = new T.Raycaster(),
    floor = new T.Plane(v(0, 1, 0), 0);
  function cursor(e) {
    const b = root.getBoundingClientRect();
    ray.setFromCamera(
      { x: ((e.clientX - b.x) / width) * 2 - 1, y: 1 - ((e.clientY - b.y) / height) * 2 },
      camera,
    );
    const loc = ray.ray.intersectPlane(floor, v(0, 0, 0));
    return loc ? { x: Math.round(loc.x * 2) / 2, z: Math.round(loc.z * 2) / 2 } : { x: 100, z: 100 };
  }
  function check(loc, i = selected) {
    return problem(specs.map((s, n) => (n === i ? { ...s, ...loc } : s)));
  }
  function coverage(s, group = overlay, skip = selected) {
    const e = unit(s),
      origin = v(s.x, e.y + e.h * 0.78, s.z),
      points = [v(s.x, 0.16, s.z)];
    for (let i = -40; i <= 40; i++) {
      const a = e.yaw + (i * e.cone) / 40;
      const to = (r) => v(s.x - Math.sin(a) * r, origin.y, s.z - Math.cos(a) * r);
      let r = 0,
        max = Math.min(e.reach, e.sight);
      for (let j = 0; j < 8; j++) {
        const m = (r + max) / 2,
          b = to(m);
        if (Math.max(Math.abs(b.x), Math.abs(b.z)) < 40 && lineClear(origin, b, boxes)) r = m;
        else max = m;
      }
      points.push(to(r).setY(0.16));
    }
    points.push(points[0]);
    line(group, points, gold);
    const geom = new T.BufferGeometry().setFromPoints(points);
    geom.setIndex(Array.from({ length: points.length - 2 }, (_, i) => [0, i + 1, i + 2]).flat());
    group.add(
      new T.Mesh(
        geom,
        new T.MeshBasicMaterial({
          color: gold,
          transparent: true,
          opacity: 0.23,
          side: T.DoubleSide,
          depthWrite: false,
        }),
      ),
    );
    if (s.patrol) ring(group, s, s.patrol, gold, 0.18);
    for (const u of specs) {
      if (defeated.has(specs.indexOf(u)) || (u.type === "Anchor" && captured.has("B"))) continue;
      if (
        u === specs[skip] ||
        !(s.type === "Wisp" || u.type === "Wisp") ||
        Math.hypot(u.x - s.x, u.z - s.z) >= 14
      )
        continue;
      const link = line(group, [v(s.x, 1, s.z), v(u.x, 1, u.z)], aqua, 0.9);
      link.material.depthTest = false;
      link.renderOrder = 6;
    }
  }
  function refresh({ roster = false } = {}) {
    if (roster) selected = -1;
    cancelAnimationFrame(animation);
    cast.clear();
    if (moving) cancelMove(false);
    dispose(field);
    dispose(overlay);
    for (const { node, tether } of labels) {
      node.remove();
      tether.remove();
    }
    labels = [];
    if (!specs[selected] || defeated.has(selected)) selected = -1;
    if (edit && selected >= 0) {
      const points = [],
        colors = [];
      for (let x = -39; x < 40; x += 2)
        for (let z = -39; z < 40; z += 2) {
          points.push(v(x, 0.13, z));
          const color = new T.Color(check({ x, z }) ? red : aqua);
          colors.push(color.r, color.g, color.b);
        }
      const geometry = new T.BufferGeometry().setFromPoints(points);
      geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
      overlay.add(
        new T.Points(
          geometry,
          new T.PointsMaterial({ size: 2, vertexColors: true, transparent: true, opacity: 0.57 }),
        ),
      );
    }
    if (selected >= 0) coverage(specs[selected], field);
    for (const s of sites) {
      const owned = captured.has(s.name);
      label(s, s.name + (owned ? " ✓" : ""), owned ? gold : aqua, 3);
      if (owned) ring(overlay, s, s.name === "CORE" ? 4.4 : 3.4, gold);
    }
    if (renderPath && firstHit && firstHit[0] <= playhead) {
      const [x, z] = path[Math.min(path.length - 1, Math.max(0, Math.round(firstHit[0] * 2)))];
      label({ x, z }, "初被弾", red, 4);
      ring(overlay, { x, z }, 1.2, red, 0.4);
    }
    entries.forEach((p, i) => {
      const color = entry === i ? gold : fog;
      ring(overlay, p, 1.4, color);
      label(
        p,
        ["南", "西", "東"][i] + (renderPath && i === entry ? " IN" : " ▼"),
        color,
        2,
        onEntry
          ? (ev) => {
              ev.stopPropagation();
              onEntry(i);
            }
          : null,
      );
    });
    if (entry != null && !renderPath && !edit && onEntry) {
      const x = entries[entry].x;
      for (let z = 32; z > 15; z -= 2) {
        const y = entry === 2 ? Math.min(3, Math.max(0, (28.5 - z) * 0.5)) : 0;
        line(
          overlay,
          [v(x - 0.48, y + 0.13, z + 0.46), v(x, y + 0.13, z), v(x + 0.48, y + 0.13, z + 0.46)],
          gold,
          0.78,
        );
      }
    }
    specs.forEach((s, i) => {
      if (defeated.has(i) || (s.type === "Anchor" && captured.has("B"))) {
        for (const sign of [-1, 1]) {
          line(overlay, [v(s.x - 1, 0.32, s.z - sign), v(s.x + 1, 0.32, s.z + sign)], fog);
        }
        return;
      }
      const color = i === selected ? gold : edit ? aqua : red;
      const shape = figure(s.type, color);
      shape.position.set(s.x, 0, s.z);
      shape.rotation.y = s.yaw;
      shape.userData.index = i;
      cast.add(shape);
      if (i === selected) ring(overlay, s, 2.05, gold, 0.15);
      label(
        s,
        s.type + " · " + String(i + 1).padStart(2, "0"),
        color,
        i === selected ? 5 : 1,
        (ev) => {
          if (ev.button !== 0) return;
          ev.stopPropagation();
          start(ev, i);
        },
        i,
      );
    });
    labels.sort((a, b) => b.priority - a.priority);
    if (roster) {
      session.selected = -1;
      // Input updates labels/identity now. Render only the last roster before paint.
      animation = requestAnimationFrame(() => land(-1));
    } else draw();
  }
  function checkpoint() {
    history.push([copy(specs), selected]);
    if (history.length > 50) history.shift();
  }
  function land(i) {
    const units = cast.children.filter((o) => i < 0 || o.userData.index === i);
    if (quiet() || !units.length) return draw();
    const start = performance.now();
    const ripple =
      i < 0
        ? null
        : new T.Mesh(
            new T.RingGeometry(0.96, 1, 40),
            new T.MeshBasicMaterial({ color: aqua, transparent: true, depthWrite: false }),
          );
    if (ripple) {
      ripple.rotation.x = -Math.PI / 2;
      ripple.position.copy(units[0].position).setY(0.17);
      overlay.add(ripple);
    }
    const frame = () => {
      if (dead) return;
      const k = Math.min(1, (performance.now() - start) / 240);
      for (const o of units) {
        o.scale.y = i < 0 ? 0.52 + 0.48 * (1 - (1 - k) ** 3) : 1 - 0.085 * Math.sin(Math.PI * k);
        o.position.y = i < 0 ? 0 : Math.max(0, 0.65 - 3 * k);
      }
      if (ripple) {
        ripple.scale.setScalar(1.65 + 1.9 * k);
        ripple.material.opacity = 1 - k;
      }
      draw();
      if (k < 1) animation = requestAnimationFrame(frame);
    };
    frame();
  }
  function select(i, { focus = false } = {}) {
    selected = specs[i] ? i : -1;
    if (focus && selected >= 0 && width) {
      const s = specs[selected],
        pos = v(s.x, 0, s.z);
      const projected = pos.clone().project(camera);
      if (Math.max(Math.abs(projected.x), Math.abs(projected.y)) > 0.66) {
        camera.position.add(pos.clone().sub(controls.target));
        controls.target.copy(pos);
        controls.update();
      }
    }
    refresh();
    session.selected = selected;
    change("");
    onSelect?.(selected);
  }
  function predict(i, loc, keyboard = false) {
    if (!edit || !specs[i]) return;
    const spec = { ...specs[i], ...loc };
    const error = check(spec, i);
    moving = { i, spec, keyboard, error };
    dispose(live);
    ghost?.removeFromParent();
    ghost = figure(spec.type, error ? red : gold);
    ghost.position.set(spec.x, 0.3, spec.z);
    ghost.rotation.y = spec.yaw;
    cast.add(ghost);
    for (const body of cast.children) {
      if (body.userData.index === i) body.scale.y = 0.19;
    }
    field.visible = false;
    if (!error) coverage(spec, live, i);
    const point = v(spec.x, 0, spec.z).project(camera);
    hint.textContent = error || (keyboard ? "方向キーで移動　Enter 確定　Esc 取消" : "ここに配置");
    hint.hidden = false;
    hint.style.borderColor = error ? red : aqua;
    hint.style.maxWidth = Math.max(80, width - 8) + "px";
    hint.style.left =
      Math.max(
        4,
        Math.min(width - hint.offsetWidth - 4, ((point.x + 1) * width) / 2 - hint.offsetWidth / 2),
      ) + "px";
    hint.style.top = Math.max(4, Math.min(height - 30, ((1 - point.y) * height) / 2 - 64)) + "px";
    onPreview?.(spec, i, error);
    draw();
  }
  function cancelMove(redraw = true) {
    if (!moving) return false;
    const { i } = moving;
    moving = null;
    down = null;
    controls.enabled = true;
    field.visible = true;
    ghost?.removeFromParent();
    ghost = null;
    for (const o of cast.children) o.scale.y = 1;
    dispose(live);
    hint.hidden = true;
    onPreview?.(null, i, "");
    if (redraw) draw();
    return true;
  }
  function commit() {
    if (!moving) return;
    const { i, spec, error, keyboard } = moving;
    if (error) {
      if (!keyboard) cancelMove();
      change(error);
      return;
    }
    cancelMove(false);
    if (spec.x === specs[i].x && spec.z === specs[i].z) return select(i);
    checkpoint();
    Object.assign(specs[i], spec);
    select(i);
    land(i);
    onPlace?.(i);
  }
  function beginMove(i = selected) {
    if (!edit || !specs[i]) return;
    select(i, { focus: true });
    predict(i, specs[i], true);
  }
  function keys(e) {
    if (!moving?.keyboard || e.defaultPrevented) return;
    const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] };
    const step = arrows[e.key];
    if (!step && !["Enter", "Escape", " ", "Tab"].includes(e.key)) return;
    if (e.key === "Tab") return void cancelMove();
    e.preventDefault();
    e.stopImmediatePropagation();
    if (!step) {
      if (e.repeat) return;
      if (e.key === "Escape") cancelMove();
      else commit();
      return;
    }
    const { spec, i } = moving;
    const az = controls.getAzimuthalAngle();
    const r = step[0] * Math.cos(az) + step[1] * Math.sin(az);
    const f = step[1] * Math.cos(az) - step[0] * Math.sin(az);
    const dist = e.shiftKey ? 0.5 : 1;
    const x = T.MathUtils.clamp(spec.x + dist * Math.round(r), -40, 40);
    const z = T.MathUtils.clamp(spec.z + dist * Math.round(f), -40, 40);
    predict(i, { x, z }, true);
  }
  addEventListener("keydown", keys, { capture: true, signal: listeners.signal });
  function start(e, i) {
    if (down) {
      down = null;
      controls.enabled = true;
      cancelMove();
      return;
    }
    cancelMove();
    down = { x: e.clientX, y: e.clientY, id: e.pointerId, i };
    if (i != null) {
      root.setPointerCapture(e.pointerId);
      controls.enabled = false;
    }
  }
  canvas.addEventListener(
    "pointerdown",
    (e) => {
      if (e.button) return;
      const point = cursor(e);
      let index;
      let best = Infinity;
      if (!down) {
        for (const o of cast.children) {
          const i = o.userData.index;
          if (i == null) continue;
          const p = specs[i],
            dist = Math.hypot(point.x - p.x, point.z - p.z);
          if ((dist < 1.38 || ray.intersectObject(o, true).length) && dist < best) {
            index = i;
            best = dist;
          }
        }
      }
      if (index != null) e.stopImmediatePropagation();
      start(e, index);
    },
    { capture: true, signal: listeners.signal },
  );
  function locationOf(e) {
    const y = e.clientY - (e.pointerType === "touch" && down?.i != null ? 40 : 0);
    return cursor({ clientX: e.clientX, clientY: y });
  }
  root.onpointermove = (e) => {
    if (!down || down.id !== e.pointerId) return;
    down.moved ||= Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5;
    if (!edit || down.i == null || !down.moved) return;
    const loc = locationOf(e);
    if (!moving || moving.spec.x !== loc.x || moving.spec.z !== loc.z) {
      predict(down.i, loc);
      if (e.pointerType === "touch") {
        const finger = cursor(e);
        const wire = line(live, [v(loc.x, 0.2, loc.z), v(finger.x, 0.2, finger.z)], gold);
        wire.material.depthTest = false;
        draw();
      }
    }
  };
  root.onpointercancel = () => {
    down = null;
    controls.enabled = true;
    cancelMove();
  };
  root.onpointerup = (e) => {
    if (!down || down.id !== e.pointerId) return;
    const { i, moved } = down,
      loc = locationOf(e);
    down = null;
    controls.enabled = true;
    if (i != null && !moved) return select(i);
    if (!edit || (i == null && moved)) return;
    const idx = i ?? selected;
    if (!specs[idx]) return;
    if (!moving || moving.spec.x !== loc.x || moving.spec.z !== loc.z) predict(idx, loc);
    commit();
  };
  refresh();
  return {
    refresh,
    beginMove,
    cancelMove,
    getCameraState,
    setVisibility(samples) {
      visibleSamples = samples;
      if (width && height) renderPath?.();
    },
    seek,
    setTime: seek,
    checkpoint,
    select,
    setEntry(i) {
      if (entry === i) return;
      entry = i;
      refresh();
    },
    get selected() {
      return selected;
    },
    undo() {
      const old = history.pop();
      if (!old) return change("これ以上戻せません");
      specs.splice(0, specs.length, ...old[0]);
      select(old[1]);
    },
    add(type, level = 1) {
      const s = { type, x: 0, z: 0, yaw: Math.PI, level, patrol: type === "Anchor" ? 0 : 2 };
      let err;
      for (let r = 0; r <= 80; r++)
        for (let a = -r; a <= r; a++)
          for (let b = -r; b <= r; b++) {
            if (Math.max(Math.abs(a), Math.abs(b)) !== r) continue;
            s.x = Math.round(controls.target.x) + a;
            s.z = Math.round(controls.target.z) + b;
            if (Math.abs(s.x) > 39 || Math.abs(s.z) > 39) continue;
            err = problem([...specs, s]);
            if (!err) {
              checkpoint();
              specs.push(s);
              select(specs.length - 1);
              land(selected);
              onPlace?.(selected);
              return;
            }
            if (err.startsWith("同型") || err.startsWith("防衛コスト")) return change(err);
          }
      change(err || "空きがありません");
    },
    destroy() {
      dead = true;
      resize.disconnect();
      controls.dispose();
      cancelAnimationFrame(animation);
      listeners.abort();
      dispose(overlay);
      dispose(live);
      dispose(field);
      scene.clear();
      renderer.renderLists.dispose();
      root.remove();
    },
  };
}
