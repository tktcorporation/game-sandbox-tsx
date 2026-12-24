// What the run's gun parts (dusk/forms.js) look like in the world: the shots, what they leave on a
// robot, and the gates, where the same effects play on two small robots before the part is picked.
import * as T from "three";
import { unit } from "./ai.js";
import { forms, perch } from "./forms.js";
import { cell, dismantle, heart, open } from "./parts.js";
import { robot } from "./robot.js";

const V = T.Vector3,
  up = new V(0, 1, 0);
const rod = new T.CylinderGeometry(1, 1, 1, 6),
  ball = new T.IcosahedronGeometry(1, 2),
  shard = new T.ConeGeometry(1, 1, 5),
  hoop = new T.RingGeometry(0.86, 1, 48);
const bright = new Map();
// A part's own light. `force` is how far past white it burns.
const light = (k, force = 2.4) => {
  const key = k + force;
  if (!bright.has(key))
    bright.set(key, new T.MeshBasicMaterial({ color: new T.Color(forms[k].colour).multiplyScalar(force), toneMapped: false }));
  return bright.get(key);
};
const ice = new T.MeshStandardMaterial({ color: 0xdff8ff, emissive: 0x3fb6e0, emissiveIntensity: 0.55, roughness: 0.12, transparent: true, opacity: 0.72 });

export function effects(scene, sparks) {
  let live = [];
  function add(mesh, life, step) {
    Object.assign(mesh, { life, full: life, step });
    scene.add(mesh);
    live.push(mesh);
    return mesh;
  }
  function rodOf(mat, a, b, width) {
    const v = b.clone().sub(a),
      m = new T.Mesh(rod, mat);
    m.position.lerpVectors(a, b, 0.5);
    m.scale.set(width, Math.max(0.01, v.length()), width);
    m.quaternion.setFromUnitVectors(up, v.normalize());
    return m;
  }
  const thin = (m, s) => ((m.scale.x = m.scale.z = m.width * s), 0);
  // A straight shot that thins out as it fades.
  function beam(k, a, b, width, life = 0.12) {
    const m = rodOf(light(k), a, b, width);
    m.width = width;
    add(m, life, thin);
  }
  // A bolt: the line between two points, broken sideways, drawn again on every frame it lives.
  function bolt(k, a, b, width = 0.05, life = 0.2) {
    const n = Math.max(3, Math.min(9, Math.round(a.distanceTo(b) / 0.8)));
    let from = a;
    for (let i = 1; i <= n; i++) {
      const to = a.clone().lerp(b, i / n);
      if (i < n) to.add(new V().randomDirection().multiplyScalar(Math.min(0.32, width * 9)));
      const m = rodOf(light(k, 3), from, to, width);
      m.width = width;
      add(m, life * (0.6 + 0.4 * Math.random()), thin);
      from = to;
    }
  }
  // A ball of light that opens and is gone, with a ring along the ground.
  function boom(k, at, size, ground = 0, life = 0.3, shards = true) {
    const core = new T.Mesh(ball, new T.MeshBasicMaterial({ color: new T.Color(forms[k]?.colour ?? k).multiplyScalar(3), transparent: true, depthWrite: false, toneMapped: false, blending: T.AdditiveBlending }));
    core.position.copy(at);
    add(core, life, (m, s) => {
      m.scale.setScalar(size * (1 - s ** 3));
      m.material.opacity = 0.9 * s;
    });
    const ring = new T.Mesh(hoop, core.material);
    ring.position.set(at.x, ground + 0.06, at.z);
    ring.rotation.x = -Math.PI / 2;
    add(ring, life, (m, s) => m.scale.setScalar(size * 2.1 * (1 - s ** 2)));
    if (!shards) return;
    sparks.burst(at, "kill", false);
    if (size > 1) sparks.burst(at, "kill", true);
  }
  function update(dt) {
    for (const m of live) {
      // Whatever a frame's length, a shot is drawn at least once.
      if (m.seen) m.life -= dt;
      m.seen = true;
      if (m.life <= 0) scene.remove(m);
      else m.step(m, m.life / m.full);
    }
    live = live.filter((m) => m.life > 0);
  }
  function clear() {
    for (const m of live) scene.remove(m);
    live = [];
  }
  return { beam, bolt, boom, update, clear };
}

// What a robot wears: bombs where the shots landed, and ice once it is cold.
export function dress(actor, e, t) {
  const n = e.stuck?.length || 0,
    chill = e.hp > 0 ? e.chill || 0 : 0;
  if (!actor.worn && !n && !chill) return;
  const worn = (actor.worn ??= { bombs: [], shards: null });
  const s = actor.scale;
  while (worn.bombs.length < n) {
    const m = new T.Mesh(ball, light("blast", 1.3));
    actor.add(m);
    worn.bombs.push(m);
  }
  worn.bombs.forEach((m, i) => {
    const at = e.stuck?.[i];
    m.visible = !!at;
    if (!at) return;
    m.position.set(at.right / s.x, at.up / s.y, -at.forward / s.z);
    // The fuller, the larger and the quicker they beat.
    m.scale.setScalar((0.055 + 0.012 * n) * (1 + 0.28 * Math.sin(t * (8 + 4 * n) + i)));
  });
  if (chill && !worn.shards) {
    worn.shards = new T.Group();
    for (let i = 0; i < 11; i++) {
      const m = new T.Mesh(shard, ice),
        a = i * 2.4,
        r = i < 7 ? 0.42 : 0.3;
      m.position.set(Math.cos(a) * r, i < 7 ? 0.12 : 0.55 + 0.17 * (i - 7), Math.sin(a) * r);
      m.scale.set(0.11, i < 7 ? 0.62 : 0.36, 0.11);
      m.rotation.set(Math.sin(a) * 0.6, 0, -Math.cos(a) * 0.6);
      worn.shards.add(m);
    }
    actor.add(worn.shards);
  }
  if (worn.shards) {
    const cold = e.frozen > t ? 1 : chill * 0.35;
    worn.shards.visible = cold > 0.05;
    worn.shards.scale.setScalar(Math.max(0.05, cold));
  }
}

// A power cell over a robot's head (dusk/cells.js). Shut, a small dark pod. Open, it swells to the size a
// shot can meet, from ember to white, light falling into it from all round; its line reaches for the
// player and the ground it is about to burst on is ringed. It is drawn where it is, so whatever hides the
// robot's body leaves it in sight.
const motes = 10;
export function cells(scene, fx, sparks) {
  const paint = (colour, force, more = {}) => new T.MeshBasicMaterial({ color: new T.Color(colour).multiplyScalar(force), toneMapped: false, ...more });
  const glass = { transparent: true, depthWrite: false, blending: T.AdditiveBlending };
  const steel = new T.MeshStandardMaterial({ color: 0x1b2733, roughness: 0.5, metalness: 0.7 }),
    ember = paint(0xff5521, 1.4),
    white = paint(0xfff1cf, 3),
    mote = paint(0xffb066, 2.2),
    ray = paint(0xff3a12, 2.4, { ...glass, opacity: 0.75 }),
    floor = paint(0xff3a12, 1.8, { ...glass, opacity: 0.85, side: T.DoubleSide }),
    burn = paint(0xff3a12, 1, { ...glass, opacity: 0.2, side: T.DoubleSide });
  const disc = new T.CircleGeometry(1, 48),
    band = new T.TorusGeometry(1, 0.13, 6, 28),
    cold = new T.Color(0xff5521).multiplyScalar(1.3),
    hot = new T.Color(0xffe9b8).multiplyScalar(3);
  const made = new Map();
  function build() {
    const at = new T.Group(),
      add = (geo, mat) => {
        const m = new T.Mesh(geo, mat);
        at.add(m);
        return m;
      };
    const own = { at, stem: add(rod, steel), pod: add(ball, steel), slit: add(band, ember) };
    own.orb = add(ball, paint(0xff5521, 1.3));
    own.haze = add(ball, paint(0xff5521, 1.2, { ...glass, opacity: 0.35 }));
    own.rings = [add(band, ember), add(band, ember)];
    own.motes = Array.from({ length: motes }, () => add(rod, mote));
    own.line = new T.Mesh(rod, ray);
    own.ring = new T.Mesh(hoop, floor);
    own.pool = new T.Mesh(disc, burn);
    for (const m of [own.ring, own.pool]) m.rotation.x = -Math.PI / 2;
    scene.add(at, own.line, own.ring, own.pool);
    return own;
  }
  const hide = (own) => [own.at, own.line, own.ring, own.pool].forEach((m) => (m.visible = false));
  return {
    update(g, t) {
      for (const [e, own] of made)
        if (!g.enemies.includes(e)) {
          scene.remove(own.at, own.line, own.ring, own.pool);
          made.delete(e);
        }
      for (const e of g.enemies) {
        if (!e.cell) continue;
        if (!made.has(e)) made.set(e, build());
        const own = made.get(e);
        hide(own);
        if (e.hp <= 0 || e.cell.state === "gone" || e.state === "landing") continue;
        own.at.visible = true;
        const v = heart(e),
          lit = open(e),
          held = e.frozen > t,
          u = lit ? (held ? own.last ?? 1 : 1 - e.warn / cell.wind) : 0;
        own.last = u;
        own.at.position.set(v.x, v.y, v.z);
        own.at.rotation.y = e.yaw;
        const low = e.y + e.h - 0.1 - v.y;
        own.stem.position.y = low / 2;
        own.stem.scale.set(0.035, -low, 0.035);
        own.pod.visible = own.slit.visible = !lit;
        own.pod.scale.setScalar(0.15);
        own.slit.scale.setScalar(0.15);
        for (const m of [own.orb, own.haze, ...own.rings, ...own.motes]) m.visible = lit;
        if (!lit) continue;
        const grown = 1 - (1 - Math.min(1, u * 1.6)) ** 2,
          beat = 1 + (0.05 + 0.1 * u) * Math.sin(t * (10 + 30 * u)),
          size = (0.2 + 0.24 * grown) * beat;
        own.orb.scale.setScalar(size);
        own.orb.material.color.lerpColors(cold, hot, e.flash > 0 ? 1 : u ** 2);
        own.haze.scale.setScalar(size * (1.5 + 0.5 * u));
        own.rings.forEach((m, i) => {
          m.scale.setScalar(size * 1.35);
          m.rotation.set(t * (3 + 5 * u) + i * 1.6, t * 2 * (i ? -1 : 1), 0);
        });
        own.motes.forEach((m, i) => {
          const f = 1 - ((t * (1.1 + u) + i / motes) % 1),
            a = i * 2.4,
            b = Math.sin(i * 5.1) * 0.9,
            r = size + 1.5 * f;
          m.position.set(Math.cos(a) * Math.cos(b) * r, Math.sin(b) * r, Math.sin(a) * Math.cos(b) * r);
          m.scale.set(0.014, 0.16 + 0.2 * f, 0.014);
          m.quaternion.setFromUnitVectors(up, m.position.clone().normalize());
        });
        if (!e.aim || held) continue;
        const set = e.warn <= cell.lock,
          to = new V(e.aim.x, e.aim.y - 0.35, e.aim.z),
          from = new V(v.x, v.y, v.z),
          l = to.clone().sub(from);
        own.line.visible = own.ring.visible = own.pool.visible = true;
        own.line.position.lerpVectors(from, to, 0.5);
        const w = set ? 0.05 : 0.006 + 0.016 * u;
        own.line.scale.set(w, l.length(), w);
        own.line.quaternion.setFromUnitVectors(up, l.normalize());
        const y = Math.max(0, e.aim.y - 1.4) + 0.07;
        own.ring.position.set(e.aim.x, y, e.aim.z);
        own.pool.position.set(e.aim.x, y - 0.01, e.aim.z);
        own.ring.scale.setScalar(cell.splash);
        own.pool.scale.setScalar(cell.splash * (set ? 1 : u));
      }
    },
    // The heavy shot itself, and where it lands.
    shell({ x, y, z, from }) {
      const at = new V(x, y, z);
      fx.beam("blast", new V(from.x, from.y, from.z), at, 0.16, 0.22);
      // It lands about the player's own feet: shards that close would fill the screen, so they rise from
      // the edge of the ring.
      const ground = Math.max(0, y - 1.4);
      fx.boom("blast", at, cell.splash * 0.75, ground, 0.4, false);
      for (let a = 0; a < 8; a++)
        sparks.burst(new V(x + cell.splash * Math.cos(a * 0.785), ground + 0.1, z + cell.splash * Math.sin(a * 0.785)), "shot", false);
    },
    // The cell shot open: its light goes out to everyone it reaches.
    erupt({ x, y, z, enemy, to }) {
      const at = new V(x, y, z);
      fx.boom(0xff9a3d, at, 3.1, enemy.y, 0.5);
      for (const e of to) fx.bolt("split", at, new V(e.x, e.y + e.h * 0.55, e.z), 0.07, 0.34);
      for (let i = 0; i < 3; i++) sparks.burst(at, "break", true);
    },
    clear() {
      for (const own of made.values()) scene.remove(own.at, own.line, own.ring, own.pool);
      made.clear();
    },
  };
}

// The stolen limbs, each the robot's own piece, floating beside the player's view.
export function crew(scene) {
  let held = [],
    owner;
  const place = new V();
  function add(c, from) {
    const loose = robot(c.type, false, true).shed(c.part) ?? new T.Group();
    loose.traverse((o) => {
      if (o.isMesh) o.castShadow = false;
    });
    const halo = new T.Mesh(hoop, light("thief", 2));
    // Behind the piece, facing the player: this one is on their side.
    halo.position.z = 0.22;
    const seat = new T.Group();
    // Whatever joint it hung from, the piece turns about its own middle, muzzle forward.
    loose.position.set(0, 0, 0);
    loose.rotation.set(c.part === "gun" ? Math.PI / 2 : 0, 0, 0);
    // All of one size beside the view, whatever they were on the robot.
    let box = new T.Box3().setFromObject(loose);
    loose.scale.multiplyScalar(0.36 / Math.max(0.01, ...box.getSize(new V()).toArray()));
    box = new T.Box3().setFromObject(loose);
    loose.position.sub(box.getCenter(new V()));
    seat.add(loose, halo);
    seat.halo = halo;
    if (from) seat.position.copy(from);
    seat.fresh = !from;
    seat.kick = 0;
    scene.add(seat);
    held.push(seat);
  }
  return {
    update(p, t, dt, from) {
      const list = p?.crew ?? [];
      if (owner !== list) {
        for (const h of held) scene.remove(h);
        held = [];
        owner = list;
      }
      while (held.length < list.length) add(list[held.length], held.length === list.length - 1 ? from : null);
      held.forEach((h, i) => {
        place.copy(perch(p, i));
        place.y += 0.05 * Math.sin(t * 2.2 + i * 1.7);
        if (h.fresh) h.position.copy(place);
        h.fresh = false;
        h.position.lerp(place, 1 - Math.exp(-9 * dt));
        h.kick *= Math.exp(-12 * dt);
        h.rotation.set((p.pitch || 0) + h.kick * 0.35, p.yaw || 0, 0, "YXZ");
        h.halo.scale.setScalar(0.12 + 0.06 * h.kick);
      });
    },
    shoot(i) {
      if (held[i]) held[i].kick = 1;
    },
    seat: (i) => held[i]?.position,
  };
}

// A gate: a frame in its part's colour and, inside it, two small robots the part is shown on, over
// and over, with the effects of the fight itself.
const round = 2.8;
export function gate(scene, fx) {
  const door = new T.Group(),
    paint = new T.MeshBasicMaterial({ toneMapped: false });
  for (const [x, y, w, h] of [
    [-1.3, 1.4, 0.12, 2.8],
    [1.3, 1.4, 0.12, 2.8],
    [0, 2.86, 3.1, 0.16],
    [0, 2.5, 2.6, 0.07],
  ]) {
    const post = new T.Mesh(new T.BoxGeometry(w, h, 0.12), paint);
    post.position.set(x, y, 0);
    door.add(post);
  }
  const pool = new T.Mesh(new T.CircleGeometry(1.7, 40), new T.MeshBasicMaterial({ transparent: true, opacity: 0.28, depthWrite: false, blending: T.AdditiveBlending }));
  pool.rotation.x = -Math.PI / 2;
  pool.position.y = 0.04;
  // The shots come from a small muzzle in front of the frame.
  const nose = new T.Mesh(new T.ConeGeometry(0.09, 0.3, 8), paint);
  nose.rotation.x = -Math.PI / 2;
  door.add(pool, nose);
  const stage = new T.Group();
  stage.scale.setScalar(0.68);
  door.add(stage);
  door.visible = false;
  scene.add(door);
  let k,
    cast = [],
    shot = 0,
    begun = -9,
    stolen;
  const muzzle = new V();
  const world = (x, y, z) => door.localToWorld(new V(x, y, z));
  const chest = ({ e }, y = 1.08) => stage.localToWorld(new V(e.x, y, e.z));
  function reset(t) {
    if (!cast.length)
      cast = [0, 1].map(() => {
        const actor = robot("Sentinel", true, true);
        actor.traverse((o) => (o.castShadow = false));
        stage.add(actor);
        return { e: dismantle(unit({ type: "Sentinel", x: 0, z: 0, yaw: Math.PI })), actor };
      });
    // Two in a row for the shot that goes through, side by side for the rest.
    const spots = k === "lance" ? [[-0.25, 0.55], [0.25, -1.25]] : [[-0.72, 0], [0.72, 0]];
    cast.forEach(({ e }, i) => Object.assign(e, { x: spots[i][0], z: spots[i][1], lost: [], stuck: [], chill: 0, frozen: 0 }));
    if (stolen) scene.remove(stolen);
    stolen = null;
    begun = t;
    shot = 0;
  }
  const lose = (one, part, burst) => {
    if (one.e.lost.includes(part)) return;
    const at = chest(one, part === "head" ? 1.6 : 1);
    one.e.lost.push(part);
    burst(at, "kill", false);
  };
  function pull(n, t, burst) {
    const [a, b] = cast,
      at = chest(a),
      other = chest(b);
    a.e.flash = 0.12;
    if (k === "split") {
      for (const x of [-0.95, 0, 0.95]) fx.beam(k, muzzle, world(x * 1.05, 0.75, -0.9), 0.018);
      b.e.flash = 0.12;
      if (n === 4) lose(a, "gun", burst), lose(b, "gun", burst);
    } else if (k === "lance") {
      const far = at.clone().sub(muzzle).multiplyScalar(2.6).add(muzzle);
      fx.beam(k, muzzle, far, 0.045, 0.2);
      b.e.flash = 0.12;
      if (n === 4) lose(a, "gun", burst), lose(b, "head", burst);
    } else {
      fx.beam(k, muzzle, at, 0.014);
      if (k === "arc") {
        fx.bolt(k, at, other, 0.016);
        b.e.flash = 0.12;
        if (n === 4) lose(b, "gun", burst);
      }
      if (k === "blast") {
        a.e.stuck.push({ right: 0.24 * Math.cos(n * 2.1), up: 0.85 + 0.13 * n, forward: 0.3 });
        if (n === 5) {
          a.e.stuck = [];
          fx.boom(k, at, 0.85, door.position.y);
          lose(a, "gun", burst), lose(a, "head", burst), lose(b, "gun", burst);
        }
      }
      if (k === "frost") {
        a.e.chill = Math.min(1, a.e.chill + 0.27);
        if (a.e.chill >= 1 && !a.e.frozen) (a.e.frozenAt = t), (a.e.frozen = Infinity);
        if (n === 5) lose(a, "gun", burst), lose(a, "head", burst);
      }
      if (k === "thief" && n === 2) {
        const piece = (stolen = a.actor.shed("gun"));
        lose(a, "gun", burst);
        piece.scale.multiplyScalar(0.9);
        scene.add(piece);
        piece.rise = t;
        piece.from = piece.position.clone();
      }
    }
  }
  return (at, opened, t, dt, burst) => {
    door.visible = !!at;
    if (!at) {
      if (stolen) scene.remove(stolen);
      stolen = null;
      k = null;
      return;
    }
    const grown = Math.min(1, (t - opened) / 0.35);
    door.position.set(at.x, 0, at.z);
    door.rotation.y = at.yaw;
    door.scale.set(1, 0.05 + 0.95 * (1 - (1 - grown) ** 3), 1);
    door.updateMatrixWorld(true);
    if (k !== at.form) {
      k = at.form;
      paint.color.set(forms[k].colour).multiplyScalar(1.7);
      pool.material.color.set(forms[k].colour);
      reset(t);
    }
    if (t - begun > round) reset(t);
    nose.position.set(0, 0.62, 1.9);
    muzzle.copy(world(0, 0.62, 1.72));
    const beat = t - begun - 0.35;
    if (shot < 6 && beat > shot * 0.24) pull(shot++, t, burst);
    if (stolen) {
      const u = Math.min(1, (t - stolen.rise) / 0.4);
      stolen.position.lerpVectors(stolen.from, world(-0.1, 2.05, 0.7), u);
      stolen.rotation.set(Math.PI / 2, at.yaw, 0, "YXZ");
      if (u === 1 && t > (stolen.next ?? 0)) {
        stolen.next = t + 0.3;
        fx.beam(k, stolen.position, chest(cast[1]), 0.016);
        cast[1].e.flash = 0.12;
        if (beat > 1.7) lose(cast[1], "gun", burst);
      }
    }
    for (const { e, actor } of cast) {
      e.flash = Math.max(0, (e.flash || 0) - dt);
      actor.update(e, e.frozen ? e.frozenAt : t);
      dress(actor, e, e.frozen ? 0 : t);
    }
  };
}
