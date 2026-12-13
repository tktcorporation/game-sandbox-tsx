import * as THREE from "three";
import { UI } from "../../ringfall/view/palette";
import { buildEnemy, haloSprite, type EnemyModel } from "../../ringfall/view/models";
import type { EnemyKind } from "../../ringfall/sim/config";
import type { Kind } from "../sim/kinds";
import { alive, dropOf, eyeY, type Raid, type Soldier } from "../sim/raid";

/*
 * The soldiers drawn, as Ringfall's robots (src/ringfall/view/models.ts) scaled to KEEP's bodies:
 * the rifle and the sniper are its grunt (the sniper slighter, pale and hooded), the heavy its heavy, the charger its charger, the drone
 * its drone; the turret is KEEP's own. They walk on their legs, flinch away from each hit and
 * flash white, reel when staggered, and go over as wrecks (Ringfall's view/world.ts). The eye's
 * colour says how sure the soldier is the player is there (yellow calm, red fighting), and it
 * swells and glows through a wind-up. Draws only.
 */

/** Which of Ringfall's robots each kind is drawn as, and at what size (its lens at KEEP's head). */
const MODEL: Partial<Record<Kind, { kind: EnemyKind; scale: number; muzzle: [number, number, number] }>> = {
  rifle: { kind: "grunt", scale: 0.84, muzzle: [0.13, 1.47, -0.9] },
  sniper: { kind: "grunt", scale: 0.84, muzzle: [0.13, 1.47, -1.7] },
  heavy: { kind: "heavy", scale: 0.65, muzzle: [1.14, 3.02, -0.2] },
  charger: { kind: "charger", scale: 1, muzzle: [0, 0.5, -1] },
  drone: { kind: "drone", scale: 1, muzzle: [0, -0.3, -0.6] },
};
/**
 * Each kind's armour (main, trim) where it is not Ringfall's navy: the kinds read apart by colour
 * as well as by build, as Clash of Clans' troops do (each its own colour and outline, the giant big,
 * the archer slight). The rifle keeps the navy; the sniper is pale so it never reads as a rifle
 * from afar. Muted, and none of them the eye's yellow or red, which say how sure a soldier is.
 */
const ARMOUR: Partial<Record<Kind, [number, number]>> = {
  sniper: [0xa7abb4, 0xd0d3da],
  heavy: [0x3a3e47, 0x5b616e],
  charger: [0x2b5f55, 0x478676],
  drone: [0x52467c, 0x7767a4],
};
/** The turret's casing, KEEP's own model. */
const TURRET_TINT = 0x5c6a3a;
/** The sniper is slighter than the rifle across (a narrower outline, Overwatch's read by build). */
const SNIPER_SLIM = 0.86;

const DARK = new THREE.MeshLambertMaterial({ color: 0x2a2a30, flatShading: true });
const CALM = new THREE.Color(0xf2d24a);
const FIGHT = new THREE.Color(0xff3020);

/** Seconds a wreck takes to go over. */
const FALL = 0.55;

interface Figure {
  kind: Kind;
  root: THREE.Group;
  /** Turned to the soldier's facing; leant by flinches and the fall. */
  body: THREE.Object3D;
  eye: THREE.MeshBasicMaterial;
  eyeMesh: THREE.Object3D;
  halo: THREE.Sprite | null;
  haloSize: number;
  /** Flashed white on a hit. */
  mats: THREE.MeshLambertMaterial[];
  legs: THREE.Object3D[];
  knees: THREE.Object3D[];
  muzzle: THREE.Sprite;
  laser: THREE.Mesh | null;
  rotor: THREE.Object3D | null;
  walk: number;
  flinch: number;
  pushYaw: number;
  flash: number;
  last: { x: number; z: number };
  /** The way it falls, once down, and seconds since. */
  fall: { yaw: number; t: number } | null;
  /** Its lights put out and its armour darkened, once down. */
  dark: boolean;
  /** The materials made for this figure alone, let go with it (the flat() cache and DARK are shared). */
  owned: THREE.Material[];
}

function box(w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0) {
  const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  b.position.set(x, y, z);
  b.castShadow = true;
  return b;
}

/** The turret, KEEP's own: a squat base, a box head on it and a short barrel. */
function turret(s: Soldier, body: THREE.Group, eye: THREE.MeshBasicMaterial, mat: THREE.MeshLambertMaterial) {
  const base = new THREE.Mesh(new THREE.CylinderGeometry(s.spec.r, s.spec.r * 1.1, 0.7, 12), mat);
  base.position.y = 0.35;
  base.castShadow = true;
  const e = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), eye);
  e.position.set(0, 1.1, -0.56);
  body.add(base, box(1.0, 0.55, 1.1, mat, 0, 1.0), box(0.16, 0.16, 0.9, DARK, 0, 1.0, -0.9), e);
  return e;
}

/** One soldier's figure, its feet at the origin (a drone's middle), facing -z (north) at yaw 0. */
function figure(s: Soldier): Figure {
  const root = new THREE.Group();
  const spec = MODEL[s.kind];
  const muzzle = haloSprite(0xffc070, 0.5, 0);
  let body: THREE.Object3D, eye: THREE.MeshBasicMaterial, eyeMesh: THREE.Object3D, halo: THREE.Sprite | null = null;
  let mats: THREE.MeshLambertMaterial[], legs: THREE.Object3D[] = [], knees: THREE.Object3D[] = [];
  let rotor: THREE.Object3D | null = null, haloSize = 0;
  const owned: THREE.Material[] = [muzzle.material];
  if (spec) {
    const m: EnemyModel = buildEnemy(spec.kind);
    m.shield.visible = false;
    root.add(m.root);
    m.root.scale.setScalar(spec.scale);
    const tint = ARMOUR[s.kind];
    if (tint) m.mats.forEach((mat, i) => mat.color.setHex(tint[Math.min(i, 1)]));
    body = m.body;
    eyeMesh = m.eye;
    eye = m.eye.material as THREE.MeshBasicMaterial;
    halo = m.eyeHalo;
    haloSize = m.eyeHalo.scale.x;
    mats = m.mats;
    owned.push(...m.mats, eye, m.eyeHalo.material, m.shield.material as THREE.Material);
    legs = m.legs;
    knees = m.knees;
    if (s.kind === "sniper") {
      m.root.scale.set(spec.scale * SNIPER_SLIM, spec.scale, spec.scale * SNIPER_SLIM);
      // A long barrel and a scope on the rifle, and a hood over the head and down the back: a
      // shape of its own from afar, not the rifle's square head.
      m.body.add(box(0.07, 0.07, 1.0, DARK, 0.13, 1.47, -1.2));
      m.body.add(box(0.09, 0.11, 0.34, DARK, 0.13, 1.6, -0.6));
      m.body.add(box(0.5, 0.34, 0.42, mats[0], 0, 2.08, 0.1));
      m.body.add(box(0.56, 0.78, 0.07, mats[0], 0, 1.58, 0.5));
    }
    if (s.kind === "drone") rotor = m.body;
    muzzle.position.set(...spec.muzzle);
    m.body.add(muzzle);
  } else {
    const g = new THREE.Group();
    root.add(g);
    body = g;
    eye = new THREE.MeshBasicMaterial({ color: CALM, toneMapped: false });
    const mat = new THREE.MeshLambertMaterial({ color: TURRET_TINT, flatShading: true });
    eyeMesh = turret(s, g, eye, mat);
    mats = [mat];
    owned.push(eye, mat);
    muzzle.position.set(0, 1.0, -1.4);
    g.add(muzzle);
  }
  // The level: one small band per level on the shoulder.
  if (s.kind !== "drone" && s.kind !== "turret") {
    const sc = spec?.scale ?? 1;
    for (let i = 0; i < Math.min(5, s.level); i++) body.add(box(0.06 / sc, 0.05 / sc, 0.22 / sc, eye, -s.spec.r / sc, (s.spec.h * 0.74 - i * 0.09) / sc, 0));
  }
  let laser: THREE.Mesh | null = null;
  if (s.kind === "sniper") {
    laser = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1, 4).rotateX(Math.PI / 2).translate(0, 0, -0.5), new THREE.MeshBasicMaterial({ color: 0xff2a18, transparent: true, opacity: 0.8, toneMapped: false }));
    laser.visible = false;
    owned.push(laser.material as THREE.Material);
    root.add(laser);
  }
  return {
    kind: s.kind, root, body, eye, eyeMesh, halo, haloSize, mats, legs, knees, muzzle, laser, rotor,
    walk: 0, flinch: 0, pushYaw: 0, flash: 0, last: { x: s.x, z: s.z }, fall: null, dark: false, owned,
  };
}

/** Leans a body turned to `yaw` toward `towardYaw` by `amount` (Ringfall's lean). */
function lean(body: THREE.Object3D, yaw: number, towardYaw: number, amount: number) {
  const rel = towardYaw - yaw;
  body.rotation.set(-Math.cos(rel) * amount, -yaw, -Math.sin(rel) * amount);
}

/**
 * Lets go of a removed figure: its meshes' geometry and the materials made for it alone. The
 * shared ones stay: Ringfall's flat() cache, DARK, the sprites' geometry and the halo's texture.
 */
function free(f: Figure) {
  f.root.traverse((c) => c instanceof THREE.Mesh && c.geometry.dispose());
  for (const m of f.owned) m.dispose();
}

export class Soldiers {
  private group = new THREE.Group();
  private figures = new Map<number, Figure>();
  private raid: Raid | null = null;
  private bolts: THREE.InstancedMesh;
  private flashes = new Map<number, number>();
  private time = 0;

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
    const bolt = new THREE.SphereGeometry(0.08, 8, 6).scale(1, 1, 8);
    this.bolts = new THREE.InstancedMesh(bolt, new THREE.MeshBasicMaterial({ color: UI.orb, toneMapped: false }), 64);
    this.bolts.frustumCulled = false;
    this.bolts.count = 0;
    scene.add(this.bolts);
  }

  /** Starts drawing a raid: a figure for each of its soldiers. */
  set(r: Raid | null) {
    for (const f of this.figures.values()) {
      this.group.remove(f.root);
      free(f);
    }
    this.figures.clear();
    this.flashes.clear();
    this.raid = r;
    if (!r) return;
    for (const s of r.soldiers) {
      const f = figure(s);
      this.figures.set(s.id, f);
      this.group.add(f.root);
    }
  }

  /** Takes the tick's events: a soldier's muzzle, its hits and falls. */
  events(r: Raid) {
    for (const e of r.events) {
      if (e.type === "bolt") this.flashes.set(e.id, 0.06);
      else if (e.type === "hit") {
        const f = this.figures.get(e.id);
        const s = r.soldiers[e.id];
        if (!f || !s) continue;
        f.flash = 0.07;
        f.flinch = Math.min(1, f.flinch + (e.head ? 0.8 : 0.45));
        // Away from the shooter.
        f.pushYaw = Math.atan2(s.x - e.fx, -(s.z - e.fz));
        if (e.kill) f.fall = { yaw: f.pushYaw, t: 0 };
      } else if (e.type === "stagger") {
        const f = this.figures.get(e.id);
        if (f) f.flinch = 1;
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
      const sc = MODEL[s.kind]?.scale ?? 1;
      if (!alive(s)) {
        this.wreck(s, f, dt, sc);
        continue;
      }
      // Walk: the thigh swings, the knee bends as its leg comes forward (Ringfall's stride).
      const sp = dt > 0 ? Math.hypot(s.x - f.last.x, s.z - f.last.z) / dt / sc : 0;
      f.last.x = s.x;
      f.last.z = s.z;
      f.walk += dt * sp * 2.6;
      const stride = Math.min(0.6, sp * 0.15);
      f.legs.forEach((leg, i) => (leg.rotation.x = Math.sin(f.walk + i * Math.PI) * stride));
      f.knees.forEach((knee, i) => (knee.rotation.x = -Math.max(0, Math.cos(f.walk + i * Math.PI)) * stride * 1.6));
      // Squatting behind its cover (DUCK): the body sinks as far as its hit volumes do and the legs
      // fold, thigh forward and shin back, so the feet stay where they stood (Ringfall's view).
      const drop = dropOf(s) / sc;
      f.body.position.y = -drop;
      if (drop > 0 && f.knees.length) {
        const hip = f.legs[0].position.y;
        const fold = Math.acos(Math.max(0.05, (hip - drop) / hip));
        f.legs.forEach((leg) => (leg.rotation.x = fold));
        f.knees.forEach((knee) => (knee.rotation.x = -2 * fold));
      }
      // Flinch: a lean away from the last hits that springs back. Reeling: rocking on its feet.
      f.flinch *= Math.exp(-dt * 12);
      const reeling = s.reel > 0;
      const tip = reeling ? 0.32 + Math.sin(this.time * 26) * 0.06 : f.flinch * (s.kind === "heavy" ? 0.1 : 0.2);
      lean(f.body, s.yaw, f.pushYaw, tip);
      if (reeling) f.root.position.y -= 0.06;
      if (s.kind === "drone") f.body.rotation.z += Math.sin(this.time * 2 + s.id) * 0.15;
      // The eye: yellow calm, warming as it notices, red in a fight; a wind-up swells and pulses it.
      const sure = s.mode === "fight" ? 1 : Math.min(1, s.aware);
      f.eye.color.copy(CALM).lerp(FIGHT, sure);
      const winding = s.tele > 0 || s.strike > 0;
      f.eyeMesh.scale.setScalar(winding ? 1.6 + Math.sin(this.time * 40) * 0.25 : reeling ? 0.5 + Math.random() * 0.5 : 1);
      if (f.halo) {
        f.halo.material.color.copy(f.eye.color);
        f.halo.scale.setScalar(f.haloSize * (winding ? 2.2 : 1));
        f.halo.material.opacity = winding ? 0.95 : 0.5;
      }
      f.flash = Math.max(0, f.flash - dt);
      for (const m of f.mats) m.emissive.setHex(f.flash > 0 ? 0xffffff : 0x000000);
      // The muzzle: a glow through the wind-up, a flash on each shot.
      const fl = this.flashes.get(s.id) ?? 0;
      f.muzzle.material.opacity = fl > 0 ? 1 : s.tele > 0 ? 0.3 : 0;
      f.muzzle.scale.setScalar((fl > 0 ? 1.2 : 0.5) / sc);
      if (fl > 0) this.flashes.set(s.id, fl - dt);
      if (f.laser) {
        f.laser.visible = s.tele > 0 && s.aimAt !== null;
        if (f.laser.visible && s.aimAt) {
          const ey = eyeY(s) - s.y;
          f.laser.position.set(0, ey, 0);
          const dx = s.aimAt.x - s.x, dy = s.aimAt.y - (s.y + ey), dz = s.aimAt.z - s.z;
          f.laser.scale.set(1, 1, Math.hypot(dx, dy, dz));
          f.laser.lookAt(s.aimAt.x, s.aimAt.y, s.aimAt.z);
          f.laser.rotateY(Math.PI);
        }
      }
    }
    // Bolts: stretched along their flight.
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), fwd = new THREE.Vector3(0, 0, 1), at = new THREE.Vector3();
    let n = 0;
    for (const b of r.bolts) {
      if (n >= 64) break;
      v.set(b.vx, b.vy, b.vz).normalize();
      q.setFromUnitVectors(fwd, v);
      m.compose(at.set(b.x, b.y, b.z), q, one);
      this.bolts.setMatrixAt(n++, m);
    }
    this.bolts.count = n;
    this.bolts.instanceMatrix.needsUpdate = true;
  }

  /** A soldier down: it goes over stiffly about its feet, knees buckling, and lies dark (Ringfall's wreck). */
  private wreck(s: Soldier, f: Figure, dt: number, sc: number) {
    if (!f.fall) f.fall = { yaw: s.yaw + Math.PI, t: FALL };
    const w = f.fall;
    // Down from a squat: the body comes up to its legs as it goes over.
    f.body.position.y *= Math.exp(-dt * 10);
    w.t += dt;
    if (!f.dark) {
      f.dark = true;
      f.eyeMesh.visible = false;
      if (f.halo) f.halo.visible = false;
      f.muzzle.visible = false;
      if (f.laser) f.laser.visible = false;
      for (const m of f.mats) {
        m.emissive.setHex(0x000000);
        m.color.lerp(new THREE.Color(0x1a1a1e), 0.55);
      }
    }
    const k = Math.min(1, w.t / FALL);
    const ease = k * k;
    const bounce = k >= 1 ? Math.max(0, Math.sin((w.t - FALL) * 14) * Math.exp(-(w.t - FALL) * 9)) * 0.06 : 0;
    const tipMax = s.kind === "drone" ? 0.9 : s.kind === "turret" ? 0.35 : 1.42;
    lean(f.body, s.yaw, w.yaw, tipMax * ease - bounce);
    f.legs.forEach((leg) => (leg.rotation.x = -0.5 * Math.sin(Math.PI * k)));
    f.knees.forEach((knee) => (knee.rotation.x = -0.9 * Math.sin(Math.PI * k)));
    // A drone drops out of the air onto the floor under its loop.
    if (s.kind === "drone") f.root.position.y = s.y + (s.post.y + 0.3 - s.y) * ease;
    else f.root.position.y = s.y + s.spec.r * 0.35 * ease * sc;
  }
}
