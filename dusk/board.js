import { street, figure } from "./district-view.js";
import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { districtOf } from "./districts-geometry.js";
import { boxes as legacy } from "./map.js";
import { sites } from "./raid.js";
import { fieldUnit } from "./ai.js";
import { lineClear } from "./combat.js";
import { problem } from "./base.js";

const aqua = "#53f9e3",
  gold = "#ffd176",
  red = "#ff735c",
  fog = "#a4c4d9";
const v = (x, y, z) => new T.Vector3(x, y, z);
const shortName = { Sentinel: "歩哨", Bastion: "重装", Wisp: "索敵", Hound: "追跡", Anchor: "固定" };
const copy = (a) => a.map((s) => ({ ...s }));
function dispose(root) {
  root.traverse((o) => {
    o.geometry?.dispose();
    o.material?.dispose();
  });
  root.clear();
}

export function board(
  el,
  specs,
  {
    rules = 9,
    edit = false,
    change = () => {},
    path,
    events = [],
    time,
    session = {},
    cameraState = session.camera,
    onSelect,
    onPreview,
    onPlace,
    compare = false,
    // A read-only look at a whole base before deploying: fixed camera, no labels, no input.
    glance = false,
    reducedMotion = false,
  } = {},
) {
  const root = document.createElement("div");
  root.style.cssText =
    "position:absolute;inset:0;overflow:hidden;touch-action:none;background:radial-gradient(ellipse,#19374b,#081420 80%)";
  el.append(root);
  const { renderer, scene, focus: cutaway, show } = street();
  const terrain = () => rules >= 9 ? districtOf(specs) : legacy;
  const full = edit || compare;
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
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5, Math.sqrt(2300000 / (innerWidth * innerHeight))));
  const camera = new T.PerspectiveCamera(49, 1, 0.15, 320);
  const home = glance ? v(0, 92, 38) : full ? v(8, 42, 31) : v(0, 96, 30);
  camera.position.copy(home);
  const controls = new OrbitControls(camera, canvas);
  controls.target.set(0, 0, full ? -11 : 0);
  controls.minDistance = 7;
  controls.maxDistance = 113;
  controls.maxPolarAngle = 1.12;
  controls.minPolarAngle = 0.08;
  controls.screenSpacePanning = false;
  controls.maxTargetRadius = 49;
  controls.update();
  // The street's fog is tuned for walking height; from overhead it would wash the whole base out.
  const fogRange = glance && scene.fog ? [scene.fog.near, scene.fog.far] : null;
  if (fogRange) [scene.fog.near, scene.fog.far] = [fogRange[0] * 2, fogRange[1] * 2];
  if (glance) {
    controls.enabled = false;
    north.hidden = true;
    canvas.style.cursor = "default";
    root.style.background = "none";
  }
  if (cameraState && !glance) {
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
  const overlay = new T.Group(),
    cast = new T.Group(),
    live = new T.Group();
  const field = new T.Group();
  scene.add(overlay, cast, live, field);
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
      // The defense board is the original 80 m square. A southern sample
      // can project behind the camera and back across the board. Start a
      // new stroke on each re-entry while retaining the real sample clock.
      let d = "", drawing = false;
      for (let i = 0; i <= index + 1; i++) {
        const samplePoint = i > index ? current : path[i];
        if (samplePoint[1] > 40) {
          drawing = false;
          continue;
        }
        d += (drawing ? "L" : "M") + project(samplePoint);
        drawing = true;
      }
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
      origin.style.display = path[0][1] > 40 ? "none" : "";
      if (!origin.style.display) origin.setAttribute("transform", "translate(" + project(path[0]) + ")");
      marker.style.display = current[1] > 40 ? "none" : "";
      if (!marker.style.display) marker.setAttribute("transform", "translate(" + project(current) + ")");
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
    if (glance) return;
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
  function placeHint({ spec, error, keyboard }) {
    const point = v(spec.x, 0, spec.z).project(camera);
    hint.textContent = error || (keyboard ? "方向キーで移動　Enter 確定　Esc 取消" : "ここに配置");
    hint.hidden = false;
    hint.style.borderColor = error ? red : aqua;
    hint.style.maxWidth = Math.max(80, width - 8) + "px";
    hint.style.left =
      Math.max(
        4,
        Math.min(
          width - (camera.view?.offsetX || 0) * 2 - hint.offsetWidth - 4,
          ((point.x + 1) * width) / 2 - hint.offsetWidth / 2,
        ),
      ) + "px";
    hint.style.top =
      Math.max(4, Math.min(height - 30, ((1 - point.y) * height) / 2 + (keyboard ? 30 : -64))) + "px";
  }
  function draw() {
    if (dead || !width || !height) return;
    const focus = moving?.spec || specs[selected];
    if (focus) cutaway.set(focus.x, focus.type === "Wisp" ? 2.8 : 1, focus.z);
    else cutaway.set(0, -500, 0);
    north.lastElementChild.style.transform = "rotate(" + controls.getAzimuthalAngle() + "rad)";
    session.camera = getCameraState();
    session.selected = selected;
    show(terrain());
    renderer.render(scene, camera);
    renderPath?.();
    if (moving) placeHint(moving);
    const taken = [];
    if (full) {
      const view = el.closest(".tac,.match");
      const rect = root.getBoundingClientRect();
      for (const item of view?.querySelectorAll("header,aside,footer,.survey-camera") || []) {
        const b = item.getBoundingClientRect();
        taken.push({
          l: b.left - rect.left,
          t: b.top - rect.top,
          r: b.right - rect.left,
          b: b.bottom - rect.top,
        });
      }
    }
    if (edit && selected >= 0 && !moving) {
      const s = specs[selected];
      const pt = v(s.x, 0.2, s.z).project(camera);
      // Foot-ring control stays on the screen-space right even after orbiting.
      const dx = ((pt.x + 1) * width) / 2 + Math.max(30, (height * 1.75) / controls.getDistance());
      const dy = ((1 - pt.y) * height) / 2;
      rotate.hidden = dx > width - 14 || dx < 14 || dy < 14 || dy > height - 14;
      if (!rotate.hidden) {
        rotate.style.transform = "translate(" + (dx - 14) + "px," + (dy - 14) + "px)";
        taken.push({ l: dx - 14, t: dy - 14, r: dx + 14, b: dy + 14 });
      }
    } else rotate.hidden = true;
    for (const l of labels) {
      const small = l.index != null && l.index !== selected;
      const key = small ? "short" : "full";
      if (l.size !== key) {
        if (small) {
          l.node.textContent = String(l.index + 1).padStart(2, "0") + " " + shortName[l.point.type];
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
      const vec = v(point.x, point.type === "Wisp" ? 4 : point.type ? 2.4 : 1, point.z).project(camera);
      const x = ((vec.x + 1) * width) / 2,
        y = ((1 - vec.y) * height) / 2;
      if (vec.z > 1 || vec.z < -1 || Math.abs(vec.x) > 1 || Math.abs(vec.y) > 1) {
        node.hidden = tether.hidden = true;
        continue;
      }
      node.hidden = tether.hidden = false;

      let l, t;
      let placed = false;
      outer: for (let i = 0; i < 10; i++) {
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
          if (!taken.some((b) => l + w + 2 > b.l && t + h + 2 > b.t && l < b.r + 2 && t < b.b + 2)) {
            placed = true;
            break outer;
          }
        }
      }
      if (!placed) {
        node.hidden = tether.hidden = true;
        continue;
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
    const panel = full || glance ? el.closest(".tac,.match")?.querySelector("aside") : null;
    const inset = panel ? Math.min(width * 0.4, panel.offsetWidth + 16) : 0;
    // Shift the view away from the panel: the editor's sits right, the glance's left.
    const box = panel?.getBoundingClientRect();
    const side = glance && box && box.left + box.width / 2 < root.getBoundingClientRect().left + width / 2 ? -1 : 1;
    camera.aspect = width / height;
    camera.setViewOffset(width, height, (side * inset) / 2, 0, width, height);
    north.style.right = inset + 32 + "px";
    camera.updateProjectionMatrix();
    if (glance) {
      const core = sites[2];
      const point = v(core.x, 3, core.z).project(camera);
      el.parentElement.style.setProperty("--core-x", (point.x + 1) * 50 + "%");
      el.parentElement.style.setProperty("--core-y", (1 - point.y) * 50 + "%");
    }
    draw();
  });
  resize.observe(root);
  let cameraFrame;
  function stopCamera() {
    cancelAnimationFrame(cameraFrame);
    cameraFrame = undefined;
  }
  controls.addEventListener("start", stopCamera);
  controls.addEventListener("change", draw);
  function framePoint(point, distance, smooth = false) {
    stopCamera();
    const from = controls.target.clone();
    const eye = camera.position.clone();
    const end = eye.clone().sub(from).setLength(distance).add(point);
    const start = performance.now();
    function move(now) {
      const t = smooth && !quiet() ? Math.min(1, (now - start) / 230) : 1;
      const k = t * t * (3 - 2 * t);
      controls.target.lerpVectors(from, point, k);
      camera.position.lerpVectors(eye, end, k);
      controls.update();
      if (t < 1) cameraFrame = requestAnimationFrame(move);
    }
    move(start);
  }
  if (full) {
    const nav = document.createElement("div");
    nav.className = "survey-camera";
    nav.innerHTML =
      '<button aria-label="街全体を表示">全景</button><button aria-label="引く">−</button><button aria-label="寄る">＋</button>';
    root.append(nav);
    nav.onpointerdown = (e) => e.stopPropagation();
    nav.onpointerup = (e) => e.stopPropagation();
    nav.children[0].onclick = () => {
      stopCamera();
      controls.target.set(0, 0, 0);
      camera.position.set(0, 96, 31);
      controls.update();
    };
    nav.children[1].onclick = () => framePoint(controls.target, controls.getDistance() * 1.48);
    nav.children[2].onclick = () => {
      const s = specs[selected];
      framePoint(s ? v(s.x, 0, s.z) : controls.target, controls.getDistance() * 0.66);
    };
  }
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
    const e = fieldUnit(s),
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
        if (Math.max(Math.abs(b.x), Math.abs(b.z)) < 40 && lineClear(origin, b, terrain())) r = m;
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
    if (roster) {
      stopCamera();
      selected = -1;
    }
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
          new T.PointsMaterial({
            sizeAttenuation: false,
            size: 2,
            vertexColors: true,
            transparent: true,
            opacity: 0.57,
          }),
        ),
      );
    }
    if (selected >= 0) coverage(specs[selected], field);
    for (const s of sites) {
      const owned = captured.has(s.name);
      label(s, (s.name === "CORE" ? "コア" : "中継 " + s.name) + (owned ? " ✓" : ""), owned ? gold : aqua, 3);
      if (owned) ring(overlay, s, s.name === "CORE" ? 4.4 : 3.4, gold);
      else if (glance) ring(overlay, s, s.name === "CORE" ? 4.4 : 3.4, aqua);
    }
    if (renderPath && firstHit && firstHit[0] <= playhead) {
      const [x, z] = path[Math.min(path.length - 1, Math.max(0, Math.round(firstHit[0] * 2)))];
      if (z <= 40) {
        label({ x, z }, "初被弾", red, 4);
        ring(overlay, { x, z }, 1.2, red, 0.4);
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
      const shape = figure(s.type, color, edit);
      shape.position.set(s.x, 0, s.z);
      if (glance) {
        // From this height a robot is a few pixels: a dot through the roofs reads as "someone stands here".
        shape.scale.setScalar(1.45);
        const dot = new T.Mesh(
          new T.CircleGeometry(1.5, 32),
          new T.MeshBasicMaterial({ color: red, transparent: true, opacity: 0.75, depthTest: false, toneMapped: false, fog: false }),
        );
        dot.rotation.x = -Math.PI / 2;
        dot.position.set(s.x, 0.2, s.z);
        dot.renderOrder = 5;
        overlay.add(dot);
      }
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
      animation = requestAnimationFrame(() => glance ? draw() : land(-1));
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
    stopCamera();
    if (focus && selected >= 0 && width) {
      const s = specs[selected],
        pos = v(s.x, 0, s.z);
      const projected = pos.clone().project(camera);
      if (full) framePoint(pos.setY(s.type === "Wisp" ? 2 : 1), 13, true);
      else if (Math.max(Math.abs(projected.x), Math.abs(projected.y)) > 0.66) {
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
    ghost = figure(spec.type, error ? red : gold, true);
    ghost.position.set(spec.x, 0.3, spec.z);
    ghost.rotation.y = spec.yaw;
    cast.add(ghost);
    for (const body of cast.children) {
      if (body.userData.index === i) body.scale.y = 0.19;
    }
    field.visible = false;
    if (!error) coverage(spec, live, i);
    if (keyboard && (Math.abs(spec.x - controls.target.x) > 3 || Math.abs(spec.z - controls.target.z) > 3))
      framePoint(v(spec.x, 0.8, spec.z), controls.getDistance());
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
    if (spec.x === specs[i].x && spec.z === specs[i].z) return select(i, { focus: compare });
    checkpoint();
    Object.assign(specs[i], spec);
    select(i);
    land(i);
    onPlace?.(i);
  }
  function beginMove(i = selected) {
    if (!edit || !specs[i]) return;
    select(i);
    framePoint(v(specs[i].x, 1, specs[i].z), 18);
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
    stopCamera();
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
      if (e.button || glance) return;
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
  addEventListener("duskportrait", root.onpointercancel, { signal: listeners.signal });
  root.onpointerup = (e) => {
    if (!down || down.id !== e.pointerId) return;
    const { i, moved } = down,
      loc = locationOf(e);
    down = null;
    controls.enabled = true;
    if (i != null && !moved) return select(i, { focus: compare });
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
      stopCamera();
      resize.disconnect();
      controls.dispose();
      cancelAnimationFrame(animation);
      listeners.abort();
      dispose(overlay);
      dispose(live);
      dispose(field);
      scene.remove(overlay, cast, live, field);
      if (fogRange) [scene.fog.near, scene.fog.far] = fogRange;
      renderer.renderLists.dispose();
      root.remove();
    },
  };
}
