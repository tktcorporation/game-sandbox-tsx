import * as THREE from "three";
import { BOXES, CORE, WORLD, type BoxKind } from "../sim/map";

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
  }

  /** The view's vertical angle unaimed, and how far into the aim it is (0..1). */
  private hipFov = 70;
  private aimT = 0;
  /** Aiming narrows the view by this (Ringfall's rifle, about 1.5 times). */
  aimZoom = 1.5;

  resize(w: number, h: number) {
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // Hold the view at 90 degrees across, as Ringfall does.
    const across = (90 * Math.PI) / 180;
    this.hipFov = Math.min(70, (2 * Math.atan(Math.tan(across / 2) / this.camera.aspect) * 180) / Math.PI);
    this.setFov();
  }

  private setFov() {
    const t = Math.tan((this.hipFov * Math.PI) / 360) / (1 + (this.aimZoom - 1) * this.aimT);
    this.camera.fov = (Math.atan(t) * 360) / Math.PI;
    this.camera.updateProjectionMatrix();
  }

  /** Eases the view into the aim or out of it. */
  aim(on: boolean, dt: number) {
    const to = on ? 1 : 0;
    if (this.aimT === to) return;
    this.aimT = to > this.aimT ? Math.min(1, this.aimT + dt / 0.12) : Math.max(0, this.aimT - dt / 0.12);
    this.setFov();
  }

  /** Looks from (x, y, z) at yaw (0 north, toward +x as it grows) and pitch (up positive). */
  look(x: number, y: number, z: number, yaw: number, pitch: number) {
    this.camera.position.set(x, y, z);
    this.camera.rotation.set(pitch, -yaw, 0, "YXZ");
  }

  draw(dt: number) {
    this.time += dt;
    this.coreMat.emissiveIntensity = 1.2 + 0.3 * Math.sin(this.time * 2.4);
    this.renderer.render(this.scene, this.camera);
  }
}
