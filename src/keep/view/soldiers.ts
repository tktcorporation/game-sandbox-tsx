import * as THREE from "three";
import { UI } from "../../ringfall/view/palette";
import type { Kind } from "../sim/kinds";
import { alive, eyeY, type Raid, type Soldier } from "../sim/raid";

/*
 * The soldiers, their shots and the player's, drawn. Each kind has its own outline so it reads
 * from afar (docs/keep/design.md, 兵士); the eye's colour says how sure it is the player is there
 * (yellow calm, amber looking, red fighting), and the wind-up of a burst glows. Draws only.
 */

const BODY: Record<Kind, number> = {
  rifle: 0x8a4a42,
  heavy: 0x5e3a36,
  charger: 0xa8582c,
  sniper: 0x6a4a6a,
  turret: 0x55504c,
  drone: 0x6c6460,
};
const DARK = new THREE.MeshStandardMaterial({ color: 0x2a2a30, roughness: 0.7 });
const CALM = new THREE.Color(0xf2d24a);
const FIGHT = new THREE.Color(0xff3020);

interface Figure {
  root: THREE.Group;
  /** The part that turns with the soldier's facing. */
  turn: THREE.Group;
  eye: THREE.MeshBasicMaterial;
  body: THREE.MeshStandardMaterial;
  muzzle: THREE.Mesh;
  laser: THREE.Mesh | null;
  rotor: THREE.Object3D | null;
}

function box(w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0) {
  const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  b.position.set(x, y, z);
  b.castShadow = true;
  return b;
}
function cyl(r0: number, r1: number, h: number, m: THREE.Material, y = 0) {
  const c = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, h, 12), m);
  c.position.y = y;
  c.castShadow = true;
  return c;
}

/** One soldier's figure, its feet at the origin, facing -z (north) at yaw 0. */
function figure(s: Soldier): Figure {
  const root = new THREE.Group();
  const turn = new THREE.Group();
  root.add(turn);
  const body = new THREE.MeshStandardMaterial({ color: BODY[s.kind], roughness: 0.6 });
  const eye = new THREE.MeshBasicMaterial({ color: CALM });
  const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0 }));
  const { r, h, head, headR } = s.spec;
  let laser: THREE.Mesh | null = null;
  let rotor: THREE.Object3D | null = null;
  const eyeBall = (y: number, z: number, size = 0.07) => {
    const e = new THREE.Mesh(new THREE.SphereGeometry(size, 8, 6), eye);
    e.position.set(0, y, z);
    return e;
  };
  switch (s.kind) {
    case "turret": {
      // A squat base, a box head on it and a short barrel.
      turn.add(cyl(r, r * 1.1, 0.7, body, 0.35), box(1.0, 0.55, 1.1, body, 0, 1.0), box(0.16, 0.16, 0.9, DARK, 0, 1.0, -0.9), eyeBall(1.1, -0.56, 0.09));
      muzzle.position.set(0, 1.0, -1.4);
      break;
    }
    case "drone": {
      const hull = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), body);
      hull.scale.y = 0.45;
      hull.castShadow = true;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r * 1.5, 0.05, 6, 24), DARK);
      ring.rotation.x = Math.PI / 2;
      rotor = ring;
      turn.add(hull, ring, eyeBall(0, -r * 0.95, 0.11));
      muzzle.visible = false;
      break;
    }
    default: {
      // Upright: legs and body as one block, a head, a gun held forward.
      const wide = s.kind === "heavy" ? 1.45 : s.kind === "sniper" ? 0.8 : 1;
      const torso = box(r * 1.6 * wide, h - headR * 2 - 0.1, r * 1.1, body, 0, (h - headR * 2 - 0.1) / 2);
      const skull = new THREE.Mesh(new THREE.SphereGeometry(headR, 12, 8), body);
      skull.position.y = head;
      skull.castShadow = true;
      turn.add(torso, skull, eyeBall(head + 0.02, -headR * 0.9));
      const gunLen = s.kind === "sniper" ? 1.6 : s.kind === "heavy" ? 1.0 : s.kind === "charger" ? 0 : 0.8;
      if (gunLen > 0) {
        turn.add(box(0.1, 0.12, gunLen, DARK, r * 0.7, h * 0.66, -gunLen / 2));
        muzzle.position.set(r * 0.7, h * 0.66, -gunLen);
      } else {
        // The charger's arms, blades forward.
        turn.add(box(0.08, 0.08, 0.7, DARK, r * 0.8, h * 0.55, -0.35), box(0.08, 0.08, 0.7, DARK, -r * 0.8, h * 0.55, -0.35));
        muzzle.visible = false;
      }
      if (s.kind === "heavy") turn.add(box(r * 2.4, h * 0.6, 0.12, DARK, 0, h * 0.42, -r * 0.75));
      if (s.kind === "sniper") {
        laser = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1, 4).rotateX(Math.PI / 2).translate(0, 0, -0.5), new THREE.MeshBasicMaterial({ color: 0xff2a18, transparent: true, opacity: 0.8 }));
        laser.visible = false;
        root.add(laser);
      }
    }
  }
  turn.add(muzzle);
  // The level: one small band per level on the shoulder.
  for (let i = 0; i < Math.min(5, s.level) && s.kind !== "drone" && s.kind !== "turret"; i++) {
    turn.add(box(0.05, 0.05, 0.2, eye, -r * 0.95, h * 0.72 - i * 0.09, 0));
  }
  return { root, turn, eye, body, muzzle, laser, rotor };
}

const FLASH = 0.05;
const TRACE = 0.07;

/** Lets go of what a removed object made for itself on the GPU, keeping the shared DARK. */
function free(o: THREE.Object3D) {
  o.traverse((c) => {
    const m = c as THREE.Mesh;
    if (!m.geometry) return;
    m.geometry.dispose();
    for (const mat of Array.isArray(m.material) ? m.material : [m.material]) if (mat && mat !== DARK) mat.dispose();
  });
}

export class Soldiers {
  private group = new THREE.Group();
  private figures = new Map<number, Figure>();
  private raid: Raid | null = null;
  private bolts: THREE.InstancedMesh;
  private flashes = new Map<number, number>();
  private traces: { line: THREE.Line; life: number }[] = [];
  private sparks: { mesh: THREE.Mesh; life: number }[] = [];
  private time = 0;

  constructor(private scene: THREE.Scene) {
    scene.add(this.group);
    const bolt = new THREE.SphereGeometry(0.07, 8, 6).scale(1, 1, 7);
    this.bolts = new THREE.InstancedMesh(bolt, new THREE.MeshBasicMaterial({ color: UI.orb }), 64);
    this.bolts.frustumCulled = false;
    this.bolts.count = 0;
    scene.add(this.bolts);
  }

  /** Starts drawing a raid: a figure for each of its soldiers. */
  set(r: Raid | null) {
    for (const f of this.figures.values()) {
      this.group.remove(f.root);
      free(f.root);
    }
    this.figures.clear();
    for (const t of this.traces) {
      this.scene.remove(t.line);
      free(t.line);
    }
    for (const s of this.sparks) {
      this.scene.remove(s.mesh);
      free(s.mesh);
    }
    this.traces = [];
    this.sparks = [];
    this.raid = r;
    if (!r) return;
    for (const s of r.soldiers) {
      const f = figure(s);
      this.figures.set(s.id, f);
      this.group.add(f.root);
    }
  }

  /** Takes the tick's events: shots fired, sparks, a soldier's muzzle. */
  events(r: Raid) {
    for (const e of r.events) {
      if (e.type === "fire") this.flashes.set(e.id, FLASH);
      else if (e.type === "shot") {
        const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(e.x, e.y - 0.15, e.z), new THREE.Vector3(e.tx, e.ty, e.tz)]);
        const line = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xfff0b0, transparent: true, opacity: 0.7 }));
        this.scene.add(line);
        this.traces.push({ line, life: TRACE });
      } else if (e.type === "spark") {
        const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 4), new THREE.MeshBasicMaterial({ color: 0xffe0a0 }));
        mesh.position.set(e.x, e.y, e.z);
        this.scene.add(mesh);
        this.sparks.push({ mesh, life: 0.12 });
      }
    }
  }

  draw(dt: number) {
    this.time += dt;
    const r = this.raid;
    if (!r) return;
    for (const s of r.soldiers) {
      const f = this.figures.get(s.id)!;
      f.root.position.set(s.x, s.y, s.z);
      f.turn.rotation.y = -s.yaw;
      if (!alive(s)) {
        // Fallen: lying on its side, the eye out.
        f.turn.rotation.z = s.kind === "drone" || s.kind === "turret" ? 0.4 : Math.PI / 2;
        if (s.kind === "drone") f.root.position.y = s.post.y + 0.3;
        f.eye.color.set(0x222222);
        f.body.color.set(0x3a3838);
        f.muzzle.visible = false;
        if (f.laser) f.laser.visible = false;
        continue;
      }
      // The eye: yellow calm, warming as it notices, red in a fight; the wind-up pulses it.
      const sure = s.mode === "fight" ? 1 : Math.min(1, s.aware);
      f.eye.color.copy(CALM).lerp(FIGHT, sure);
      if (s.tele > 0 || s.strike > 0) f.eye.color.multiplyScalar(1 + 0.8 * Math.abs(Math.sin(this.time * 18)));
      if (f.rotor) f.rotor.rotation.z += dt * 20;
      const fl = this.flashes.get(s.id) ?? 0;
      (f.muzzle.material as THREE.MeshBasicMaterial).opacity = fl > 0 ? 1 : s.tele > 0 ? 0.35 : 0;
      f.muzzle.scale.setScalar(fl > 0 ? 3 : 1);
      if (fl > 0) this.flashes.set(s.id, fl - dt);
      if (f.laser) {
        f.laser.visible = s.tele > 0 && s.aimAt !== null;
        if (f.laser.visible && s.aimAt) {
          const ey = eyeY(s) - s.y;
          f.laser.position.set(0, ey, 0);
          const dx = s.aimAt.x - s.x, dy = s.aimAt.y - (s.y + ey), dz = s.aimAt.z - s.z;
          const len = Math.hypot(dx, dy, dz);
          f.laser.scale.set(1, 1, len);
          f.laser.lookAt(s.aimAt.x, s.aimAt.y, s.aimAt.z);
          f.laser.rotateY(Math.PI);
        }
      }
    }
    // Bolts: stretched along their flight.
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), fwd = new THREE.Vector3(0, 0, 1);
    let n = 0;
    for (const b of r.bolts) {
      if (n >= 64) break;
      v.set(b.vx, b.vy, b.vz).normalize();
      q.setFromUnitVectors(fwd, v);
      m.compose(new THREE.Vector3(b.x, b.y, b.z), q, one);
      this.bolts.setMatrixAt(n++, m);
    }
    this.bolts.count = n;
    this.bolts.instanceMatrix.needsUpdate = true;
    this.traces = this.traces.filter((t) => {
      t.life -= dt;
      (t.line.material as THREE.LineBasicMaterial).opacity = Math.max(0, t.life / TRACE) * 0.7;
      if (t.life > 0) return true;
      this.scene.remove(t.line);
      free(t.line);
      return false;
    });
    this.sparks = this.sparks.filter((s) => {
      s.life -= dt;
      if (s.life > 0) return true;
      this.scene.remove(s.mesh);
      free(s.mesh);
      return false;
    });
  }
}
