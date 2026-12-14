import * as T from "three";
import { center } from "./layout";
// Finish the gaps between parcels with a second row of homes. The distant
// ridgeline is closed below the horizon so neither end opens onto empty sky.
export function surrounds(g: T.Group) {
  const stucco = new T.MeshStandardMaterial({ color: 0x676477 });
  const dark = new T.MeshStandardMaterial({ color: 0x27293b });
  const slab = new T.BoxGeometry();
  for (let i = -4; i < 10; i++)
    for (const side of [-1, 1]) {
      const block = new T.Mesh(slab, stucco);
      block.scale.set(8, 5 + Math.sin(i) * 1.6, 9.4);
      block.position.set(center(i * 9) + side * 16, block.scale.y / 2 - 1, -9 * i);
      g.add(block);
      const cap = new T.Mesh(slab, dark);
      cap.scale.set(8.6, 0.42, 9.5);
      cap.position.copy(block.position);
      cap.position.y = block.scale.y - 1;
      g.add(cap);
    }
  for (const [x, z, w, h] of [
    [0, 25, 40, 5],
    [12, -68, 40, 5],
    [12, -61, 8, 3],
  ]) {
    const block = new T.Mesh(slab, dark);
    block.scale.set(w, h + 2, 3);
    block.position.set(x, h / 2 - 1, z);
    g.add(block);
  }
  for (const side of [-1, 1]) {
    const vertices: number[] = [];
    for (let i = -80; i < 80; i++) {
      const height = (x: number) => 9 + Math.sin(x * 0.17) * 1.2 + Math.cos(x * 0.46) * 0.41 + Math.cos(1.19 * x) * 0.26;
      const z = side > 0 ? 48 : -74;
      vertices.push(i, -6, z, i, height(i), z, i + 1, height(i + 1), z, i + 1, height(i + 1), z, i + 1, -6, z, i, -6, z);
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
    const ridge = new T.Mesh(geo, new T.MeshBasicMaterial({ color: 0x343146, side: T.DoubleSide }));
    ridge.frustumCulled = false;
    g.add(ridge);
  }
}
export function halos(scene: T.Scene, lamps: T.Vector3[], headlights: T.Vector3[]) {
  const img = document.createElement("canvas");
  img.width = img.height = 128;
  const ctx = img.getContext("2d")!;
  const ramp = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [offset, a] of [
    [0, 1],
    [0.07, 0.76],
    [0.17, 0.3],
    [0.34, 0.1],
    [0.62, 0.027],
    [1, 0],
  ])
    ramp.addColorStop(offset, "rgba(255,255,255," + a + ")");
  ctx.fillStyle = ramp;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new T.CanvasTexture(img);
  const glow = (p: T.Vector3, head: boolean) => {
    const sprite = new T.Sprite(
      new T.SpriteMaterial({
        map: tex,
        color: new T.Color(head ? 0xffc578 : 0xffa33a).multiplyScalar(head ? 4.9 : 1.45),
        transparent: true,
        blending: T.AdditiveBlending,
        depthWrite: false,
      }),
    );
    sprite.scale.setScalar(head ? 1.21 : 1.35);
    sprite.position.copy(p);
    if (head) sprite.position.z += 0.075;
    scene.add(sprite);
    return sprite;
  };
  lamps.forEach((p) => glow(p, false));
  const beams = headlights.map((p) => glow(p, true));
  return (eye: T.Vector3) =>
    beams.forEach((obj) => {
      const dz = eye.z - obj.position.z;
      obj.material.opacity = T.MathUtils.smoothstep(dz, 1, 12);
    });
}
