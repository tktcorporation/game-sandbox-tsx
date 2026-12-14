import * as T from "three";
import { film } from "../alley/film";
import { wetSurface } from "../alley/road";
import { houses } from "../alley/houses";
import { pack, irradiance } from "../alley/bake";
import { weather } from "../alley/materials";

import { trees } from "../alley/trees";
import { props, headlights } from "../alley/props";
import { poles, lamps, poleBases } from "../alley/poles";

// Stable post order. The cross street at z=2 joins both flanking routes to the main lane.
export const positions = [
  [0, 13],
  [1.46, 9],
  [-14, 4],
  [14, -4],
  [5, 2],
  [2.65, -9],
  [0, -8],
  [-2.7, -13],
  [-1.45, 10],
  [14, 13],
  [-14, 8],
  [-10, 2],
  [-15, -8],
  [14, 4],
  [15, -12],
  [-5, 2],
  [0, -4],
  [15, -8],
  [-2.6, -9],
  [-14, 13],
  [-17, 10],
  [17, 10],
  [-14, 0],
  [-15, -13],
  [14, 0],
  [10, 2],
  [1.65, 2],
  [0, -13],
  [2.7, -13],
];
export const blocks: T.Box3[] = [];
function obstacle(x: number, z: number, w: number, d: number, h = 6) {
  blocks.push(new T.Box3(new T.Vector3(x - w / 2, 0, z - d / 2), new T.Vector3(x + w / 2, h, z + d / 2)));
}
const plots = [
  { id: 3, z: 16, depth: 7.5, edge: 3.15 },
  { id: 12, z: 8.5, depth: 7.5, edge: 3.15 },
  { id: 21, z: -4, depth: 9, edge: 3.3 },
  { id: 30, z: -13, depth: 9, edge: 4.6 },
];
const scenery = new T.Group();
function parcel(parent: T.Object3D, id: number, side: number) {
  const site = new T.Group();
  const plot = plots.find((p) => p.id === id);
  if (!plot) return site; // Unused lots stay out of the scene.
  site.scale.set(side, 1, plot.depth / 9);
  site.position.set((plot.edge - 2.85) * side, 0, plot.z);
  parent.add(site);
  return site;
}
function neighborhood() {
  const ids = plots.map((p) => p.id);
  houses(scenery, ids, parcel);
  trees(scenery, ids, parcel);
  props(scenery, parcel, new T.Vector3(0.4, 0, -17.9));
  obstacle(0.4, -17.9, 1.68, 3.6, 1.85);
  // Side drains, with inset gratings at regular intervals.
  const slab = weather("concrete", 0x8a8986),
    iron = weather("metal", 0x302f36);
  const cube = new T.BoxGeometry();
  function box(m: T.Material, x: number, y: number, z: number, w: number, h: number, d: number) {
    const obj = new T.Mesh(cube, m);
    obj.position.set(x, y, z);
    obj.scale.set(w, h, d);
    scenery.add(obj);
  }
  for (const side of [-1, 1]) {
    // Bound the two flanking streets with capped garden walls.
    const stone = weather("moss", 0x969895),
      cap = weather("tile", 0x57525b);
    for (let i = -9; i <= 9; i++) {
      const z = i * 2.14;
      box(stone, side * 20.22, 0.77, z, 0.3, 1.54, 2.13);
      box(cap, side * 20.22, 1.58, z, 0.42, 0.095, 2.14);
      box(slab, side * 20.22, 0.82, z + 1, 0.42, 1.64, 0.23);
      box(stone, z, 0.53, side * 20.25, 2.13, 1.06, 0.28);
      box(cap, z, 1.1, side * 20.25, 2.14, 0.09, 0.37);
    }
    for (const { edge, z, depth } of plots) {
      obstacle(side * (edge + 9.12 / 2), z, 9.12, depth);
      const n = Math.round(depth / 0.6);
      for (let i = 0; i < n; i++) {
        const mid = z + depth * ((i + 0.5) / n - 0.5);
        const x = side * (edge - 0.58);
        box(slab, x, 0.009, mid, 0.38, 0.032, depth / n - 0.015);
        if (i % 5 === 1) for (let j = -3; j <= 3; j++) box(iron, x, 0.029, mid + j * 0.064, 0.28, 0.01, 0.04);
      }
    }
  }
  poles(scenery, {
    rows: [
      [-13, 4.5, 23, 42.3],
      [-9, 10, 31.4],
    ],
    point(s, side) {
      const z = new Map([
        [-13, 17],
        [4.5, 6],
        [23, -6],
        [42.3, -15],
        [-9, 13],
        [10, -1],
        [31.4, -10],
      ]).get(s)!;
      return new T.Vector3(side * (z < -8 ? 4.2 : 2.82), 0, z);
    },
  });
  for (const p of poleBases) obstacle(p.x, p.z, 0.38, 0.38, 10);
  for (const [x, z] of positions)
    if (blocks.some((b) => b.distanceToPoint(new T.Vector3(x, 0, z)) < 0.66)) throw Error("Blocked post " + x + "," + z);
}
export function rain(scene: T.Scene, renderer: T.WebGLRenderer, camera: T.PerspectiveCamera, sky: T.Mesh) {
  const hdr = renderer.extensions.has("EXT_color_buffer_float");
  const reflector = new T.WebGLRenderTarget(1, 1, { type: hdr ? T.HalfFloatType : T.UnsignedByteType });
  const projection = new T.Matrix4(),
    mirror = new T.PerspectiveCamera();
  const post = hdr ? film(renderer) : null;
  const geometry = new T.PlaneGeometry(41, 41).rotateX(-Math.PI / 2);
  const uv = geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 41 * (uv.getX(i) - 0.5), 41 * uv.getY(i));
  const ground = new T.Mesh(geometry, wetSurface(reflector.texture, projection));
  ground.userData.asphalt = true;
  ground.receiveShadow = true;
  scenery.add(ground);
  neighborhood();
  const { packed } = pack(scenery, scene);
  const sources = [
    ...lamps.map((p) => ({ p, c: new T.Color(0xffae61).multiplyScalar(9) })),
    ...headlights.map((p) => ({ p, c: new T.Color(0xffbf87).multiplyScalar(4) })),
  ];
  for (const { edge, z, depth } of plots)
    for (const sign of [-1, 1]) {
      sources.push({
        p: new T.Vector3((edge + 1.12) * sign, 2.18, z + (2.6 * depth) / 9),
        c: new T.Color(0xffa560).multiplyScalar(1.45),
      });
    }
  irradiance(packed, sources, { width: 108, depth: 108, originX: 54, originZ: 54 });
  for (const mesh of packed) mesh.receiveShadow = true;
  for (const p of lamps) {
    const light = new T.PointLight(0xffaf69, 8, 10);
    light.position.copy(p);
    scene.add(light);
  }
  for (const p of headlights) {
    const light = new T.SpotLight(0xffc592, 12, 13, 0.46, 0.8, 1.7);
    light.position.copy(p);
    light.target.position.copy(p).add(new T.Vector3(0, -0.85, 7));
    scene.add(light, light.target);
  }
  const size = new T.Vector2();
  const forward = new T.Vector3();
  const clip = new T.Plane(new T.Vector3(0, 1, 0), 0.002);
  function reflect(surface: T.Mesh) {
    mirror.position.copy(camera.position);
    mirror.position.y *= -1;
    camera.getWorldDirection(forward);
    forward.y *= -1;
    mirror.up.set(0, 1, 0).applyQuaternion(camera.quaternion);
    mirror.up.y *= -1;
    mirror.lookAt(forward.add(mirror.position));
    mirror.updateMatrixWorld();
    mirror.projectionMatrix.copy(camera.projectionMatrix);
    projection.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    projection.multiply(mirror.projectionMatrix).multiply(mirror.matrixWorldInverse);
    surface.visible = false;
    sky.position.copy(mirror.position);
    renderer.clippingPlanes = [clip];
    renderer.setRenderTarget(reflector);
    renderer.render(scene, mirror);
    surface.visible = true;
    renderer.clippingPlanes = [];
    sky.position.copy(camera.position);
  }
  return (dt: number) => {
    renderer.getDrawingBufferSize(size);
    reflector.setSize(Math.ceil(size.x * 0.5), Math.ceil(size.y * 0.5));
    post?.resize(size.x, size.y);
    camera.visible = false;
    reflect(ground);
    camera.visible = true;
    renderer.setRenderTarget(null);
    if (post) post.render(scene, camera, dt);
    else renderer.render(scene, camera);
  };
}
