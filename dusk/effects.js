// What the run's gun parts (dusk/forms.js) look like in the world: the shots, what they leave on a
// robot, and the gates, where the same effects play on two small robots before the part is picked.
import * as T from "three";
import { unit } from "./ai.js";
import { forms, perch } from "./forms.js";
import { dismantle, tie, tight } from "./parts.js";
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
  function boom(k, at, size, ground = 0) {
    const core = new T.Mesh(ball, new T.MeshBasicMaterial({ color: new T.Color(forms[k].colour).multiplyScalar(3), transparent: true, depthWrite: false, toneMapped: false, blending: T.AdditiveBlending }));
    core.position.copy(at);
    add(core, 0.3, (m, s) => {
      m.scale.setScalar(size * (1 - s ** 3));
      m.material.opacity = 0.9 * s;
    });
    const ring = new T.Mesh(hoop, core.material);
    ring.position.set(at.x, ground + 0.06, at.z);
    ring.rotation.x = -Math.PI / 2;
    add(ring, 0.3, (m, s) => m.scale.setScalar(size * 2.1 * (1 - s ** 2)));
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
  // A line let go at one end: it shrinks back to the other.
  function whip(mat, a, b) {
    const m = rodOf(mat, a, b, 0.07);
    add(m, 0.28, (m, s) => {
      const from = b.clone().lerp(a, s);
      m.position.lerpVectors(from, b, 0.5);
      m.scale.set(0.07 * s, Math.max(0.01, from.distanceTo(b)), 0.07 * s);
    });
  }
  return { beam, bolt, boom, whip, update, clear };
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

// The line that holds two robots together (dusk/parts.js), arched over their heads and seen through
// whatever stands between: burning while it holds, pale from the end that was hit while the other is
// still to come, gone while parted, and growing back in from both ends as it is about to be whole again.
const links = 12;
export function ropes(scene, fx, sparks) {
  const glow = (colour, force) =>
    new T.MeshBasicMaterial({ color: new T.Color(colour).multiplyScalar(force), toneMapped: false, depthTest: false, transparent: true });
  const hot = glow(0xff4a1e, 1.9),
    pale = glow(0xffe2a0, 2.2);
  const made = [];
  const head = (e) => new V(e.x, e.y + e.h + 0.12, e.z);
  // The point a share of the way along, above the straight line by the arch.
  const arch = (a, b, f) => {
    const q = a.clone().lerp(b, f);
    q.y += 4 * f * (1 - f) * Math.min(1.3, 0.35 + 0.1 * a.distanceTo(b));
    return q;
  };
  const lay = (m, a, b, w) => {
    const v = b.clone().sub(a);
    m.visible = true;
    m.position.lerpVectors(a, b, 0.5);
    m.scale.set(w, v.length() * 1.04, w);
    m.quaternion.setFromUnitVectors(up, v.normalize());
  };
  const shown = (b) => b && b.pair.every((e) => e.hp > 0 && e.state !== "landing");
  return {
    update(bonds = [], t) {
      while (made.length < bonds.length) {
        const group = { line: [], ends: [new T.Mesh(ball, hot), new T.Mesh(ball, hot)] };
        for (let i = 0; i < links; i++) group.line.push(new T.Mesh(rod, hot));
        for (const m of [...group.line, ...group.ends]) (m.renderOrder = 5), scene.add(m);
        made.push(group);
      }
      made.forEach(({ line, ends }, i) => {
        const b = bonds[i];
        for (const m of [...line, ...ends]) m.visible = false;
        if (!shown(b)) return;
        const [p, q] = b.pair.map(head);
        const whole = tight(b, t),
          weak = b.hit.map((h) => whole && t - h < tie.window),
          // How far in from each end it has grown back.
          grown = whole ? 1 : 1 - (b.open - t) / 1.2;
        if (grown <= 0) return;
        ends.forEach((m, k) => {
          m.visible = true;
          m.material = weak[k] ? pale : hot;
          m.position.copy(k ? q : p);
          m.scale.setScalar(whole ? 0.13 + 0.03 * Math.sin(t * 9) : 0.08);
        });
        line.forEach((m, k) => {
          const half = k < links / 2 ? 0 : 1,
            out = half ? links - 1 - k : k;
          if (out / (links / 2) >= grown) return;
          m.material = weak[half] ? pale : hot;
          lay(m, arch(p, q, k / links), arch(p, q, (k + 1) / links), whole ? (weak[half] ? 0.03 : 0.055) : 0.025);
        });
      });
    },
    snap(pair) {
      const [p, q] = pair.map(head),
        mid = arch(p, q, 0.5);
      for (const end of [p, q]) fx.whip(hot, mid, end);
      sparks.burst(mid, "kill", true);
      sparks.burst(p, "break", true);
      sparks.burst(q, "break", true);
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
