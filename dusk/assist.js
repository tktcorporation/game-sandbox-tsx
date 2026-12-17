import { gear, lineClear } from "./combat.js";
import { currentLink } from "./link.js";

const rad = Math.PI / 180;
const profiles = [
  null,
  { hip: 2.5, ads: 4, response: 7, speed: 35 },
  { hip: 6, ads: 9, response: 13, speed: 72 },
];

// Correct the camera before tracing, never bend a shot or award a hit.
// Keep vertical freedom inside the target so precision shots stay manual.
export function guide(g, keys, dt) {
  const p = g.p,
    profile = profiles[p.assist];
  const previous = g.guided;
  g.guided = null;
  p.manualLook = Math.max(0, (p.manualLook || 0) - dt);
  if (!profile || p.manualLook || (!keys.Aim && !keys.Fire) || p.heal || p.reload) return;
  const eye = { x: p.x, y: p.y + p.eye, z: p.z };
  // Only reserve the reticle for a gold ring when the player is looking at it.
  const node = currentLink(g);
  if (node) {
    const x = node.x - eye.x,
      y = node.y - eye.y,
      z = node.z - eye.z;
    const along = y * Math.sin(p.pitch) - (x * Math.sin(p.yaw) + z * Math.cos(p.yaw)) * Math.cos(p.pitch);
    if (along > Math.hypot(x, y, z) * Math.cos(10 * rad)) return;
  }
  const aspect = p.aspect || 1.78;
  const half = Math.tan((((p.fov || 104) - 33 * p.ads) * rad) / 2) / Math.max(1.26, aspect);
  const cone = Math.min(
    (keys.Aim ? profile.ads : profile.hip) * rad,
    Math.atan(half * Math.min(1, aspect)) * 0.9,
  );
  const range = gear[p.slot || 1].range;
  let best = Infinity,
    horizontal,
    vertical;
  for (const e of g.enemies) {
    if (!(e.hp > 0) || e.state === "disabled") continue;
    const x = e.x - eye.x,
      z = e.z - eye.z,
      d = Math.hypot(x, z);
    if (d < e.r || d > range + e.r) continue;
    const delta = Math.atan2(-x, -z) - p.yaw;
    const yaw = Math.atan2(Math.sin(delta), Math.cos(delta));
    if (Math.abs(yaw) > cone) continue;
    const y = Math.max(e.y + e.h * 0.28, Math.min(e.y + e.h * 0.86, eye.y + d * Math.tan(p.pitch)));
    const pitch = Math.atan2(y - eye.y, d) - p.pitch;
    const angle = Math.hypot(yaw, pitch);
    if (angle > cone || Math.hypot(d, y - eye.y) > range + e.r) continue;
    const score = angle * (previous === e ? 0.65 : 1);
    if (score >= best || !lineClear(eye, { x: e.x, y, z: e.z }, g.boxes)) continue;
    best = score;
    g.guided = e;
    horizontal = yaw;
    vertical = pitch;
  }
  if (!g.guided) return;
  const factor = Math.min(
    1 - Math.exp(-profile.response * dt),
    (profile.speed * rad * dt) / Math.max(0.00001, Math.hypot(horizontal, vertical)),
  );
  p.yaw += horizontal * factor;
  p.pitch += vertical * factor;
}
