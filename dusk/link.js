import { lineClear } from "./combat.js";

export const linkRules = {
  radius: 0.29,
  distance: 4.2,
  angle: 0.34,
  window: 1.65,
  beat: 0.32,
  seconds: [0.5, 0.85],
};
export const linkEvents = ["リンク点火", "連続リンク"];
const eye = (p) => ({ x: p.x, y: p.y + p.eye, z: p.z });
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

// Fix both positions on first uncontested entry. The second cannot be
// farmed by backing out, or by holding the trigger on the first position.
export function openLink(g, site) {
  if (g.link) return;
  const a = eye(g.p);
  const points = [1, -1].map((side, i) => {
    const yaw = g.p.yaw + side * linkRules.angle;
    for (const d of [linkRules.distance, 3, 2]) {
      const node = { x: a.x - Math.sin(yaw) * d, y: 2.06 + i * 0.44, z: a.z - Math.cos(yaw) * d };
      if (lineClear(a, node, g.boxes)) return node;
    }
  });
  g.link = { site, points, index: 0, ready: g.t + linkRules.beat, expires: Infinity };
}
export function currentLink(g) {
  const l = g.link;
  if (!l || g.zone < 2 || g.blockers.length || g.t < l.ready || g.t > l.expires) return null;
  if (g.p.y >= 2 || Math.hypot(g.p.x - l.site.x, g.p.z - l.site.z) >= 4) return null;
  const node = l.points[l.index];
  if (!node) return null;
  const a = eye(g.p);
  return distance(a, node) > 0.65 && lineClear(a, node, g.boxes) ? node : null;
}

// Use the already clipped shot segment. Defenders take priority even when
// the decorative ring lies closer to the player.
export function traceLink(g, data) {
  const target = currentLink(g);
  if (!target || data.enemy) return;
  const a = data.origin,
    len = distance(data, a);
  if (len <= 0) return;
  const u =
    ((target.x - a.x) * (data.x - a.x) +
      (target.y - a.y) * (data.y - a.y) +
      (target.z - a.z) * (data.z - a.z)) /
    (len * len);
  if (u <= 0 || u > 1) return;
  const point = { x: a.x + u * (data.x - a.x), y: a.y + u * (data.y - a.y), z: a.z + u * (data.z - a.z) };
  if (distance(point, target) > linkRules.radius) return;
  g.pendingLink = point;
  Object.assign(data, point, { linkHit: true });
}
export function commitLink(g, point, emit) {
  const l = g.link;
  const index = l.index++;
  l.ready = g.t + linkRules.beat;
  l.expires = g.t + linkRules.window;
  g.events.push([Math.floor(g.t), linkEvents[index]]);
  const seconds = linkSeconds(g, index);
  emit("link", { ...point, index, seconds });
  return seconds;
}

export function linkSeconds(g, index) {
  return g.zone >= 3 ? (index ? 3 : 2) : linkRules.seconds[index];
}
