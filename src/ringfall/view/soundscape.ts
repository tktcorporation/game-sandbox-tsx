import { Vector3, type Camera } from "three";
import { ENEMIES, PLAYER } from "../sim/config";
import { ceilingAt, floorKind, los } from "../sim/geom";
import { EXTRACTS, regionHere, type ExtractId, type RegionId } from "../sim/map";
import { callLeft, type GameEvent, type State } from "../sim/state";
import { groundOf, surfaceAt, terrainHeight, type Ground } from "../sim/terrain";
import { getMixer, loop, placeLoop, type Loop, type P3 } from "./audio";
import { sfx, type FootSurface } from "./sfx";
import { boatSpot, CHANNEL } from "./world";
import { battleClock, landerSpot } from "./battle";

/*
 * The game side of the sound: puts the listener at the camera, decides which
 * sources are behind walls (a few rays a frame), plays the steps of robots that
 * walk nearby, keeps the wind, the dropship's engines and the sparse distant
 * ambience going, and turns the sim's events into cues. It only reads the sim.
 */

/** What each painted ground sounds of underfoot; the ground between (no paint of its own) is earth. */
const FOOT: Record<Ground, FootSurface> = { dune: "sand", salt: "sand", mud: "dirt", scrub: "dirt", paved: "hard", concrete: "hard", asphalt: "hard", oiled: "hard", sandstone: "hard", quarry: "gravel", caliche: "gravel", gravel: "gravel" };

/** Under the boots at (x, z), feet at `feet`: a steel box or container's deck, any other built floor, or the ground's own. */
export function footSurface(x: number, z: number, feet: number): FootSurface {
  const box = floorKind(x, z, feet);
  if (box === "steel" || box === "container") return "deck";
  if (box) return "hard";
  return FOOT[groundOf(surfaceAt(x, z)) ?? "scrub"];
}

/** Rays cast per frame to test whether a source is walled off; the rest reuse the last answer. */
const RAYS_PER_FRAME = 4;
/** How long a wall test stays good for a source, in seconds. */
const RAY_TTL = 0.35;

/** Metres within which a drone pack's hum plays: past its sight (`PACK.sight`), so the pack is heard first. */
const SWARM_FAR = 120;
const lift = (p: P3, dy: number): P3 => ({ x: p.x, y: p.y + dy, z: p.z });
const ground = (x: number, z: number, dy = 1): P3 => ({ x, y: terrainHeight(x, z) + dy, z });

class Occlusion {
  private budget = RAYS_PER_FRAME;
  private cache = new Map<string, { blocked: boolean; t: number }>();
  private clock = 0;

  frame(dt: number) {
    this.clock += dt;
    this.budget = RAYS_PER_FRAME;
    if (this.cache.size > 200) for (const [k, v] of this.cache) if (this.clock - v.t > RAY_TTL) this.cache.delete(k);
  }

  blocked = (ear: P3, src: P3): boolean => {
    const key = `${Math.round(src.x / 2)},${Math.round(src.y / 2)},${Math.round(src.z / 2)}`;
    const hit = this.cache.get(key);
    if (hit && this.clock - hit.t < RAY_TTL) return hit.blocked;
    if (this.budget <= 0) return hit?.blocked ?? false;
    this.budget--;
    const blocked = !los(ear, src);
    this.cache.set(key, { blocked, t: this.clock });
    return blocked;
  };
}

/**
 * The wind's levels (the gain of its breeze loop): a floor, more with height over the world (0 on
 * the lakebed's floor, 1 thirty metres up) and with the drop under the listener. The sound check
 * (soundcheck.ts) renders the breeze at these levels and holds it under the music.
 */
export const WIND = { base: 0.0096, height: 0.007, above: 0.003 };

/** Each region's bed's level: the surf's floor and swell, the city's hum, the plateau's whistle's floor and gust. */
export const BEDS = { harbor: [0.0055, 0.0078], city: 0.025, launch: [0.003, 0.0098] } as const;

/** The breeze's gain at `height` (0..1) and `above` metres over the ground, out in the open. */
export const windGain = (height: number, above: number) => WIND.base + WIND.height * height + Math.min(WIND.above, above * 0.0004);

export class Soundscape {
  private occ = new Occlusion();
  private breeze: Loop | null = null;
  private gust: Loop | null = null;
  private rush: Loop | null = null;
  /** Each region's own bed under the wind: the harbor's surf, the city's hum, the plateau's high wind. */
  private beds: Partial<Record<RegionId, Loop | null>> = {};
  /** Engines of the extraction craft that have been called: the dropship, the boat. */
  private crafts = new Map<ExtractId, { loop: Loop; y: number }>();
  /** The engines of the enemy's dropships and boats landing squads in the battle, by landing; and the landings heard touching down. */
  private landers = new Map<string, Loop>();
  private touched = new Set<string>();
  /** Seconds until each drone pack's hum is played again, by squad. */
  private swarmT = new Map<number, number>();
  private steps = new Map<number, { x: number; z: number; t: number; n: number }>();
  /** Robot step sounds allowed in the current window (rate limit). */
  private stepTokens = 4;
  private ambT = 6;
  /** Metres walked since the last footfall, and which foot falls next. */
  private stride = 0;
  private foot = 0;
  /** Where the player stood at the last footfall check: strides are counted from ground actually covered. */
  private lastFoot: { x: number; z: number } | null = null;
  /** Seconds until another bullet impact may sound (a fast gun strikes more often than is worth hearing). */
  private impactT = 0;
  private time = 0;
  private readonly fwd = { x: 0, y: 0, z: -1 } as P3;
  private readonly up = { x: 0, y: 1, z: 0 } as P3;
  private readonly v = new Vector3();

  /** Per frame: the listener, the space round it, and the continuous sounds. */
  frame(s: State, camera: Camera, dt: number, running: boolean) {
    const m = getMixer();
    if (!m) return;
    this.time += dt;
    this.occ.frame(dt);
    m.occluder = this.occ.blocked;

    camera.getWorldPosition(this.v);
    const ear = { x: this.v.x, y: this.v.y, z: this.v.z };
    camera.getWorldDirection(this.v);
    Object.assign(this.fwd, { x: this.v.x, y: this.v.y, z: this.v.z });
    this.v.set(0, 1, 0).applyQuaternion(camera.quaternion);
    Object.assign(this.up, { x: this.v.x, y: this.v.y, z: this.v.z });
    m.setListener(ear, this.fwd, this.up);

    const roof = ceilingAt(ear.x, ear.z, 0.4, ear.y + 7, ear.y - 1.6) < Infinity;
    m.setRoom(m.room + ((roof ? 1 : 0) - m.room) * Math.min(1, dt * 6));

    const play = running && s.phase !== "done";
    this.wind(s, ear, play);
    this.regionBed(ear, play);
    this.craft(s, play, ear);
    this.landings(s, play, ear);
    this.impactT -= dt;
    if (play && s.phase === "play") this.footsteps(s);
    if (play && s.phase === "play") {
      this.robotSteps(s, ear, dt);
      this.swarms(s, ear, dt);
      this.ambience(ear, dt);
    }
  }

  /** A breeze that grows with height and openness; a rush of air in the fall and the leap. */
  private wind(s: State, ear: P3, play: boolean) {
    const m = getMixer()!;
    this.breeze ??= loop({ bus: "amb", brown: true, freq: 420, q: 0.5 });
    this.gust ??= loop({ bus: "amb", type: "bandpass", freq: 900, q: 1.4 });
    this.rush ??= loop({ bus: "world", type: "lowpass", freq: 700, q: 0.6 });
    const t = m.ctx.currentTime;
    const above = Math.max(0, ear.y - terrainHeight(ear.x, ear.z));
    const height = Math.min(1, Math.max(0, (ear.y + 8) / 32));
    const open = 1 - m.room * 0.85;
    // The rush comes with the leap's fall, a cable's ride, and any run past a sprint's speed.
    const pace = Math.hypot(s.player.vel.x, s.player.vel.z);
    const falling = play && (!!s.player.leap || !!s.player.zip || pace > PLAYER.sprint + 1);
    const base = play ? windGain(height, above) * open : 0;
    const swell = 0.6 + 0.4 * Math.sin(this.time * 0.37) * Math.sin(this.time * 0.11 + 1);
    this.breeze?.gain.gain.setTargetAtTime(base * (0.8 + 0.4 * swell), t, 0.4);
    this.gust?.gain.gain.setTargetAtTime(base * 0.35 * Math.max(0, swell - 0.5) * 2, t, 0.5);
    this.gust?.filter.frequency.setTargetAtTime(700 + 900 * swell, t, 0.6);
    const fall = falling ? Math.min(1, Math.hypot(s.player.vel.x, s.player.vel.y, s.player.vel.z) / 30) : 0;
    // Half what it was: a ride or a fall is heard, without burying the guns and the music under it.
    const level = s.player.leap ? 0.08 + 0.06 * fall : Math.min(0.12, 0.02 + 0.1 * fall);
    this.rush?.gain.gain.setTargetAtTime(falling ? level : 0, t, 0.12);
    this.rush?.filter.frequency.setTargetAtTime(500 + 1600 * fall, t, 0.15);
  }

  /** The bed of the region the listener is in, faded in over a couple of seconds; the others out. */
  private regionBed(ear: P3, play: boolean) {
    const m = getMixer()!;
    const t = m.ctx.currentTime;
    const here = play ? regionHere(ear).id : null;
    const open = 1 - m.room * 0.7;
    this.beds.harbor ??= loop({ bus: "amb", brown: true, type: "lowpass", freq: 520, q: 0.4 });
    this.beds.city ??= loop({ bus: "amb", type: "bandpass", freq: 130, q: 1.2, hum: 50 });
    this.beds.launch ??= loop({ bus: "amb", type: "bandpass", freq: 1900, q: 3 });
    // The surf swells and draws back; the city's hum is steady; the plateau's wind whistles in gusts.
    const surf = 0.5 + 0.5 * Math.sin(this.time * 0.45);
    const gust = Math.max(0, Math.sin(this.time * 0.23) * Math.sin(this.time * 0.07 + 2));
    const want: Record<"harbor" | "city" | "launch", number> = {
      harbor: here === "harbor" ? (BEDS.harbor[0] + BEDS.harbor[1] * surf) * open : 0,
      city: here === "city" ? BEDS.city * open : 0,
      launch: here === "launch" ? (BEDS.launch[0] + BEDS.launch[1] * gust) * open : 0,
    };
    for (const r of ["harbor", "city", "launch"] as const) this.beds[r]?.gain.gain.setTargetAtTime(want[r], t, 0.8);
    this.beds.launch?.filter.frequency.setTargetAtTime(1500 + 900 * gust, t, 0.6);
  }

  /** Where a called craft is: the dropship drops onto its pad, the boat comes up the channel to the quay. */
  private craftAt(id: ExtractId, s: State, y: number): P3 {
    const x = EXTRACTS.find((e) => e.id === id)!;
    const k = Math.min(1, Math.max(0, callLeft(s, id)) / (x.call ?? 1));
    if (id === "boat") return { ...boatSpot(x.x, k), y: CHANNEL.y + 0.6 };
    return { x: x.x, y, z: x.z - 2 };
  }

  /** The engines of each extraction craft, from where it is, once called. */
  private craft(s: State, play: boolean, ear: P3) {
    for (const x of EXTRACTS) {
      if (!x.call) continue;
      const left = callLeft(s, x.id);
      let c = this.crafts.get(x.id);
      if (!play || s.phase !== "play" || left < 0) {
        c?.loop.stop();
        this.crafts.delete(x.id);
        continue;
      }
      const boat = x.id === "boat";
      const want = terrainHeight(x.x, x.z) + 4.5 + 70 * Math.min(1, left / x.call);
      if (!c) {
        const y = want + 20;
        const l = boat
          ? loop({ bus: "world", brown: true, type: "lowpass", freq: 260, q: 1.6, hum: 38, pos: this.craftAt(x.id, s, y), ref: 14, send: 0.25 })
          : loop({ bus: "world", brown: true, type: "lowpass", freq: 380, q: 1.2, hum: 55, pos: this.craftAt(x.id, s, y), ref: 18, send: 0.3 });
        if (!l) continue;
        c = { loop: l, y };
        this.crafts.set(x.id, c);
      }
      c.y += (want - c.y) * 0.013;
      const t = getMixer()!.ctx.currentTime;
      c.loop.gain.gain.setTargetAtTime(left === 0 ? 0.5 : 0.4, t, 0.5);
      const at = this.craftAt(x.id, s, c.y);
      placeLoop(c.loop, at, this.occ.blocked(ear, at));
    }
  }

  /** The enemy's craft landing squads (sim/battle.ts): their engines from where they are, and the touchdown. */
  private landings(s: State, play: boolean, ear: P3) {
    const b = s.battle;
    const live = new Set<string>();
    if (b && play && s.phase === "play") {
      const t = battleClock(b);
      for (const l of b.landings) {
        const key = `${l.down}|${l.x}|${l.z}`;
        const at = landerSpot(l, t);
        if (!at) continue;
        live.add(key);
        if (t >= l.down && !this.touched.has(key)) {
          this.touched.add(key);
          sfx.touchdown(ground(l.x, l.z, 2), l.boat);
        }
        let lp = this.landers.get(key);
        if (!lp) {
          const made = l.boat
            ? loop({ bus: "world", brown: true, type: "lowpass", freq: 240, q: 1.6, hum: 36, pos: at, ref: 60, send: 0.4 })
            : loop({ bus: "world", brown: true, type: "lowpass", freq: 420, q: 1.2, hum: 52, pos: at, ref: 80, send: 0.45 });
          if (!made) continue;
          lp = made;
          this.landers.set(key, lp);
        }
        lp.gain.gain.setTargetAtTime(0.25 + 0.3 * at.burn, getMixer()!.ctx.currentTime, 0.4);
        placeLoop(lp, at, this.occ.blocked(ear, at));
      }
    }
    for (const [key, lp] of this.landers)
      if (!live.has(key)) {
        lp.stop();
        this.landers.delete(key);
      }
    if (this.touched.size > 40) this.touched.clear();
  }

  /** Footfalls and servo whine of robots walking near the listener. */
  private robotSteps(s: State, ear: P3, dt: number) {
    this.stepTokens = Math.min(4, this.stepTokens + dt * 12);
    const seen = new Set<number>();
    for (const e of s.enemies) {
      seen.add(e.id);
      const d = Math.hypot(e.pos.x - ear.x, e.pos.z - ear.z);
      const heavy = e.kind === "heavy" || e.kind === "titan";
      const last = this.steps.get(e.id);
      if (!last) {
        this.steps.set(e.id, { x: e.pos.x, z: e.pos.z, t: Math.random() * 0.3, n: 0 });
        continue;
      }
      const speed = dt > 0 ? Math.hypot(e.pos.x - last.x, e.pos.z - last.z) / dt : 0;
      last.x = e.pos.x;
      last.z = e.pos.z;
      if (d > (heavy ? 38 : 20) || e.mode === "spawning") continue;
      const flies = ENEMIES[e.kind].fly > 0;
      if (!flies && speed < 0.6) continue;
      last.t -= dt;
      if (last.t > 0) continue;
      const gap = flies ? 0.8 : e.kind === "titan" ? 0.75 : e.kind === "heavy" ? 0.55 : e.kind === "charger" ? 0.24 : 0.36;
      last.t = gap * (speed > 5 ? 0.75 : 1) * (0.9 + Math.random() * 0.2);
      if (this.stepTokens < 1) continue;
      this.stepTokens--;
      last.n++;
      sfx.step(lift(e.pos, flies ? 0.2 : 0.1), e.kind, last.n % 3 === 0);
    }
    if (this.steps.size > seen.size) for (const id of this.steps.keys()) if (!seen.has(id)) this.steps.delete(id);
  }

  /**
   * The player's own footfalls: one each stride walked on the ground (longer at a sprint, shorter
   * crouched), of what lies underfoot. None in a slide, a climb, on a cable, in the leap or down.
   */
  private footsteps(s: State) {
    const p = s.player;
    const last = this.lastFoot;
    this.lastFoot = { x: p.pos.x, z: p.pos.z };
    // The ground covered since the last frame, not the velocity: pushing into a wall moves nothing,
    // and a hitstop or slow motion moves less. A jump of more than a few metres is a teleport.
    const moved = last ? Math.hypot(p.pos.x - last.x, p.pos.z - last.z) : 0;
    const pace = Math.hypot(p.vel.x, p.vel.z);
    if (!p.onGround || p.sliding || p.mantle || p.zip || p.leap || p.downed > 0 || pace < 0.8 || moved > 3) {
      this.stride = Math.min(this.stride, 0.6);
      return;
    }
    this.stride += moved;
    const length = p.crouch ? 1.1 : p.sprinting ? 2.3 : 1.6;
    if (this.stride < length) return;
    this.stride = 0;
    this.foot ^= 1;
    sfx.footstep(footSurface(p.pos.x, p.pos.z, p.pos.y), p.crouch ? 0.4 : p.sprinting ? 1 : 0.7, this.foot);
  }

  /** Each drone pack within earshot hums from its member nearest the listener, so a pack is heard before it is seen. */
  private swarms(s: State, ear: P3, dt: number) {
    for (const [i, sq] of s.squads.entries()) {
      if (!sq.pack) continue;
      let near: (typeof s.enemies)[number] | null = null;
      let d = SWARM_FAR;
      for (const e of s.enemies) {
        if (e.squad !== i || e.mode === "spawning") continue;
        const de = Math.hypot(e.pos.x - ear.x, e.pos.z - ear.z);
        if (de < d) {
          d = de;
          near = e;
        }
      }
      const t = (this.swarmT.get(i) ?? Math.random()) - dt;
      if (near && t <= 0) sfx.swarm(lift(near.pos, 0.2));
      this.swarmT.set(i, t <= 0 ? 1 : t);
    }
  }

  /** Now and then, far off: a metal creak, machinery, gulls by the cliffs. */
  private ambience(ear: P3, dt: number) {
    this.ambT -= dt;
    if (this.ambT > 0) return;
    this.ambT = 7 + Math.random() * 9;
    const a = Math.random() * Math.PI * 2;
    const far = (d: number, dy: number) => ({ x: ear.x + Math.cos(a) * d, y: ear.y + dy, z: ear.z + Math.sin(a) * d });
    // Gulls wheel over the coastal cliffs: the highest ground in sight 60 m out.
    let cliff: P3 | null = null;
    let top = ear.y + 28;
    for (let i = 0; i < 8; i++) {
      const b = (i / 8) * Math.PI * 2;
      const x = ear.x + Math.cos(b) * 60;
      const z = ear.z + Math.sin(b) * 60;
      const h = terrainHeight(x, z);
      if (h > top) {
        top = h;
        cliff = { x, y: h + 12, z };
      }
    }
    const r = Math.random();
    // Each region keeps its own distant sounds; the gulls keep to the cliffs anywhere.
    const region = regionHere(ear).id;
    if (cliff && r < (region === "harbor" ? 0.35 : 0.45) && region !== "city") sfx.gull(cliff);
    else if (region === "harbor") {
      if (r < 0.7) sfx.buoy(far(120 + Math.random() * 80, 0));
      else sfx.groan(far(50 + Math.random() * 40, 2));
    } else if (region === "city") {
      if (r < 0.35) sfx.siren(far(200 + Math.random() * 150, 20));
      else if (r < 0.7) sfx.zap(far(25 + Math.random() * 20, 4));
      else sfx.machinery(far(60 + Math.random() * 40, 0));
    } else if (region === "launch") {
      if (r < 0.55) sfx.ping(far(60 + Math.random() * 40, 14));
      else sfx.harp(far(70 + Math.random() * 40, 30));
    } else if (r < 0.75) sfx.creak(far(35 + Math.random() * 30, 2));
    else sfx.machinery(far(80 + Math.random() * 40, 0));
  }

  /** Drops the continuous sounds (a raid ended). */
  reset() {
    for (const c of this.crafts.values()) c.loop.stop();
    this.crafts.clear();
    for (const lp of this.landers.values()) lp.stop();
    this.landers.clear();
    this.touched.clear();
    this.steps.clear();
    this.swarmT.clear();
  }

  event(e: GameEvent, s: State) {
    const p = s.player;
    const enemyAt = (id: number, dy = 1.2) => {
      const en = s.enemies.find((x) => x.id === id);
      return en ? lift(en.pos, dy) : undefined;
    };
    switch (e.t) {
      case "impact":
        if (this.impactT > 0) break;
        this.impactT = 0.06;
        {
          // Above the ground it struck something built; on the ground, whatever the ground is.
          const built = e.pos.y > terrainHeight(e.pos.x, e.pos.z) + 0.2;
          const under = built ? "hard" : footSurface(e.pos.x, e.pos.z, e.pos.y);
          sfx.impact(e.pos, under !== "sand" && under !== "dirt");
        }
        break;
      case "shot":
        sfx.shot(e.weapon);
        break;
      case "hit":
        if (!e.ally) sfx.hit(e.crit, e.shield, e.flank === "back" || e.flank === "ambush", e.blocked);
        break;
      case "allyShot":
        sfx.allyShot(e.from);
        break;
      case "shipCalled":
      case "shipLanded":
        sfx.banner();
        break;
      case "shipWave": {
        const w = EXTRACTS.find((x) => x.id === e.id)?.waves;
        if (w) sfx.spawn({ x: w.x, y: terrainHeight(w.x, w.z) + 1.5, z: w.z });
        break;
      }
      case "allyDown":
        sfx.allyDown();
        break;
      case "allyUp":
        sfx.allyUp();
        break;
      case "plateBreak":
        sfx.plateBreak(e.tier);
        break;
      case "shieldBreak":
        sfx.shieldBreak(e.tier);
        break;
      case "kill":
        if (!e.ally) sfx.kill(e.crit);
        else sfx.wreck(lift(e.pos, 0.8));
        sfx.collapse(lift(e.pos, -0.5), e.kind === "heavy" || e.kind === "titan");
        break;
      case "stagger":
        sfx.stagger(enemyAt(e.id), e.interrupted);
        break;
      case "hurt":
        if (e.shieldBroke) sfx.myShieldBreak();
        else sfx.hurt(e.shield);
        break;
      case "dry":
        sfx.dry(p.weapons[p.slot]?.kind);
        break;
      case "reload":
        sfx.reload(e.time, p.weapons[p.slot]?.kind);
        break;
      case "reloaded":
        sfx.reloaded(p.weapons[p.slot]?.kind);
        break;
      case "slide":
        sfx.slide();
        break;
      case "jump":
        sfx.jump();
        break;
      case "mantle":
        sfx.mantle();
        break;
      case "climb":
        sfx.climb(e.rise);
        break;
      case "climbTop":
        sfx.climbTop();
        break;
      case "slideJump":
        sfx.slideJump(e.speed);
        break;
      case "zipOn":
        sfx.zipOn();
        break;
      case "zipOff":
        sfx.zipOff(e.cut);
        break;
      case "land":
        sfx.land(e.speed);
        // Both boots on what is underfoot, so a landing on gravel crunches and on a deck rings.
        sfx.footstep(footSurface(p.pos.x, p.pos.z, p.pos.y), Math.min(1, 0.5 + e.speed * 0.05), 0);
        this.stride = 0;
        break;
      case "pickup":
        if (e.kind === "shard") sfx.shard();
        else sfx.pickup(e.rarity);
        break;
      case "binOpen":
        sfx.bin();
        break;
      case "tactical":
        sfx.tactical();
        break;
      case "tacticalMiss":
      case "leapBlocked":
        sfx.tacticalMiss();
        break;
      case "ultReady":
        sfx.ultReady();
        break;
      case "leap":
        sfx.leap();
        break;
      case "leapLand":
        sfx.leapLand();
        break;
      case "healStart":
        sfx.heal(e.kind);
        break;
      case "healDone":
        sfx.healDone();
        break;
      case "telegraph": {
        const en = s.enemies.find((x) => x.id === e.id);
        if (en && Math.hypot(en.pos.x - p.pos.x, en.pos.z - p.pos.z) < 45) sfx.telegraph(en.kind === "titan" || en.kind === "heavy", lift(en.pos, 1.2));
        break;
      }
      case "stompTelegraph":
        sfx.telegraph(true, enemyAt(e.id, 2));
        break;
      case "enemyFire": {
        const en = s.enemies.find((x) => x.id === e.id);
        // Fire between the factions past a stone's throw is heard as a distant firefight (see FACTION).
        if (e.foe && Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z) > 50) sfx.farFire(e.pos, en?.kind);
        else sfx.enemyFire(e.pos, en?.kind);
        break;
      }
      case "fall":
        sfx.collapse(lift(e.pos, -0.5), e.kind === "heavy");
        break;
      case "lunge":
        sfx.lunge(enemyAt(e.id));
        break;
      case "spawn":
        sfx.spawn(lift(e.pos, 1));
        break;
      case "stomp":
        sfx.stomp(ground(e.x, e.z));
        break;
      case "suspect":
        sfx.suspect();
        break;
      case "engage":
        sfx.engage();
        break;
      case "poiStart":
      case "poiClear":
        sfx.banner();
        break;
      case "reinforce":
        sfx.reinforce();
        sfx.arrive(ground(e.x, e.z, 2), false);
        break;
      case "siegeWarn":
        sfx.reinforce();
        break;
      case "siegeLand":
        sfx.arrive(ground(e.x, e.z, 2), false);
        break;
      case "raiders":
        sfx.raiders();
        sfx.arrive(ground(e.x, e.z, 2), true);
        break;
      case "coreStart":
        sfx.alarm();
        break;
      case "landing":
        sfx.landing(ground(e.x, e.z, e.boat ? 2 : 60), e.boat);
        break;
      case "squadOut":
        if (e.gate) sfx.gate(ground(e.x, e.z, 2));
        else sfx.depotOut(ground(e.x, e.z, 2));
        break;
      case "nodeThreat":
        sfx.threat();
        break;
      case "coreTaken":
        sfx.coreTaken();
        break;
      case "coreShielded":
        sfx.locked();
        break;
      case "depotOn":
        sfx.depotOn();
        break;
      case "deposit":
        sfx.deposit();
        break;
      case "leaveStart":
        // Same family as 倉庫へ送る: committing at the 中継ボックス.
        sfx.deposit();
        break;
      case "leaveCancel":
        sfx.tacticalMiss();
        break;
      case "searchStart":
        sfx.search();
        break;
      case "careDrop":
        sfx.careDrop(ground(e.x, e.z, 40));
        break;
      case "careLand":
        sfx.careLand(ground(e.x, e.z));
        break;
      case "down":
        sfx.down();
        break;
      case "revive":
        sfx.revive();
        break;
      case "titanDown":
        sfx.victory();
        break;
      case "done":
        // 生還 SE plays once in finish() as extracted(); avoid a double with victory().
        break;
    }
  }
}
