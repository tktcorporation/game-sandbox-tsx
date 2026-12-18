import { unit, fieldUnit } from "./ai.js";
import { lineClear } from "./combat.js";
import { districtOf } from "./districts-geometry.js";
import { boxes } from "./map.js";

// The archive only knows XZ samples. Hold pose, elevation and heading fixed
// to make placement edits comparable without claiming to predict the fight.
export function coverage(specs, path, visible, rules = 2) {
  const terrain = rules >= 9 ? districtOf(specs) : boxes;
  const machines = specs.map(rules >= 5 ? fieldUnit : unit);
  let first = null,
    covered = 0, local = 0;
  for (const [i, [x, z]] of path.entries()) {
    // Do not count the southern approach as a blind spot on every layout.
    // Keep the original sample index for both time and the dashed overlay.
    if (z > 40) {
      if (visible) visible[i] = false;
      continue;
    }
    local++;
    const seen = machines.some((e) => {
      const dx = e.x - x,
        dz = e.z - z,
        d = Math.hypot(dx, dz);
      if (d >= e.sight) return false;
      if (
        (d >= 3 || e.type === "Anchor") &&
        dx * Math.sin(e.yaw) + dz * Math.cos(e.yaw) <= d * Math.cos(e.cone)
      )
        return false;
      return lineClear({ x: e.x, y: e.y + e.h * 0.78, z: e.z }, { x, y: 1.62, z }, terrain);
    });
    if (visible) visible[i] = seen;
    if (seen) {
      first ??= i / 2;
      covered++;
    }
  }
  return { first, share: local ? Math.round((100 * covered) / local) : 0 };
}
