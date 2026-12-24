import { gear, lineClear } from "./combat.js";
import { currentLink } from "./link.js";
import { shapes } from "./parts.js";

const rad = Math.PI / 180;
const profiles = [
  null,
  { hip: 2.5, ads: 4, response: 7, speed: 35 },
  { hip: 6, ads: 9, response: 13, speed: 72 },
];
// The pull lets go once the player's own look has carried the reticle this far
// off the target, however slowly. Look older than the memory no longer counts,
// so a resting hand's creep never adds up to a release. A target that moves
// asks for more: a hand following it runs late by its reaction time, most of
// all for a moment after the target turns, and that is no wish to leave.
const slip = 1.5 * rad,
  memory = 1.5,
  reaction = 0.75,
  hold = 0.8,
  forget = 0.5;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
// Offset from a view to the nearest point of the target's body band.
function miss(e, eye, yaw, pitch) {
  const x = e.x - eye.x,
    z = e.z - eye.z,
    d = Math.hypot(x, z);
  const y = Math.max(e.y + e.h * 0.28, Math.min(e.y + e.h * 0.86, eye.y + d * Math.tan(pitch)));
  return [wrap(Math.atan2(-x, -z) - yaw), Math.atan2(y - eye.y, d) - pitch];
}

// Correct the camera before tracing, never bend a shot or award a hit.
// Keep vertical freedom inside the target so precision shots stay manual.
export function guide(g, keys, dt) {
  const p = g.p,
    profile = profiles[p.assist];
  const previous = g.guided;
  g.guided = null;
  p.manualLook = Math.max(0, (p.manualLook || 0) - dt);
  // The last target's pace fades whether or not anything is aimed at, so it
  // never asks more of a look away from the next one.
  g.pace = (g.pace || 0) * Math.exp(-dt / hold);
  // tick() records the view it settled on, so anything since is the player's
  // own look: recoil and the pull are left out, and a replay derives the same.
  const ownYaw = p.yaw - (p.viewYaw ?? p.yaw),
    ownPitch = p.pitch - (p.viewPitch ?? p.pitch);
  const rearm = () => {
    p.slipYaw = p.slipPitch = p.loose = 0;
  };
  if (!profile || (!keys.Aim && !keys.Fire)) return rearm();
  if (p.manualLook || p.heal || p.reload) return;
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
  // A robot with parts offers each of them, so the pull holds the one pointed at.
  const targets = g.enemies.flatMap((e) =>
    !(e.hp > 0) || e.state === "disabled" ? [] : e.parts ? shapes(e) : [e],
  );
  for (const e of targets) {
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
    const score = angle * (previous === e && !p.loose ? 0.65 : 1);
    if (score >= best || !lineClear(eye, { x: e.x, y, z: e.z }, g.boxes)) continue;
    best = score;
    g.guided = e;
    horizontal = yaw;
    vertical = pitch;
  }
  if (!g.guided) {
    // An empty cone forgets a release over a moment, not at once: recoil and a
    // target's own step carry the cone's edge back and forth over a slow look.
    p.slipYaw = p.slipPitch = 0;
    p.loose = Math.max(0, (p.loose || 0) - (slip * dt) / forget);
    return;
  }
  // Measure the player's look against the target: turning with it, or against
  // the player's own strafe, is tracking, so only the difference moves the
  // reticle off it. With no input nothing counts, whatever the target does.
  const bearing = p.yaw + horizontal,
    drift = previous === g.guided ? wrap(bearing - g.bearing) : 0;
  g.bearing = bearing;
  g.pace = Math.max(Math.abs(drift) / dt, g.pace);
  const tracking = ownYaw * drift > 0,
    turn = tracking ? ownYaw - drift : ownYaw;
  const [h, v] = miss(g.guided, eye, p.yaw - turn, p.pitch - ownPitch);
  const away = Math.hypot(horizontal, vertical) - Math.hypot(h, v);
  if (p.loose) {
    // Stay off until the player's own look comes back toward a target.
    p.loose = Math.min(slip, p.loose + away);
    if (p.loose > 0) return;
    rearm();
  } else {
    // Add up the look as a direction, so a tremor cancels itself. Look toward
    // the target, or falling behind it, may only take back what was added.
    const fade = Math.exp(-dt / memory),
      yaw = (p.slipYaw || 0) * fade,
      pitch = (p.slipPitch || 0) * fade;
    const leaving = away > 0 && turn * ownYaw >= 0,
      nextYaw = yaw + h - horizontal,
      nextPitch = pitch + v - vertical;
    const keep = leaving || Math.hypot(nextYaw, nextPitch) < Math.hypot(yaw, pitch);
    p.slipYaw = keep ? nextYaw : yaw;
    p.slipPitch = keep ? nextPitch : pitch;
    if (Math.hypot(p.slipYaw, p.slipPitch) >= slip + reaction * g.pace) {
      rearm();
      p.loose = slip;
      return;
    }
  }
  const factor = Math.min(
    1 - Math.exp(-profile.response * dt),
    (profile.speed * rad * dt) / Math.max(0.00001, Math.hypot(horizontal, vertical)),
  );
  p.yaw += horizontal * factor;
  p.pitch += vertical * factor;
}
