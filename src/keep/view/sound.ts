import type { Camera } from "three";
import { Vector3 } from "three";
import { getMixer, type P3 } from "../../ringfall/view/audio";
import { sfx } from "../../ringfall/view/sfx";
import type { EnemyKind } from "../../ringfall/sim/config";
import { rayHit } from "../sim/geom";
import type { Kind } from "../sim/kinds";
import { GUN, alive, eyeY, seeThrough, type Raid } from "../sim/raid";

/*
 * The raid heard, with Ringfall's sound (src/ringfall/view/audio.ts and sfx.ts): the rifle, the
 * hits and kills, the reload, the body's slides, jumps and landings and its footfalls, and each
 * soldier's wind-up, shots, steps and fall where it stands, muffled behind the fort's walls.
 * Plays only; never changes the rules.
 */

/** Which of Ringfall's robots each kind sounds like. */
const VOICE: Record<Kind, EnemyKind> = { rifle: "grunt", sniper: "grunt", heavy: "heavy", charger: "charger", drone: "drone", turret: "heavy" };

const at = (x: number, y: number, z: number): P3 => ({ x, y, z });

export class Sound {
  private fwd = { x: 0, y: 0, z: -1 } as P3;
  private up = { x: 0, y: 1, z: 0 } as P3;
  private v = new Vector3();
  private stride = 0;
  private foot = 0;
  private last: { x: number; z: number } | null = null;
  private steps = new Map<number, { x: number; z: number; t: number; n: number }>();

  /** A new raid: nothing walked yet. */
  reset() {
    this.last = null;
    this.stride = 0;
    this.steps.clear();
  }

  /** The tick's events as sounds. */
  events(r: Raid) {
    if (!getMixer()) return;
    for (const e of r.events) {
      switch (e.type) {
        case "shot":
          sfx.shot("pike");
          break;
        case "hit":
          sfx.hit(e.head, false, e.back);
          if (e.kill) {
            sfx.kill(e.head);
            const s = r.soldiers[e.id];
            if (s) sfx.collapse(at(s.x, s.y + 0.5, s.z), s.kind === "heavy");
          }
          break;
        case "stagger": {
          const s = r.soldiers[e.id];
          if (s) sfx.stagger(at(s.x, eyeY(s), s.z), true);
          break;
        }
        case "hurt":
          sfx.hurt(false);
          break;
        case "reload":
          sfx.reload(GUN.reload);
          break;
        case "reloaded":
          sfx.reloaded();
          break;
        case "fire": {
          // A wind-up: the rifle's charge, a charger's lunge.
          const s = r.soldiers[e.id];
          if (!s) break;
          const pos = at(s.x, eyeY(s), s.z);
          if (s.kind === "charger") sfx.lunge(pos);
          else sfx.telegraph(s.kind === "heavy" || s.kind === "sniper" || s.kind === "turret", pos);
          break;
        }
        case "bolt": {
          const s = r.soldiers[e.id];
          if (s) sfx.enemyFire(at(s.x, eyeY(s), s.z), VOICE[s.kind]);
          break;
        }
        case "spark":
          sfx.impact(at(e.x, e.y, e.z), true);
          break;
        case "notice":
          sfx.suspect();
          break;
        case "alarm":
          sfx.alarm();
          break;
        case "slide":
          sfx.slide();
          break;
        case "jump":
          sfx.jump();
          break;
        case "slideJump":
          sfx.slideJump(e.speed);
          break;
        case "mantle":
          sfx.mantle();
          break;
        case "land":
          sfx.land(e.speed);
          sfx.footstep("hard", Math.min(1, 0.5 + e.speed * 0.05), 0);
          break;
      }
    }
  }

  /** Per frame: the listener at the camera, the player's footfalls and the soldiers' steps. */
  frame(r: Raid, camera: Camera, dt: number) {
    const m = getMixer();
    if (!m) return;
    // A wall between the ear and a sound muffles it.
    m.occluder = (a, b) => rayHit(a.x, a.y, a.z, b.x, b.y, b.z, seeThrough) < 0.98;
    camera.getWorldPosition(this.v);
    const ear = { x: this.v.x, y: this.v.y, z: this.v.z };
    camera.getWorldDirection(this.v);
    Object.assign(this.fwd, { x: this.v.x, y: this.v.y, z: this.v.z });
    this.v.set(0, 1, 0).applyQuaternion(camera.quaternion);
    Object.assign(this.up, { x: this.v.x, y: this.v.y, z: this.v.z });
    m.setListener(ear, this.fwd, this.up);

    // The player's footfalls, a stride apart: longer at a run, shorter crouched.
    const p = r.player;
    const moved = this.last ? Math.hypot(p.x - this.last.x, p.z - this.last.z) : 0;
    this.last = { x: p.x, z: p.z };
    if (!p.ground || p.sliding || p.mantle || Math.hypot(p.vx, p.vz) < 0.8 || moved > 3) this.stride = Math.min(this.stride, 0.6);
    else if ((this.stride += moved) >= (p.crouched ? 1.1 : p.sprinting ? 2.3 : 1.6)) {
      this.stride = 0;
      this.foot ^= 1;
      sfx.footstep("hard", p.crouched ? 0.4 : p.sprinting ? 1 : 0.7, this.foot);
    }

    // The soldiers' steps, near enough to hear: a servo's whine every third.
    for (const s of r.soldiers) {
      if (!alive(s) || s.kind === "turret") continue;
      if (Math.hypot(s.x - ear.x, s.z - ear.z) > 30) continue;
      let st = this.steps.get(s.id);
      if (!st) this.steps.set(s.id, (st = { x: s.x, z: s.z, t: 0, n: 0 }));
      const speed = Math.hypot(s.x - st.x, s.z - st.z) / Math.max(dt, 1e-3);
      st.x = s.x;
      st.z = s.z;
      st.t -= dt;
      if (s.kind !== "drone" && speed < 0.5) continue;
      if (st.t > 0) continue;
      const gap = s.kind === "drone" ? 0.8 : s.kind === "heavy" ? 0.55 : s.kind === "charger" ? 0.24 : 0.36;
      st.t = gap * (speed > 5 ? 0.75 : 1) * (0.9 + Math.random() * 0.2);
      st.n++;
      sfx.step(at(s.x, s.y + 0.1, s.z), VOICE[s.kind], st.n % 3 === 0);
    }
  }
}
