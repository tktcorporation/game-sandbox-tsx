import * as T from "three";
import { lot, lots } from "./layout";

const V = T.Vector3;
type Vec = T.Vector3;
const tau = Math.PI * 2;
type Species = "pine" | "maple" | "shrub";

// A spray has a woody centre and forks all the way out to the fine tips.
// Both diffuse colour and cutout coverage come from the same drawing.
function spray(kind: Species, random: () => number) {
  const c = document.createElement("canvas");
  c.width = c.height = 384;
  const ctx = c.getContext("2d")!;
  const pine = kind === "pine";
  function twig(x: number, y: number, angle: number, length: number, order: number) {
    const a = angle + (random() - 0.5) * 0.3;
    const dx = Math.cos(a) * length,
      dy = Math.sin(a) * length;
    ctx.lineWidth = order * 0.88 + 0.8;
    ctx.strokeStyle = order ? "#453825" : "#4e5628";
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + dx, y + dy);
    ctx.stroke();
    if (order) {
      twig(x + dx * 0.72, y + dy * 0.72, a + 0.22 * (random() - 0.5), length * 0.6, order - 1);
      for (const s of [-1, 1])
        twig(x + dx * 0.57, y + dy * 0.57, a + s * (0.51 + random() * 0.61), length * 0.59, order - 1);
    } else if (pine) {
      for (let n = 0; n < 38; n++) {
        const p = random(),
          l = 20 + random() * 21,
          dir = a + 2.7 * (random() - 0.5);
        ctx.beginPath();
        ctx.moveTo(x + p * dx, y + p * dy);
        ctx.lineTo(x + p * dx + l * Math.cos(dir), y + p * dy + l * Math.sin(dir));
        ctx.strokeStyle = "hsl(" + (107 + random() * 34) + " 26% " + (14 + random() * 23) + "%)";
        ctx.lineWidth = 1.3 + random() * 1.7;
        ctx.stroke();
      }
    } else {
      for (let n = 0; n < 6; n++) {
        const p = (n + 0.25) / 6,
          l = (kind === "maple" ? 17 : 26) * (random() * 0.55 + 0.77),
          w = l * (0.27 + 0.23 * random());
        ctx.save();
        ctx.translate(x + dx * p, y + dy * p);
        ctx.rotate(a + (n % 2 === 0 ? -1 : 1) * (random() + 0.28));
        const hue = (kind === "maple" ? 76 : 93) + random() * 38,
          light = 17 + random() * 25;
        ctx.fillStyle = "hsl(" + hue + " 39% " + light + "%)";
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(0.48 * l, -w, l, 0);
        ctx.quadraticCurveTo(0.48 * l, w, 0, 0);
        ctx.fill();
        ctx.fillStyle = "rgba(228,244,184,.17)";
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(0.48 * l, -w, l, 0);
        ctx.fill();
        ctx.restore();
      }
    }
  }
  for (let i = 0; i < 8; i++) twig(192, 192, (i * tau) / 8 + random() * 0.46, 78 + random() * 23, 2);
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 2;
  return tex;
}

function barkMap(random: () => number) {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#49372e";
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 3800; i++) {
    const x = random() * 256,
      y = random() * 256,
      w = random() * 5,
      l = 3 + random() * 31;
    ctx.fillStyle = i % 2 ? "#221d1c72" : "#99806b65";
    for (const off of [0, -256]) {
      ctx.beginPath();
      ctx.ellipse(x, y + off, w * 0.5, l, random() * 0.17 - 0.085, 0, tau);
      ctx.fill();
    }
  }
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  return tex;
}

class Parts {
  position: number[] = [];
  uv: number[] = [];
  normal: number[] = [];
  color: number[] = [];
  indices: number[] = [];
  vertex(p: Vec, n: Vec, u: number, v: number, intensity: number) {
    this.position.push(p.x, p.y, p.z);
    this.normal.push(n.x, n.y, n.z);
    this.uv.push(u, v);
    this.color.push(intensity, intensity, intensity);
  }
  quad(i: number, width = 2) {
    this.indices.push(i, i + 1, i + width, i + width, i + 1, i + width + 1);
  }
  attach(parent: T.Group, material: T.Material) {
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(this.position, 3));
    geo.setAttribute("normal", new T.Float32BufferAttribute(this.normal, 3));
    geo.setAttribute("color", new T.Float32BufferAttribute(this.color, 3));
    geo.setAttribute("uv", new T.Float32BufferAttribute(this.uv, 2));
    geo.setIndex(this.indices);
    const m = new T.Mesh(geo, material);
    m.receiveShadow = true;
    m.castShadow = true;
    parent.add(m);
  }
}

export function trees(parent: T.Group, parcels = lots, placeLot = lot) {
  let seed = 4181;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const jitter = () => random() - 0.5;
  const canopy = { maple: new Parts(), pine: new Parts(), shrub: new Parts() };
  const bark = new Parts();
  const up = new V(0, 1, 0);
  const along = (a: number, len: number, h: number) => new V(Math.cos(a) * len, h, Math.sin(a) * len);
  // A tapered fork is drawn in a continuous local frame through the bends.
  function branch(start: Vec, end: Vec, r: number, tip: number, bow: number, steps: number) {
    const sides = r > 0.115 ? 9 : r > 0.047 ? 6 : 4;
    const axis = end.clone().sub(start).normalize();
    const tang = new V().crossVectors(axis, Math.abs(axis.z) > 0.93 ? up : new V(0, 0, 1)).normalize();
    const bitang = new V().crossVectors(axis, tang);
    const length = end.distanceTo(start);
    const phase = random() * tau;
    const joints: Vec[] = [];
    for (let j = 0; j <= steps; j++) {
      const t = j / steps;
      const p = start.clone().lerp(end, t);
      if (j !== 0 && j !== steps) {
        p.y -= bow * Math.sin(t * Math.PI);
        p.addScaledVector(tang, jitter() * r * 0.6).addScaledVector(bitang, jitter() * r * 0.5);
      }
      joints.push(p);
      for (let k = 0; k <= sides; k++) {
        const angle = (k * tau) / sides + phase;
        const n = tang.clone().multiplyScalar(Math.cos(angle)).addScaledVector(bitang, Math.sin(angle));
        const radius = T.MathUtils.lerp(r, tip, t) * (1 + 0.086 * Math.sin(5 * angle + phase));
        if (j < steps && k < sides) bark.quad(bark.position.length / 3, sides + 1);
        bark.vertex(p.clone().addScaledVector(n, radius), n, k / sides, t * length * 1.3, 0.55 + random() * 0.72);
      }
    }
    return joints;
  }
  // Cards intersect at a twig end. Bias the normals out of the crown to give
  // each bough volume rather than lighting all of its leaves like a flat plane.
  function tuft(p: Vec, width: number, kind: Species, count: number, shade: number) {
    const dst = canopy[kind];
    const pine = kind === "pine";
    const a = random() * tau;
    for (let j = 0; j < count; j++) {
      const phi = a + j * 2.39996;
      const pitch = j === 0 ? 1.15 : (pine ? 0.12 : 0.32) + jitter() * 0.8;
      const right = along(phi, 1, 0);
      const vertical = along(phi + Math.PI / 2, Math.sin(pitch), Math.cos(pitch));
      const normal = new V().crossVectors(right, vertical);
      const size = width * (0.42 + random() * 0.22);
      const colour = shade * (0.61 + random() * 0.65);
      const at = p.clone().addScaledVector(right, jitter() * width * 0.3);
      at.y += jitter() * width * 0.18;
      dst.quad(dst.position.length / 3);
      for (const y of [-1, 1])
        for (const x of [-1, 1]) {
          const dv = right
            .clone()
            .multiplyScalar(x)
            .addScaledVector(vertical, y * (pine ? 0.51 : 1));
          const n = normal.clone().addScaledVector(dv, 0.82).normalize();
          dst.vertex(at.clone().addScaledVector(dv, size), n, (x + 1) / 2, (y + 1) / 2, colour * (y > 0 ? 1.26 : 0.68));
        }
    }
  }
  function tree(base: Vec, height: number, kind: Species, lush: boolean) {
    const pine = kind === "pine";
    const count = lush ? 12 : 8;
    let stem = base;
    const lean = height * (0.057 + 0.075 * random());
    for (let i = 0; i <= count; i++) {
      const t = i / count,
        h = height * (0.36 + 0.64 * t);
      const joint = base.clone().add(new V(-lean * (0.4 + t * 0.6) + Math.sin(i * 1.3) * 0.082, h, 0.34 * Math.sin(t * 5)));
      const radius = 0.018 + 0.127 * (1 - t);
      branch(stem, joint, i === 0 ? 0.216 : radius + 0.018, radius, 0.016, i === 0 ? 5 : 2);
      stem = joint;
      const angle = 1.14 + ((i * 2.39996) % 4.12);
      const len = (0.7 + random() * 0.47) * (pine ? 1.55 : 1.32) * (1 - 0.6 * t ** 3);
      const arm = joint.clone().add(along(angle, len, pine ? 0.3 + jitter() * 0.38 : 0.44 + random() * 0.73));
      arm.x = Math.min(arm.x, base.x + 0.16);
      const bough = branch(joint, arm, radius * 0.63, 0.034, pine ? 0.27 : 0.08, 4);
      const fingers = lush ? 4 : 3;
      for (let f = 0; f < fingers; f++) {
        const anchor = 4 - random() * 1.76;
        const segment = Math.min(3, Math.floor(anchor));
        const stem = bough[segment].clone().lerp(bough[segment + 1], anchor - segment);
        const bearing = angle + (f - fingers * 0.5) * 0.77 + jitter() * 0.54;
        const tip = stem
          .clone()
          .add(along(bearing, 0.54 + 0.39 * random(), pine ? 0.15 + random() * 0.18 : 0.24 + random() * 0.5));
        tip.x = Math.min(tip.x, base.x + 0.27);
        branch(stem, tip, 0.034, 0.012, 0.14, 2);
        for (let k = -1; k < 2; k++) {
          const end = tip
            .clone()
            .add(along(bearing + k * 1.4, 0.37 + random() * 0.2, 0.04 + random() * (pine ? 0.21 : 0.43)));
          branch(tip, end, 0.012, 0.004, 0, 1);
          tuft(end, (pine ? 1.52 : 1.25) * (1 + jitter() * 0.43), kind, lush ? 4 : 3, 0.71 + 0.45 * t);
        }
        if (!pine) tuft(tip, 1.35, kind, 3, 0.69);
      }
    }
  }
  for (const s of parcels) {
    for (const side of [-1, 1]) {
      const frame = placeLot(parent, s, side);
      frame.updateMatrix();
      const place = (x: number, y: number, z: number) => new V(x, y, z).applyMatrix4(frame.matrix);
      const hero = (s === 3 && side === 1) || (s === 12 && side === -1);
      const big =
        hero ||
        (s === -6 && side === -1) ||
        (s === 21 && side === 1) ||
        (s === 39 && side === -1) ||
        (s === 48 && side === 1);
      if (big) {
        // Work in lot coordinates for branching, then mirror/rotate once as needed.
        const start = [bark, canopy.pine, canopy.maple].map((b) => [b.position.length, b.indices.length]);
        tree(new V(3.65, 0, -2.5), hero ? 7.92 : 5.9 + random() * 1.85, side === 1 ? "pine" : "maple", hero);
        const m = frame.matrix;
        [bark, canopy.pine, canopy.maple].forEach((b, i) => {
          for (let j = start[i][0]; j < b.position.length; j += 3) {
            new V().fromArray(b.position, j).applyMatrix4(m).toArray(b.position, j);
            new V().fromArray(b.normal, j).transformDirection(m).toArray(b.normal, j);
          }
          if (side < 0)
            for (let j = start[i][1]; j < b.indices.length; j += 3) {
              const a = b.indices[j];
              b.indices[j] = b.indices[j + 1];
              b.indices[j + 1] = a;
            }
        });
      }
      // Offset hedging above each garden wall with taller individual shrubs.
      const height = 1.22 + random() * 0.88;
      const from = big ? -1.5 : -3.1;
      for (let z = from; z < 0.9; z += 0.51) {
        const h = height + jitter() * 0.34;
        const root = place(3.45, 0, z);
        const top = place(3.42 + jitter() * 0.25, h, z);
        branch(root, top, 0.036, 0.014, 0, 1);
        for (let n = 0; n < 11; n++) {
          const p = top.clone().add(along(n * 2.4, 0.35 * random(), jitter() * 0.69));
          tuft(p, 0.68 + random() * 0.33, "shrub", 3, 0.61 + 0.34 * random());
        }
      }
      // Distant crowns sit beyond the roof line.
      if (random() < 0.76) {
        const p = place(13 + random() * 4, 7 + random() * 2.8, -1);
        branch(place(14, 0, 0), p, 0.31, 0.16, 0, 3);
        for (let j = 0; j < 29; j++) {
          const b = p.clone().add(along(j * 2.4, random() * 2.7, jitter() * 2.8));
          tuft(b, 3.2, "maple", 3, 0.75);
        }
      }
      parent.remove(frame);
    }
  }
  bark.attach(parent, new T.MeshStandardMaterial({ map: barkMap(random), roughness: 0.92, vertexColors: true }));
  for (const kind of ["pine", "maple", "shrub"] as const) {
    canopy[kind].attach(
      parent,
      new T.MeshStandardMaterial({
        map: spray(kind, random),
        alphaTest: 0.42,
        side: T.DoubleSide,
        roughness: 0.68,
        vertexColors: true,
      }),
    );
  }
}
