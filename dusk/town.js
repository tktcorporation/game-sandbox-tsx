import { reactorArt } from "./reactor-art.js";
import { shrineArt } from "./shrine-art.js";
import { castle, works } from "./districts-geometry.js";
import { castleBoxes, industrialBoxes } from "./front.js";
import { stationArt } from "./station-art.js";
import { forkBoxes, stationBoxes } from "./front.js";
// Yūnagi's building kit. Only positions, normals and UVs survive construction.
// Face coordinates: +X is right along a facade, +Z points into the street.
import * as T from "three";
import { boxes as coreBoxes } from "./map.js";
import { junctions } from "./junctions.js";
import { posts } from "./approach.js";

// The street survey uses a second renderer. Reuse the built facades and
// their view-dependent triangle culling instead of baking both towns.
const streetMeshes = new WeakMap();
export function town(scene, boxes, reuse = false) {
  if (reuse && streetMeshes.has(boxes)) {
    for (const source of streetMeshes.get(boxes)) {
      const mesh = source.clone();
      mesh.visible = true;
      mesh.onBeforeRender = source.onBeforeRender;
      scene.add(mesh);
    }
    return;
  }
  const meshes = [], oldBoundary = [], south = [];
  let seed = 523;
  const rand = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const pick = (a) => a[Math.floor(rand() * a.length)];
  const groups = [];
  function surface(draw, lit = 0, w = 512, h = 512, cut = false) {
    const options = { side: T.DoubleSide, vertexColors: true, roughness: 0.8 };
    if (draw) {
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      const ctx = c.getContext("2d");
      draw(ctx, w, h);
      const tex = new T.CanvasTexture(c);
      tex.colorSpace = T.SRGBColorSpace;
      tex.anisotropy = 4;
      tex.wrapS = tex.wrapT = T.RepeatWrapping;
      options.map = tex;
      if (lit) options.emissiveMap = tex;
      if (cut) options.alphaTest = 0.38;
    }
    if (lit) {
      options.emissive = 0xffffff;
      options.emissiveIntensity = lit;
    }
    const g = {
      mat: new T.MeshStandardMaterial(options),
      p: [],
      c: [],
      uv: [],
      i: [],
      boundaries: [0],
      closed: [],
    };
    groups.push(g);
    return g;
  }
  function rect(c, color, ...dims) {
    c.fillStyle = color;
    c.fillRect(...dims);
  }
  function grit(c, n, w = 512, h = w) {
    for (let i = 0; i < n; i++)
      rect(c, rand() > 0.5 ? "#fff2" : "#0003", rand() * w, rand() * h, rand() * 2, 2);
  }
  function shadow(c, x, y, w, h, axis = false) {
    const g = c.createLinearGradient(x, y, x + (axis ? w : 0), y + (axis ? 0 : h));
    g.addColorStop(0, "#050819b0");
    g.addColorStop(1, "#05081900");
    rect(c, g, x, y, w, h);
  }
  const shade = surface((c) => {
    for (let x = 0; x < 512; x++) {
      const t = 1 - Math.pow((x - 256) / 256, 6);
      const g = c.createLinearGradient(0, 0, 0, 512);
      for (let j = 0; j <= 16; j++)
        g.addColorStop(j / 16, "rgba(4,4,13," + 0.85 * t * (1 - Math.pow((j - 8) / 8, 6)) + ")");
      rect(c, g, x, 0, 1, 512);
    }
  });
  shade.mat = new T.MeshBasicMaterial({
    map: shade.mat.map,
    transparent: true,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  });
  function contact(x, z) {
    quad(shade, white, [-x, 0.012, z], [x, 0.012, z], [x, 0.012, -z], [-x, 0.012, -z]);
  }
  const solid = surface();
  // The same seed keeps facade choices independent of texture detail.
  function weather(c, height, depth) {
    const saved = seed;
    for (let k = 0; k < 36; k++) {
      const x = rand() * 512,
        len = depth * (0.15 + rand() * 0.85);
      const wash = c.createLinearGradient(x, height, x, height + len);
      wash.addColorStop(0, "#261d1550");
      wash.addColorStop(1, "#291e1a00");
      for (let i = 0; i < 4; i++) rect(c, wash, x + rand() * 8, height, 0.4 + rand() * 2, len);
    }
    seed = saved;
  }
  const plaster = surface((c) => {
    rect(c, "#dfd9d2", 0, 0, 512, 512);
    grit(c, 85000);
    for (let i = 0; i < 1500; i++) rect(c, "#3429200b", rand() * 512, rand() * 512, rand() * 8, rand() * 85);
    weather(c, 0, 150);
    weather(c, 512, -115);
    weather(c, 253, 86);
    shadow(c, 0, 512, 512, -90);
    shadow(c, 0, 0, 512, 85);
    shadow(c, 0, 253, 512, 55);
    shadow(c, 0, 0, 25, 512, true);
    shadow(c, 512, 0, -25, 512, true);
  });
  const wood = surface((c) => {
    for (let x = 0; x < 512; x += 16) {
      rect(c, "hsl(23 22% " + (39 + rand() * 17) + "%)", x, 0, 16, 512);
      rect(c, "#211811", x, 0, 2, 512);
    }
    for (let i = 0; i < 8000; i++)
      rect(c, rand() > 0.5 ? "#0002" : "#fff1", rand() * 512, rand() * 512, 0.9, 30 + rand() * 100);
    weather(c, 0, 142);
    weather(c, 512, -215);
    for (let x = 2; x < 512; x += 16) {
      rect(c, "#f9dca937", x, 0, 1, 512);
      rect(c, "#30212165", x + 12, 0, 2, 512);
    }
    grit(c, 18000);
    shadow(c, 0, 0, 512, 120);
    shadow(c, 0, 512, 512, -100);
  });
  const slate = surface((c) => {
    for (let y = 0; y < 512; y += 32)
      for (let x = 0; x < 512; x += 32) {
        const g = c.createLinearGradient(x, y, x + 32, y);
        for (const [u, v] of [
          [0, 65],
          [0.12, 88],
          [0.25, 35],
          [0.62, 52],
          [1, 54],
        ])
          g.addColorStop(u, "hsl(216 10% " + (v + rand() * 5) + "%)");
        rect(c, g, x, y, 32, 32);
        shadow(c, x, y, 32, 10);
        rect(c, "#c3c6cc", x, y + 31, 32, 1);
      }
    grit(c, 30000);
  });
  const block = surface((c) => {
    rect(c, "#474951", 0, 0, 512, 512);
    for (let y = 0; y < 512; y += 64)
      for (let x = 0; x < 512; x += 128) {
        rect(c, "hsl(30 3% " + (60 + rand() * 14) + "%)", x + 1, y + 1, 125, 61);
        rect(c, "#ddd", x + 2, y + 1, 123, 2);
      }
    weather(c, 0, 235);
    weather(c, 512, -171);
    shadow(c, 0, 0, 512, 55);
    grit(c, 90000);
  });
  const panes = [0, 1, 2, 3].map((k) =>
    surface((c) => {
      const lit = k > 0;
      const grad = c.createRadialGradient(190, 130, 10, 215, 160, 390);
      grad.addColorStop(0, k === 1 ? "#fffbd0" : k === 2 ? "#ffe3b3" : k === 3 ? "#ffc582" : "#8298b0");
      grad.addColorStop(1, lit ? "#9a4429" : "#121524");
      rect(c, grad, 0, 0, 512, 512);
      for (let x = 0; x < 512; x += 4) rect(c, "rgba(40,18,18," + rand() * 0.17 + ")", x, 0, 4, 512);
      for (let i = 0; i < 5; i++) rect(c, "#21150e4a", rand() * 512, 512, 40 + rand() * 80, -rand() * 160);
      // Curved linen folds, partially open blinds and a paper screen.
      if (k === 2 || k === 0) {
        for (let x = 0; x < 512; x++) {
          const a = Math.sin(0.16 * x + Math.cos(x * 0.027)) * 0.5 + 0.5;
          if (k || x < 154 || x > 399)
            rect(c, "rgba(32,21,20," + (0.08 + 0.45 * a * a) + ")", x, 0, 1, 504 - 4 * a);
        }
        rect(c, "#150e2088", 275, 0, 4, 512);
      }
      if (k === 3) {
        for (let y = 0; y < 250; y += 19) {
          rect(c, "#281b1aad", 0, y, 512, 10);
          rect(c, "#fff2bd6b", 0, y + 10, 512, 2);
        }
        rect(c, "#1d171ecc", 0, 248, 512, 12);
      }
      if (k === 1)
        for (let i = 1; i < 8; i++) {
          rect(c, "#120f1888", i * 64, 0, 4, 512);
          rect(c, "#120f1888", 0, i * 64, 512, 4);
        }
      shadow(c, 0, 0, 512, 100);
      shadow(c, 0, 512, 512, -60);
      shadow(c, 0, 0, 62, 512, true);
      shadow(c, 512, 0, -62, 512, true);
      grit(c, 14000);
    }, [0.12, 2.5, 1.55, 0.93][k]),
  );
  // Baked warm bounce on nearby plaster and pooled light beneath doors.
  const bounce = surface((c) => {
    const g = c.createRadialGradient(256, 256, 10, 256, 256, 256);
    g.addColorStop(0, "#ffb667cc");
    g.addColorStop(0.48, "#fa8c4480");
    g.addColorStop(0.78, "#fc7d3919");
    g.addColorStop(1, "#fa903f00");
    rect(c, g, 0, 0, 512, 512);
  });
  bounce.mat = new T.MeshBasicMaterial({
    map: bounce.mat.map,
    blending: T.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    vertexColors: true,
    side: T.DoubleSide,
    opacity: 0.47,
    fog: false,
  });
  const lantern = surface((c) => {
    rect(c, "#ff8c52", 0, 0, 512, 512);
    rect(c, "#ffe5a3", 45, 30, 422, 452);
    for (let x = 0; x < 512; x += 20) rect(c, "#bb634355", x, 0, 4, 512);
  }, 3.4);
  function sign(text, bg, fg, lit = 1) {
    return surface(
      (c, w, h) => {
        rect(c, bg, 0, 0, w, h);
        c.font = 'bold 93px "Noto Serif CJK JP",serif';
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.fillStyle = fg;
        c.fillText(text, w / 2, h / 2, w - 28);
        c.strokeStyle = fg;
        c.lineWidth = 3;
        c.strokeRect(5, 5, w - 10, h - 10);
        grit(c, 9000, w, h);
      },
      lit,
      640,
      128,
    );
  }
  const signs = [
    sign("朝 日 商 店", "#942f2a", "#ffe8bf"),
    sign("ゆ う な ぎ 薬 局", "#e0dbb8", "#133435"),
    sign("珈 琲   灯", "#372518", "#fff4d6"),
  ];
  const plate = sign("夕凪町  ４−８", "#154e6d", "#ffffff", 0.48);
  const aircon = surface((c) => {
    rect(c, "#d6d1bd", 0, 0, 512, 512);
    rect(c, "#7d7a70", 367, 14, 2, 470);
    rect(c, "#104579", 384, 34, 91, 23);
    for (let r = 167; r > 0; r -= 9) {
      c.beginPath();
      c.arc(186, 256, r, 0, Math.PI * 2);
      c.fillStyle = "#232836";
      c.fill();
      c.strokeStyle = "#c6c5bd";
      c.lineWidth = 3;
      c.stroke();
    }
    for (let x = 0; x < 8; x++) {
      c.translate(186, 256);
      c.rotate(Math.PI / 4);
      c.translate(-186, -256);
      rect(c, "#b7b5ab", 186, 90, 4, 164);
    }
    grit(c, 14000);
  });
  const foliage = surface(
    (c, w, h) => {
      for (let i = 0; i < 1100; i++) {
        let t = rand() * Math.PI * 2,
          d = Math.sqrt(rand()),
          x = 256 + Math.cos(t) * d * 224,
          y = 256 + Math.sin(t) * d * 219;
        c.beginPath();
        c.ellipse(x, y, 6 + rand() * 24, 7 + rand() * 7, t + rand(), 0, Math.PI * 2);
        c.fillStyle = "hsl(" + (73 + rand() * 66) + " 29% " + (18 + rand() * 39 - y * 0.035) + "%)";
        c.fill();
      }
    },
    0,
    512,
    512,
    true,
  );
  const white = 0xffffff,
    trim = 0x373136,
    dark = 0x22222b,
    iron = 0x777675;
  let ox, oz, cs, sn;
  function face(b, yaw) {
    for (const group of groups) {
      const q = group.p.length / 12;
      if (group.boundaries.at(-1) !== q) group.boundaries.push(q);
    }
    ox = b.x;
    oz = b.z;
    cs = Math.cos(yaw);
    sn = Math.sin(yaw);
  }
  function quad(m, col, a, b, c, d, u = 1, v = 1) {
    const start = m.p.length / 3;
    const color = new T.Color(col);
    for (const [x, y, z] of [a, b, c, d]) {
      m.p.push(ox + x * cs + z * sn, y, oz + z * cs - x * sn);
      m.c.push(color.r, color.g, color.b);
    }
    m.uv.push(0, 0, u, 0, u, v, 0, v);
    m.i.push(start, start + 1, start + 2, start + 2, start + 3, start);
  }
  function panel(m, x, y, z, w, h, col = white, u = 1, v = 1) {
    const a = x - w / 2,
      b = x + w / 2,
      t = y + h / 2,
      l = y - h / 2;
    quad(m, col, [a, l, z], [b, l, z], [b, t, z], [a, t, z], u, v);
  }
  function box(x, y, z, w, h, d, col, m = solid, u = 1, v = 1) {
    const a = x - w / 2,
      b = x + w / 2,
      t = y + h / 2,
      l = y - h / 2,
      n = z - d / 2,
      f = z + d / 2;
    m.closed.push(m.p.length / 12);
    panel(m, x, y, f, w, h, col, u, v);
    panel(m, x, y, n, -w, h, col, u, v);
    quad(m, col, [b, l, f], [b, l, n], [b, t, n], [b, t, f], u, v);
    quad(m, col, [a, l, n], [a, l, f], [a, t, f], [a, t, n], u, v);
    quad(m, col, [a, t, f], [b, t, f], [b, t, n], [a, t, n], u, v);
    quad(m, col, [a, l, n], [b, l, n], [b, l, f], [a, l, f], u, v);
  }
  function awning(x, y, z, w, d, col) {
    quad(
      slate,
      col,
      [x - w / 2, y - 0.18, z + d],
      [x + w / 2, y - 0.18, z + d],
      [x + w / 2, y, z],
      [x - w / 2, y, z],
      w / 4,
      d / 4,
    );
    box(x, y - 0.21, z + d, w, 0.085, 0.09, trim);
  }
  function plant(x, z, h) {
    box(x, 0.18, z, 0.31, 0.36, 0.31, 0x986945);
    box(x, 0.32, z, 0.36, 0.08, 0.36, 0x85513a);
    box(x, h * 0.36, z, 0.07, h * 0.72, 0.07, trim);
    for (let i = 0; i < 5; i++) {
      const y = (0.53 + i * 0.08) * h + 0.22,
        X = x + Math.sin(i * 4) * h * 0.19,
        Z = z + Math.cos(i * 3) * h * 0.05,
        w = h * 0.32;
      for (let a = 0; a < 3; a++) {
        const dx = Math.cos(a * 1.1) * w,
          dz = Math.sin(a * 1.1) * w;
        quad(
          foliage,
          white,
          [X - dx, y - w, Z - dz],
          [X + dx, y - w, Z + dz],
          [X + dx, y + w, Z + dz],
          [X - dx, y + w, Z - dz],
        );
      }
    }
  }
  function windowBay(x, y, z, w, h, shutters) {
    box(x, y, z + 0.035, w + 0.16, h + 0.18, 0.1, dark);
    const glass = pick([0, 0, 0, 1, 2, 3]);
    const variant = Math.floor(Math.abs(ox * 7 + oz * 13 + x * 43 + y * 4)) % 5;
    panel(panes[glass], x, y, z + 0.09, variant % 2 ? -w : w, h);
    if (glass) {
      panel(bounce, x, y, z + 0.018, w + 2.6, h + 1.82, glass === 1 ? white : 0xb8a389);
      if (y < 2.3)
        quad(
          bounce,
          0xc89256,
          [x - w * 0.69, 0.022, z + 1.83],
          [x + w * 0.69, 0.022, z + 1.83],
          [x + w * 0.69, 0.022, z - 1.83],
          [x - w * 0.69, 0.022, z - 1.83],
        );
    }
    if (!glass && variant < 2) {
      const right = variant ? 1 : -1;
      const X = x + right * w * 0.31;
      box(X, y, z + 0.143, w * 0.38, h, 0.048, 0x484041);
      for (let i = 1; i < 19; i++)
        panel(solid, X, y - h / 2 + (i * h) / 19, z + 0.173, w * 0.38, 0.025, 0x695d54);
    }
    // Dark contact under the sill and rain tracks on its ends.
    panel(shade, x, y - h * 0.5 - 0.098, z + 0.015, w + 0.47, 0.24, 0x9d9d9d);
    box(x, y - h / 2 - 0.045, z + 0.13, w + 0.22, 0.08, 0.27, iron);
    for (let i = 1; i < (shutters ? 4 : 2); i++) {
      box(x + w * (i / (shutters ? 4 : 2) - 0.5), y, z + 0.11, 0.052, h, 0.05, trim);
    }
    box(x, y + h * 0.22, z + 0.11, w, 0.045, 0.06, trim);
    if (shutters) awning(x, y + h / 2 + 0.27, z, w + 0.42, 0.48, 0x858694);
  }
  let store = 0;
  function building(b) {
    const { w, d, h, kind } = b,
      shop = kind === "shop";
    const paint = pick([0xe8d4bc, 0xcdc4b1, 0xa3a7a1, 0x778492, 0xc7afa4, 0xd9caa5]);
    const tile = pick([0x5e6372, 0x505563, 0x3f5462, 0x574749]);
    const side = b.x > 0 ? -1 : 1;
    for (let j = 0; j < 4; j++) {
      face(b, (side * Math.PI) / 2 + (j * Math.PI) / 2);
      const width = j % 2 ? w : d,
        z = (j % 2 ? d : w) / 2,
        k = width / 2;
      const front = j === 0 || (b.z < -30 && j % 2);
      panel(plaster, 0, h / 2, z, width, h, paint);
      if ((b.x + b.z) % 3 || shop)
        panel(wood, 0, h * 0.235, z + 0.006, width, h * 0.47, pick([0xb49e80, 0xe3d6c2, 0x887574]), 2);
      box(0, 0.14, z + 0.04, width, 0.28, 0.12, iron, block, width / 2, 0.17);
      box(0, h * 0.48, z + 0.03, width, 0.132, 0.16, trim);
      box(k - 0.06, h / 2, z + 0.04, 0.14, h, 0.14, trim);
      box(-k + 0.23, h / 2, z + 0.1, 0.085, h, 0.085, iron);
      for (let y = 0.28; y < h; y += 1.42) box(-k + 0.23, y, z + 0.1, 0.105, 0.06, 0.11, dark);
      const bays = width < 6 ? 1 : width > 10 ? 3 : 2;
      for (let i = 0; i < bays; i++) {
        const x = width * ((i + 0.5) / bays - 0.5),
          ww = Math.min(3, width / bays - 0.94);
        windowBay(x, h * 0.724, z, ww, 1.45, front);
        if (!front || i || bays === 1) windowBay(x, h * 0.253, z, ww, 1.44, front);
      }
      if (front && bays > 1) {
        const x = width * (0.5 / bays - 0.5);
        box(x, 1.29, z + 0.06, 1.95, 2.5, 0.17, trim);
        panel(wood, x, 1.29, z + 0.15, 1.75, 2.34, 0xce996f);
        panel(panes[1], x, 2.26, z + 0.17, 1.75, 0.32);
        panel(panes[3], x - 0.52, 1.31, z + 0.17, 0.35, 1.42);
        for (let i = 0; i < 4; i++) box(x - 0.68 + i * 0.1, 1.31, z + 0.19, 0.027, 1.5, 0.045, dark);
        box(x + 0.1, 1.06, z + 0.2, 0.045, 0.33, 0.08, iron);
        box(x, 0.075, z + 0.16, 2.12, 0.15, 0.43, iron);
        awning(x, 2.82, z, 2.7, 0.78, tile);
        box(x + 1.18, 1.2, z + 0.135, 0.35, 0.31, 0.17, 0xa82a28);
        panel(plate, x + 1.18, 1.55, z + 0.15, 0.39, 0.102);
        box(x + 1.18, 2, z + 0.16, 0.21, 0.41, 0.16, dark);
        panel(lantern, x + 1.18, 2, z + 0.245, 0.18, 0.33);
        panel(bounce, x + 1.18, 2, z + 0.03, 1.74, 2.09);
        panel(bounce, x, 2.24, z + 0.191, 2.86, 1.13, 0xad915a);
        quad(
          bounce,
          white,
          [x - 1.5, 0.023, z + 1.93],
          [x + 1.5, 0.023, z + 1.93],
          [x + 1.5, 0.023, z - 1.41],
          [x - 1.5, 0.023, z - 1.41],
        );
        // Pots are decorative. Keep the leaves below the eye line at exposed
        // corners; foliage is not a ballistic blocker or AI cover.
        const height = 1.2 + rand() * 1.84;
        plant(k - 0.71, z + 0.18, b.z > 40 && Math.abs(b.x) < 33 ? 0.88 : height);
        plant(k - 1.27, z + 0.18, 0.73);
        box(k - 2.32, 0.4, z + 0.18, 0.89, 0.68, 0.36, 0xafa899);
        panel(aircon, k - 2.32, 0.4, z + 0.366, 0.89, 0.68);
        if (shop) {
          box(0, 3.11, z + 0.19, width - 0.4, 0.83, 0.33, dark);
          panel(signs[store++ % 3], 0, 3.11, z + 0.36, width * 0.68, 0.79);
          for (let i = 0; i < 20; i++)
            box(
              ((i - 9.5) * width) / 21,
              2.49,
              z + 0.65,
              width / 21,
              0.29,
              0.08,
              i % 2 ? 0xad3029 : 0xffd4a3,
            );
        }
        if (rand() < 0.62 || shop) {
          const y = h * 0.56,
            a = width * 0.66;
          box(0, y, z + 0.36, a, 0.14, 0.91, trim);
          box(0, y + 0.86, z + 0.795, a, 0.07, 0.07, iron);
          for (let i = 0; i <= 27; i++)
            box(a * (i / 27 - 0.5), y + 0.43, z + 0.795, 0.036, 0.86, 0.036, dark);
        }
      }
      box(0, h - 0.07, z + 0.3, width + 0.65, 0.19, 0.69, trim);
    }
    face(b, rand() > 0.5 ? Math.PI * 0.5 : 0);
    const a = (sn ? d : w) * 0.5,
      f = (sn ? w : d) * 0.5,
      r = h + Math.min(2.1, f * 0.38);
    box(0, h - 0.08, 0, a * 2, 0.2, f * 2, trim);
    for (const s of [-1, 1]) {
      const A = a + 0.58,
        F = (f + 0.7) * s;
      quad(slate, tile, [-A, h, F], [A, h, F], [A, r, 0], [-A, r, 0], A * 0.52, f * 0.25);
      quad(plaster, paint, [a * s, h, -f], [a * s, h, f], [a * s, r, 0], [a * s, r, 0]);
      // Shallow interlocking tile caps and raised overlaps cast a serrated silhouette.
      const count = Math.ceil(A * 7);
      for (let j = 0; j < count; j++) {
        const x = A * ((2 * (j + 0.5)) / count - 1);
        for (const dir of [-1, 1]) {
          const X = x + 0.061 * dir;
          quad(solid, tile, [x, h + 0.054, F], [X, h, F], [X, r, 0], [x, r + 0.054, 0]);
        }
      }
      for (let j = 1; j < f * 3; j++) {
        const y = h + ((r - h) * j) / (f * 3),
          z = F * (1 - j / (f * 3));
        quad(solid, 0x242a35, [-A, y, z], [A, y, z], [A, y + 0.032, z], [-A, y + 0.032, z]);
      }
      box(0, h - 0.08, F, A * 2, 0.18, 0.16, dark);
      for (let i = 0; i < 2; i++) {
        const x = i ? A : -A;
        quad(solid, trim, [x, h - 0.19, F], [x, h + 0.03, F], [x, r + 0.03, 0], [x, r - 0.19, 0]);
      }
    }
    box(0, r + 0.02, 0, a * 2 + 1.34, 0.21, 0.31, tile);
  }
  const previousSeed = seed;
  const windscreens = surface((c) => {
    const g = c.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0, "#899abd");
    g.addColorStop(0.4, "#535777");
    g.addColorStop(0.61, "#303345");
    g.addColorStop(1, "#151927");
    rect(c, g, 0, 0, 512, 512);
    for (let x = -80; x < 540; x += 104) {
      c.beginPath();
      c.moveTo(x, 230);
      c.lineTo(x + 98, 140);
      c.lineTo(x + 166, 520);
      c.lineTo(x + 60, 520);
      c.fillStyle = "#0e162492";
      c.fill();
      rect(c, "#dbaf8733", x + 95, 296, 13, 76);
    }
    shadow(c, 0, 0, 512, 68);
  }, 0.28);
  const lights = surface((c) => {
    rect(c, "#db321c", 0, 0, 512, 512);
    rect(c, "#ff8b44", 35, 120, 449, 86);
    for (let x = 0; x < 512; x += 44) rect(c, "#8d0d1544", x, 0, 6, 512);
  }, 1.6);
  seed = previousSeed;
  const enamel = surface((c) => {
    const g = c.createLinearGradient(0, 0, 0, 512);
    for (const [stop, col] of [
      [0, "#dddfee"],
      [0.1, "#ffffff"],
      [0.24, "#d2d2db"],
      [0.52, "#a69790"],
      [0.71, "#817d80"],
      [0.78, "#cbc0ba"],
      [1, "#423e48"],
    ])
      g.addColorStop(stop, col);
    rect(c, g, 0, 0, 512, 512);
    shadow(c, 0, 0, 62, 512, true);
    shadow(c, 512, 0, -62, 512, true);
  });
  enamel.mat.roughness = 0.31;
  enamel.mat.metalness = 0.1;
  function car(b) {
    const l = Math.max(b.w, b.d) / 2,
      w = Math.min(b.w, b.d) / 2;
    face(b, b.w > b.d ? 0 : Math.PI / 2);
    contact(l + 0.68, w + 0.92);
    const paint = pick([0xccc8b9, 0xc8cac9, 0x6a757c, 0xbaa899]),
      glass = 0x1e2a3a;
    const body = [
      [-l, 0.23, 0.84],
      [-l, 0.83, 0.93],
      [-l + 0.21, 0.92, 1],
      [-l + 0.72, 1.45, 0.84],
      [-l + 1, 1.5, 0.82],
      [0.54, 1.5, 0.82],
      [1.18, 0.95, 1],
      [l, 0.82, 0.93],
      [l, 0.26, 0.84],
    ];
    for (let i = 1; i < body.length; i++) {
      const [x, y, z] = body[i - 1],
        [X, Y, Z] = body[i];
      quad(
        solid,
        i === 3 || i === 6 ? glass : paint,
        [x, y, z * w],
        [X, Y, Z * w],
        [X, Y, -Z * w],
        [x, y, -z * w],
      );
    }
    box(0, 0.51, 0, l * 1.94, 0.6, w * 1.94, paint, enamel);
    box(0, 0.25, 0, l * 1.93, 0.17, w * 1.93, 0x292638);
    box(0, 0.83, 0, l * 1.85, 0.08, w * 1.99, paint);
    box(-0.41, 1.48, 0, 1.94, 0.068, w * 1.71, paint);
    for (let i = 0; i < 5; i++) box(l, 0.36 + i * 0.078, 0, 0.038, 0.061, 1.02, dark);
    for (const s of [-1, 1]) {
      const z = w * s;
      quad(
        windscreens,
        white,
        [-l + 0.25, 0.86, z],
        [1.19, 0.86, z],
        [0.54, 1.5, z * 0.82],
        [-l + 0.76, 1.46, z * 0.82],
      );
      for (const [x0, x1] of [
        [-l + 0.23, -l + 0.75],
        [-0.2, -0.2],
        [1.13, 0.48],
      ])
        quad(
          solid,
          paint,
          [x0, 0.86, z * 1.01],
          [x0 + 0.09, 0.86, z * 1.01],
          [x1 + 0.09, 1.5, z * 0.83],
          [x1, 1.5, z * 0.83],
        );
      for (const x of [-0.87, 0.12]) {
        box(x, 0.736, z * 0.987, 0.21, 0.05, 0.034, iron);
        box(x - 0.215, 0.55, z * 0.976, 0.015, 0.55, 0.04, trim);
      }
      box(0.85, 0.97, z * 1.038, 0.18, 0.119, 0.23, paint);
      box(-l + 0.16, 0.744, z * 0.987, 0.26, 0.26, 0.054, white, lights);
      box(l - 0.21, 0.732, z * 0.979, 0.305, 0.131, 0.05, 0xcfd8dd);
      box(0, 0.273, z * 0.99, (l - 1.065) * 2, 0.065, 0.045, trim);
      box(0, 0.437, z * 0.98, (l - 1.05) * 2, 0.044, 0.033, iron);
      box(0, 0.84, z, l * 1.8, 0.053, 0.035, iron);
      box(l * s, 0.57, 0, 0.05, 0.16, 0.5, 0xe4dba4);
      for (const t of [-1, 1]) {
        box(l * s, 0.73, t * w * 0.7, 0.065, 0.15, 0.4, s > 0 ? 0xc4ced0 : white, s > 0 ? solid : lights);
        const x = (l - 0.68) * t;
        for (let i = 0; i < 8; i++) {
          const a = (i * Math.PI) / 4;
          box(x + 0.135 * Math.cos(a), 0.34 + 0.135 * Math.sin(a), z * 1.026, 0.064, 0.068, 0.026, dark);
        }
        for (let j = 0; j < 16; j++) {
          const p = (Math.PI * j) / 8,
            q = p + Math.PI / 8;
          for (const [r, c, depth] of [
            [0.34, dark, 1.016],
            [0.208, iron, 1.023],
            [0.078, trim, 1.036],
          ]) {
            const a = x + r * Math.cos(p),
              b = 0.34 + r * Math.sin(p),
              A = x + r * Math.cos(q),
              B = 0.34 + r * Math.sin(q);
            quad(solid, c, [x, 0.34, z * depth], [a, b, z * depth], [A, B, z * depth], [x, 0.34, z * depth]);
            if (r === 0.34) quad(solid, dark, [a, b, z], [A, B, z], [A, B, z * 0.68], [a, b, z * 0.68]);
          }
        }
      }
    }
  }
  const kit = {face, box, panel, sign, solid, lights, dark, iron, trim, lantern, white, quad, block, wood};
  function model(b) {
    if (["pump","shield","gantry","girder","tank","turbine"].includes(b.kind)) return reactorArt(b,kit);
    if (["rampart","pagoda","shrine","sanctum","screen","post","walk"].includes(b.kind)) return shrineArt(b,kit);
    if (["canopy","brace","depot"].includes(b.kind)) {
      face(b,0);
      const {w,d,h,kind}=b, top=b.b+h;
      box(0,b.b+h/2,0,w,h,d,kind==="brace"?0xbf623d:0x40697b);
      if(kind==="brace") return;
      for(let i=0;i<w*2;i++)
        box((i+0.5)/2-w/2,top,0,0.045,0.04,d,iron);
      for(const s of [-1,1]) {
        box(0,top-0.14,s*d/2,w,0.24,0.06,0xffa639);
        box(0,top-0.27,s*d/2,w,0.05,0.06,trim);
        box(s*(w/2-0.23),top+0.015,0,0.13,0.025,d,0xffad31);
      }
      if(kind==="depot") {
        for(let j=0;j<22;j++)box(0,0.14*j,0,w+0.015,0.048,d+0.01,iron);
        panel(sign("夕 凪 倉 庫","#22352b","#fbecca"),0,3.28,5.04,4.3,0.67);
      } else {
        for(let j=-6;j<=6;j+=4)box(0,3.31,j,3,0.075,0.14,white,lantern);
      }
      return;
    }
    if (["viaduct","pier","train","bellows"].includes(b.kind)) return;
    if (["roof","shutter","counter","garden","kiosk","gate","lintel"].includes(b.kind)) {
      face(b,0);
      const { w,d,h,kind }=b, y=b.b+h/2;
      if (kind==="gate" || kind==="lintel") {
        box(0,y,0,w,h,d,0xbd3a1e);
        if (kind==="gate") {
          box(0,0.36,0,w+0.09,0.72,d+0.09,dark);
          box(0,4.28,0,1,0.22,0.8,iron);
        } else {
          box(0,5,0,10,0.23,0.9,dark);
          box(0,3.86,0,8,0.18,0.23,0xae291a);
          for (const s of [-1,1]) box(4*s,4.12,0,0.32,0.6,0.32,white,lantern);
        }
      } else if(kind==="garden"){
        box(0,y,0,w,h,d,0x696766,block,3,1);
        box(0,h,0,w+0.04,0.08,d+0.04,iron);
        for (let i=-2;i<=2;i++) for (const s of [-1,1]) plant(i*1.1,s*1.2,2.1+Math.cos(i)*1.1);
      } else if(kind==="roof"){
        box(0,y,0,w,h,d,0x343e4b);
        for(let i=-10;i<=10;i+=4) {
          box(0,3.91,i,w,0.2,0.22,iron);
          for(const s of [-1,1]) box(s*4,3.79,i,3.2,0.06,0.18,white,lights);
        }
        for(let i=-9;i<=9;i++) {
          box(i,3.59,11.48,0.96,0.87,0.16,i%2?0x173960:0xe6dbb9);
          if(Math.abs(i)>3) box(i,2.86,11.52,0.32,0.56,0.32,white,lantern);
        }
        panel(sign("夕 凪　魚 市 場","#153448","#fff6c8",1.65),0,4.16,11.6,7,1.35);
        for(const [x,z,title,col] of [[-5,4,"本 日 の 鮮 魚","#245998"],[5,-1,"仲 卸　丸 八","#9a3822"],[-4,-8,"北 口　↑　駅","#176563"]]) {
          box(x,3.38,z,4.8,0.8,0.1,dark);
          panel(sign(title,col,"#fff7da",1.7),x,3.38,z+0.06,4.7,0.75);
          for(const s of [-1,1]) {
            box(x+2*s,3.89,z,0.05,0.32,0.05,iron);
            box(x+2.6*s,3.41,z,0.29,0.57,0.29,white,lantern);
          }
        }
        for(let j=-9;j<=9;j+=3)box(0,0.005,j,18,0.01,0.055,0x767674);
        for(const s of [-1,1]) box(s*2.6,0.01,0,0.09,0.015,22,0xe7ac55);
      } else if(kind==="shutter"){
        box(0,y,0,w,h,d,0x54616f);
        for(let j=0;j<20;j++) box(0,0.2*j,0,w+0.035,0.03,d+0.035,iron);
        box(0,1.18,0,w+0.04,0.11,d+0.04,0xed8948);
      } else if(kind==="counter"){
        box(0,y-0.08,0,w,h-0.16,d,0x246470);
        box(0,h-0.18,0,w,0.1,d,0xbfbaba);
        for(let i=0;i<Math.floor(w);i++) for(const s of [-1,1]){
          box(i-w/2+0.5,h-0.09,s*0.45,0.94,0.17,0.8,0xeacb94);
          for(let k=-1;k<=1;k++) box(i-w/2+0.5,h,s*0.45+k*0.2,0.67,0.05,0.15,s===1?0x809faa:0xc2694b);
        }
      } else {
        box(0,y,0,w,h,d,0x354656);
        box(0,b.b+0.59*h,0,w+0.03,0.35*h,d+0.03,0xe7c889,lights);
        for(let i=-w/2;i<=w/2;i++) box(i,y,0,0.06,h,d+0.09,dark);
        box(0,b.b+h-0.25,0,w+0.12,0.42,d+0.16,0x19635c);
        panel(sign("き っ ぷ","#134436","#ffffff"),0,b.b+h-0.32,d/2+0.1,2.3,0.57);
      }
      return;
    }
    if (["house", "shop"].includes(b.kind)) {
      face(b, 0);
      contact(b.w / 2 + 1, b.d / 2 + 1);
      building(b);
    } else if (b.kind === "car") car(b);
    else {
      face(b, 0);
      const { w, d, h } = b;
      if (b.kind !== "step") contact(w / 2 + 0.35, d / 2 + 0.35);
      box(0, h / 2, 0, w, h, d, 0xc5c4bf, block, w / 3, h / 1.5);
      box(0, h - 0.035, 0, w + 0.03, 0.075, d + 0.035, iron);
      if (b.kind === "step") box(0, h - 0.023, 0.23, w, 0.055, 0.05, 0xffb34b);
    }
  }
  for (const b of boxes) if (b.z <= 40) model(b);
  function springs(layout) {
    if (!layout.springs) return;
    const light = sign("", "#48f9ff", "#48f9ff", 2.5);
    for (const pad of layout.springs) {
      face(pad,layout === works ? -Math.PI/2 : pad.x < 0 ? Math.PI/2 : 0);
      box(0,.012,0,3.1,.024,3.1,0x183348);
      for(const side of [-1,1]) {
        box(side*1.48,.032,0,.085,.025,3,white,light);
        box(0,.032,side*1.48,3,.025,.085,white,light);
        for (let j=0;j<3;j++) {
          const z = j*.63-.96;
          quad(light,white,[0,.04,z],[.91*side,.04,z+.46],[.91*side,.04,z+.68],[0,.04,z+.22]);
        }
      }
    }
  }
  springs(boxes);
  // Public notices and backlit blades share a glyph atlas. All positions
  // anchor at a wall face; only hanging signs extend over the pavement.
  const district = surface(
    (c) => {
      const paint = (word, y, size, color, x = 128) => {
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.font = "bold " + size + 'px "Noto Sans CJK JP",sans-serif';
        c.fillStyle = color;
        c.fillText(word, x, y, 232);
      };
      const tiles = [
        ["夕凪湯", "#083244", "#ffefbc"],
        ["朝日商店", "#a62318", "#ffedcf"],
        ["薬局", "#13503e", "#fffde5"],
        ["珈琲", "#382623", "#ffb35e"],
        ["月極駐車場", "#19356d", "#f9faff"],
        ["夕凪祭", "#eee4c8", "#233154"],
        ["町内会", "#e7ded0", "#72313a"],
        ["路地裏", "#2b3441", "#f6f5e3"],
      ];
      for (const [i, [text, bg, fg]] of tiles.entries()) {
        c.save();
        c.translate((i % 4) * 256, Math.floor(i / 4) * 512);
        rect(c, bg, 0, 0, 256, 512);
        c.strokeStyle = fg;
        c.lineWidth = 4;
        c.strokeRect(12, 12, 232, 488);
        if (i < 5) {
          if (i === 4) paint("P", 94, 158, fg);
          const top = i === 4 ? 175 : 30,
            step = (482 - top) / text.length;
          [...text].forEach((t, j) => paint(t, top + (j + 0.5) * step, step * 0.88, fg));
        } else {
          paint(text, 72, 62, fg);
          if (i === 5) {
            c.fillStyle = "#c84927";
            c.beginPath();
            c.arc(128, 235, 85, 0, Math.PI * 2);
            c.fill();
            paint("八月 十五日", 373, 39, fg);
            paint("夕凪神社 境内", 430, 29, fg);
          } else {
            paint(i === 6 ? "清掃のお知らせ" : "徐行", 200, 58, fg);
            for (let j = 0; j < 10; j++) rect(c, fg, 32, 286 + j * 17, 184 - (j % 4) * 10, 4);
          }
        }
        c.restore();
      }
    },
    1.45,
    1024,
    1024,
  );
  function notice(id, x, y, z, w, h, reverse = false) {
    panel(district, x, y, z, reverse ? -w : w, h);
    const l = (id % 4) * 0.25 + 0.004,
      b = 0.5 - Math.floor(id / 4) * 0.5 + 0.004;
    district.uv.splice(-8, 8, l, b, l + 0.242, b, l + 0.242, b + 0.492, l, b + 0.492);
  }
  function blade(x, z, id, sign = 1) {
    face({ x, z }, 0);
    for (const y of [2.84, 4.44]) box(0.76 * sign, y, 0, 1.54, 0.08, 0.08, iron);
    const a = sign * 1.32;
    box(a, 3.65, 0, 0.77, 2.06, 0.21, dark);
    notice(id, a, 3.65, 0.11, 0.697, 1.98);
    notice(id, a, 3.65, -0.11, 0.697, 1.98, true);
  }
  const drinks = surface((c) => {
    const colors = ["#ac3034", "#247180", "#1c4549", "#efaf47", "#e17d58", "#4281ce", "#9a472f"];
    for (let row = 0; row < 3; row++) {
      const y = row * 170;
      const g = c.createLinearGradient(0, y, 0, y + 170);
      g.addColorStop(0, "#e4ffff");
      g.addColorStop(0.75, "#82a5ad");
      g.addColorStop(1, "#f9fff7");
      rect(c, g, 0, y, 512, 171);
      for (let i = 0; i < 10; i++) {
        const x = i * 51 + 8,
          color = colors[Math.floor(rand() * colors.length)];
        rect(c, color, x, y + 30, 34, 85);
        rect(c, color, x + 5, y + 19, 24, 18);
        rect(c, "#494958", x + 9, y + 11, 16, 9);
        rect(c, "#fff9df", x, y + 51, 34, 29);
        rect(c, color, x + 6, y + 59, 21, 13);
        rect(c, "#ffffff61", x + 4, y + 33, 6, 77);
        rect(c, "#16182c", x, y + 137, 34, 20);
        rect(c, "#70f2e2", x + 8, y + 142, 18, 10);
      }
      rect(c, "#26323a", 0, y + 115, 512, 12);
    }
  }, 2.35);
  function dispenser(x, z, yaw) {
    face({ x, z }, yaw);
    box(0, 0.96, 0.14, 1.2, 1.91, 0.29, 0xb32319);
    box(0, 1.32, 0.285, 1.14, 0.99, 0.034, 0x161923);
    panel(drinks, 0, 1.32, 0.309, 1.07, 0.94);
    box(0, 0.29, 0.277, 0.85, 0.26, 0.06, 0x282432);
    box(0, 0.36, 0.3, 0.8, 0.04, 0.026, 0x776a70);
    box(0.35, 0.63, 0.27, 0.29, 0.32, 0.07, dark);
    box(0.35, 0.7, 0.305, 0.203, 0.072, 0.01, 0x7ddca2);
    panel(plate, -0.18, 0.63, 0.3, 0.52, 0.15);
  }
  function bicycle(x, z, yaw, col) {
    face({ x, z }, yaw);
    const bar = (x, y, X, Y, w, m, d = 0.234) => {
      const a = Math.atan2(Y - y, X - x),
        r = w * Math.sin(a),
        h = w * Math.cos(a);
      quad(solid, m, [x + r, y - h, d], [X + r, Y - h, d], [X - r, Y + h, d], [x - r, y + h, d]);
    };
    for (const center of [-0.54, 0.54]) {
      for (let j = 0; j < 24; j++) {
        const a = (j * Math.PI) / 12,
          b = ((j + 1) * Math.PI) / 12;
        const x = center + 0.317 * Math.cos(a),
          y = 0.332 + 0.317 * Math.sin(a);
        bar(x, y, center + 0.317 * Math.cos(b), 0.332 + 0.317 * Math.sin(b), 0.019, dark);
        bar(center, 0.332, x, y, 0.003, iron, 0.23);
      }
      box(center, 0.332, 0.23, 0.067, 0.067, 0.1, iron);
    }
    bar(-0.54, 0.332, -0.1, 0.265, 0.027, col);
    bar(-0.54, 0.332, -0.193, 0.693, 0.018, col);
    bar(-0.24, 0.87, -0.1, 0.265, 0.024, col);
    bar(-0.1, 0.265, 0.409, 0.66, 0.024, col);
    bar(0.54, 0.332, 0.362, 1, 0.024, col);
    box(-0.24, 0.88, 0.23, 0.23, 0.08, 0.13, trim);
    box(0.35, 1.01, 0.23, 0.14, 0.04, 0.2, dark);
    for (let y = 0.75; y < 0.99; y += 0.043) box(0.59, y, 0.23, 0.267, 0.012, 0.133, iron);
    for (let i = 0; i < 7; i++) box(0.46 + i * 0.044, 0.865, 0.3, 0.009, 0.234, 0.013, iron);
  }
  if (boxes !== castle && boxes !== works) {
  blade(5, 20.3, 0, -1);
  blade(-5, 5.85, 1);
  blade(5, 5.84, 2, -1);
  blade(5, -15.17, 3, -1);
  blade(26.5, 24.83, 4, -1);
  dispenser(-5, 22, Math.PI / 2);
  dispenser(5.93, 27.5, 0);
  dispenser(26.5, 19, -Math.PI / 2);
  dispenser(-26.5, -1, Math.PI / 2);
  bicycle(-5, 33.7, Math.PI / 2, 0xcd9f51);
  bicycle(16, 32, Math.PI / 2, 0x6ebbb9);
  bicycle(-17, 22, -Math.PI / 2, 0xc77a5a);
  bicycle(-26.5, -21, Math.PI / 2, 0xe9d6af);
  bicycle(17, 1, Math.PI / 2, 0xbc766e);
  for (const [x, z] of [
    [-24, 25],
    [-24, 6],
    [3, 0],
    [-1, -18],
  ]) {
    face({ x, z }, 0);
    box(-0.38, 1.22, 0.215, 1.48, 1.035, 0.035, trim);
    box(-0.38, 1.22, 0.24, 1.39, 0.956, 0.026, 0x7b6249);
    for (let i = 0; i < 3; i++) notice(5 + i, i * 0.431 - 0.81, 1.23, 0.26, 0.38, 0.746);
    box(-0.38, 1.78, 0.242, 1.61, 0.072, 0.16, iron);
    for (let i = 0; i < 4; i++) plant(0.62 + 0.26 * i, 0.3, 0.31 + rand() * 0.35);
  }
  }
  // Beyond the playable boundary. These lower-detail blocks use the same
  // material batches and appear in the reflection as well as the main pass.
  function border(side, center = 0, length = 82) {
    const yaw = (side * Math.PI) / 2;
    face({ x: 0, z: center }, yaw);
    box(0, 0.59, -40.62, length, 1.18, 0.48, 0xacaab0, block, length * 0.38, 1);
    box(0, 1.19, -40.62, length, 0.09, 0.54, trim);
    const count = center && side !== 2 ? Math.floor(length / 19.2) : 5;
    for (let j = -count; j <= count; j++) {
      const x = j * 9.6;
      const z = -44 - rand() * 3;
      const h = 5.6 + rand() * 2.4;
      const w = 8.6 + rand() * 0.94;
      const tint = pick([0xafada4, 0xafa193, 0x949899, 0xbba797]);
      box(x, h / 2, z - 3, w, h, 6, tint, plaster);
      panel(wood, x, 1.38, z + 0.01, w, 2.76, 0xb5aa9a, 2);
      awning(x, h, z - 0.2, w + 0.6, 1, 0x555063);
      awning(x, 2.85, z, w, 0.53, 0x574f4a);
      for (const y of [1.66, h - 1.61]) {
        for (const shift of [-2.26, 0.36, 2.7]) {
          panel(solid, x + shift, y, z + 0.03, 1.97, 1.52, trim);
          panel(pick([panes[0], panes[0], panes[1], panes[2]]), x + shift, y, z + 0.04, 1.84, 1.39);
          panel(solid, x + shift, y, z + 0.05, 0.066, 1.4, trim);
        }
      }
      if (j % 2 === 0) plant(x - 3.8, z + 1, 2.25 + rand());
      const tower = 9 + rand() * 11;
      box(x, tower / 2, -60, 12, tower, 8, 0x4f5366);
      for (let k = 0; k < 6; k++)
        panel(
          panes[1],
          x + rand() * 8 - 4,
          3 + Math.floor((rand() * (tower - 4)) / 3) * 3,
          -55.97,
          1.3,
          0.81,
        );
    }
  }
  // Suspended street names mark the five neighbourhoods. The support lines
  // cross the street above the fight; all uprights are outside the play area.
  function avenues(boxes, current) {
    const districts = [
      ["#ae251d", "#ffeba3", 0xca3520],
      ["#134272", "#c0f5ff", 0x288ab5],
      ["#35513a", "#edf5b4", 0xa6ba4b],
      ["#f5d591", "#491f1c", 0xffca75],
      ["#60311b", "#ffe4a0", 0xf18d43],
    ];
    const paint = (x, z, w, d, col = 0xbfc1b2, y = 0.014) =>
      quad(solid, col, [x-w/2,y,z+d/2], [x+w/2,y,z+d/2], [x+w/2,y,z-d/2], [x-w/2,y,z-d/2]);
    const cable = (a, b, low) => {
      const point = (t) => a.map((v, i) => v + (b[i] - v) * t - (i === 1 ? low * t * (1-t) * 4 : 0));
      const edge = ([x,y,z]) => [x,y+0.038,z+0.014];
      for (let j = 0; j < 12; j++) {
        const u = point(j/12), v = point((j+1)/12);
        quad(solid, 0x151528, u, v, edge(v), edge(u));
      }
    };
    face({x:0,z:0}, 0);
    for (const side of [-1,1]) {
      const x = side * 40.65;
      for (let z = 42; z <= 222; z += 18) {
        box(x, 5.5, z, 0.26, 11, 0.26, 0x676476);
        box(x, 10.5, z, 2.3, 0.12, 0.15, dark);
        for (let j = -1; j <= 1; j++) {
          const y = 10.7 - Math.abs(j) * 0.1;
          if (z < 222) cable([x+j,y,z], [x+j,y,z+18], 1.23);
          if (side > 0 && (boxes !== stationBoxes || z !== 78)) cable([-x,y,z+j*0.7], [x,y,z+j*0.7], 2.5+j*0.39);
        }
      }
    }
    if (boxes === stationBoxes) {
      stationArt({boxes,face,box,panel,sign,paint,solid,lights,dark,iron,trim,lantern,white,cable});
      face({x:0,z:0},0);
      for (let i=-8;i<=8;i++) paint(i*0.8,115,0.46,3);
      for (const side of [-1,1]) {
        for(let z=96;z<112;z+=3.5) paint(16+side*2,z,0.13,2.1,0xffbb53);
        for(let z=44;z<71;z+=4) paint(16*side,z,0.11,2.3);
      }
      return;
    }
    for (const [i, { x, z, name }] of (current ? junctions : posts).entries()) {
      const [bg, fg, trimColor] = districts[i] ?? ["#125548", "#f3fff1", 0x34e9aa];
      const plate = sign("夕凪町　" + name, bg, fg, 1.45);
      // A light rail spans the two building fronts behind each intersection.
      face({x, z:z-3.3}, 0);
      const start = -41-x, stop = 41-x;
      if (i < 5) for (const a of [start, stop]) {
        box(a,4.1,0,0.24,8.2,0.24,iron);
        for (const q of [-1,1]) cable([a,8.1,0],[q*2.3,6,0],0.5);
      }
      if (i < 5) box(-x,5.97,0,82,0.12,0.12,trim);
      for (const q of [-1,1]) box(q*2.3,5.58,0,0.065,0.89,0.08,iron);
      box(0,5.04,0,5.9,1.36,0.22,dark);
      panel(plate,0,5.04,0.12,5.72,1.21);
      panel(plate,0,5.04,-0.12,-5.72,1.21);
      box(0,4.35,0,5.9,0.056,0.24,trimColor);
      if (current && (i === 0 || i === 2)) {
        const west = sign(i === 0 ? "↑ 薬局 ＋" : "← 診療所 ＋", "#144537", "#edffdb");
        const east = sign(i === 0 ? "車庫前 →" : "商店街 →", "#10395b", "#e8f8ff");
        for (const side of [-1,1]) {
          const offset = 4.9 * side;
          box(offset,5.04,0,3.6,0.83,0.19,dark);
          box(offset,5.72,0,0.09,0.55,0.08,iron);
          panel(side < 0 ? west : east,offset,5.04,0.105,3.49,0.74);
        }
      }
      // The market and arcade have rows of festival lamps over the road.
      if (i === 0 || i === 3) {
        for (let j=-14; j<=14; j++) {
          if (Math.abs(j) <= (current && i === 0 ? 7 : 3)) continue;
          const x = j * 0.93;
          const y = 5.4 - 0.18 * Math.cos(j);
          box(x,5.63,0,0.033,0.64,0.033,dark);
          box(x,y,0,0.43,0.54,0.43,white,i===0 && j%2 ? lights : lantern);
          for (const k of [-1,1]) box(x,y+k*0.27,0,0.34,0.067,0.34,dark);
        }
      }
      for (const s of [-1,1]) {
        paint(s*3.32,8.82,0.108,9.6);
        for (let j=0; j<5; j++) paint(s*(j+0.5)*0.61,10.12,0.35,2);
      }
    }
    // A small diversion notice on the barricade faces the spawn. It points
    // into the market alley, visible even with the objective HUD switched off.
    const barricade = boxes.find(b => b.kind === "wall" && b.z === 205 && b.x === 1);
    if (barricade) {
      face(barricade, 0);
      const z = barricade.d / 2;
      box(-0.64,1.25,z+0.036,2.78,0.76,0.055,dark);
      panel(sign("←　朝 市 入 口", "#194361", "#fff3d7", 1.1),-0.64,1.25,z+0.067,2.7,0.68);
      for (let i=0; i<3; i++) notice(5+i,0.99+i*0.39,1.25,z+0.009,0.36,0.61);
    }
    // Parking bays, deck edges and landing bars read in the peripheral view.
    face({x:0,z:0},0);
    for (let j=0; j<=4; j++) paint(24.55,149.8+3.4*j,5.3,0.087);
    for (const b of boxes) if (b.kind === "deck" && b.z > 40) {
      for (const side of [-1,1]) {
        paint(b.x+side*(b.w/2-0.14),b.z,0.092,b.d,0xffc05c,b.h+0.012);
        paint(b.x,b.z+side*(b.d/2-0.18),b.w-0.6,0.21,0xffc05c,b.h+0.012);
      }
    }
    // Vending machines sit flush on the walls. The street plates reuse the
    // backlit atlas, so these details don't allocate another material batch.
    const fronts = current ? [[-6,212,0],[5,193,1],[9,161,4],[-9.5,141,2],[8.5,90,3],[9.5,58,1]] : [[-6,212,0],[5,193,1],[9,161,4],[-5,141,2],[9,90,3],[9,58,1]];
    for (const [x,z,id] of fronts) {
      const side = -Math.sign(x);
      blade(x,z+1.5,id,side);
      dispenser(x,z,side*Math.PI/2);
      if (z !== 212) bicycle(x,z-1.83,side*Math.PI/2,pick([0x946b3e,0xa13c23,0x799499]));
    }
  }
  // Keep the existing material batches. Each run of at most 32 adjacent
  // quads belongs to a single facade or prop and has its own world bounds.
  const frustum = new T.Frustum();
  const projection = new T.Matrix4();
  function installCulling(mesh, boundaries, closed) {
    const geometry = mesh.geometry;
    const positions = geometry.attributes.position;
    const index = geometry.index;
    const source = index.array.slice();
    const chunks = [];
    const point = new T.Vector3();
    // Signed 1..3 identify axis-aligned faces of opaque, closed boxes.
    // Everything else (including foliage and railings) stays double-sided.
    const axis = new Int8Array(positions.count / 4);
    const coordinate = new Float32Array(axis.length);
    // Omit subpixel trim and other fine detail on remote facades. Preserve
    // the opaque shells and long silhouette edges in both reflection passes.
    const fine = new Uint8Array(axis.length);
    for (let q = 0; q < fine.length; q++) {
      const i = q * 12;
      let long = 0, short = 0;
      for (let n = 0; n < 3; n++) {
        const a = positions.array[i+n];
        long += (positions.array[i+n+3] - a) ** 2;
        short += (positions.array[i+n+9] - a) ** 2;
      }
      fine[q] = Math.min(long, short) < 0.009 || long * short < 0.0225;
    }
    const n = geometry.attributes.normal;
    for (const first of closed) {
      for (let q = first; q < first + 6; q++) {
        const i = q * 4;
        const a = Math.abs(n.getX(i)) > 0.9 ? 0 : Math.abs(n.getY(i)) > 0.9 ? 1 : 2;
        axis[q] = (a + 1) * Math.sign(n.array[3 * i + a]);
        coordinate[q] = positions.array[3 * i + a];
      }
    }
    boundaries.push(axis.length);
    for (let i = 1; i < boundaries.length; i++) {
      for (let from = boundaries[i - 1]; from < boundaries[i]; from += 32) {
        const end = Math.min(from + 32, boundaries[i]);
        const bounds = new T.Box3();
        for (let j = from * 4; j < end * 4; j++)
          bounds.expandByPoint(point.fromBufferAttribute(positions, j));
        chunks.push({ from, end, bounds });
      }
    }
    const eyes = new Float64Array(4);
    index.setUsage(T.DynamicDrawUsage);
    mesh.onBeforeRender = (_renderer, _scene, camera) => {
      // The wet street renders the meshes a second time through a clipped
      // mirror camera. Rebuild from immutable indices just before each draw.
      frustum.setFromProjectionMatrix(
        projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
      );
      camera.position.toArray(eyes, 1);
      const dst = index.array;
      let count = 0;
      for (const chunk of chunks) {
        // Fog has reached 90% opacity near 110 m. Cull entire runs before
        // testing individual faces, especially in the planar reflection.
        if (chunk.bounds.max.z < eyes[3] - 110 || chunk.bounds.min.z > eyes[3] + 110 ||
            !frustum.intersectsBox(chunk.bounds)) continue;
        const distant = chunk.bounds.max.z < eyes[3] - 55 || chunk.bounds.min.z > eyes[3] + 55;
        for (let q = chunk.from; q < chunk.end; q++) {
          if (distant && fine[q]) continue;
          const a = axis[q];
          if (a && (eyes[Math.abs(a)] - coordinate[q]) * Math.sign(a) < -0.05) continue;
          const j = q * 6;
          dst[count++] = source[j];
          dst[count++] = source[j + 1];
          dst[count++] = source[j + 2];
          dst[count++] = source[j + 3];
          dst[count++] = source[j + 4];
          dst[count++] = source[j + 5];
        }
      }
      geometry.setDrawRange(0, count);
      index.clearUpdateRanges();
      if (count) {
        index.addUpdateRange(0, count);
        index.needsUpdate = true;
      }
    };
  }
  // The compact board shares the original materials and geometry, including
  // the old southern horizon. Extended battles exchange only that horizon.
  function bake(output) {
    for (const group of groups) {
      const { p, c, uv, i, mat, boundaries, closed } = group;
      if (!p.length) continue;
      const geo = new T.BufferGeometry();
      geo.setAttribute("position", new T.Float32BufferAttribute(p, 3));
      geo.setAttribute("color", new T.Float32BufferAttribute(c, 3));
      geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
      geo.setIndex(i);
      geo.computeVertexNormals();
      const mesh = new T.Mesh(geo, mat);
      installCulling(mesh, boundaries, closed);
      mesh.castShadow = mesh.receiveShadow = true;
      scene.add(mesh);
      output.push(mesh);
      Object.assign(group, { p: [], c: [], uv: [], i: [], boundaries: [0], closed: [] });
    }
  }
  const original = [];
  bake(original);
  for (const side of [0,1,3]) border(side);
  bake(meshes);
  border(2);
  bake(oldBoundary);
  if (!reuse) streetMeshes.set(boxes.south ? coreBoxes : boxes, [...original, ...meshes, ...oldBoundary]);
  if (!boxes.south) return;
  const districts = new Map([[coreBoxes,original]]);
  for (const terrain of [castle, works]) {
    const batch = [];
    for (const b of terrain) model(b);
    springs(terrain);
    bake(batch);
    districts.set(terrain,batch);
    streetMeshes.set(terrain,[...batch, ...meshes, ...oldBoundary]);
  }
  border(2, boxes.south - 40);
  for (const side of [1,3]) border(side, (boxes.south + 40) / 2, boxes.south - 40);
  bake(south);
  // Share the skyline. Only rebuild an older street layout on actual resume.
  const versions = new Map();
  function buildStreets(layout) {
    const batch = [];
    for (const b of layout) if (b.z > 40) model(b);
    if (layout !== castleBoxes) avenues(layout, layout === forkBoxes);
    bake(batch);
    versions.set(layout,batch);
  }
  buildStreets(boxes);
  let open;
  function showSouth(active) {
    if (active === open) return;
    open = active;
    const base = active === castleBoxes || active === castle ? castle :
      active === industrialBoxes || active === works ? works : coreBoxes;
    for (const [terrain,batch] of districts) for (const mesh of batch) mesh.visible = terrain === base;
    active = active === industrialBoxes ? stationBoxes : active?.south ? active : null;
    for (const mesh of oldBoundary) mesh.visible = !active;
    for (const mesh of south) mesh.visible = !!active;
    if (active && !versions.has(active)) buildStreets(active);
    for (const [layout,batch] of versions) for (const mesh of batch) mesh.visible = layout === active;
  }
  showSouth(false);
  return showSouth;
}
