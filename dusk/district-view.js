// Survey the actual combat streets. Nothing here supplies collision or changes
// a unit's simulated size. The camera and the street share metre coordinates.
import * as T from "three";
import { atmosphere, glow } from "./atmosphere.js";
import { robot } from "./robot.js";
import { town } from "./town.js";
import { castle, works } from "./districts-geometry.js";
import { boxes } from "./map.js";
import { sites } from "./raid.js";

let district;
export function street() {
  if (district) return district;
  const renderer = new T.WebGLRenderer({ antialias: true });
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.26;
  const scene = new T.Scene();
  const sky = atmosphere(scene, { quality: 0 });
  scene.fog = new T.Fog(0x9e829c, 49, 123);
  const rim = new T.DirectionalLight(0xc4deff, 1.25);
  rim.position.set(8, 12, 6);
  scene.add(rim);
  const houses = new T.Group();
  const plans = new Map();
  for (const terrain of [boxes, castle, works]) {
    const start = houses.children.length;
    town(houses, terrain, true);
    plans.set(terrain,houses.children.slice(start));
  }
  let current;
  function show(terrain) {
    if (terrain === current) return;
    current = terrain;
    sky.site(terrain === castle ? 1 : terrain === works ? 2 : 0);
    for (const [key,batch] of plans) for (const mesh of batch) mesh.visible = key === terrain;
  }
  show(boxes);
  scene.add(houses);
  // Dissolve only the material blocking the selected unit. Retain a low wall
  // and stipple the opening so an occluder can't be mistaken for a path.
  const focus = new T.Vector3(0, -500, 0);
  for (const mesh of [
    ...houses.children,
    ...scene.children.filter((m) => m.isMesh && m.material.isMeshStandardMaterial),
  ]) {
    mesh.material = mesh.material.clone();
    mesh.material.onBeforeCompile = (shader) => {
      shader.uniforms.surveyFocus = { value: focus };
      shader.vertexShader =
        "varying vec3 streetPos;\n" +
        shader.vertexShader.replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\n streetPos = position;",
        );
      shader.fragmentShader =
        "varying vec3 streetPos; uniform vec3 surveyFocus;\n" +
        shader.fragmentShader.replace(
          "#include <clipping_planes_fragment>",
          `
          #include <clipping_planes_fragment>
          vec3 d = cameraPosition - surveyFocus;
          vec3 p = streetPos - surveyFocus;
          float a = dot(p,d) / dot(d,d);
          if (surveyFocus.y > -1. && streetPos.y > .42 && a > .005 &&
              length(p - a*d) < 2.1 && mod(gl_FragCoord.x + 3.*gl_FragCoord.y,11.) > 0.) discard;
        `,
        );
    };
  }
  for (const { x, z, name } of sites) {
    const core = name === "CORE",
      radius = core ? 4 : 3;
    const beacon = new T.Group();
    scene.add(beacon);
    beacon.position.set(x, 0, z);
    const ice = new T.MeshBasicMaterial({ color: 0x76ffff, toneMapped: false });
    const ring = new T.Mesh(new T.RingGeometry(radius - 0.11, radius, 64), ice);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.065;
    const stone = new T.Mesh(new T.OctahedronGeometry(core ? 1 : 0.52), ice);
    stone.position.y = core ? 3 : 1.6;
    const cage = new T.Mesh(
      new T.IcosahedronGeometry(core ? 1.46 : 0.86),
      new T.MeshBasicMaterial({ wireframe: true, color: 0x4dfaff }),
    );
    cage.position.copy(stone.position);
    const light = new T.PointLight(0x2beeff, core ? 85 : 30, 8);
    light.position.y = 2.5;
    const shaft = new T.Mesh(
      new T.CylinderGeometry(0.055, 0.27, core ? 14 : 6, 12),
      new T.MeshBasicMaterial({
        color: 0x4afaff,
        transparent: true,
        opacity: 0.4,
        depthWrite: false,
        blending: T.AdditiveBlending,
      }),
    );
    shaft.position.y = core ? 7 : 3;
    beacon.add(light, stone, cage, ring, shaft);
    glow(beacon, 0, stone.position.y, 0, core ? 10 : 6, 0x12ffff, 0.88);
  }
  return (district = { scene, renderer, focus, show });
}

const bodies = new Map();
export function figure(type, color, friendly) {
  const key = type + color + friendly;
  if (!bodies.has(key)) {
    const group = new T.Group();
    const model = robot(type, friendly);
    model.scale.multiplyScalar(1.32);
    if (type === "Wisp") model.position.y = 2.7;
    group.add(model);
    const paint = new T.MeshBasicMaterial({ color, toneMapped: false, side: T.DoubleSide });
    const base = new T.Mesh(new T.RingGeometry(1.15, 1.3, 48), paint);
    base.rotation.x = -Math.PI / 2;
    base.position.y = 0.09;
    const arrow = new T.Mesh(new T.ConeGeometry(0.4, 0.86, 4), paint);
    arrow.rotation.x = -Math.PI / 2;
    arrow.position.set(0, 0.12, -1.65);
    group.add(base, arrow);
    glow(group, 0, 0.4, 0, 3.7, color, 0.46);
    bodies.set(key, group);
  }
  return bodies.get(key).clone();
}
