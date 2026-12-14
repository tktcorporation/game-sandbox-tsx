import * as T from "three";
// Metres. s is distance down street. Starting camera (0,1.54,0), looking toward -Z.
export function center(s: number) {
  return s < 8 ? 0 : Math.min(14, (s - 8) ** 2 * 0.006);
}
export function yaw(s: number) {
  return s < 8 || s > 56 ? 0 : -Math.atan((s - 8) * 0.012);
}
export const lots = [-15, -6, 3, 12, 21, 30, 39, 48, 57];
export function lot(parent: T.Object3D, s: number, side: number) {
  const g = new T.Group();
  g.position.set(center(s), 0, -s);
  g.rotation.y = yaw(s);
  g.scale.x = side;
  parent.add(g);
  return g;
}
// Each lot spans local Z -4.5..4.5, positive Z toward starting camera, X positive AWAY from road on either side.
// asphalt x=0..2.08, 0.34m gutters to 2.42, concrete apron to 2.85. fence x=2.85, house facade x=4.7
// gateway z=+1.65..+3.55; front door centered z=+2.6. gardens z=-3.5..+1
