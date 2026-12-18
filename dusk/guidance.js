import * as T from "three";
import { locations, nearestPost } from "./junctions.js";
import { advancing, battleBoxes } from "./front.js";
import { sites, locked, hunt } from "./raid.js";
import { motion } from "./move.js";

// Half-metre cells align with each stair tread. A blocked outer ring lets
// the reverse flood walk neighbours without crossing rows at the boundary.
const width = 160;
const size = width * (battleBoxes.south + 40) * 2;
const cell = (x, z) => Math.floor((x + 40) * 2) + Math.floor((z + 40) * 2) * width;
const east = i => (i % width) * 0.5 - 39.75;
const south = i => Math.floor(i / width) * 0.5 - 39.75;
const steps = [1, -1, width, -width];
const blocked = -10;
function pavement(boxes) {
  const y = new Float32Array(size);
  y.fill(blocked, 0, width);
  y.fill(blocked, size - width);
  for (let i = 0; i < size; i += width) y[i] = y[i + width - 1] = blocked;
  for (const b of boxes) {
    if (b.b >= motion.height) continue;
    const floor = b.kind === "step" || b.kind === "deck";
    const w = b.w / 2 + (floor ? 0 : motion.radius + 0.18);
    const d = b.d / 2 + (floor ? 0 : motion.radius + 0.18);
    const left = Math.max(1, Math.ceil((b.x - w + 39.75) * 2));
    const right = Math.min(width - 2, Math.floor((b.x + w + 39.75) * 2));
    const north = Math.max(1, Math.ceil((b.z - d + 39.75) * 2));
    const end = Math.min(size / width - 2, Math.floor((b.z + d + 39.75) * 2));
    for (let row = north; row <= end; row++) {
      const start = row * width + left;
      const stop = row * width + right;
      if (!floor) y.fill(blocked, start, stop+1);
      else for (let i = start; i <= stop; i++) if (!y[i]) y[i] = b.h;
    }
  }
  return y;
}

function flood(y, site) {
  const queue = new Int32Array(size);
  const distance = new Uint16Array(size);
  queue[0] = cell(site.x, site.z);
  distance[queue[0]] = 1;
  let end = 1;
  for (let k = 0; k < end; k++) {
    const i = queue[k];
    for (let j = 0; j < 4; j++) {
      const n = i + steps[j];
      if (distance[n] || Math.abs(y[n] - y[i]) > motion.step) continue;
      queue[end++] = n;
      distance[n] = distance[i] + 1;
    }
  }
  return distance;
}

// Equal-length routes can branch. Follow the local gradient toward the
// objective; do not pin a path or route players through a diagonal gap.
function closer(i, distance, site, y) {
  let next = i, best = Infinity;
  for (const step of steps) {
    const n = i + step;
    if (distance[n] !== distance[i] - 1 || Math.abs(y[n] - y[i]) > motion.step) continue;
    const score = (east(n) - site.x) ** 2 + (south(n) - site.z) ** 2;
    if (score < best) {
      best = score;
      next = n;
    }
  }
  return next;
}

function clear(i, x, z, y) {
  const dx = x - east(i), dz = z - south(i);
  const count = Math.ceil(Math.hypot(dx, dz) * 4);
  let last = i;
  for (let j = 1; j <= count; j++) {
    const n = cell(east(i) + dx * j / count, south(i) + dz * j / count);
    if (Math.abs(y[n] - y[last]) > motion.step) return false;
    last = n;
  }
  return true;
}

export function guidance(scene) {
  const shape = new T.BufferGeometry();
  shape.setAttribute("position", new T.Float32BufferAttribute([
    -0.41,0,0.19, 0,0,-0.065, 0.41,0,0.19,
    -0.41,0,0.04, 0,0,-0.215, 0.41,0,0.04,
  ], 3));
  shape.setIndex([0,1,4, 4,3,0, 1,2,5, 5,4,1]);
  const material = new T.MeshBasicMaterial({
    color: 0x95f6ff, transparent: true, opacity: 0.76,
    depthWrite: false,
  });
  const marks = [new T.Mesh(shape, material), new T.Mesh(shape, material)];
  scene.add(...marks);
  let fields, source, y;
  return (g) => {
    for (const mark of marks) mark.visible = false;
    if (!g || (!advancing(g) && !(g.rules >= 7))) return;
    const p = g.p;
    if (g.rules >= 8 && p.y > 0.35) return;
    const site = g.rules >= 7
      ? hunt(g) ? g.enemies.find(e => e.carrier).home : sites[locked(g) ? +(p.x >= 0) : 2]
      : locations(g)[nearestPost(g)];
    const id = site.x + "," + site.z;
    // Do not suggest either branch until the player has moved into its lane.
    if (g.rules===6 && g.front%2 && Math.abs(p.x)<8) return;
    if (Math.hypot(p.x-site.x, p.z-site.z) <= 4) return;
    if (source !== g.boxes) {
      source = g.boxes;
      fields = [];
      y = pavement(source);
    }
    let i = cell(p.x,p.z);
    if (y[i] < 0 || clear(i,site.x,site.z,y)) return;
    const distance = fields[id] ??= flood(y,site);
    // Sample at fixed distances from the objective so the paint stays on
    // the street as the camera moves. Never project onto a riser or over a lip.
    let used = 0;
    for (let j = 0; j < 25 && used < marks.length && distance[i] > 10; j++) {
      if (j >= 5 && distance[i] % 8 === 0 &&
          Math.hypot(east(i)-site.x, south(i)-site.z) > 4.6 &&
          steps.every(step => y[i+step] === y[i])) {
        let ahead = i;
        for (let k = 0; k < 4; k++) {
          const next = closer(ahead,distance,site,y);
          if (!clear(i, east(next), south(next), y)) break;
          ahead = next;
        }
        const mark = marks[used++];
        mark.visible = true;
        mark.position.set(east(i),y[i]+0.026,south(i));
        mark.rotation.y = Math.atan2(east(i)-east(ahead),south(i)-south(ahead));
      }
      i = closer(i,distance,site,y);
    }
  };
}
