import * as T from "three";
import { houses } from "./houses";
import { road } from "./road";
import { props, headlights } from "./props";
import { trees } from "./trees";
import { lamps, poles } from "./poles";
import { lots, center, yaw } from "./layout";
import { irradiance, pack } from "./bake";
import { walking } from "./camera";
import { surrounds, halos } from "./distance";
import { film } from "./film";

const embedded = document.querySelector("#textures");
if (embedded) {
  const textures: Record<string, string> = JSON.parse(embedded.textContent!);
  T.DefaultLoadingManager.setURLModifier((url) => textures[url] ?? url);
}
const loader = document.querySelector<HTMLElement>("#loader")!;
const canvas = document.createElement("canvas");
canvas.addEventListener("webglcontextcreationerror", () => {
  loader.querySelector("p")!.textContent =
    "WebGL 2 が必要です。ブラウザのハードウェア アクセラレーションを有効にしてください。";
});
const renderer = new T.WebGLRenderer({ canvas, powerPreference: "high-performance" });
if (!renderer.extensions.has("EXT_color_buffer_float")) {
  loader.querySelector("p")!.textContent = "この端末は HDR 描画に必要な浮動小数点バッファに対応していません。";
  throw new Error("EXT_color_buffer_float required");
}
document.body.prepend(renderer.domElement);
const scene = new T.Scene(),
  world = new T.Group();
const { camera, step } = walking(renderer.domElement);
const mirror = new T.PerspectiveCamera();
const reflector = new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType });
const projection = new T.Matrix4();
const post = film(renderer);
const cloudMap = new T.TextureLoader().load("/alley/clouds.webp");
cloudMap.colorSpace = T.SRGBColorSpace;
cloudMap.wrapS = T.MirroredRepeatWrapping;
// The panorama is authored in display space. Reconstruct a linear high-range
// source with a hot horizon and cooler diffuse radiance above the clouds.
const sky = new T.Mesh(
  new T.SphereGeometry(110, 48, 24),
  new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    uniforms: { clouds: { value: cloudMap } },
    vertexShader: `varying vec3 dir;void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `uniform sampler2D clouds;varying vec3 dir;
 void main(){
 vec3 d=normalize(dir);float a=atan(d.x,-d.z);
 vec2 uv=vec2(.478+a*.315,.262+asin(clamp(d.y,-1.,1.))*.88);
 vec3 sky=texture2D(clouds,uv).rgb;
 float sun=pow(max(dot(d,normalize(vec3(.12,.09,-1.))),0.),32.);
 vec3 c=sky*(.99+sun*1.89)+vec3(.045,.10,.225)*smoothstep(0.,.52,d.y);
 c=mix(vec3(.04,.038,.069),c,smoothstep(-.19,.015,d.y));
 gl_FragColor=vec4(mix(c,vec3(.025,.058,.14),smoothstep(.62,.96,d.y)),1.);
 }`,
  }),
);
sky.renderOrder = -1;
scene.fog = new T.FogExp2(0x4b5372, 0.016);
const sources: { p: T.Vector3; c: T.Color }[] = [];
function lamp(p: T.Vector3, c: number, power: number) {
  sources.push({ p, c: new T.Color(c).multiplyScalar(power) });
}
const nearby = Array.from({ length: 6 }, () => new T.PointLight(0xffffff, 1, 10, 2));
function lighting() {
  scene.add(new T.HemisphereLight(0x89b1ff, 0x8a96d8, 1.24), ...nearby);
  const sun = new T.DirectionalLight(0xe2dcff, 0.39);
  sun.position.set(4, 6, -23);
  scene.add(sun);
  for (const p of lamps) lamp(p, 0xffb369, 9);
  for (const s of lots)
    for (const side of [-1, 1]) {
      const p = new T.Vector3(4.03 * side, 2.18, 2.6).applyAxisAngle(new T.Vector3(0, 1, 0), yaw(s));
      p.add(new T.Vector3(center(s), 0, -s));
      lamp(p, 0xffa560, 1.45);
    }
  for (const p of headlights) {
    const spot = new T.SpotLight(0xffbf87, 16, 17, 0.48, 0.79, 1.7);
    spot.position.copy(p);
    spot.target.position.copy(p).add(new T.Vector3(-1.45, -0.81, 7.5));
    scene.add(spot, spot.target);
  }
}
let scale = 1;
function resize() {
  const w = innerWidth,
    h = innerHeight;
  const ratio = Math.min(Math.max(1.15, devicePixelRatio), 1.6, Math.sqrt(2048000 / (w * h))) * scale;
  const rw = Math.round(w * ratio),
    rh = Math.round(h * ratio);
  renderer.setSize(rw, rh, false);
  post.resize(rw, rh);
  reflector.setSize(Math.ceil(rw * 0.66), Math.ceil(rh * 0.66));
  camera.aspect = w / h;
  camera.fov = w < h ? 83 : 64;
  camera.updateProjectionMatrix();
}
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
async function start() {
  const ready = new Promise<void>((r) => (T.DefaultLoadingManager.onLoad = () => r()));
  road(world, reflector.texture, projection);
  houses(world);
  trees(world);
  poles(world);
  props(world);
  surrounds(world);
  lighting();
  const flare = halos(scene, lamps, headlights);
  const { packed, asphalt } = pack(world, scene);
  irradiance(packed, sources);
  await ready;
  const env = new T.Scene();
  env.add(sky);
  const gen = new T.PMREMGenerator(renderer);
  const map = gen.fromScene(env, 0.025, 0.1, 150, { size: 128 });
  scene.environment = map.texture;
  scene.environmentIntensity = 0.215;
  gen.dispose();
  scene.add(sky);
  resize();
  window.addEventListener("resize", resize);
  let last = performance.now(),
    count = 0,
    elapsed = 0;
  function draw(t: number) {
    const dt = Math.max(0.001, Math.min((t - last) * 0.001, 0.25));
    last = t;
    for (let i = 0; i < Math.ceil(dt * 60); i++) step(dt / Math.ceil(dt * 60));
    sources.sort((a, b) => a.p.distanceToSquared(camera.position) - b.p.distanceToSquared(camera.position));
    nearby.forEach((point, i) => {
      const src = sources[i];
      point.position.copy(src.p);
      point.color.copy(src.c);
    });
    flare(camera.position);
    reflect(asphalt);
    post.render(scene, camera, dt);
    if (!count) {
      setTimeout(() => (document.querySelector<HTMLElement>("#help")!.style.opacity = "0"), 4900);
      loader.style.opacity = "0";
      document.body.dataset.ready = "true";
    }
    count++;
    elapsed += dt;
    if (count === 48) {
      if (elapsed > 1.75 && scale > 0.68) {
        scale *= 0.84;
        resize();
      }
      count = 1;
      elapsed = 0;
    }
    requestAnimationFrame(draw);
  }
  requestAnimationFrame(draw);
}
start().catch((err) => {
  console.error(err);
  loader.querySelector("p")!.textContent = "読み込みに失敗しました。ページを再読み込みしてください。";
});
