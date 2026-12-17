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

export function board(
  el,
  specs,
  { edit = false, change = () => {}, entry, onEntry, path, events = [], time } = {},
) {
  const root = document.createElement("div");
  root.style.cssText =
    "position:absolute;inset:0;overflow:hidden;touch-action:none;background:radial-gradient(ellipse,#19374b,#081420 80%)";
  el.append(root);
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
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
  const sun = new T.DirectionalLight("#d2f5ff", 2.6);
  sun.position.set(-30, 54, 21);
  scene.add(sun, new T.HemisphereLight("#accfff", "#526483", 1.7));
  const base = new T.Group(),
    overlay = new T.Group();
  scene.add(base, overlay);
  let selected = -1,
    width = 0,
    height = 0,
    labels = [],
    history = [],
    down,
    ghost,
    dead = false;
  function line(group, points, color, opacity = 1) {
    const mesh = new T.Line(
      new T.BufferGeometry().setFromPoints(points),
      new T.LineBasicMaterial({ color, opacity, transparent: true, depthWrite: false }),
    );
    group.add(mesh);
    return mesh;
  }
  function solid(x, y, z, w, h, d, color, outline = false) {
    const geometry = new T.BoxGeometry(w, h, d);
    const shape = new T.Mesh(geometry, new T.MeshLambertMaterial({ color }));
    shape.position.set(x, y, z);
    base.add(shape);
    if (outline) {
      const lines = new T.LineSegments(
        new T.EdgesGeometry(geometry),
        new T.LineBasicMaterial({ color: "#81adc4", opacity: 0.55, transparent: true }),
      );
      shape.add(lines);
    }
  }
  solid(0, -1.1, 0, 80, 2.2, 80, "#183748", true);
  const grid = new T.GridHelper(80, 40, "#487188", "#2c5266");
  grid.position.y = 0.02;
  base.add(grid);
  for (const { x, z, w, d, h, kind } of boxes) {
    const house = kind === "house",
      shop = kind === "shop";
    solid(
      x,
      h / 2,
      z,
      w,
      h,
      d,
      house ? "#34536a" : shop ? "#40627e" : kind === "car" ? "#708b9a" : "#587797",
      true,
    );
    if (house || shop) {
      const roof = new T.Mesh(
        new T.CylinderGeometry(0.01, Math.SQRT1_2, 1.8, 4, 1, false, Math.PI / 4),
        new T.MeshLambertMaterial({ color: shop ? "#53718b" : "#486880" }),
      );
      roof.scale.set(w + 0.4, 1, d + 0.4);
      roof.position.set(x, h + 0.9, z);
      base.add(roof);
      solid(x, h * 0.65, z, w + 0.1, 0.36, d + 0.1, "#1f384d");
    }
    if (kind === "car") solid(x, h, z, w * 0.8, 0.6, d * 0.76, "#344d62");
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
  for (const [i, s] of sites.entries()) {
    ring(base, s, i === 2 ? 4 : 3, aqua);
    ring(base, s, i === 2 ? 3.6 : 2.6, aqua);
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
  let renderPath;
  if (path?.length) {
    syncEvents();
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.style.cssText =
      "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:hidden";
    svg.innerHTML = `
      <g fill="none" stroke-linecap="round" stroke-linejoin="round">
        <path stroke="#061522" stroke-width="5" opacity=".75"/>
        <path stroke="${gold}" stroke-width="2.5"/>
        <rect width="8" height="8" x="-4" y="-4" fill="#061522" stroke="${gold}" stroke-width="2"/>
        <g stroke="#061522" stroke-width="1.5">
          <circle r="10" fill="${gold}" opacity=".35"/>
          <circle r="6" fill="${gold}" stroke="#fff6db"/>
          <circle r="2.3" fill="#061522"/>
        </g>
      </g>`;
    root.append(svg);
    const [outline, stroke, origin, marker] = svg.firstElementChild.children;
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
  function label(point, text, color, priority, action) {
    const node = document.createElement("span");
    node.textContent = text;
    node.style.cssText =
      "position:absolute;left:0;top:0;white-space:nowrap;user-select:none;line-height:1.2;font-size:11px;font-weight:750;letter-spacing:.045em;padding:3px 6px;border:1px solid currentColor;background:#061522ef;box-shadow:0 2px 7px #0006;pointer-events:none";
    node.style.color = color;
    if (action) {
      node.style.pointerEvents = "auto";
      node.style.cursor = "pointer";
      node.onpointerdown = action;
    }
    root.append(node);
    const tether = document.createElement("i");
    tether.style.cssText =
      "position:absolute;pointer-events:none;opacity:.8;height:1px;transform-origin:0 0;background:" + color;
    root.insertBefore(tether, node);
    labels.push({ node, point, priority, tether });
  }
  function draw() {
    if (dead || !width || !height) return;
    renderer.render(scene, camera);
    renderPath?.();
    const taken = [];
    for (const { point, node, tether } of labels) {
      const vec = v(point.x, 1, point.z).project(camera);
      const x = ((vec.x + 1) * width) / 2,
        y = ((1 - vec.y) * height) / 2;
      if (Math.abs(vec.x) > 1 || Math.abs(vec.y) > 1) {
        node.hidden = tether.hidden = true;
        continue;
      }
      node.hidden = tether.hidden = false;
      const w = node.offsetWidth,
        h = node.offsetHeight;
      let l, t;
      outer: for (let i = 0; i < 14; i++) {
        for (const offset of [0, -w, w]) {
          l = Math.max(2, Math.min(width - w - 2, x + offset - w / 2));
          t = Math.max(
            2,
            Math.min(height - h - 2, y - h - 5 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * (h + 2)),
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
  function coverage(s) {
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
    line(overlay, points, gold);
    const geom = new T.BufferGeometry().setFromPoints(points);
    geom.setIndex(Array.from({ length: points.length - 2 }, (_, i) => [0, i + 1, i + 2]).flat());
    overlay.add(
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
    if (s.patrol) ring(overlay, s, s.patrol, gold, 0.18);
    for (const u of specs) {
      if (defeated.has(specs.indexOf(u)) || (u.type === "Anchor" && captured.has("B"))) continue;
      if (u === s || !(s.type === "Wisp" || u.type === "Wisp") || Math.hypot(u.x - s.x, u.z - s.z) >= 14)
        continue;
      const link = line(overlay, [v(s.x, 1, s.z), v(u.x, 1, u.z)], aqua, 0.9);
      link.material.depthTest = false;
      link.renderOrder = 6;
    }
  }
  function refresh() {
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
    if (selected >= 0) coverage(specs[selected]);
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
    specs.forEach((s, i) => {
      if (defeated.has(i) || (s.type === "Anchor" && captured.has("B"))) {
        for (const sign of [-1, 1]) {
          line(overlay, [v(s.x - 1, 0.32, s.z - sign), v(s.x + 1, 0.32, s.z + sign)], fog);
        }
        return;
      }
      const color = i === selected ? gold : edit ? aqua : red;
      const shape = new T.Mesh(new T.ConeGeometry(0.98, 2.5, 4), new T.MeshBasicMaterial({ color }));
      shape.position.set(s.x, 1, s.z);
      shape.rotation.set(-Math.PI / 2, s.yaw, 0, "YXZ");
      overlay.add(shape);
      ring(overlay, s, 1.36, color);
      label(s, s.type + " · " + s.level, color, i === selected ? 5 : 1, (ev) => {
        if (ev.button !== 0) return;
        ev.stopPropagation();
        start(ev, i);
      });
    });
    labels.sort((a, b) => b.priority - a.priority);
    draw();
  }
  function checkpoint() {
    history.push([copy(specs), selected]);
    if (history.length > 50) history.shift();
  }
  function select(i) {
    selected = specs[i] ? i : -1;
    refresh();
    change("");
  }
  function start(e, i) {
    if (down) {
      down = null;
      return;
    }
    down = { x: e.clientX, y: e.clientY, id: e.pointerId, i };
    if (i != null) {
      root.setPointerCapture(e.pointerId);
      controls.enabled = false;
    }
  }
  canvas.addEventListener("pointerdown", (e) => {
    if (!e.button) start(e);
  });
  root.onpointermove = (e) => {
    if (!down || down.id !== e.pointerId) return;
    down.moved ||= Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5;
    if (!edit || down.i == null || !down.moved) return;
    const loc = cursor(e);
    if (!ghost) {
      ghost = new T.Mesh(
        new T.CylinderGeometry(1.5, 1.5, 0.24, 24),
        new T.MeshBasicMaterial({ depthTest: false, transparent: true, opacity: 0.82 }),
      );
      ghost.renderOrder = 9;
      overlay.add(ghost);
    }
    ghost.material.color.set(check(loc, down.i) ? red : aqua);
    ghost.position.set(loc.x, 0.25, loc.z);
    draw();
  };
  root.onpointercancel = () => {
    down = null;
    controls.enabled = true;
    ghost = null;
    refresh();
  };
  root.onpointerup = (e) => {
    if (!down || down.id !== e.pointerId) return;
    const { i, moved } = down;
    down = ghost = null;
    controls.enabled = true;
    if (i != null && !moved) return select(i === selected ? -1 : i);
    if (!edit || (i == null && moved)) return;
    const idx = i ?? selected;
    if (!specs[idx]) return;
    const loc = cursor(e),
      error = check(loc, idx);
    if (error) {
      refresh();
      change(error);
      return;
    }
    checkpoint();
    Object.assign(specs[idx], loc);
    select(idx);
  };
  refresh();
  return {
    refresh,
    seek,
    setTime: seek,
    checkpoint,
    select,
    setEntry(i) {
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
      dispose(scene);
      renderer.dispose();
      renderer.forceContextLoss();
      root.remove();
    },
  };
}
