import * as T from "three";
import { film } from "../alley/film";
import { wetSurface } from "../alley/road";
import { houses } from "../alley/houses";
import { pack } from "../alley/bake";
import { weather } from "../alley/materials";

export const scenery = new T.Group();
const lamp = new T.MeshBasicMaterial({ color: new T.Color(1, 0.46, 0.128).multiplyScalar(3.8) });
const cube = new T.BoxGeometry();
function box(mat: T.Material, x: number, y: number, z: number, w: number, h: number, d: number) {
  const mesh = new T.Mesh(cube, mat);
  mesh.position.set(x, y, z);
  mesh.scale.set(w, h, d);
  scenery.add(mesh);
}
export function facade(x: number, z: number, w: number, d: number, h: number) {
  const wide = w > d,
    length = Math.max(w, d);
  const board = weather("wood", 0x92684e);
  box(weather("stucco", 0xdfceb5), x, h / 2, z, w, h, d);
  if (length < 3 || h < 2) return;
  for (const sign of [-1, 1]) {
    const face = (mat: T.Material, t: number, y: number, out: number, width: number, height: number, depth: number) => {
      box(
        mat,
        x + (wide ? t : sign * (w / 2 + out)),
        y,
        z + (wide ? sign * (d / 2 + out) : t),
        wide ? width : depth,
        height,
        wide ? depth : width,
      );
    };
    const bays = Math.ceil(length / 3.1);
    for (let i = 0; i < bays; i++) {
      const t = length * ((i + 0.5) / bays - 0.5),
        span = (length / bays) * 0.68;
      face(board, t, h * 0.54, 0.025, span + 0.15, h * 0.38 + 0.12, 0.06);
      face(lamp, t, h * 0.54, 0.063, span, h * 0.38, 0.022);
      for (let j = -3; j <= 3; j++) face(board, t + (j * span) / 8, h * 0.54, 0.094, 0.044, h * 0.38, 0.045);
      face(board, t, h * 0.54, 0.1, span, 0.056, 0.04);
      face(weather("tile", 0x49475c), t, h * 0.76, 0.17, span + 0.32, 0.08, 0.48);
    }
  }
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
  // Re-site residential parcels behind the four perimeter walls, outside all routes.
  const neighborhood = new T.Group();
  houses(neighborhood);
  const sites = neighborhood.children.slice();
  for (let j = 0; j < 4; j++) {
    const row = new T.Group();
    row.rotation.y = (j * Math.PI) / 2;
    scenery.add(row);
    for (let i = 0; i < 4; i++) {
      const plot = sites[4 * j + i];
      plot.scale.x = 1;
      plot.rotation.y = 0;
      plot.position.set(17.6, 0, (i - 1.5) * 9);
      row.add(plot);
    }
  }
  const { packed } = pack(scenery, scene);
  for (const mesh of packed) mesh.receiveShadow = true;
  for (const s of [-1, 1]) {
    for (const z of [14.65, 6, -4.4]) {
      const light = new T.PointLight(0xff9943, 10, 7);
      light.position.set(s * (z === 6 ? 6 : 2.24), 2.25, z);
      scene.add(light);
    }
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
