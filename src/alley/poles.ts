import * as T from "three";
import { center, yaw } from "./layout";
import { weather } from "./materials";

export const lamps: T.Vector3[] = [];
export const poleBases: T.Vector3[] = [];
type V = T.Vector3;
type M = T.Material;
const v = (x: number, y: number, z = 0) => new T.Vector3(x, y, z);
const up = v(0, 1);

function label(kind: "wrap" | "ward" | "tag" | "mirror") {
  const c = document.createElement("canvas");
  const [w, h] = kind === "wrap" ? [512, 512] : [160, 512];
  c.width = w;
  c.height = h;
  const p = c.getContext("2d")!;
  const rect = (col: string, x = 0, y = 0, a = w, b = h) => {
    p.fillStyle = col;
    p.fillRect(x, y, a, b);
  };
  function write(s: string, sz: number, y: number, col = "#faf3df") {
    p.fillStyle = col;
    p.font = "bold " + sz + "px 'Noto Sans CJK JP',sans-serif";
    p.textAlign = "center";
    p.textBaseline = "middle";
    p.fillText(s, w / 2, y);
  }
  if (kind === "wrap") {
    rect("#221f1b");
    for (let i = -6; i <= 5; i++) {
      p.fillStyle = "#eeb22d";
      p.beginPath();
      p.moveTo(i * 128, 0);
      p.lineTo(i * 128 + 63, 0);
      p.lineTo(i * 128 + 575, h);
      p.lineTo(i * 128 + 512, h);
      p.fill();
    }
    for (let i = 0; i < 128; i++) rect("#483b2540", i * 4, 0, 1, h);
    rect("#222120", 0, 0, w, 17);
    rect("#222120", 0, h - 17, w, 17);
  } else if (kind === "ward") {
    rect("#deded9");
    rect("#0e5559", 5, 5, w - 10, h - 10);
    for (const [i, ch] of [..."夕凪町"].entries()) write(ch, 88, 69 + i * 98);
    write("二丁目", 42, 336);
    rect("#d1d8cd", 11, 375, w - 22, 3);
    write("16", 103, 435);
  } else if (kind === "tag") {
    rect("#bcbab3");
    rect("#314553", 5, 5, w - 10, h - 10);
    write("東電", 49, 50);
    write("高", 83, 162);
    write("台", 83, 260);
    write("12", 95, 372);
    write("支 3", 38, 465);
  } else {
    rect("#f4ede2");
    rect("#cb2b18", 8, 8, w - 16, h - 16);
    for (const [i, ch] of [..."注意"].entries()) write(ch, 113, 297 + i * 134);
    rect("#f4ede2", 24, 24, w - 48, 178);
    write("！", 125, 115, "#c12712");
  }
  let seed = 642;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 12000; i++)
    rect(random() < 0.14 ? "#fff5e01c" : "#30271723", random() * w, random() * h, random() * 2.3, random() * 6);
  const map = new T.CanvasTexture(c);
  map.anisotropy = 4;
  map.colorSpace = T.SRGBColorSpace;
  return new T.MeshStandardMaterial({ map, roughness: 0.61 });
}

export function poles(parent: T.Group, layout?: { rows: number[][]; point: (s: number, side: number) => T.Vector3 }) {
  lamps.length = poleBases.length = 0;
  const concrete = weather("concrete", 0x99958a);
  const iron = weather("metal", 0x645e53);
  const can = weather("metal", 0x828882);
  const black = new T.MeshStandardMaterial({ color: 0x19191b, roughness: 0.59 });
  const insulator = new T.MeshStandardMaterial({ color: 0xb6bfba, roughness: 0.28 });
  const red = new T.MeshStandardMaterial({ color: 0xd5581a, roughness: 0.5 });
  const wrap = label("wrap"),
    tag = label("tag"),
    ward = label("ward"),
    warning = label("mirror");
  const orange = new T.MeshStandardMaterial({ color: 0xffcf87, emissive: 0xffaa4d, emissiveIntensity: 12 });
  const cube = new T.BoxGeometry();
  const shaft = new T.CylinderGeometry(1, 1, 1, 7, 1, true);
  function mesh(g: T.Object3D, geo: T.BufferGeometry, m: M, loc: V) {
    const o = new T.Mesh(geo, m);
    o.position.copy(loc);
    g.add(o);
    return o;
  }
  function box(g: T.Object3D, m: M, loc: V, x: number, y: number, z: number) {
    const o = mesh(g, cube, m, loc);
    o.scale.set(x, y, z);
    return o;
  }
  function cyl(g: T.Object3D, m: M, loc: V, rt: number, rb: number, h: number, n = 10) {
    return mesh(g, new T.CylinderGeometry(rt, rb, h, n), m, loc);
  }
  function bar(g: T.Object3D, m: M, a: V, b: V, r: number) {
    const d = b.clone().sub(a);
    const o = mesh(g, shaft, m, a.clone().lerp(b, 0.5));
    o.scale.set(r, d.length(), r);
    o.quaternion.setFromUnitVectors(up, d.normalize());
    return o;
  }
  function tube(g: T.Object3D, pts: V[], r: number, m: M = black, steps = 9, sides = 4) {
    mesh(g, new T.TubeGeometry(new T.CatmullRomCurve3(pts), steps, r, sides, false), m, v(0, 0));
  }
  function span(a: V, b: V, sag: number, r: number, wind = 0) {
    const pts = [
      a,
      ...[0.25, 0.5, 0.75].map((t) =>
        a
          .clone()
          .lerp(b, t)
          .addScaledVector(v(wind, -sag), 4 * t * (1 - t)),
      ),
      b,
    ];
    tube(parent, pts, r * 1.24, black, 12, 4);
  }
  function lantern(g: T.Group, side: number, y: number) {
    const x = -side * 0.85;
    bar(g, iron, v(0, y - 0.04), v(x, y + 0.14), 0.033);
    bar(g, iron, v(0, y - 0.42), v(x * 0.68, y + 0.08), 0.018);
    bar(g, iron, v(x, y + 0.14), v(x, y - 0.02), 0.034);
    cyl(g, iron, v(x, y - 0.02), 0.066, 0.225, 0.124, 22);
    cyl(g, iron, v(x, y - 0.091), 0.23, 0.23, 0.025, 24);
    cyl(g, insulator, v(x, y - 0.107), 0.215, 0.19, 0.009, 20);
    cyl(g, orange, v(x, y - 0.19), 0.159, 0.115, 0.165, 18);
    cyl(g, iron, v(x, y - 0.282), 0.122, 0.092, 0.022, 16);
    for (let j = 0; j < 4; j++) {
      const a = (j * Math.PI) / 2 + 0.4;
      bar(
        g,
        iron,
        v(x + 0.17 * Math.sin(a), y - 0.1, 0.17 * Math.cos(a)),
        v(x + 0.114 * Math.sin(a), y - 0.28, 0.114 * Math.cos(a)),
        0.007,
      );
    }
    lamps.push(g.localToWorld(v(x, y - 0.21)));
    tube(
      g,
      [v(x, y + 0.14), v(0.65 * x, y + 0.08), v(-side * 0.17, y), v(-side * 0.16, y - 1), v(-side * 0.09, y - 1.2)],
      0.012,
    );
  }
  function transformer(g: T.Group, side: number, y: number) {
    const x = -side * 0.48;
    box(g, iron, v(x * 0.5, y - 0.45), 0.95, 0.09, 0.42);
    bar(g, iron, v(0, y - 1.2), v(x * 1.46, y - 0.46), 0.037);
    cyl(g, can, v(x, y), 0.276, 0.28, 0.83, 16);
    for (const d of [-0.4, -0.24, 0.21, 0.414]) cyl(g, iron, v(x, y + d), 0.301, 0.301, 0.038, 16);
    for (let i = -1; i <= 1; i++) {
      const dx = x + i * 0.138;
      cyl(g, insulator, v(dx, y + 0.51), 0.035, 0.057, 0.16);
      tube(
        g,
        [v(dx, y + 0.58), v(dx, y + 0.88, 0.06), v(x * 0.42, y + 1.15, 0.19), v(x * 0.23, y + 1.37, 0.04 + i * 0.08)],
        0.012,
      );
    }
    box(g, insulator, v(x, y, 0.282), 0.126, 0.076, 0.004);
    for (const j of [-1, 1]) {
      const z = j * 0.18;
      tube(
        g,
        [v(x, y - 0.43, z), v(x, y - 0.7, z), v(x * 0.7, y - 0.93, z), v(x * 0.39, y - 0.83, z), v(x * 0.22, y - 0.5, z)],
        0.025,
      );
    }
  }
  function mirror(g: T.Group, side: number) {
    const support = new T.Group();
    support.position.set(-side * 0.23, 0, 0.19);
    support.rotation.y = -side * 0.59;
    g.add(support);
    bar(support, red, v(0, 1.18), v(0, 2.53), 0.034);
    for (const y of [1.26, 1.84]) bar(g, iron, v(0, y), v(-side * 0.23, y, 0.19), 0.023);
    box(support, warning, v(0, 1.62, 0.041), 0.117, 0.42, 0.017);
    cyl(support, red, v(0, 2.43, 0.058), 0.371, 0.348, 0.09, 42).rotation.x = Math.PI / 2;
    const spec = new T.MeshStandardMaterial({ color: 0xc8d4df, metalness: 0.92, roughness: 0.095 });
    const globe = mesh(
      support,
      new T.SphereGeometry(0.347, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2),
      spec,
      v(0, 2.43, 0.105),
    );
    globe.rotation.x = Math.PI / 2;
    globe.scale.y = 0.23;
    const hood = new T.CylinderGeometry(0.375, 0.375, 0.16, 24, 1, true, -1.14, 2.28);
    const brim = mesh(support, hood, red, v(0, 2.43, 0.126));
    brim.rotation.x = -Math.PI / 2;
  }
  const rows = (
    layout?.rows ?? [
      [-13, 4.5, 23, 42.3, 61],
      [-9, 10, 31.4, 52],
    ]
  ).map((positions, k) => {
    const side = k ? 1 : -1;
    return positions.map((s, i) => {
      const g = new T.Group();
      g.rotation.y = layout ? 0 : yaw(s);
      g.position.set(center(s), 0, -s);
      if (layout) g.position.copy(layout.point(s, side));
      else g.translateX(side * 2.46);
      parent.add(g);
      poleBases.push(g.position.clone());
      const h = k === 0 ? 10.74 + 0.09 * i : 9.98 + 0.12 * i;
      cyl(g, concrete, v(0, h * 0.5 - 0.04), 0.097, 0.176, h + 0.08, 16);
      cyl(g, concrete, v(0, 0.14), 0.19, 0.216, 0.28, 12);
      const r = (y: number) => 0.176 - (0.079 * y) / h;
      const band = (y: number) => cyl(g, iron, v(0, y), r(y) + 0.011, r(y) + 0.011, 0.056, 12);
      for (const y of [1.62, 1.94, 2.7, 3.84, 4.19, 4.86, 5.18, 5.38, 6.55, 7.55, h - 1.05, h - 0.17]) band(y);
      if (i % 2 === 1 || k === 1) cyl(g, wrap, v(0, 0.89), 0.168, 0.181, 1.06, 20);
      for (let j = 0; j < 13; j++) {
        const y = 2.85 + j * 0.45,
          z = j % 2 === 0 ? 0.225 : -0.225;
        bar(g, iron, v(0, y), v(0, y, z), 0.013);
        bar(g, iron, v(0, y - 0.019, z), v(0, y + 0.025, z), 0.016);
      }
      const board = new T.Group();
      g.add(board);
      board.rotation.y = -side * 0.89;
      box(board, i === 1 ? ward : tag, v(0, 2.26, 0.17), 0.192, 0.58, 0.018);
      if (i === 1) box(g, tag, v(-side * 0.172, 1.775), 0.085, 0.24, 0.014).rotation.y = (-side * Math.PI) / 2;
      box(g, can, v(-side * 0.215, 3.35), 0.19, 0.41, 0.235);
      for (let j = 0; j < 5; j++) box(g, iron, v(-side * 0.313, 3.34 + j * 0.024), 0.006, 0.007, 0.159);
      bar(g, black, v(0, 0.12, -0.187), v(0, 6.27, -0.15), 0.019);
      const heavy = k === 0;
      if (heavy) {
        box(g, iron, v(0, h - 0.64), 2.05, 0.105, 0.1);
        for (const j of [-1, 1]) {
          bar(g, iron, v(0, h - 1.55), v(0.86 * j, h - 0.63), 0.022);
          for (const x of [0.55 * j, 0.94 * j]) {
            cyl(g, insulator, v(x, h - 0.49), 0.045, 0.053, 0.23, 8);
            for (let m = 0; m < 3; m++) cyl(g, insulator, v(x, h - 0.55 + m * 0.061), 0.068, 0.065, 0.024, 8);
          }
        }
      }
      for (const y of [5.27, 6.55, 7.55]) {
        box(g, iron, v(0, y), 0.89, 0.062, 0.07);
        box(g, black, v(-side * 0.39, y + 0.037), 0.12, 0.12, 0.17);
      }
      box(g, black, v(-0.31 * side, 5.04, 0.18), 0.145, 0.217, 0.58);
      tube(
        g,
        [
          v(-side * 0.34, 5.26, -0.37),
          v(-side * 0.52, 5, -0.27),
          v(-side * 0.52, 4.75, 0),
          v(-side * 0.51, 4.93, 0.39),
          v(-side * 0.31, 5.26, 0.63),
        ],
        0.021,
      );
      if (heavy || i === 1) transformer(g, side, 8.22);
      if ([4.5, 10, -9, 23, 42.3].includes(s)) lantern(g, side, 4.22);
      if (s === 10 || s === 42.3) mirror(g, side);
      return { s, g, h, at: (x: number, y: number, z = 0) => g.localToWorld(v(x, y, z)) };
    });
  });
  for (const [k, row] of rows.entries()) {
    for (const [i, p] of row.entries()) {
      const next = row[i + 1];
      if (next) {
        if (k === 0)
          for (const x of [-0.94, -0.55, 0.55, 0.94])
            span(p.at(x, p.h - 0.36), next.at(x, next.h - 0.36), 0.43 + x * 0.07, 0.017);
        span(p.at(0, p.h), next.at(0, next.h), 0.32, 0.009);
        for (const [x, y, sag, r] of [
          [0.36, 7.56, 0.84, 0.019],
          [-0.36, 7.56, 0.71, 0.016],
          [0.29, 6.57, 0.78, 0.012],
          [-0.41, 6.59, 0.84, 0.027],
          [0.33, 5.28, 0.68, 0.012],
          [-0.29, 5.28, 0.9, 0.021],
          [-0.35, 5.27, 0.94, 0.011],
        ]) {
          span(p.at(x, y), next.at(x, y), sag, r, 0.12);
        }
      }
      for (const offset of [-5, 4]) {
        const s = p.s + offset;
        const side = k ? 1 : -1;
        const end = v(side * 4.92, 5.13, 0)
          .applyAxisAngle(up, yaw(s))
          .add(v(center(s), 0, -s));
        if (layout) end.copy(p.g.position).add(v(side * 2.45, 5.13, -offset * 0.64));
        span(p.at(side * 0.31, 6.58), end, 0.41, 0.014);
        span(p.at(side * 0.32, 5.29), end.clone().add(v(0, -0.55, 0.25)), 0.23, 0.009);
      }
    }
  }
  for (const [i, p] of rows[1].entries()) {
    for (const j of [i, i + 1]) {
      const q = rows[0][j];
      span(p.at(-0.38, 7.56), q.at(0.37, 7.56), 0.52, 0.012);
      span(p.at(-0.29, 6.58), q.at(0.36, 6.58), 0.42, 0.016);
      if (j === i) span(p.at(-0.24, 6.58), q.at(0.29, 6.58), 0.54, 0.01);
    }
  }
}
