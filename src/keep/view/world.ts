import * as THREE from "three";
import { buildGun, buildHands, haloSprite } from "../../ringfall/view/models";
import { BOXES, CORE, WORLD, type BoxKind } from "../sim/map";
import { MOVE } from "../sim/player";
import type { Raid } from "../sim/raid";

const DEG = Math.PI / 180;
/** The sparks and dust in the air at once, at most. */
const MAX_PARTS = 500;
/** Dust off the fort's concrete, and the armour a robot breaks into. */
const DUST = 0x9a8c74;
const ARMOUR = 0x8a8f98;

interface Particle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  max: number;
  size: number;
  color: THREE.Color;
  gravity: number;
}

/*
 * The greybox drawn: every box merged into one mesh, coloured by kind, with a metre grid laid in
 * world space so sizes read at a glance. Draws only; never changes the rules.
 */

/** The greybox's tones by kind (rgb 0..1): quiet greys, the walkable things a shade warmer. */
const KIND: Record<BoxKind, [number, number, number]> = {
  ground: [0.62, 0.58, 0.5],
  rock: [0.52, 0.47, 0.42],
  wall: [0.7, 0.7, 0.72],
  floor: [0.66, 0.62, 0.56],
  roof: [0.55, 0.56, 0.6],
  stair: [0.78, 0.7, 0.52],
  cover: [0.45, 0.52, 0.62],
  rail: [0.4, 0.42, 0.46],
  core: [1, 0.36, 0.16],
};

const GRID_VERT = `
  varying vec3 vWorld;
`;
const GRID_FRAG = `
  varying vec3 vWorld;
  float gridLine(float v, float w) {
    float f = abs(fract(v - 0.5) - 0.5) / fwidth(v);
    return 1.0 - clamp(f - w, 0.0, 1.0);
  }
`;

/** A material that darkens lines every metre and more every 4 m, in world space. */
function gridMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = GRID_VERT + sh.vertexShader.replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\n vWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    sh.fragmentShader = GRID_FRAG + sh.fragmentShader.replace(
      "#include <color_fragment>",
      `#include <color_fragment>
       vec3 n = abs(normalize(cross(dFdx(vWorld), dFdy(vWorld))));
       vec2 uv = n.y > 0.5 ? vWorld.xz : (n.x > 0.5 ? vWorld.zy : vWorld.xy);
       float fine = max(gridLine(uv.x, 0.0), gridLine(uv.y, 0.0));
       float coarse = max(gridLine(uv.x / 4.0, 0.3), gridLine(uv.y / 4.0, 0.3));
       diffuseColor.rgb *= 1.0 - 0.10 * fine - 0.16 * coarse;`,
    );
  };
  return m;
}

export class World {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(74, 1, 0.05, 900);
  private sun = new THREE.DirectionalLight(0xffffff, 2.4);
  private coreMat = new THREE.MeshStandardMaterial({ color: 0x401008, emissive: 0xff5a2a, emissiveIntensity: 1.4 });
  private time = 0;

  constructor(host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    host.appendChild(this.renderer.domElement);

    const sky = new THREE.Color(0x9ccbe0);
    this.scene.background = sky;
    this.scene.fog = new THREE.Fog(sky, 140, 420);
    this.scene.add(new THREE.HemisphereLight(0xdfefff, 0x8a7a60, 1.1));
    this.sun.position.set(-80, 140, 60);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(4096, 4096);
    const sc = this.sun.shadow.camera;
    sc.left = -150;
    sc.right = 150;
    sc.top = 130;
    sc.bottom = -130;
    sc.near = 10;
    sc.far = 400;
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.04;
    this.scene.add(this.sun, this.sun.target);

    const mat = gridMaterial();
    // The ground.
    const gw = WORLD.x1 - WORLD.x0 + 200, gd = WORLD.z1 - WORLD.z0 + 200;
    const ground = new THREE.PlaneGeometry(gw, gd).rotateX(-Math.PI / 2);
    ground.translate((WORLD.x0 + WORLD.x1) / 2, 0, (WORLD.z0 + WORLD.z1) / 2);
    const gc = new Float32Array(ground.attributes.position.count * 3);
    for (let i = 0; i < gc.length; i += 3) gc.set([0.74, 0.7, 0.6], i);
    ground.setAttribute("color", new THREE.BufferAttribute(gc, 3));
    const gm = new THREE.Mesh(ground, mat);
    gm.receiveShadow = true;
    this.scene.add(gm);

    // The boxes, merged.
    const pos: number[] = [], nor: number[] = [], col: number[] = [];
    const face = (a: number[], b: number[], c: number[], d: number[], n: number[], rgb: number[]) => {
      for (const v of [a, b, c, a, c, d]) {
        pos.push(...v);
        nor.push(...n);
        col.push(...rgb);
      }
    };
    // A railing is drawn as what it is, a bar on posts: sight and shots pass it (sim/raid.ts).
    const drawn: { x0: number; x1: number; z0: number; z1: number; y0: number; h: number; kind: BoxKind }[] = [];
    for (const b of BOXES) {
      if (b.kind !== "rail") {
        drawn.push(b);
        continue;
      }
      const along = b.x1 - b.x0 >= b.z1 - b.z0 ? "x" : "z";
      const len = along === "x" ? b.x1 - b.x0 : b.z1 - b.z0;
      drawn.push({ ...b, y0: b.h - 0.08 });
      const n = Math.max(1, Math.round(len / 1.5));
      for (let i = 0; i <= n; i++) {
        const t = Math.min(len - 0.06, (len - 0.06) * (i / n));
        if (along === "x") drawn.push({ ...b, x0: b.x0 + t, x1: b.x0 + t + 0.06 });
        else drawn.push({ ...b, z0: b.z0 + t, z1: b.z0 + t + 0.06 });
      }
    }
    let seed = 1;
    for (const b of drawn) {
      if (b.kind === "core") continue;
      seed = (seed * 16807) % 2147483647;
      const jit = 0.94 + ((seed % 1000) / 1000) * 0.08;
      const base = KIND[b.kind].map((v) => v * jit);
      const side = base.map((v) => v * 0.92);
      const { x0, x1, z0, z1, y0, h: y1 } = b;
      face([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], base);
      face([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], side);
      face([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], side);
      face([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], side);
      face([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], side);
      face([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], side);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    const mesh = new THREE.Mesh(g, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.scene.add(mesh);

    // The core: a glowing pillar on a plinth, a warm light round it.
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.4, 0.3, 24), new THREE.MeshStandardMaterial({ color: 0x3a3c44 }));
    plinth.position.set(CORE.x, 0.15, CORE.z);
    plinth.receiveShadow = true;
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(CORE.r * 0.7, CORE.r, CORE.h, 16), this.coreMat);
    pillar.position.set(CORE.x, CORE.h / 2, CORE.z);
    const light = new THREE.PointLight(0xff7a3a, 40, 26, 1.6);
    light.position.set(CORE.x, CORE.h + 0.6, CORE.z);
    this.scene.add(plinth, pillar, light);
    this.feel();
  }

  /** The view's vertical angle unaimed. */
  private hipFov = 70;
  /** Aiming narrows the view by this (Ringfall's rifle, about 1.5 times). */
  aimZoom = 1.5;

  // --- The feel, after Ringfall's view/world.ts: the gun in the hand, the camera's bob, dip, shake
  // and widening, the tracers and the sparks. Drawn only; the sim's recoil is what moves the aim.
  private gunScene = new THREE.Scene();
  private gunCam = new THREE.PerspectiveCamera(55, 1, 0.01, 10);
  private gun = new THREE.Group();
  private flash = haloSprite(0xffd27a, 0.35, 0);
  private muzzleLight = new THREE.PointLight(0xffd27a, 0, 8, 2);
  private firstPerson = false;
  /** How far into the sight the last frame was (0..1). */
  private ads = 0;
  private gunKick = 0;
  private bob = 0;
  private eye = MOVE.eye;
  private landDip = 0;
  private shake = 0;
  private fovKick = 0;
  private particles: Particle[] = [];
  private partMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ toneMapped: false }), MAX_PARTS);
  private tracers: { mesh: THREE.Mesh; life: number }[] = [];

  private feel() {
    this.renderer.autoClear = false;
    const g = buildGun("pike", 0);
    g.add(buildHands("pike"));
    g.scale.setScalar(0.55);
    g.rotation.y = -0.06;
    this.gun.add(g);
    this.gunScene.add(new THREE.HemisphereLight(0xdff2ff, 0x8a6a3a, 1.3));
    const gl = new THREE.DirectionalLight(0xfff1d6, 2.8);
    gl.position.set(-1, 2, 1);
    this.gunScene.add(gl, this.gun, this.flash);
    this.scene.add(this.muzzleLight);
    this.partMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.partMesh.setColorAt(0, new THREE.Color());
    this.partMesh.count = 0;
    this.partMesh.frustumCulled = false;
    this.scene.add(this.partMesh);
  }

  resize(w: number, h: number) {
    this.renderer.setSize(w, h, false);
    this.camera.aspect = this.gunCam.aspect = w / h;
    this.gunCam.updateProjectionMatrix();
    // Hold the view at 90 degrees across, as Ringfall does.
    const across = (90 * Math.PI) / 180;
    this.hipFov = Math.min(70, (2 * Math.atan(Math.tan(across / 2) / this.camera.aspect) * 180) / Math.PI);
    this.camera.fov = this.hipFov;
    this.camera.updateProjectionMatrix();
  }

  /** Looks from (x, y, z) at yaw (0 north, toward +x as it grows) and pitch (up positive): the menu's camera, no gun. */
  look(x: number, y: number, z: number, yaw: number, pitch: number) {
    this.firstPerson = false;
    this.camera.position.set(x, y, z);
    this.camera.rotation.set(pitch, -yaw, 0, "YXZ");
    if (this.camera.fov !== this.hipFov) {
      this.camera.fov = this.hipFov;
      this.camera.updateProjectionMatrix();
    }
  }

  /** Where the gun's muzzle is in the world, for tracers. */
  private muzzleWorld(): THREE.Vector3 {
    // At the hip the muzzle is low and to the right; through the sight it sits under the middle.
    const a = this.ads;
    return new THREE.Vector3(0.22 * (1 - a), -0.2 + 0.08 * a, -0.78).applyMatrix4(this.camera.matrixWorld);
  }

  /** Turns a tick's events into feel. Returns the seconds the game should hold still (a kill's hit-stop). */
  events(r: Raid): number {
    let hitstop = 0;
    for (const e of r.events) {
      switch (e.type) {
        case "shot":
          this.gunKick = Math.min(1, this.gunKick + 0.45);
          this.flash.material.opacity = 1;
          this.flash.scale.setScalar(0.35 + Math.random() * 0.1);
          this.muzzleLight.intensity = 6;
          this.shake = Math.max(this.shake, 0.08);
          this.tracer(this.muzzleWorld(), new THREE.Vector3(e.tx, e.ty, e.tz), 0xfff3c4, 0.018);
          break;
        case "spark":
          // A round striking the fort: dust off it, and a spark.
          this.burst(e.x, e.y, e.z, DUST, 4, 3, 0.06, 12, 0.35);
          this.burst(e.x, e.y, e.z, 0xffe0a0, 2, 4, 0.04, 6, 0.12);
          break;
        case "hit":
          if (e.kill) {
            this.burst(e.x, e.y, e.z, ARMOUR, 18, 7, 0.16, 14, 1.1);
            this.burst(e.x, e.y, e.z, 0xff3020, 6, 5, 0.08, 4, 0.5);
            this.burst(e.x, e.y, e.z, 0xffc070, 10, 9, 0.06, 2, 0.35);
            hitstop = Math.max(hitstop, 0.04);
            this.shake = Math.max(this.shake, 0.25);
          } else this.burst(e.x, e.y, e.z, e.head ? 0xff5a2a : 0xffffff, e.head ? 7 : 4, 4, 0.06, 6, 0.3);
          break;
        case "stagger": {
          const s = r.soldiers[e.id];
          if (s) this.burst(s.x, s.y + s.spec.h * 0.6, s.z, 0xffc070, 12, 6, 0.06, 9, 0.4);
          break;
        }
        case "hurt":
          this.shake = Math.max(this.shake, 0.25 + e.dmg * 0.012);
          break;
        case "slide":
          this.fovKick = Math.max(this.fovKick, e.chain ? 2 : 8);
          break;
        case "slideJump":
          this.fovKick = Math.max(this.fovKick, 3);
          break;
        case "land":
          this.landDip = Math.min(0.35, e.speed * 0.02);
          break;
      }
    }
    return hitstop;
  }

  /** The camera and the gun on the player, as the raid stands; in the camp the rifle is lowered. */
  follow(r: Raid, dt: number, holstered = false) {
    this.firstPerson = true;
    const p = r.player;
    this.eye += ((p.crouched ? MOVE.eyeCrouch : MOVE.eye) - this.eye) * Math.min(1, dt * 12);
    const speed = Math.hypot(p.vx, p.vz);
    if (p.ground && speed > 0.5 && !p.sliding) this.bob += dt * speed * 1.6;
    this.landDip *= Math.exp(-dt * 8);
    this.shake *= Math.exp(-dt * 7);
    const shakeX = (Math.random() - 0.5) * this.shake * 0.05;
    const shakeY = (Math.random() - 0.5) * this.shake * 0.05;
    const bobY = Math.sin(this.bob * 2) * 0.035 * (p.ads > 0.5 ? 0.2 : 1);
    this.camera.position.set(p.x, p.y + this.eye + bobY - this.landDip, p.z);
    this.camera.rotation.set(p.pitch + r.recoil * DEG + shakeY, -(p.yaw + r.recoilYaw * DEG) + shakeX, p.sliding ? -0.04 : 0, "YXZ");
    // The view widens with a sprint and past it with the speed, a slide kicks it wider for a moment,
    // and the sight narrows it (Ringfall's, in degrees of a 74-degree view scaled to this one's).
    const per = this.hipFov / 74;
    const touch = document.body.classList.contains("touch") ? 0.5 : 1;
    const widen = Math.min(12, Math.max(0, speed - MOVE.sprint - 0.3) * 1.1) * touch;
    const base = this.hipFov + ((p.sprinting ? 4 : 0) + widen) * per;
    const t = Math.tan((base * Math.PI) / 360) / (1 + (this.aimZoom - 1) * p.ads);
    this.fovKick *= Math.exp(-dt * 2.2);
    const fov = (Math.atan(t) * 360) / Math.PI + this.fovKick * per;
    if (Math.abs(this.camera.fov - fov) > 0.01) {
      this.camera.fov += (fov - this.camera.fov) * Math.min(1, dt * 14);
      this.camera.updateProjectionMatrix();
    }
    this.camera.updateMatrixWorld();
    // The gun: to the right at the hip, centred through the sight, kicked back by each shot,
    // tipped down for a reload, low while climbing or down.
    this.gunKick += (0 - this.gunKick) * Math.min(1, dt * 14);
    const reloading = r.reloading > 0;
    const lowered = holstered || !!p.mantle || (!!r.end && !r.end.won);
    const ads = (this.ads = p.ads);
    const gy = -0.2 + 0.07 * ads - (lowered ? 0.4 : 0) - (reloading ? 0.08 : 0) + Math.sin(this.bob * 2) * 0.01 * (1 - ads);
    this.gun.position.set(0.2 * (1 - ads) + Math.cos(this.bob) * 0.01 * (1 - ads), gy, -0.5 + Math.max(0, this.gunKick) * 0.05);
    this.gun.rotation.set(Math.max(0, this.gunKick) * 0.12 + (reloading ? 0.5 : 0) - (p.sliding ? 0.05 : 0), 0, (reloading ? 0.35 : 0) + (p.sliding ? 0.25 : 0));
    this.flash.position.set(this.gun.position.x - 0.02, this.gun.position.y + 0.03, this.gun.position.z - 0.4);
    this.flash.material.opacity = Math.max(0, this.flash.material.opacity - dt * 22);
    this.muzzleLight.intensity = Math.max(0, this.muzzleLight.intensity - dt * 120);
    this.muzzleLight.position.copy(this.muzzleWorld());
    this.gunCam.fov = 55 - ads * 8;
    this.gunCam.updateProjectionMatrix();
  }

  private burst(x: number, y: number, z: number, color: number, n: number, speed: number, size = 0.08, gravity = 9, life = 0.5) {
    for (let i = 0; i < n && this.particles.length < MAX_PARTS; i++) {
      const a = Math.random() * Math.PI * 2;
      const b = (Math.random() - 0.3) * Math.PI;
      const sp = speed * (0.4 + Math.random() * 0.8);
      this.particles.push({
        x, y, z,
        vx: Math.cos(a) * Math.cos(b) * sp, vy: Math.sin(b) * sp + speed * 0.3, vz: Math.sin(a) * Math.cos(b) * sp,
        life: life * (0.6 + Math.random() * 0.6), max: life, size: size * (0.6 + Math.random() * 0.8), color: new THREE.Color(color), gravity,
      });
    }
  }

  private tracer(a: THREE.Vector3, b: THREE.Vector3, color: number, width: number, life = 0.07) {
    let t = this.tracers.find((x) => x.life <= 0);
    if (!t) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ toneMapped: false, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      t = { mesh, life: 0 };
      this.tracers.push(t);
      this.scene.add(mesh);
    }
    t.mesh.position.copy(a).lerp(b, 0.5);
    t.mesh.lookAt(b);
    t.mesh.scale.set(width, width, a.distanceTo(b));
    (t.mesh.material as THREE.MeshBasicMaterial).color.setHex(color);
    t.mesh.visible = true;
    t.life = life;
  }

  /** Drops what a raid left in the air (sparks, tracers) when another starts. */
  clear() {
    this.particles = [];
    for (const t of this.tracers) {
      t.life = 0;
      t.mesh.visible = false;
    }
    this.shake = this.fovKick = this.landDip = this.gunKick = 0;
  }

  draw(dt: number) {
    this.time += dt;
    this.coreMat.emissiveIntensity = 1.2 + 0.3 * Math.sin(this.time * 2.4);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3();
    let n = 0;
    this.particles = this.particles.filter((pt) => {
      pt.life -= dt;
      if (pt.life <= 0) return false;
      pt.vy -= pt.gravity * dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.z += pt.vz * dt;
      const k = pt.size * Math.min(1, pt.life / pt.max + 0.2);
      m.compose(v.set(pt.x, pt.y, pt.z), q, sc.set(k, k, k));
      this.partMesh.setMatrixAt(n, m);
      this.partMesh.setColorAt(n, pt.color);
      n++;
      return true;
    });
    this.partMesh.count = n;
    this.partMesh.instanceMatrix.needsUpdate = true;
    if (this.partMesh.instanceColor) this.partMesh.instanceColor.needsUpdate = true;
    for (const t of this.tracers) {
      if (t.life <= 0) continue;
      t.life -= dt;
      (t.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, t.life / 0.07) * 0.9;
      if (t.life <= 0) t.mesh.visible = false;
    }
    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);
    if (this.firstPerson) {
      this.renderer.clearDepth();
      this.renderer.render(this.gunScene, this.gunCam);
    }
  }
}
