import * as THREE from "three";

type Finish = "stucco" | "concrete" | "moss" | "tile" | "metal" | "wood" | "timber";
const profiles: Record<Finish, [number, number, number, number]> = {
  // width and height in metres, bump amplitude, metallic fraction
  stucco: [3.5, 3.2, 0.003, 0],
  concrete: [2.3, 2.3, 0.003, 0],
  moss: [2.2, 1.45, 0.0045, 0],
  wood: [1.55, 2.8, 0.003, 0],
  timber: [1.55, 2.8, 0.003, 0],
  tile: [1.7, 1.7, 0.001, 0],
  metal: [1.75, 2.6, 0.0012, 0.45],
};
const textures = new Map<string, THREE.Texture>();
const surfaces = new Map<string, THREE.MeshStandardMaterial>();
function load(name: string, color = false) {
  let tex = textures.get(name);
  if (!tex) {
    tex = new THREE.TextureLoader().load("/alley/" + name + ".webp");
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    if (color) tex.colorSpace = THREE.SRGBColorSpace;
    textures.set(name, tex);
  }
  return tex;
}
export function weather(kind: Finish, color: number) {
  const key = kind + ":" + color;
  let surface = surfaces.get(key);
  if (!surface) {
    const fname = kind === "timber" ? "wood" : kind;
    const packed = load(fname + "-surface");
    surface = new THREE.MeshStandardMaterial({
      color,
      map: load(fname, true),
      bumpMap: packed,
      bumpScale: profiles[kind][2],
      roughnessMap: packed,
      roughness: 1,
      metalness: profiles[kind][3],
    });
    surface.userData.weather = kind;
    surfaces.set(key, surface);
  }
  return surface;
}

// Static world-space box projection before baking. Adjacent masonry courses
// share rain trails, while individual boards start at different grain offsets.
export function mapWeatherUV(mesh: THREE.Mesh) {
  const m = mesh.material;
  if (Array.isArray(m) || !m.userData.weather) return;
  const kind = m.userData.weather as Finish;
  const [w, h] = profiles[kind];
  const world = mesh.matrixWorld;
  const geo = (mesh.geometry = mesh.geometry.clone());
  const { position, normal } = geo.attributes;
  if (!normal) return;
  const coords = new THREE.BufferAttribute(new Float32Array(position.count * 2), 2);
  // The shared vertices of a round utility pole cannot switch projection
  // halfway around the shaft. Unwrap in metres along its native seam.
  if (geo instanceof THREE.CylinderGeometry) {
    const { radiusTop, radiusBottom, height, thetaLength } = geo.parameters;
    const scale = new THREE.Vector3().setFromMatrixScale(world);
    const circumference = (thetaLength * (radiusTop + radiusBottom) * Math.abs(scale.x)) / 2;
    for (let i = 0; i < position.count; i++) {
      if (Math.abs(normal.getY(i)) > 0.99) {
        coords.setXY(i, (position.getX(i) * scale.x) / w, (position.getZ(i) * scale.z) / h);
      } else {
        coords.setXY(i, (geo.attributes.uv.getX(i) * circumference) / w, (geo.attributes.uv.getY(i) * height * scale.y) / h);
      }
    }
    geo.setAttribute("uv", coords);
    return;
  }
  const mat = new THREE.Matrix3().getNormalMatrix(world);
  const p = new THREE.Vector3().setFromMatrixPosition(world),
    n = new THREE.Vector3();
  const offset = kind === "wood" || kind === "timber" ? Math.sin(p.x * 132 + p.y * 62 + p.z * 127) : 0;
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i).applyMatrix4(world);
    n.fromBufferAttribute(normal, i).applyNormalMatrix(mat);
    const flat = Math.abs(n.y) > 0.73;
    let u = flat || Math.abs(n.z) > Math.abs(n.x) ? p.x : p.z;
    let v = flat ? p.z : p.y;
    if (kind === "timber") [u, v] = [v, u];
    coords.setXY(i, u / w + offset, v / h + offset * 0.31);
  }
  geo.setAttribute("uv", coords);
}
