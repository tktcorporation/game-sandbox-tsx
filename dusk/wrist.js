import * as T from "three";
import { glove } from "./hands.js";

// Two independent timing traces on a bench tester. Only the glove geometry
// is shared with the raid. The tester never sees a live player or a sim clock.
export function wrist(scene, cam) {
  const mount = new T.Group(),
    arm = new T.Group(),
    dial = new T.Group();
  const indicator = new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  glove(
    arm,
    [
      new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.48, metalness: 0.15 }),
      indicator,
      new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }),
    ],
    false,
  );
  arm.position.set(-8, 14, -13);
  mount.add(arm, dial);
  scene.add(mount);
  dial.position.set(0.3, 1.1, 7.9);
  dial.rotation.set(0.04, -0.3, 0.18);
  function disc(geometry, color, z) {
    const mesh = new T.Mesh(geometry, new T.MeshBasicMaterial({ color, toneMapped: false }));
    mesh.position.z = z;
    dial.add(mesh);
    return mesh;
  }
  disc(new T.CircleGeometry(5.75, 64), 0x172834, 0);
  disc(new T.CircleGeometry(5.43, 64), 0x06121b, 0.04);
  disc(new T.RingGeometry(5.54, 5.64, 64), 0x8099a9, 0.08);
  const tracks = [0xffcd7a, 0x66ebee].map((color, i) => {
    const r = 5.13 - i * 0.8;
    disc(new T.RingGeometry(r - 0.5, r, 96), 0x304251, 0.1);
    const arc = disc(new T.RingGeometry(r - 0.5, r, 96, 1, Math.PI / 2), color, 0.15);
    arc.scale.x = -1;
    arc.material.side = T.DoubleSide;
    return arc;
  });
  const sheet = document.createElement("canvas");
  sheet.width = sheet.height = 256;
  const map = new T.CanvasTexture(sheet);
  map.colorSpace = T.SRGBColorSpace;
  const face = disc(new T.PlaneGeometry(7, 7), 0xffffff, 0.25);
  face.material.map = map;
  face.material.transparent = true;
  let start, values;
  function set(course, rank, play) {
    const first = Math.min(rank, course.effects.length - 2);
    values = course.effects.slice(first, first + 2).map(parseFloat);
    start = play ? performance.now() : null;
    mount.visible = true;
    const c = sheet.getContext("2d");
    c.clearRect(0, 0, 256, 256);
    c.textAlign = "center";
    c.font = "bold 29px sans-serif";
    c.fillStyle = "#f5f2e9";
    c.fillText(course.name, 128, 68);
    values.forEach((duration, i) => {
      c.fillStyle = tracks[i].material.color.getStyle();
      c.font = "bold 49px monospace";
      c.fillText(duration.toFixed(2) + "s", 128, 128 + i * 58);
    });
    map.needsUpdate = true;
  }
  function frame(quiet) {
    if (!mount.visible) return;
    const narrow = cam.aspect < 1,
      depth = 0.78,
      span = 2 * depth * Math.tan(T.MathUtils.degToRad(cam.fov / 2));
    mount.position.set((narrow ? 0.039 : 0.24) * span * cam.aspect, (narrow ? 0.317 : -0.015) * span, -depth);
    mount.position.applyQuaternion(cam.quaternion).add(cam.position);
    mount.quaternion.copy(cam.quaternion);
    mount.scale.setScalar(span * (narrow ? 0.0125 : Math.min(0.03, cam.aspect * 0.022)));
    const seconds = quiet || start == null ? Infinity : (performance.now() - start) / 250;
    tracks.forEach((m, i) => {
      const progress = Math.min(values[i], seconds) / values[0];
      m.geometry.setDrawRange(0, 6 * Math.round(progress * 96));
      m.material.opacity = seconds >= values[i] ? 1 : 0.54;
      m.material.transparent = true;
    });
    indicator.color.setScalar(seconds >= values[1] ? 1 : 0.08);
  }
  return {
    set,
    frame,
    get visible() { return mount.visible; },
    hide() {
      mount.visible = false;
    },
  };
}
