import * as T from "three";
import { bot, cam, scene, cast, magic, focusStone as hand, posts, coreZ, walls } from "./fort";
import { KINDS, levelHp, levelDmg } from "../keep/sim/kinds";
import type { Posted } from "../keep/meta/versus";

export const entries = [
  [0, 19, 0],
  [-19, 2, -Math.PI / 2],
  [19, 2, Math.PI / 2],
];
export const controls = { x: 0, y: 0, fire: false, keys: new Set<string>() };
let ctx: AudioContext | undefined;
export let muted = false;
export function mute() {
  muted = !muted;
}
export function tone(f: number, time = 0.1, end = f * 0.6) {
  if (muted || !window.AudioContext) return;
  ctx ??= new AudioContext();
  const o = ctx.createOscillator(),
    v = ctx.createGain(),
    t = ctx.currentTime;
  o.type = "triangle";
  o.frequency.value = f;
  o.frequency.exponentialRampToValueAtTime(end, t + time);
  v.gain.value = 0.12;
  v.gain.exponentialRampToValueAtTime(0.001, t + time);
  o.connect(v).connect(ctx.destination);
  o.start();
  o.stop(t + time);
}
function unit(post: Posted, enemy: boolean) {
  const p = posts.find((p) => p.id === post.spot)!;
  const { g, body, eye, bar, fill, feet } = bot(post.kind, enemy);
  g.position.set(p.x, post.kind === "drone" ? 1.4 : 0, p.z);
  if (!enemy) g.scale.multiplyScalar(1.35);
  scene.add(g);
  return {
    ...post,
    g,
    body,
    eye,
    bar,
    fill,
    feet,
    stride: 0,
    previous: g.position.clone(),
    p,
    hp: KINDS[post.kind].hp * levelHp(post.level),
    delay: 1,
    flash: 0,
  };
}
export let units: ReturnType<typeof unit>[] = [];
export function deploy(list: Posted[], enemy = false) {
  units.forEach((u) => scene.remove(u.g));
  units = list.map((p) => unit(p, enemy));
}
const boltGeo = new T.OctahedronGeometry(0.19);
const boltPaint = new T.MeshBasicMaterial({ color: 0xff3858 });
const boltCore = new T.MeshBasicMaterial({ color: 0xffeca9 });
const ray = new T.Ray(),
  tmp = new T.Vector3();
function distance(origin: T.Vector3, dir: T.Vector3) {
  ray.set(origin, dir);
  let d = 100;
  for (const wall of walls) if (ray.intersectBox(wall, tmp)) d = Math.min(d, origin.distanceTo(tmp));
  return d;
}
function move(p: T.Vector3, dx: number, dz: number, r: number) {
  for (const axis of ["x", "z"] as const) {
    const old = p[axis];
    p[axis] = T.MathUtils.clamp(old + (axis === "x" ? dx : dz), -19.6, 19.6);
    if (walls.some(({ min, max }) => p.x > min.x - r && p.x < max.x + r && p.z > min.z - r && p.z < max.z + r))
      p[axis] = old;
  }
}
export class Battle {
  hp = 150;
  hits: { value: number; final: boolean; pos: T.Vector3 }[] = [];
  ward = 0;
  cooldown = 0;
  protect() {
    if (this.cooldown > 0) return;
    this.ward = 2.5;
    this.cooldown = 9;
    tone(440, 0.65, 1320);
  }
  ammo = 30;
  reload = 0;
  delay = 0;
  hit = 0;
  hurt = 0;
  elapsed = 0;
  capture = 0;
  guarded = false;
  loot = 0;
  downs = 0;
  yaw = 0;
  pitch = 0;
  bolts: { mesh: T.Group; vel: T.Vector3; time: number; damage: number }[] = [];
  constructor(list: Posted[], entry: number) {
    const [x, z, yaw] = entries[entry];
    this.yaw = yaw;
    cam.position.set(x, 1.58, z);
    cam.rotation.set(0, yaw, 0, "YXZ");
    deploy(list, true);
    this.clear();
  }
  clear() {
    controls.keys.clear();
    controls.x = controls.y = 0;
    controls.fire = false;
    this.bolts.forEach((b) => scene.remove(b.mesh));
    this.bolts = [];
  }
  look(x: number, y: number) {
    this.yaw -= x;
    this.pitch = T.MathUtils.clamp(this.pitch - y, -1.35, 1.35);
  }
  fire() {
    this.delay = 0.105;
    this.ammo--;
    tone(880, 0.13, 240);
    const dir = cam.getWorldDirection(new T.Vector3());
    let best = distance(cam.position, dir),
      target: (typeof units)[number] | undefined,
      crit = false;
    for (const u of units) {
      if (u.hp <= 0) continue;
      const v = u.g.position.clone().sub(cam.position);
      const t = v.x * dir.x + v.z * dir.z,
        flat = dir.x ** 2 + dir.z ** 2;
      const y = ((dir.y * t) / flat - v.y) / u.g.scale.y;
      if (
        t > 0 &&
        t / flat < best &&
        Math.abs(v.x * dir.z - v.z * dir.x) / Math.sqrt(flat) < 0.86 * u.g.scale.x &&
        y > 0 &&
        y < 2.2
      ) {
        target = u;
        best = t / flat;
        crit = y > 1.45;
      }
    }
    const end = cam.position.clone().addScaledVector(dir, best);
    cast(end, target ? (target.hp <= (crit ? 120 : 64) ? 48 : 12) : 0);
    if (target) {
      this.hit = 0.15;
      target.hp -= crit ? 120 : 64;
      this.hits.push({ value: crit ? 120 : 64, final: target.hp <= 0, pos: end });
      target.flash = 0.1;
      target.bar.visible = true;
      target.fill.scale.x = Math.max(0, (1.62 * target.hp) / (KINDS[target.kind].hp * levelHp(target.level)));
      target.fill.position.x = (target.fill.scale.x - 1.62) / 2;
      if (target.hp <= 0) {
        target.g.visible = false;
        this.downs++;
        this.loot += 30 * KINDS[target.kind].slots * target.level;
        this.hp = Math.min(150, this.hp + 13);
        tone(540, 0.19, 1080);
      }
    }
  }
  step(dt: number) {
    this.elapsed += dt;
    this.ward = Math.max(0, this.ward - dt);
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.hit -= dt;
    this.hurt -= dt;
    this.delay -= dt;
    const { keys, x, y } = controls,
      p = cam.position;
    const key = (s: string) => Number(keys.has(s));
    this.look((key("ArrowRight") - key("ArrowLeft")) * 2 * dt, (key("ArrowDown") - key("ArrowUp")) * dt);
    const dir = new T.Vector3(x + key("KeyD") - key("KeyA"), 0, y + key("KeyS") - key("KeyW"))
      .clampLength(0, 1)
      .applyAxisAngle(new T.Vector3(0, 1, 0), this.yaw);
    const speed = dt * (key("ShiftLeft") ? 8 : 5.6);
    move(p, dir.x * speed, dir.z * speed, 0.45);
    cam.rotation.set(this.pitch, this.yaw, 0, "YXZ");
    if (this.reload > 0) {
      this.reload -= dt;
      if (this.reload <= 0) {
        this.ammo = 30;
        tone(410);
      }
    } else if (!this.ammo || (key("KeyR") && this.ammo < 30)) this.reload = 1.25;
    else if ((controls.fire || key("Space")) && this.delay <= 0) this.fire();
    const kick = Math.max(this.delay, 0);
    hand.position.set(
      0.28,
      -0.26 + Math.sin(this.elapsed * 13) * dir.length() * 0.014 - (this.reload > 0 ? 0.24 : 0),
      -0.68 + kick * 0.58,
    );
    hand.rotation.set(kick, -0.18, this.reload > 0 ? -0.65 : 0);
    magic(dt, this.elapsed);
    hand.scale.setScalar(0.76 + kick);
    hand.position.x = Math.min(0.38, 0.31 * cam.aspect);
    hand.position.y += 0.019 * Math.sin(this.elapsed * 2);

    this.guarded = false;
    for (const u of units) {
      if (u.hp <= 0) continue;
      u.body.position.y = u.kind === "drone" ? 0.07 * Math.sin(this.elapsed * 3 + u.p.z) : 0;
      const pos = u.g.position,
        k = u.kind;
      if (k === "drone") pos.y = 1.4 + Math.sin(this.elapsed * 3) * 0.32;
      // Distance drives the alternating step, including sideways patrols.
      if (u.feet.length) {
        const dx = pos.x - u.previous.x,
          dz = pos.z - u.previous.z;
        const travelled = Math.hypot(dx, dz);
        u.stride += travelled * 7;
        const weight = Math.min(1, travelled / Math.max(0.001, dt * 1.7));
        const yaw = u.g.rotation.y;
        const angle = Math.atan2(dx, dz) - yaw;
        u.feet.forEach((foot, i) => {
          const phase = u.stride + i * Math.PI;
          const swing = 0.155 * weight * Math.sin(phase);
          foot.position.set(Math.sin(angle) * swing, 0.114 * weight * Math.max(0, Math.cos(phase)), Math.cos(angle) * swing);
        });
        u.previous.copy(pos);
      }
      const from = pos.clone();
      from.y += 1.32 * u.g.scale.y;
      const aim = p.clone().sub(from),
        d = aim.length();
      aim.normalize();
      if (k !== "drone" && Math.hypot(pos.x, pos.z - coreZ) < 5) this.guarded = true;
      u.flash -= dt;
      u.g.rotation.z = u.flash > 0 ? 0.14 : 0;
      if ((k === "sniper" && d < 5) || d > (k === "sniper" ? 37 : k === "charger" ? 13 : 20) || distance(from, aim) < d) {
        u.delay = 1;
        continue;
      }
      u.g.rotation.y = Math.atan2(aim.x, aim.z);
      if (k === "charger" && d > 1.65) move(pos, aim.x * dt * 5, aim.z * dt * 5, 0.65);
      if (k === "rifle" || k === "drone")
        move(pos, (u.p.x + Math.sin(this.elapsed * 1.6 + u.p.z) * 1.55 - pos.x) * dt * 2, 0, 0.55);
      u.delay -= dt;
      u.eye.scale.y = u.delay < 0.43 ? 0.26 : 0.085;
      if (u.delay > 0 || this.elapsed < 2.6) continue;
      const damage = Math.round(
        { heavy: 20, turret: 16, charger: 24, rifle: 12, drone: 7, sniper: 33 }[k] * levelDmg(u.level),
      );
      if (k === "charger") {
        if (d < 2) {
          this.damage(damage);
          u.delay = 1.4;
        }
        continue;
      }
      u.delay = k === "sniper" ? 3 : k === "turret" ? 1.15 : 1.85;
      const mesh = new T.Group();
      const ember = new T.Mesh(boltGeo, boltPaint);
      ember.scale.z = 2.25;
      mesh.add(ember);
      const spark = new T.Mesh(boltGeo, boltCore);
      spark.position.z = 0.25;
      spark.scale.setScalar(0.78);
      mesh.add(spark);
      mesh.position.copy(from);
      mesh.lookAt(p);
      scene.add(mesh);
      const speed = k === "sniper" ? 34 : 14;
      this.bolts.push({ mesh, damage, time: distance(from, aim) / speed, vel: aim.multiplyScalar(speed) });
    }
    this.bolts = this.bolts.filter((b) => {
      b.time -= dt;
      b.mesh.position.addScaledVector(b.vel, dt);
      if (b.time > 0 && b.mesh.position.distanceTo(p) < 0.68) {
        this.damage(b.damage);
        b.time = 0;
      }
      if (b.time <= 0) scene.remove(b.mesh);
      return b.time > 0;
    });
    const inside = Math.hypot(p.x, p.z - coreZ) < 3.5;
    const previous = this.capture;
    this.capture = T.MathUtils.clamp(this.capture + (inside && !this.guarded ? 0.1 : -0.15) * dt, 0, 1);
    if (Math.floor(this.capture * 10) > Math.floor(previous * 10))
      tone(523.25 * 2 ** (Math.floor(this.capture * 10) / 12), 0.24, 880);
  }
  damage(n: number) {
    if (this.ward > 0) {
      tone(1046, 0.24, 1568);
      return;
    }
    this.hp = Math.max(0, this.hp - n);
    this.hurt = 0.32;
    tone(92, 0.22, 29);
  }
}
