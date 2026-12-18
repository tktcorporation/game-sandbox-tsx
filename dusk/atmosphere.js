import * as T from "three";
import { Reflector } from "three/addons/objects/Reflector.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
let seed = 174;
const rand = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
const noise = `
 uniform sampler2D grain;
 float n(vec2 p){return texture2D(grain,p/512.).r;}
 float fb(vec2 p){
  return n(p)*.51+n(p*2.13)*.25+n(p*4.7)*.13+n(p*9.4)*.07+n(p*19.)*.04;
 }
`;
export function glow(parent, x, y, z, size, color, alpha = 1) {
  if (!glow.map) {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const ctx = c.getContext("2d"),
      g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (const [r, a] of [
      [0, 1],
      [0.07, 0.55],
      [0.2, 0.24],
      [0.5, 0.07],
      [1, 0],
    ])
      g.addColorStop(r, "rgba(255,255,255," + a + ")");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    glow.map = new T.CanvasTexture(c);
  }
  const m = new T.Sprite(
    new T.SpriteMaterial({
      map: glow.map,
      color,
      opacity: alpha,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  );
  m.position.set(x, y, z);
  m.scale.set(size, size, 1);
  parent.add(m);
  return m;
}
export function atmosphere(scene, settings, south = 40) {
  const grain = new T.DataTexture(
    Uint8Array.from({ length: 512 * 512 * 4 }, () => rand() * 256),
    512,
    512,
  );
  grain.magFilter = T.LinearFilter;
  grain.minFilter = T.LinearMipmapLinearFilter;
  grain.generateMipmaps = true;
  grain.wrapS = grain.wrapT = T.RepeatWrapping;
  grain.needsUpdate = true;
  const uniforms = { grain: { value: grain }, time: { value: 0 } };
  const sky = new T.Mesh(
    new T.SphereGeometry(190, 48, 24),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms,
      vertexShader: `varying vec3 ray;void main(){ray=position;gl_Position=projectionMatrix*viewMatrix*vec4(cameraPosition+position,1.);}`,
      fragmentShader: `varying vec3 ray;uniform float time;
 ${noise}
 void main(){
 vec3 v=normalize(ray);
 float h=max(0.,v.y),s=pow(max(0.,dot(v,normalize(vec3(-.015,.13,-1.)))),16.);
 vec3 c=mix(vec3(.86,.26,.21),vec3(.28,.16,.38),smoothstep(.02,.26,h));
 c=mix(c,vec3(.038,.085,.24),smoothstep(.15,.54,h));
 c+=vec3(2.,.7,.24)*s*exp(-h*7.);
 vec2 uv=v.xz/(h+.11)*2.4+vec2(time*.002,14.);
 float f=fb(uv+fb(uv*2.)*1.7);
 float edge=fb(uv+vec2(0.,.16));
 vec3 cloud=mix(vec3(.073,.06,.159),vec3(.47,.19,.29),(1.-smoothstep(.31,.7,f))*.72);
 cloud+=vec3(1.65,.51,.18)*max(0.,edge-f)*3.*(s+.26);
 c=mix(c,cloud,smoothstep(.39,.6,f)*smoothstep(.02,.18,h));
 c+=vec3(1.3,.37,.09)*pow(s,6.);
 gl_FragColor=vec4(c,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`,
    }),
  );
  sky.frustumCulled = false;
  sky.renderOrder = 5;
  scene.add(sky);
  scene.fog = new T.FogExp2(0x9488af, 0.014);
  const hemi = new T.HemisphereLight(0xb5caff, 0x796785, 1.45);
  const sun = new T.DirectionalLight(0xffb378, 2.45);
  sun.position.set(-22, 25, -50);
  scene.add(hemi, sun);
  // Extend the mesh itself so position.xy still maps to (x, -z) for
  // puddles, drainage lines and the player's reflected muzzle flash.
  const extension = south - 40;
  const asphalt = new T.PlaneGeometry(220, 220 + extension);
  asphalt.translate(0, -extension / 2, 0);
  const floor = new Reflector(asphalt, {
    textureWidth: 768,
    textureHeight: 432,
    multisample: 0,
    clipBias: 0.002,
  });
  floor.rotation.x = -Math.PI / 2;
  const mat = floor.material;
  Object.assign(mat.uniforms, uniforms, {
    siteKind: { value: 0 },
    origin: { value: new T.Vector3() },
    flare: { value: new T.Color() },
    quality: { value: settings.quality },
  });
  mat.vertexShader = "varying vec2 world;" + mat.vertexShader.replace("vUv =", "world=position.xy; vUv =");
  mat.fragmentShader = `uniform vec3 origin,flare; varying vec2 world; varying vec4 vUv;uniform float time,quality,siteKind;uniform sampler2D tDiffuse;
 ${noise}
 void main(){
 vec2 uv=vUv.xy/vUv.w;
 vec2 p=world;
 float a=n(p*74.),rough=fb(p*1.45),wet=smoothstep(.39,.57,rough+.065*a);
 vec2 cell=floor(p*.58);
 float seed=n(cell*15.74);
 vec2 local=fract(p*.58)-.5+vec2(seed-.5,n(cell*3.75)-.5)*.36;
 float phase=fract(time*.59+seed*12.);
 float crest=length(local)-phase*.36;
 float ripple=sin(crest*148.)*exp(-34.*abs(crest))*(1.-phase)*wet;
 vec2 d=(texture2D(grain,p*.15).rg-.5)*vec2(.012,.077)*mix(1.,.22,wet)+local*ripple*.1;
 float angle=abs(normalize(cameraPosition-vec3(p.x,0.,-p.y)).y);
 vec3 ref;
 if(quality>.5){
   ref=(texture2D(tDiffuse,uv+d).rgb+texture2D(tDiffuse,uv-d*.63).rgb+texture2D(tDiffuse,uv+d*.4).rgb)/3.;
 }else{
   ref=mix(vec3(.26,.17,.28),vec3(.085,.09,.19),smoothstep(.02,.53,angle));
 }
 float road=1.-smoothstep(23.3,23.5,p.y);
 float crosswalk=smoothstep(2.7,3.2,min(abs(p.y+12.),abs(p.y-10.)))*road;
 float curb=abs(abs(p.x)-3.85);
 float line=(1.-smoothstep(.045,.065,curb))*crosswalk;
 float lane=(1.-smoothstep(.055,.08,abs(p.x)))*step(.5,fract(p.y*.17))*road;
 float drain=step(4.45,abs(p.x))*step(abs(p.x),4.94)*crosswalk;
 float paint=smoothstep(.14,.58,.78*a+.22*n(p*6.));
 float patchMask=step(.62,rough)*.015;
 vec3 c=vec3(.044,.047,.069)*(.42+a*.76+rough*.44)+patchMask;
 c+=vec3(.42,.41,.36)*(line+lane)*paint*(.48+.54*a)+drain*.045;
 c*=1.-.55*drain*step(.92,fract(p.y*1.45));
 if(siteKind>0.5 && (siteKind<1.5 || p.y>-40.)){
   bool shrine=siteKind<1.5;
   vec2 uvp=p/(shrine?vec2(1.4,.78):vec2(3.,3.));
   if(shrine) uvp.x+=.5*mod(floor(uvp.y),2.);
   vec2 seam=abs(fract(uvp)-.5);
   float joint=1.-smoothstep(.47,.5,max(seam.x,seam.y));
   float slab=n(floor(uvp)*9.72);
   c=(shrine?vec3(.088,.074,.089):vec3(.043,.063,.086))*(.26+.45*a+.5*rough+.37*slab)*(.32+.68*joint);
   if(!shrine) {
     float stripe=1.-smoothstep(.09,.13,abs(abs(p.x)-3.8));
     c+=stripe*vec3(.69,.36,.05)*paint*step(.35,fract(p.y*.25));
   }
 }
 c+=min(vec3(4.),ref)*(.065+.65*wet)*(1.-angle*.81)*(.6+.55*a);
 float lamps=abs(p.x)<13.?3.42:(p.x>0.?25.:24.7);
 float dz=mod(p.y+(p.x>0.?9.:13.),14.)-7.;
 vec2 pool=vec2(abs(p.x)-lamps,dz);
 c+=vec3(1.,.37,.12)*(.24+.68*wet)*exp(-.76*length(pool*vec2(1.38,.81)));
 vec3 offset=origin-vec3(p.x,0.,-p.y);
 c+=flare*(.5+wet)/pow(1.+dot(offset,offset),2.);
 c+=.035*ripple;
 float ao=smoothstep(.0,1.25,abs(abs(p.x)-5.));
 c*=.68+.32*ao;
 gl_FragColor=vec4(c,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`;
  const reflect = floor.onBeforeRender;
  floor.onBeforeRender = function (...args) {
    mat.uniforms.quality.value = settings.quality;
    if (settings.quality > 0) reflect.apply(this, args);
  };
  scene.add(floor);
  // Dense silhouette, cross arms and sagging service cables
  const batches = new Map();
  function part(g, color, x, y, z) {
    g.translate(x, y, z);
    if (!batches.has(color)) batches.set(color, []);
    batches.get(color).push(g);
  }
  const box = (x, y, z, w, h, d, c) => part(new T.BoxGeometry(w, h, d), c, x, y, z);
  for (let i = 0; i < 135; i++) {
    const x = rand() * 164 - 82,
      z = -48 - rand() * 38,
      h = 3 + rand() * 16;
    box(x, h / 2, z, 4 + rand() * 6, h, 6, 0x383449);
    for (let j = 0; j < 6; j++)
      box(x + rand() * 3 - 1.5, 2 + Math.floor((rand() * (h - 1)) / 2) * 2, z + 3, 0.55, 0.45, 0.1, 0xffcf8a);
  }
  const fixtures = new T.Group();
  scene.add(fixtures);
  for (const x of [-4.42, 4.42, -25.7, 26]) {
    for (let i = 0; i < 6; i++) {
      const z = 34 - i * 14 + (x > 0 ? -4 : 0),
        h = 9.1 + rand();
      part(new T.CylinderGeometry(0.105, 0.153, h, 10), 0x62616d, x, h / 2, z);
      for (const y of [4, 6.9, 8.2, h - 0.25]) {
        box(x, y, z, 0.34, 0.13, 0.34, 0x23263a);
        if (y > 6) box(x, y, z, 1.93, 0.09, 0.1, 0x242433);
      }
      part(new T.CylinderGeometry(0.29, 0.27, 0.82, 10), 0x484755, x + 0.36, 7.65, z);
      const side = Math.sign(x);
      box(x - 0.49 * side, 5.7, z, 1.1, 0.065, 0.08, 0x1e2030);
      box(x - side, 5.61, z, 0.62, 0.12, 0.29, 0xffefba);
      glow(fixtures, x - side, 5.53, z, 3.4, 0xff9640, 0.87);
      for (let j = 0; j < 8; j++) {
        const dx = ((j % 3) - 1) * 0.78,
          y = j < 3 ? h : j < 6 ? 8.4 : 6.94 - (j - 6) * 0.23;
        const a = new T.Vector3(x + dx, y, z);
        const b = new T.Vector3(x + dx, y, z - 14);
        if (j === 7) {
          b.x = -x;
          b.z += 10;
        }
        const mid = a.clone().lerp(b, 0.5);
        mid.y -= 0.65 + rand() * 0.85;
        part(
          new T.TubeGeometry(new T.QuadraticBezierCurve3(a, mid, b), 10, j > 5 ? 0.031 : 0.017, 4, false),
          0x141529,
          0,
          0,
          0,
        );
      }
    }
  }
  for (const [c, parts] of batches) {
    const mesh = new T.Mesh(
      mergeGeometries(parts),
      c === 0xffefba
        ? new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(4) })
        : new T.MeshStandardMaterial({ color: c }),
    );
    (c === 0x383449 || c === 0xffcf8a ? scene : fixtures).add(mesh);
    parts.forEach((g) => g.dispose());
  }
  const lights = [-1, 1].map(() => new T.PointLight(0xffa45e, 30, 9));
  scene.add(...lights);
  const frame = (t, cam, flash) => {
    uniforms.time.value = t;
    mat.uniforms.origin.value.copy(flash.position);
    mat.uniforms.flare.value.copy(flash.color).multiplyScalar(flash.intensity * 0.08);
    // Fade out before changing rows or handing the light to another lamp.
    lights.forEach((light, i) => {
      const outer = Math.abs(cam.position.x) > 13;
      const x = outer ? (i ? 25 : -24.7) : i ? 3.42 : -3.42;
      const base = i ? 30 : 34;
      const z = base - 14 * T.MathUtils.clamp(Math.round((base - cam.position.z) / 14), 0, 5);
      light.position.set(x, 5.25, z);
      light.intensity =
        28 *
        (1 - T.MathUtils.smoothstep(Math.abs(cam.position.z - z), 4.5, 7)) *
        (1 - T.MathUtils.smoothstep(Math.abs(cam.position.x - x), 6, 9));
    });
  };
  frame.site = kind => {
    fixtures.visible = kind === 0;
    mat.uniforms.siteKind.value = kind;
  };
  return frame;
}
