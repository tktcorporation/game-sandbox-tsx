import * as T from "three";

// One draw per pass. A full burst overwrites the oldest flying fragments.
export function sparks(scene) {
  const capacity = 160;
  const mesh = new T.InstancedMesh(
    new T.OctahedronGeometry(1),
    new T.MeshBasicMaterial({ toneMapped: false }),
    capacity,
  );
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.visible = false;
  scene.add(mesh);
  const particles = Array.from({ length: capacity }, () => ({
    position: new T.Vector3(),
    velocity: new T.Vector3(),
    life: 0,
  }));
  let cursor = 0;
  const axis = new T.Vector3(0, 1, 0),
    normal = new T.Vector3(),
    m = new T.Object3D();
  const colors = [0xff8539, 0xffe0a3, 0x4befff, 0xcaffff].map((c) => new T.Color(c));
  function burst(hit, kind, heavy) {
    const kill = kind === "kill",
      shield = kind === "break",
      count = kill ? 34 : shield ? 20 : heavy ? 12 : 5;
    for (let i = 0; i < count; i++) {
      const s = particles[cursor++ % capacity];
      s.velocity.randomDirection();
      s.velocity.y += kill ? 0.57 : 0.24;
      if (hit.y < 0.1) s.velocity.y = Math.abs(s.velocity.y);
      s.velocity.multiplyScalar((kill ? 6 : 4) * (0.4 + Math.random() * 0.6));
      s.position.copy(hit).addScaledVector(s.velocity, 0.018);
      s.life = s.duration = (kill ? 0.52 : shield ? 0.31 : 0.17) * (0.6 + Math.random() * 0.4);
      s.color = colors[(shield ? 2 : 0) + (i % 2)];
      s.fresh = true;
    }
  }
  function update(dt) {
    let n = 0;
    for (const s of particles) {
      if (s.life <= 0) continue;
      if (!s.fresh) {
        s.life -= dt;
        if (s.life <= 0) continue;
        s.position.addScaledVector(s.velocity, dt);
        s.velocity.y -= 13 * dt;
        if (s.position.y < 0) {
          s.position.y = 0.01;
          s.velocity.y *= -0.36;
        }
      }
      s.fresh = false;
      const width = 0.021 * Math.sqrt(s.life / s.duration);
      m.position.copy(s.position);
      m.quaternion.setFromUnitVectors(axis, normal.copy(s.velocity).normalize());
      m.scale.set(width, width * (1 + s.velocity.length()), width);
      m.updateMatrix();
      mesh.setMatrixAt(n, m.matrix);
      mesh.setColorAt(n++, s.color);
    }
    mesh.count = n;
    mesh.visible = n > 0;
    if (n) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
    }
  }
  return {
    burst,
    update,
    clear() {
      for (const s of particles) s.life = 0;
      mesh.visible = false;
    },
  };
}
