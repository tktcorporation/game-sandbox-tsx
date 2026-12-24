import { guidance } from "./guidance.js";
import { garage } from "./garage.js";
import { currentLink, linkRules } from "./link.js";
import * as T from "three";
import { town } from "./town.js";
import { atmosphere, glow } from "./atmosphere.js";
import { robot } from "./robot.js";
import { hands } from "./hands.js";
import { castle, works } from "./districts-geometry.js";
import { castleBoxes, industrialBoxes, stationBoxes, advancing } from "./front.js";
import { junctions, locations, options } from "./junctions.js";
import { sites } from "./raid.js";
import { tuning } from "./sim.js";
import { lineClear } from "./combat.js";
import { sparks } from "./sparks.js";
import { unit, rush } from "./ai.js";
import { shapes } from "./parts.js";
import { cells, crew, dress, effects, gate } from "./effects.js";
import { forms } from "./forms.js";

const V = T.Vector3;
export function view(renderer, settings) {
  const scene = new T.Scene(),
    cam = new T.PerspectiveCamera(65, 1, 0.035, 300);
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.info.autoReset = false;
  const sky = atmosphere(scene, settings, stationBoxes.south);
  const showSouth = town(scene, stationBoxes);
  const guide = guidance(scene);
  const draw = hands();
  let actors = [],
    fx = [],
    scrap = [],
    run = 0,
    hero,
    pose;
  const flash = new T.PointLight(0x74efff, 0, 6),
    edge = new T.DirectionalLight(0xbadaff, 1.28);
  edge.position.set(2, 5, 6);
  scene.add(flash, edge);
  const bay = garage(scene, cam, edge, flash);
  const showroom = new Map();
  const beacons = [...sites, ...junctions].map((site, i) => {
    const group = new T.Group();
    group.position.set(site.x, 0, site.z);
    const mat = new T.MeshBasicMaterial({ color: new T.Color(0.08, 2.7, 3.5) });
    const r = i >= 2 ? 4 : 3;
    const ring = new T.Mesh(new T.RingGeometry(r - 0.085, r, 84), mat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.03;
    group.add(ring);
    const crystal = new T.Mesh(new T.OctahedronGeometry(i === 2 ? 1 : 0.55), mat.clone());
    crystal.material.transparent = true;
    crystal.material.depthWrite = false;
    crystal.position.y = 1.8;
    group.add(crystal);
    const frame = new T.Mesh(
      new T.IcosahedronGeometry(i === 2 ? 1.35 : 0.84),
      new T.MeshBasicMaterial({ color: 0x83ffff, wireframe: true }),
    );
    group.add(frame);
    const beam = new T.Mesh(
      new T.CylinderGeometry(0.046, 0.23, 27, 12),
      new T.MeshBasicMaterial({
        color: 0x55ffff,
        transparent: true,
        opacity: 0.38,
        depthWrite: false,
        blending: T.AdditiveBlending,
      }),
    );
    beam.position.y = 13.5;
    group.add(beam);
    const halo = glow(group, 0, 1.7, 0, 6, 0x12ffff, 0.75);
    const lamp = new T.PointLight(0x28ffff, 13, 5);
    lamp.position.y = 1.8;
    group.add(lamp);
    const arc = new T.Mesh(
      new T.RingGeometry(r - 0.24, r - 0.1, 96),
      new T.MeshBasicMaterial({ color: new T.Color(0.05, 2, 1.4), depthWrite: false }),
    );
    arc.rotation.x = -Math.PI / 2;
    arc.position.y = 0.05;
    group.add(arc);
    const wave = new T.Mesh(
      new T.RingGeometry(0.86, 1, 72),
      new T.MeshBasicMaterial({
        color: new T.Color(3, 0.29, 0.065),
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
      }),
    );
    wave.rotation.x = -Math.PI / 2;
    wave.position.y = 0.12;
    group.add(wave);
    scene.add(group);
    return (t, g) => {
      group.visible = !!g && (advancing(g) ? options(g).includes(i-3) : i < 3) && g.progress[i] < 1;
      if (!group.visible) return;
      const {x,z} = i < 3 ? site : locations(g)[i-3];
      group.position.set(x, 0, z);
      const fade = g ? T.MathUtils.smoothstep(Math.hypot(g.p.x - x, g.p.z - z), 1.6, 7) : 1;
      crystal.material.opacity = 0.055 + 0.87 * fade;
      halo.material.opacity = 0.03 + 0.57 * fade;
      beam.material.opacity = 0.02 + 0.26 * fade;
      frame.material.transparent = true;
      frame.material.opacity = 0.11 + 0.82 * fade;

      const phase = g.progress[i],
        alert = i === 2 && g.pulseAt > t;
      arc.geometry.setDrawRange(0, Math.floor(phase * 96) * 6);
      arc.rotation.z = t * 0.35;
      wave.visible = alert;
      if (alert) {
        const remaining = (g.pulseAt - t) / tuning.pulseDelay;
        wave.scale.setScalar(0.15 + remaining * r);
        wave.material.opacity = 0.55 + 0.42 * Math.cos(remaining * 8 * Math.PI);
      }
      mat.color.setRGB(...(alert ? [2.8, 0.16, 0.03] : [0.08, 2.7, 3.5]));
      lamp.color.setHex(alert ? 0xff5522 : 0x28ffff);
      lamp.intensity = 13 + phase * 8 + phase * 7 * Math.sin(14 * t);
      frame.position.y = crystal.position.y = 1.75 + 0.14 * Math.sin(t * 2);
      frame.rotation.set(t * 0.3, t + phase * 8, 0);
      crystal.rotation.y = -t;
    };
  });
  const node = new T.Group(),
    radius = linkRules.radius;
  const gold = new T.MeshBasicMaterial({ color: 0xffcd57, toneMapped: false });
  const border = new T.MeshBasicMaterial({ color: 0x321512 });
  const hoop = new T.Mesh(new T.RingGeometry(radius * 0.78, radius, 48), gold);
  const rim = new T.Mesh(new T.RingGeometry(radius * 0.68, radius * 1.1, 48), border);
  rim.position.z = -0.008;
  const glyph = new T.Mesh(new T.OctahedronGeometry(radius * 0.42), gold);
  const clock = new T.Mesh(new T.RingGeometry(radius * 1.2, radius * 1.32, 60, 1, Math.PI / 2), gold);
  glow(node, 0, 0, -0.05, 1.36, 0xffaf17, 0.6);
  node.add(rim, hoop, glyph, clock);
  node.visible = false;
  scene.add(node);
  const aimLines = [],
    paths = [];
  const lane = new T.PlaneGeometry(2 * rush.contact, 1);
  lane.rotateX(-Math.PI / 2);
  // A single transparent decal. Arrowheads point along local +Z, toward
  // the committed destination. Thin borders mark the actual contact radius.
  const stamp = document.createElement("canvas");
  stamp.width = 256;
  stamp.height = 512;
  const ink = stamp.getContext("2d");
  ink.fillStyle = "#ff491516";
  ink.fillRect(0, 0, 256, 512);
  ink.fillStyle = "#ff5226";
  ink.fillRect(0, 0, 6, 512);
  ink.fillRect(250, 0, 6, 512);
  for (let y = 46; y < 512; y += 105) {
    ink.beginPath();
    ink.moveTo(95, y);
    ink.lineTo(128, y + 23);
    ink.lineTo(161, y);
    ink.strokeStyle = "#55140c";
    ink.lineWidth = 13;
    ink.stroke();
    ink.strokeStyle = "#ff773c";
    ink.lineWidth = 8;
    ink.stroke();
  }
  const map = new T.CanvasTexture(stamp);
  map.colorSpace = T.SRGBColorSpace;
  const laneMat = new T.MeshBasicMaterial({
    map,
    toneMapped: false,
    transparent: true,
    opacity: 0.86,
    depthWrite: false,
  });
  function rushLane(e, i) {
    const dx = e.aim.x - e.x,
      dz = e.aim.z - e.z;
    if (!paths[i]) {
      paths[i] = new T.Mesh(lane, laneMat);
      scene.add(paths[i]);
    }
    const path = paths[i];
    path.visible = true;
    path.scale.z = Math.hypot(dx, dz);
    path.position.set(e.x + dx / 2, e.y + 0.042, e.z + dz / 2);
    path.rotation.y = Math.atan2(dx, dz);
  }
  const warningMaterial = new T.MeshBasicMaterial({
    color: new T.Color(3, 0.3, 0.04),
    transparent: true,
    opacity: 0.58,
    depthWrite: false,
  });
  function trackingBeam(e, i, boxes) {
    if (paths[i]) paths[i].visible = false;
    let beam = aimLines[i];
    if (beam) beam.visible = false;
    if (e.big) return;
    if (!(e.hp > 0 && e.warn > 0 && e.warn <= (e.type === "Hound" || e.charge ? rush.lock : 0.35) && e.aim)) return;
    const start = muzzle(e);
    if (!lineClear(start, e.aim, boxes)) return;
    if (e.type === "Hound" || e.charge) return rushLane(e, i);
    if (!beam) {
      beam = aimLines[i] = new T.Mesh(trail, warningMaterial);
      scene.add(beam);
    }
    const v = new V().copy(e.aim).sub(start);
    const length = Math.max(0.01, v.length() - 0.6);
    beam.visible = true;
    beam.scale.set(0.62, length, 0.62);
    beam.position.copy(start).addScaledVector(v.normalize(), length / 2);
    beam.quaternion.setFromUnitVectors(new V(0, 1, 0), v);
  }
  function clear() {
    bay.hide();
    debris.clear();
    power.clear();
    shown.clear();
    paths.forEach((p) => (p.visible = false));
    aimLines.forEach((beam) => {
      beam.visible = false;
    });
    welds.forEach((beam) => (beam.visible = false));
    actors.forEach((a) => scene.remove(a));
    for (const f of fx) scene.remove(f);
    for (const s of scrap) scene.remove(s);
    scrap = [];
    actors = [];
    fx = [];
    hero = null;
    flash.intensity = 0;
  }
  function portrait(type = "Sentinel") {
    clear();
    pose = unit({ type, x: 1.76, z: 31.36, yaw: 2.11 });
    if (type === "Wisp") pose.y = 0.7;
    if (!showroom.has(type)) showroom.set(type, robot(type, true));
    hero = showroom.get(type);
    actors.push(hero);
    scene.add(hero);
  }
  // A volley leaves the gun arm, so losing it reads as losing the shot.
  function muzzle(e) {
    const gun = e.parts && shapes(e).find((v) => v.part === "gun");
    return gun ? new V(gun.x, gun.y + gun.h * 0.6, gun.z) : new V(e.x, e.y + e.h * 0.78, e.z);
  }
  function join(e) {
    const a = robot(e.type, false, !!e.parts);
    scene.add(a);
    actors.push(a);
  }
  function raid(g) {
    game = g;
    clear();
    g.enemies.forEach(join);
  }
  // The mender's work: a green line from it to the limb it is putting back, thicker as it nears done.
  const welds = [],
    weld = new T.MeshBasicMaterial({ color: 0x35f08a, toneMapped: false }),
    tip = new V();
  function mendLine(e, i) {
    const line = welds[i];
    if (line) line.visible = false;
    const host = e.patient;
    if (!(e.hp > 0 && e.mending > 0 && host?.lost?.length)) return;
    const beam = line || (welds[i] = new T.Mesh(new T.CylinderGeometry(1, 1, 1, 6), weld));
    if (!line) scene.add(beam);
    actors[game.enemies.indexOf(host)].joint(host.lost.at(-1), tip);
    const start = new V(e.x, e.y + 0.3, e.z),
      v = tip.clone().sub(start);
    beam.visible = true;
    beam.scale.set(0.015 + 0.035 * e.mending, Math.max(0.01, v.length()), 0.015 + 0.035 * e.mending);
    beam.position.copy(start).addScaledVector(v, 0.5);
    beam.quaternion.setFromUnitVectors(new V(0, 1, 0), v.normalize());
    if (Math.random() < 0.12) debris.burst(tip, "break", false);
  }
  // The run's gates: a frame of light with the way on behind it, one gold and one cyan so that the
  // two can be told apart from anywhere. What each holds is drawn over it by the overlay.
  const doors = [0xffcd57, 0x4df3ff].map((colour) => {
    const door = new T.Group(),
      bar = new T.MeshBasicMaterial({ color: new T.Color(colour).multiplyScalar(1.5) });
    for (const [x, y, w, h] of [
      [-1.15, 1.35, 0.13, 2.7],
      [1.15, 1.35, 0.13, 2.7],
      [0, 2.75, 2.75, 0.16],
      [0, 2.35, 2.3, 0.08],
    ]) {
      const post = new T.Mesh(new T.BoxGeometry(w, h, 0.13), bar);
      post.position.set(x, y, 0);
      door.add(post);
    }
    const sheet = new T.Mesh(
      new T.PlaneGeometry(2.2, 2.3),
      new T.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.2, side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending }),
    );
    sheet.position.y = 1.15;
    const pool = new T.Mesh(
      new T.CircleGeometry(1.5, 40),
      new T.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.22, depthWrite: false, blending: T.AdditiveBlending }),
    );
    pool.rotation.x = -Math.PI / 2;
    pool.position.y = 0.04;
    door.add(sheet, pool);
    door.visible = false;
    scene.add(door);
    return { door, sheet };
  });
  function gates(g, t) {
    doors.forEach(({ door, sheet }, i) => {
      const at = g?.gates?.[i];
      door.visible = !!at;
      if (!at) return;
      const up = Math.min(1, (t - g.opened) / 0.35);
      door.position.set(at.x, 0, at.z);
      door.rotation.y = at.yaw;
      door.scale.set(1, 0.05 + 0.95 * (1 - (1 - up) ** 3), 1);
      sheet.material.opacity = 0.17 + 0.05 * Math.sin(t * 3 + i * 2);
    });
  }
  // A gun part at work: a line from the break to each robot it reached.
  function reach({ mod, from, to }) {
    const start = new V(from.x, from.y + from.h * 0.55, from.z);
    debris.burst(start, mod === "burst" ? "kill" : "break", mod === "burst");
    for (const e of to) {
      const end = new V(e.x, e.y + e.h * 0.55, e.z),
        v = end.clone().sub(start);
      const line = new T.Mesh(trail, mats[mod === "burst" ? 2 : 1]);
      line.position.lerpVectors(start, end, 0.5);
      line.scale.set(2.2, v.length(), 2.2);
      line.quaternion.setFromUnitVectors(new V(0, 1, 0), v.normalize());
      line.life = 0.22;
      scene.add(line);
      fx.push(line);
      debris.burst(end, "break", false);
    }
  }
  const debris = sparks(scene);
  const shown = effects(scene, debris),
    stolen = crew(scene),
    choices = [gate(scene, shown), gate(scene, shown)],
    power = cells(scene, shown, debris);
  const vec = (q) => new V(q.x, q.y, q.z);
  // Where the player's shots leave the gun on the screen, for a shot's data.
  const nozzle = (data) =>
    new V(0.16 * (1 - data.ads), -0.11 + 0.065 * data.ads, -0.63)
      .applyEuler(new T.Euler(data.pitch, data.yaw, 0, "YXZ"))
      .add(data.origin);
  // The parts of the run at work (dusk/forms.js).
  function formed(kind, data) {
    if (kind === "ray") shown.beam(data.lance ? "lance" : "split", nozzle(data), vec(data.to), data.lance ? 0.03 : 0.013, 0.1);
    if (kind === "lance") {
      shown.beam("lance", nozzle(data), vec(data.to), 0.036, 0.17);
      debris.burst(vec(data.to), "break", false);
    }
    if (kind === "through") debris.burst(vec(data), "break", true);
    if (kind === "arc") {
      shown.bolt("arc", vec(data.from), vec(data.to));
      debris.burst(vec(data.to), "break", false);
    }
    if (kind === "blast") {
      shown.boom("blast", vec(data), 2.3, data.enemy.y);
      for (const e of data.to) shown.beam("blast", vec(data), new V(e.x, e.y + e.h * 0.55, e.z), 0.05, 0.2);
      flash.position.copy(vec(data));
      flash.color.set(forms.blast.colour);
      flash.intensity = 90;
      fresh = true;
    }
    if (kind === "freeze") shown.boom("frost", vec(data), 1.25, data.enemy.y);
    if (kind === "steal") {
      // The limb that flew off is the one that comes to the player.
      const i = scrap.findLastIndex((s) => s.host === data.enemy && s.part === data.part);
      if (i >= 0) scene.remove(scrap.splice(i, 1)[0]);
      coming = vec(data);
      shown.beam("thief", coming, nozzle({ ads: 0, pitch: game.p.pitch, yaw: game.p.yaw, origin: { x: game.p.x, y: game.p.y + game.p.eye, z: game.p.z } }), 0.02, 0.3);
    }
    if (kind === "crew") {
      stolen.shoot(data.i);
      shown.beam("thief", stolen.seat(data.i)?.clone() ?? vec(data.from), vec(data.to), 0.012, 0.09);
    }
  }
  let coming = null;
  let fresh = false;
  const trail = new T.CylinderGeometry(0.012, 0.007, 1, 5);
  const mats = [0xff5028, 0x48ffff, 0xffc235].map(
    (c) => new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(3) }),
  );
  const sweepGeo = new T.RingGeometry(0.87, 1, 72);
  // Limbs and plates that came off: they fly, bounce once or twice and stay where they fell.
  function shed(e, part, from, force = 1) {
    const actor = actors[game?.enemies.indexOf(e)];
    const loose = actor?.shed?.(part);
    if (!loose) return;
    const away = new V(e.x - from.x, 0, e.z - from.z).normalize();
    const side = new V(-away.z, 0, away.x).multiplyScalar(part === "gun" ? -1.6 : Math.random() * 2 - 1);
    loose.velocity = away.multiplyScalar(1.6 * force).add(side);
    loose.velocity.y = (part === "legs" ? 1.8 : 3.6) * force;
    loose.host = e;
    loose.part = part;
    loose.spin = new V().randomDirection().multiplyScalar(7);
    scene.add(loose);
    scrap.push(loose);
  }
  function tumble(dt) {
    for (const s of scrap) {
      if (!s.velocity) continue;
      s.velocity.y -= 15 * dt;
      s.position.addScaledVector(s.velocity, dt);
      s.rotation.x += s.spin.x * dt;
      s.rotation.y += s.spin.y * dt;
      s.rotation.z += s.spin.z * dt;
      if (s.position.y > 0.13) continue;
      s.position.y = 0.13;
      debris.burst(s.position, "shot", true);
      if (Math.abs(s.velocity.y) < 1.4) s.velocity = null;
      else {
        s.velocity.y *= -0.38;
        s.velocity.x *= 0.5;
        s.velocity.z *= 0.5;
        s.spin.multiplyScalar(0.45);
      }
    }
  }
  let game,
    spit = 0;
  const joint = new V();
  function sputter(g, t) {
    if (t < spit && t > spit - 1) return;
    spit = t + 0.09 + Math.random() * 0.2;
    g.enemies.forEach((e, i) => {
      if (e.hp > 0) for (const part of e.lost || []) debris.burst(actors[i].joint(part, joint), "shot", false);
    });
  }
  function emit(kind, data) {
    if (kind === "pulse" || kind === "capture") {
      const sweep = new T.Mesh(sweepGeo, mats[kind === "capture" || data.bonus ? 1 : 0]);
      sweep.rotation.x = -Math.PI / 2;
      sweep.position.set(data.x, 0.11, data.z);
      sweep.life = 0.38;
      sweep.sweep = true;
      scene.add(sweep);
      fx.push(sweep);
    }
    if (kind === "spark") return reach(data);
    if (["ray", "lance", "through", "arc", "blast", "freeze", "steal", "crew"].includes(kind)) return formed(kind, data);
    if (kind === "stick" || kind === "chill" || kind === "swell") return;
    if (kind === "shell" || kind === "erupt") {
      power[kind](data);
      flash.position.set(data.x, data.y, data.z);
      flash.color.set(0xffb347);
      flash.intensity = kind === "erupt" ? 140 : 70;
      fresh = true;
      return;
    }
    // Through a gate: another place, with none of the last one's wrecks.
    if (kind === "enter") return raid(game);
    const hit = new V(data.x, data.y, data.z);
    if (kind === "attack" && data.enemy.big) return;
    if (kind === "shot" || kind === "attack") {
      const enemy = kind === "attack",
        e = data.enemy;
      if (enemy && e.type === "Hound") {
        debris.burst(new V(e.x, e.y + 0.08, e.z), "launch", false);
        return;
      }
      const start = enemy
        ? muzzle(e)
        : nozzle(data);
      // With a part of the run the shot itself is its colour; the newest part gives it.
      const look = !enemy && game?.p.forms?.at(-1);
      if (look) {
        if (!game.p.forms.includes("lance")) shown.beam(look, start, hit, (data.slot === 2 ? 0.03 : 0.012) * (look === "blast" ? 1.5 : 1), 0.09);
        flash.position.copy(start);
        flash.color.set(forms[look].colour);
        flash.intensity = data.slot === 2 ? 26 * data.power : 14;
        fresh = true;
        return debris.burst(hit, kind, data.slot === 2);
      }
      const line = new T.Mesh(trail, mats[enemy ? 0 : data.slot === 2 ? 2 : 1]);
      line.position.lerpVectors(start, hit, 0.5);
      line.scale.y = start.distanceTo(hit);
      line.quaternion.setFromUnitVectors(new V(0, 1, 0), hit.clone().sub(start).normalize());
      line.scale.x = line.scale.z = enemy ? 1 : data.slot === 2 ? 1.6 * data.power : 0.54;
      line.life = enemy ? 0.09 : 0.061;
      fresh = true;
      scene.add(line);
      fx.push(line);
      flash.position.copy(start);
      flash.color.set(enemy ? 0xff3b15 : data.slot === 2 ? 0xff9d36 : 0x44ffff);
      flash.intensity = data.slot === 2 ? 26 * data.power : 12;
    }
    if (kind === "wave") game.enemies.slice(actors.length).forEach(join);
    if (kind === "restore") {
      debris.burst(hit, "break", false);
      debris.burst(hit, "break", false);
    }
    if (kind === "sever") {
      const at = new V(data.x, data.y, data.z);
      debris.burst(at, "kill", false);
      debris.burst(at, "break", false);
      shed(data.enemy, data.severed, data.origin);
      shed(data.enemy, "plate", data.origin, 0.8);
      flash.position.copy(at);
      flash.color.set(0xffb347);
      flash.intensity = 34;
      fresh = true;
    }
    if (kind === "kill" && data.enemy.parts)
      for (const part of [...Object.keys(data.enemy.parts), "plate"]) shed(data.enemy, part, data.origin, 1.35);
    if (kind === "link" || kind === "counter") debris.burst(hit, "break", false);
    if (["shot", "kill", "break"].includes(kind)) {
      debris.burst(hit, kind, data.slot === 2);
    }
  }
  function render(t, dt, g) {
    renderer.info.reset();
    const aspect = (cam.aspect = innerWidth / innerHeight);
    showSouth?.(g?.rules >= 4 || g?.boxes === castle || g?.boxes === works ? g.boxes : null);
    guide(g);
    beacons.forEach((f) => f(t, g));
    // A menu between (the garage, a portrait) cleared the raid's robots and lit the bay; a still frame
    // shown again (pause, result) puts the raid back as it was.
    if (g && (hero || bay.shown)) raid(g);
    const chosen = g?.p.forms;
    gates(chosen ? null : g, t);
    choices.forEach((draw, i) => draw(chosen && g.gates?.[i], g?.opened, t, dt, debris.burst));
    if (g) {
      const p = g.p;
      actors.forEach((a, i) => {
        const enemy = g.enemies[i];
        if (Math.abs(enemy.z - p.z) > 60) a.visible = false;
        else a.update(enemy, enemy.frozen > t ? enemy.frozenAt : t);
        dress(a, enemy, t);
        trackingBeam(enemy, i, g.boxes);
        mendLine(enemy, i);
      });
      run = T.MathUtils.damp(run, p.sprint ? 1 : 0, 9, dt);
      cam.position.set(p.x, p.y + p.eye, p.z);
      const roll = (Math.cos(p.yaw) * p.vx - Math.sin(p.yaw) * p.vz) * -0.002 * settings.shake;
      cam.rotation.set(p.pitch, p.yaw, roll * (1 - p.ads), "YXZ");
      cam.fov = Math.max(
        48 - p.ads * 10,
        (360 / Math.PI) *
          Math.atan(
            Math.tan(((settings.fov - p.ads * 33 + run * 6 + (p.dash ? 7 : 0)) * Math.PI) / 360) /
              Math.max(1.26, aspect),
          ),
      );
      debris.update(dt);
      shown.update(dt);
      power.update(g, t);
      stolen.update(p, t, dt, coming);
      if (dt) coming = null;
      tumble(dt);
      if (dt) sputter(g, t);
      for (const a of fx) {
        if (a.shown) a.life -= dt;
        a.shown = true;
        if (a.sweep) a.scale.setScalar(0.18 + 15 * (0.38 - a.life));
        if (a.life <= 0) scene.remove(a);
      }
      fx = fx.filter((a) => a.life > 0);
      if (!fresh) flash.intensity *= Math.exp(-22 * dt);
      fresh = false;
    } else if (hero) {
      bay.frame(hero, pose, t, dt);
    }
    const target = g && currentLink(g);
    node.visible = !!target;
    if (target) {
      node.position.copy(target);
      node.quaternion.copy(cam.quaternion);
      glyph.rotation.y = t * 4;
      clock.visible = g.link.index === 1;
      if (clock.visible)
        clock.geometry.setDrawRange(0, 6 * Math.ceil((60 * (g.link.expires - t)) / linkRules.window));
    }
    cam.updateProjectionMatrix();
    const terrain = g?.boxes;
    sky.site(terrain === castle || terrain === castleBoxes ? 1 : terrain === works || terrain === industrialBoxes ? 2 : 0);
    sky(t, cam, flash);
    renderer.render(scene, cam);
    if (g) draw(renderer, g.p, t, aspect, settings, !!chosen && !!g.gates);
  }
  return {
    render,
    portrait,
    raid,
    clear,
    emit,
    cam,
    training: bay.training,
    stage: bay.stage,
    turn: bay.turn,
    react: bay.react,
    zoom: bay.zoom,
  };
}
