import * as T from "three";
import { center, yaw } from "./layout";
import { weather } from "./materials";

const loader = new T.TextureLoader();
function packed(file: string) {
  const t = loader.load("/alley/" + file + ".webp");
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.flipY = false;
  t.anisotropy = 4;
  return t;
}

// Packed linear data, see scripts/alley-asphalt.py. Sample at both aggregate and
// asphalt-patch scales. The reflected view is linear HDR, before exposure.
export function wetSurface(reflection: T.Texture, matrix: T.Matrix4) {
  const mat = new T.MeshStandardMaterial({ color: 0x494848 });
  const chips = packed("chip"),
    wear = packed("wear");
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      roadChips: { value: chips },
      roadWear: { value: wear },
      roadMirror: { value: reflection },
      roadVP: { value: matrix },
    });
    shader.vertexShader =
      "varying vec3 roadP; varying vec2 roadUV;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `
    #include <begin_vertex>
    roadP=(modelMatrix*vec4(position,1.)).xyz;
    roadUV=uv;
  `,
      );
    shader.fragmentShader =
      `
    varying vec3 roadP;
    varying vec2 roadUV;
    uniform sampler2D roadMirror,roadChips,roadWear;
    uniform mat4 roadVP;
  ` +
      shader.fragmentShader
        .replace(
          "#include <roughnessmap_fragment>",
          `
    vec3 chip=texture2D(roadChips,roadUV/1.66).rgb;
    vec3 worn=texture2D(roadWear,roadUV/vec2(4.16,33.28)+vec2(.5,0.)).rgb;
    vec3 grain=texture2D(roadChips,roadUV/6.8).rgb;
    float aggregate=chip.r-.51+.31*(grain.r-.51);
    float level=worn.r-.28*aggregate;
    float film=smoothstep(.25,.61,level);
    float pool=smoothstep(.544,.635,level);
    float roughnessFactor=mix(.86,.33,film)-.22*pool;
    float seamAO=.48+.52*smoothstep(0.,.12,2.08-abs(roadUV.x));
    diffuseColor.rgb*=max(.025,1.63*worn.g+aggregate*1.65)*mix(1.39,.37,film)*seamAO;
    vec2 grit=(chip.gb-.5)+.36*(grain.gb-.5);
    vec2 viewBreak=grit*mix(.87,.009,pool);
  `,
        )
        .replace(
          "#include <normal_fragment_maps>",
          `
    #include <normal_fragment_maps>
    normal=normalize(normal+mat3(viewMatrix)*vec3(viewBreak.x,0.,viewBreak.y));
  `,
        )
        .replace(
          "#include <opaque_fragment>",
          `
    vec4 projected=roadVP*vec4(roadP,1.);
    vec2 uvR=projected.xy/projected.w;
    // Grazing angles stretch specular lobes vertically. In a filled depression
    // sub-mm aggregate disappears under the surface and the image sharpens.
    vec2 scatter=viewBreak*vec2(.033,.17);
    float radius=.00025+.035*roughnessFactor*roughnessFactor;
    vec2 tap=vec2(.064*scatter.x,radius);
    vec2 q=uvR+scatter;
    vec3 mirrored=texture2D(roadMirror,q).rgb*.34
                 +(texture2D(roadMirror,q+tap).rgb+texture2D(roadMirror,q-tap).rgb)*.22
                 +(texture2D(roadMirror,q+tap*2.25).rgb+texture2D(roadMirror,q-tap*2.25).rgb)*.11;
    float grazing=1.-clamp(normalize(cameraPosition-roadP).y,0.,1.);
    float fresnel=.042+.94*pow(grazing,4.);
    float amount=seamAO*smoothstep(.07,.65,worn.g)*(.039+.60*film+.34*pool);
    outgoingLight=totalDiffuse*(1.-amount*fresnel)+reflectedLight.directSpecular*.29+
                  mix(reflectedLight.indirectSpecular,mirrored*fresnel,amount)+totalEmissiveRadiance;
    #include <opaque_fragment>
  `,
        );
  };
  return mat;
}

function point(x: number, s: number, y = 0) {
  const a = yaw(Math.min(s, 56)) * T.MathUtils.smoothstep(59 - s, 0, 3);
  return new T.Vector3(center(s) + x * Math.cos(a), y, -s - x * Math.sin(a));
}

export function road(parent: T.Group, reflection: T.Texture, matrix: T.Matrix4) {
  // Sweep in road-local metres so the physical texture scale stays consistent through the bend.
  function ribbon(x0: number, x1: number, y: number, material: T.Material) {
    const p: number[] = [],
      uv: number[] = [],
      idx: number[] = [];
    for (let i = 0; i <= 364; i++) {
      const s = i * 0.25 - 21;
      for (const x of [x0, x1]) {
        p.push(...point(x, s, y).toArray());
        uv.push(x, s);
      }
      const j = 2 * i;
      if (i > 0) idx.push(j - 2, j - 1, j, j, j - 1, j + 1);
    }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(p, 3));
    g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new T.Mesh(g, material);
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }
  const street = ribbon(-2.08, 2.08, 0, wetSurface(reflection, matrix));
  street.userData.asphalt = true;
  const slab = weather("concrete", 0x98938a),
    apron = weather("concrete", 0x807e78);
  const drain = weather("metal", 0x474945),
    cavity = new T.MeshStandardMaterial({ color: 0x161b18, roughness: 0.5 });
  const cube = new T.BoxGeometry();
  function box(x: number, s: number, y: number, w: number, h: number, d: number, m: T.Material) {
    const obj = new T.Mesh(cube, m);
    obj.position.copy(point(x, s, y));
    obj.rotation.y = yaw(s);
    obj.scale.set(w, h, d);
    parent.add(obj);
  }
  for (const side of [-1, 1]) {
    const strip = (a: number, b: number, y: number, m: T.Material) => ribbon(side > 0 ? a : -b, side > 0 ? b : -a, y, m);
    strip(2.08, 2.42, -0.048, cavity);
    strip(2.08, 2.118, 0.001, slab);
    strip(2.382, 2.42, 0.001, slab);
    strip(2.42, 14, 0, apron);
    for (let i = 0; i < 151; i++) {
      const s = -20.7 + i * 0.6,
        x = 2.25 * side;
      const d = point(x, s - 0.3).distanceTo(point(x, s + 0.3));
      if ((i + (side < 0 ? 3 : 0)) % 11 === 0) {
        for (const z of [-1, 1]) box(x, s + z * d * 0.482, -0.015, 0.266, 0.033, 0.022, drain);
        for (let j = -5; j <= 5; j++) box(x + j * 0.024, s, -0.013, 0.011, 0.029, d - 0.036, drain);
        for (const z of [-1, 0, 1]) box(x, s + z * d * 0.27, -0.012, 0.266, 0.028, 0.009, drain);
      } else {
        box(x, s, -0.025, 0.266, 0.05, d - 0.008, slab);
        for (const z of [-1, 1]) box(x, s + z * (d * 0.5 - 0.018), 0.0006, 0.104, 0.001, 0.023, cavity);
      }
      if (i % 3 === 0) box(side * 2.69, s, 0.0004, 0.54, 0.0008, 0.008, cavity);
    }
  }
  fallenLeaves(parent);
  // Recessed iron utility covers with a concentric tread.
  for (const [x, s] of [
    [-1.04, 3.26],
    [0.46, 17.9],
    [-0.78, 32.9],
    [0.22, 48.3],
    [-0.41, -9.5],
  ]) {
    const base = point(x, s);
    function add(g: T.BufferGeometry, y: number, m: T.Material) {
      const mesh = new T.Mesh(g, m);
      mesh.position.copy(base);
      mesh.position.y = y;
      parent.add(mesh);
    }
    add(new T.CylinderGeometry(0.33, 0.33, 0.007, 48), 0.001, cavity);
    add(new T.CylinderGeometry(0.311, 0.311, 0.005, 48), 0.004, drain);
    for (const r of [0.055, 0.149, 0.29, 0.319])
      add(new T.TorusGeometry(r, 0.005, 5, 48).rotateX(Math.PI / 2), 0.006, drain);
    for (let i = -4; i <= 4; i++)
      for (let j = -4; j <= 4; j++)
        if (i * i + j * j < 22 && i * i + j * j > 0) {
          const bar = new T.Mesh(cube, drain);
          bar.position.set(base.x + i * 0.057, 0.007, base.z + j * 0.057);
          bar.rotation.y = (i + j) % 2 ? -0.78 : 0.78;
          bar.scale.set(0.045, 0.004, 0.015);
          parent.add(bar);
        }
  }
}

// Debris collects at the gutter in irregular drifts. A bent midrib gives each
// leaf a small glint from a different angle as the viewer moves.
function fallenLeaves(parent: T.Group) {
  const blade = new T.BufferGeometry();
  blade.setAttribute(
    "position",
    new T.Float32BufferAttribute(
      [
        0, 0.003, -0.62, 0, 0.09, -0.15, 0, 0.04, 0.24, 0, 0.05, 0.5, -0.2, 0, -0.14, -0.145, 0.013, 0.24, 0.18, 0.015,
        -0.14, 0.15, 0.01, 0.24,
      ],
      3,
    ),
  );
  blade.setAttribute("uv", new T.Float32BufferAttribute(new Float32Array(16), 2));
  blade.setIndex([0, 4, 1, 1, 4, 5, 1, 5, 2, 2, 5, 3, 0, 1, 6, 1, 2, 6, 6, 2, 7, 2, 3, 7]);
  blade.computeVertexNormals();
  const palette = [0x544627, 0x756026, 0xb78846, 0x883817, 0x989235, 0x586535].map(
    (color) => new T.MeshStandardMaterial({ color, roughness: 0.39 }),
  );
  let seed = 9279;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const side of [-1, 1]) {
    for (let s = -17; s < 54; s += 0.52 + rnd() * 2.4) {
      const n = 1 + Math.floor(rnd() ** 2 * 17);
      for (let i = 0; i < n; i++) {
        const x = side * (2.085 - rnd() ** 3 * (rnd() > 0.9 ? 1.85 : 0.45)),
          z = s + rnd() * 1.04;
        const leaf = new T.Mesh(blade, palette[Math.floor(rnd() * palette.length)]);
        leaf.position.copy(point(x, z, 0.0015 + rnd() * 0.001));
        const size = 0.044 + rnd() * 0.075;
        leaf.scale.set(size * (0.45 + rnd() * 0.8), size, size);
        leaf.rotation.y = rnd() * Math.PI * 2;
        parent.add(leaf);
      }
    }
  }
}
