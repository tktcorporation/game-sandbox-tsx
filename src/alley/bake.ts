import * as T from "three";
import { mapWeatherUV } from "./materials";

// Bake transforms and pack identical surfaces into street sections. Reflection
// changes the handedness of the left-side parcels; restore CCW triangle winding.
export function pack(source: T.Group, scene: T.Scene) {
  const groups = new Map<string, { mat: T.Material; parts: T.Mesh[] }>();
  source.updateMatrixWorld(true);
  let asphalt: T.Mesh | undefined;
  source.traverse((obj) => {
    if (!(obj instanceof T.Mesh)) return;
    if (obj.userData.asphalt) {
      asphalt = obj;
      return;
    }
    mapWeatherUV(obj);
    const key = obj.material.uuid + ":" + Math.floor(obj.matrixWorld.elements[14] / 32);
    if (!groups.has(key)) groups.set(key, { mat: obj.material, parts: [] });
    groups.get(key)!.parts.push(obj);
  });
  const packed: T.Mesh[] = [];
  const vec = new T.Vector3(),
    norm = new T.Matrix3();
  groups.forEach(({ mat, parts }) => {
    let nv = 0,
      ni = 0;
    for (const m of parts) {
      const n = m.geometry.attributes.position.count;
      nv += n;
      ni += m.geometry.index?.count ?? n;
    }
    const pos = new Float32Array(nv * 3),
      normal = new Float32Array(nv * 3),
      uv = new Float32Array(nv * 2);
    const color = mat.vertexColors ? new Float32Array(nv * 3) : null;
    const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
    let i = 0,
      j = 0;
    for (const m of parts) {
      const a = m.geometry.attributes,
        index = m.geometry.index,
        n = index?.count ?? a.position.count,
        flip = m.matrixWorld.determinant() < 0;
      norm.getNormalMatrix(m.matrixWorld);
      for (let k = 0; k < n; k++) {
        const l = flip ? k + (k % 3 === 1 ? 1 : k % 3 === 2 ? -1 : 0) : k;
        idx[j++] = i + (index ? index.getX(l) : l);
      }
      for (let k = 0; k < a.position.count; k++, i++) {
        vec
          .fromBufferAttribute(a.position, k)
          .applyMatrix4(m.matrixWorld)
          .toArray(pos, i * 3);
        if (a.normal)
          vec
            .fromBufferAttribute(a.normal, k)
            .applyNormalMatrix(norm)
            .toArray(normal, i * 3);
        if (a.uv) {
          uv[i * 2] = a.uv.getX(k);
          uv[i * 2 + 1] = a.uv.getY(k);
        }
        if (color && a.color) vec.fromBufferAttribute(a.color, k).toArray(color, i * 3);
      }
    }
    const g = new T.BufferGeometry();
    for (const [key, data] of Object.entries({ position: pos, normal, uv, color }))
      if (data) g.setAttribute(key, new T.BufferAttribute(data, key === "uv" ? 2 : 3));
    g.setIndex(new T.BufferAttribute(idx, 1));
    const m = new T.Mesh(g, mat);
    scene.add(m);
    packed.push(m);
  });
  if (!asphalt) throw Error("Missing asphalt surface");
  scene.add(asphalt);
  packed.push(asphalt);
  source.clear();
  return { packed, asphalt };
}

// Static diffuse GI. A 40 cm voxel captures surface albedo and emitted flux.
// Sweep sky visibility, inject direct illumination, then gather two diffuse
// bounces along the 26 lattice directions. The HDR volume stores incident
// radiance and sky access, sampled just outside each fragment at runtime.
export function irradiance(
  meshes: T.Mesh[],
  sources: { p: T.Vector3; c: T.Color }[],
  grid = { width: 80, depth: 212, originX: 25, originZ: 155 },
) {
  const { width: nx, depth: nz, originX, originZ } = grid;
  const ny = 31,
    stride = nx * ny,
    N = stride * nz;

  const albedo = new Float32Array(N * 3),
    emission = new Float32Array(N * 3);
  const solid = new Uint8Array(N),
    ao = new Float32Array(N);
  for (const mesh of meshes) {
    const mat = mesh.material as T.MeshStandardMaterial;
    if (!mat.isMeshStandardMaterial || mat.alphaTest > 0) continue;
    const g = mesh.geometry,
      attr = g.attributes.position,
      ix = g.index!;
    const a = new T.Vector3(),
      b = a.clone(),
      c = a.clone();
    for (let i = 0; i < ix.count; i += 3) {
      a.fromBufferAttribute(attr, ix.getX(i));
      b.fromBufferAttribute(attr, ix.getX(i + 1)).sub(a);
      c.fromBufferAttribute(attr, ix.getX(i + 2)).sub(a);
      const area = b.lengthSq() * c.lengthSq() - b.dot(c) ** 2;
      if (area < 0.0006 && mat.emissiveIntensity <= 1) continue;
      const n = Math.max(1, Math.ceil(Math.max(b.length(), c.length()) * 3.4));
      for (let u = 0; u <= n; u++)
        for (let v = 0; u + v <= n; v++) {
          const x = Math.floor(originX + 2.5 * (a.x + (b.x * u + c.x * v) / n));
          const y = Math.floor(1.5 + 2.5 * (a.y + (b.y * u + c.y * v) / n));
          const z = Math.floor(originZ + 2.5 * (a.z + (b.z * u + c.z * v) / n));
          if (x < 0 || y < 0 || z < 0 || x >= nx || y >= ny || z >= nz) continue;
          const k = x + y * nx + z * stride;
          solid[k] = 1;
          albedo[3 * k] = mat.color.r;
          albedo[3 * k + 1] = mat.color.g;
          albedo[3 * k + 2] = mat.color.b;
          for (let j = 0; j < 3; j++)
            emission[3 * k + j] = Math.max(
              emission[3 * k + j],
              mat.emissive[(["r", "g", "b"] as const)[j]] * mat.emissiveIntensity * 0.48,
            );
        }
    }
  }
  const dirs: number[] = [];
  for (let z = -1; z <= 1; z++)
    for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) if (x || y || z) dirs.push(x + y * nx + z * stride);
  const field = new Float32Array(N * 4);
  for (let z = 1; z < nz - 1; z++)
    for (let x = 1; x < nx - 1; x++)
      for (let y = ny - 1; y >= 0; y--) {
        const k = x + y * nx + z * stride;
        let sky = 0;
        for (const dz of [-stride, 0, stride])
          for (const dx of [-1, 0, 1]) {
            const h = k + nx + dx + dz;
            sky += y === ny - 1 ? 1 : solid[h] ? 0 : ao[h];
          }
        ao[k] = sky / 9;
        field[k * 4 + 3] = ao[k];
      }
  // Light transport from the downward-facing lanterns and reflected skylight.
  let scatter = new Float32Array(N * 3);
  for (let z = 1; z < nz - 1; z++)
    for (let y = 0; y < ny - 1; y++)
      for (let x = 1; x < nx - 1; x++) {
        const k = x + y * nx + z * stride;
        if (!solid[k]) continue;
        const sky = ao[k],
          P = new T.Vector3((x - originX + 0.5) * 0.4, (y - 1) * 0.4, (z - originZ + 0.5) * 0.4);
        let r = sky * 0.18,
          g = sky * 0.33,
          b = sky * 0.58;
        for (const { p, c } of sources) {
          const d = p.distanceToSquared(P);
          if (d > 49) continue;
          const att = 1 / (Math.PI * (1 + d));
          r += att * c.r;
          g += att * c.g;
          b += att * c.b;
        }
        for (let j = 0; j < 3; j++) scatter[3 * k + j] = emission[3 * k + j] + albedo[3 * k + j] * [r, g, b][j];
      }
  for (let pass = 0; pass < 2; pass++) {
    const next = new Float32Array(N * 3);
    for (let z = 2; z < nz - 2; z++)
      for (let y = 1; y < ny - 1; y++)
        for (let x = 2; x < nx - 2; x++) {
          const k = x + y * nx + z * stride;
          if (ao[k] > 0.99 && y > 18) continue;
          let r = 0,
            g = 0,
            b = 0;
          for (const step of dirs) {
            let q = k;
            for (let d = 1; d < 12; d++) {
              q += step;
              if (q < 0 || q >= N || q % nx === 0 || q % nx === nx - 1 || Math.floor(q / nx) % ny === ny - 1) break;
              if (!solid[q]) continue;
              const weight = 0.03846 / (1 + 0.004 * d * d);
              r += scatter[3 * q] * weight;
              g += scatter[3 * q + 1] * weight;
              b += scatter[3 * q + 2] * weight;
              break;
            }
          }
          field[k * 4] += r;
          field[k * 4 + 1] += g;
          field[k * 4 + 2] += b;
          if (solid[k]) {
            next[3 * k] = r * albedo[3 * k];
            next[3 * k + 1] = g * albedo[3 * k + 1];
            next[3 * k + 2] = b * albedo[3 * k + 2];
          }
        }
    scatter = next;
  }
  const volume = new T.Data3DTexture(Uint16Array.from(field, T.DataUtils.toHalfFloat), nx, ny, nz);
  volume.format = T.RGBAFormat;
  volume.type = T.HalfFloatType;
  volume.minFilter = volume.magFilter = T.LinearFilter;
  volume.needsUpdate = true;
  const mats = new Set(meshes.map((m) => m.material as T.MeshStandardMaterial));
  mats.forEach((mat) => {
    if (!mat.isMeshStandardMaterial) return;
    const prev = mat.onBeforeCompile,
      key = mat.customProgramCacheKey();
    mat.customProgramCacheKey = () => key + "alleyGI";
    mat.onBeforeCompile = (s, renderer) => {
      prev.call(mat, s, renderer);
      s.uniforms.bounceMap = { value: volume };
      s.vertexShader =
        "varying vec3 alleyPoint;\n" +
        s.vertexShader.replace(
          "#include <project_vertex>",
          "#include <project_vertex>\nalleyPoint=(modelMatrix*vec4(transformed,1.)).xyz;",
        );
      s.fragmentShader =
        "varying vec3 alleyPoint; uniform highp sampler3D bounceMap;\n" +
        s.fragmentShader
          .replace(
            "#include <lights_fragment_end>",
            `
    vec3 wn=inverseTransformDirection(normal,viewMatrix);
    vec3 tc=((alleyPoint+wn*.32)*2.5+vec3(${originX}.,1.5,${originZ}.))/vec3(${nx}.,31.,${nz}.);
    vec4 bounce=texture(bounceMap,clamp(tc,.003,.997));
    irradiance*=.18+.82*bounce.w;
    iblIrradiance*=.22+.78*bounce.w;
    radiance*=.28+.72*bounce.w;
    irradiance+=PI*bounce.rgb*.97;
    #include <lights_fragment_end>`,
          )
          .replace(
            "#include <opaque_fragment>",
            `
    // Extremely grazing microfacets must not poison the half-float bloom pyramid.
    if(any(isnan(outgoingLight)) || any(isinf(outgoingLight))) outgoingLight=vec3(.02);
    outgoingLight=clamp(outgoingLight,vec3(0.),vec3(32.));
    #include <opaque_fragment>`,
          );
    };
  });
  return volume;
}
