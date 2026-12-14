import * as T from "three";
import { town } from "./town.js";
import { atmosphere, glow } from "./atmosphere.js";
import { robot } from "./robot.js";
import { hands } from "./hands.js";
import { boxes, entries } from "./map.js";
import { sites } from "./raid.js";
import { tuning } from "./sim.js";
import { lineClear } from "./combat.js";
import { unit } from "./ai.js";

const V = T.Vector3;
export function view(renderer, settings) {
  const scene = new T.Scene(),
    cam = new T.PerspectiveCamera(65, 1, 0.035, 300);
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.info.autoReset = false;
  const sky = atmosphere(scene, settings);
  town(scene, boxes);
  const draw = hands();
  let actors = [],
    fx = [],
    run = 0,
    hero,
    pose;
  const flash = new T.PointLight(0x74efff, 0, 6),
    edge = new T.DirectionalLight(0xbadaff, 1.28);
  edge.position.set(2, 5, 6);
  scene.add(flash, edge);
  const beacons = sites.map(({ x, z }, i) => {
    const group = new T.Group();
    group.position.set(x, 0, z);
    const mat = new T.MeshBasicMaterial({ color: new T.Color(0.08, 2.7, 3.5) });
    const r = i === 2 ? 4 : 3;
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
      const fade = g ? T.MathUtils.smoothstep(Math.hypot(g.p.x - x, g.p.z - z), 1.6, 7) : 1;
      crystal.material.opacity = 0.055 + 0.87 * fade;
      halo.material.opacity = 0.03 + 0.57 * fade;
      beam.material.opacity = 0.02 + 0.26 * fade;
      frame.material.transparent = true;
      frame.material.opacity = 0.11 + 0.82 * fade;
      group.visible = !!g && g.progress[i] < 1;
      if (!group.visible) return;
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
  const aimLines = [];
  const warningMaterial = new T.MeshBasicMaterial({
    color: new T.Color(3, 0.3, 0.04),
    transparent: true,
    opacity: 0.58,
    depthWrite: false,
  });
  function trackingBeam(e, i) {
    let beam = aimLines[i];
    if (beam) beam.visible = false;
    if (!(e.hp > 0 && e.warn > 0 && e.warn < 0.36 && e.aim)) return;
    const start = new V(e.x, e.y + e.h * 0.78, e.z);
    if (!lineClear(start, e.aim, boxes)) return;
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
    aimLines.forEach((beam) => { beam.visible = false; });
    actors.forEach((a) => scene.remove(a));
    for (const f of fx) scene.remove(f);
    actors = [];
    fx = [];
    hero = null;
    flash.intensity = 0;
  }
  function portrait(type = "Sentinel") {
    clear();
    pose = unit({ type, x: 1.76, z: 31.36, yaw: 2.11 });
    if (type === "Wisp") pose.y = 0.7;
    hero = robot(type, true);
    actors.push(hero);
    scene.add(hero);
  }
  function raid(g) {
    clear();
    actors = g.enemies.map((e) => {
      const a = robot(e.type);
      scene.add(a);
      return a;
    });
  }
  const spark = new T.OctahedronGeometry(0.055);
  const trail = new T.CylinderGeometry(0.012, 0.007, 1, 5);
  const mats = [0xff5028, 0x48ffff, 0xffc235].map(
    (c) => new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(3) }),
  );
  const sweepGeo = new T.RingGeometry(0.87, 1, 72);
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
    const hit = new V(data.x, data.y, data.z);
    if (kind === "shot" || kind === "attack") {
      const enemy = kind === "attack",
        e = data.enemy;
      const start = enemy
        ? new V(e.x, e.y + e.h * 0.78, e.z)
        : new V(0.16, -0.12, -0.6).applyQuaternion(cam.quaternion).add(cam.position);
      const line = new T.Mesh(trail, mats[enemy ? 0 : 1]);
      line.position.lerpVectors(start, hit, 0.5);
      line.scale.y = start.distanceTo(hit);
      line.quaternion.setFromUnitVectors(new V(0, 1, 0), hit.clone().sub(start).normalize());
      line.life = 0.09;
      scene.add(line);
      fx.push(line);
      flash.position.copy(start);
      flash.color.set(enemy ? 0xff3b15 : 0x44ffff);
      flash.intensity = data.slot === 2 ? 26 : 12;
    }
    if (["shot", "kill", "break"].includes(kind)) {
      for (let i = 0; i < (kind === "kill" ? 32 : kind === "break" ? 16 : 4); i++) {
        const s = new T.Mesh(spark, mats[kind === "break" ? 1 : 2]);
        s.position.copy(hit);
        s.vel = new V(Math.random() - 0.5, Math.random(), Math.random() - 0.5).multiplyScalar(5);
        s.life = 0.16 + Math.random() * 0.28;
        scene.add(s);
        fx.push(s);
      }
    }
  }
  function render(t, dt, g, preview) {
    renderer.info.reset();
    const aspect = (cam.aspect = innerWidth / innerHeight);
    beacons.forEach((f) => f(t, g));
    if (g) {
      const p = g.p;
      actors.forEach((a, i) => {
        a.update(g.enemies[i], t);
        trackingBeam(g.enemies[i], i);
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
      for (const a of fx) {
        if (a.sweep) a.scale.setScalar(0.18 + 15 * (0.38 - a.life));
        if (a.vel) {
          a.position.addScaledVector(a.vel, dt);
          a.vel.y -= 12 * dt;
          a.scale.setScalar(a.life * 2);
        }
        if ((a.life -= dt) <= 0) scene.remove(a);
      }
      fx = fx.filter((a) => a.life > 0);
      flash.intensity *= Math.exp(-22 * dt);
    } else if (preview != null) {
      cam.position.set(entries[preview].x, 1.64, 35);
      cam.rotation.set(0, 0, 0);
      cam.fov = 65;
    } else {
      const narrow = aspect < 1.05;
      if (hero) {
        pose.x = narrow ? 0.93 : Math.min(1.52, aspect * 0.77);
        hero.update(pose, t);
      }
      cam.fov = narrow ? 67 : 46;
      cam.position.set(-0.44 + 0.13 * Math.sin(t * 0.12), 1.06 + 0.04 * Math.sin(t * 0.21), 34.55);
      cam.rotation.set(narrow ? 0.03 : 0.052, -0.15, 0, "YXZ");
    }
    cam.updateProjectionMatrix();
    sky(t, cam);
    renderer.render(scene, cam);
    if (g) draw(renderer, g.p, t, aspect, settings);
  }
  return { render, portrait, raid, clear, emit, cam };
}
