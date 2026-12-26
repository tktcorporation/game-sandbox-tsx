import * as T from 'three'
let seed = 34265
function random() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
  return seed / 4294967296
}
function canvas(w, h = w) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c.getContext('2d')
}
function noise(size = 512) {
  const field = new Float32Array(size * size)
  for (let k = 4; k <= size; k *= 2) {
    const l = Float32Array.from({ length: k * k }, () => random() - 0.5),
      s = (x, y) => l[(x % k) + (y % k) * k],
      weight = 0.55 * Math.pow(4 / k, 0.28)
    for (let i = 0; i < field.length; i++) {
      let u = ((i % size) * k) / size,
        v = (Math.floor(i / size) * k) / size,
        ix = u | 0,
        iy = v | 0
      u -= ix
      v -= iy
      u *= u * (3 - 2 * u)
      v *= v * (3 - 2 * v)
      field[i] +=
        ((s(ix, iy) * (1 - u) + s(ix + 1, iy) * u) * (1 - v) +
          (s(ix, iy + 1) * (1 - u) + s(ix + 1, iy + 1) * u) * v) *
        weight
    }
  }
  const bytes = new Uint8Array(size * size * 4)
  for (let i = 0; i < field.length; i++) {
    bytes[i * 4] = Math.min(255, Math.max(0, Math.round(128 + field[i] * 256)))
    bytes[i * 4 + 1] = random() * 255
    bytes[i * 4 + 2] = random() * 255
    bytes[i * 4 + 3] = 255
  }
  const t = new T.DataTexture(bytes, size, size)
  t.wrapS = t.wrapT = T.RepeatWrapping
  t.generateMipmaps = true
  t.magFilter = T.LinearFilter
  t.minFilter = T.LinearMipMapLinearFilter
  t.needsUpdate = true
  return t
}

// Small, deterministic light field for surfaces at ground level. The red channel
// darkens contact edges, green is diffuse light from fixtures, blue is sky access.
function groundField(level) {
  const ctx = canvas(1024)
  ctx.fillStyle = '#ff00ff'
  ctx.fillRect(0, 0, 1024, 1024)
  ctx.lineJoin = 'round'
  for (const [x0, x1, y0, y1, k] of [
    [-25, -4, 1.4, 30.5, 0.67],
    [8, 24, 3, 26, 0.79],
    [-25, -11, 33, 46.8, 0.77],
    [5.1, 8.6, 3, 31, 0.48],
  ]) {
    ctx.fillStyle = 'rgba(255,0,0,' + k + ')'
    ctx.fillRect((32 + x0) * 16, (54 - y1) * 16, (x1 - x0) * 16, (y1 - y0) * 16)
  }
  for (const [w, alpha] of [
    [3.2, 0.105],
    [1.35, 0.14],
    [0.64, 0.24],
    [0.29, 0.34],
    [0.115, 0.45],
  ]) {
    ctx.lineWidth = w * 16
    ctx.strokeStyle = 'rgba(0,0,0,' + alpha + ')'
    for (const [x, u, y, v, b, e, k] of level.colliders) {
      if (b > 0.25 || k === 'rail') continue
      ctx.strokeRect((x + 32) * 16, (54 - v) * 16, (u - x) * 16, (v - y) * 16)
    }
    for (const [x, u, y, v] of level.ramps)
      ctx.strokeRect((x + 32) * 16, (54 - v) * 16, (u - x) * 16, (v - y) * 16)
  }
  ctx.globalCompositeOperation = 'lighter'
  for (const [x, y, h] of level.lights) {
    const a = (x + 32) * 16,
      b = (54 - y) * 16,
      r = 16 * Math.min(6.8, h + 2)
    const grad = ctx.createRadialGradient(a, b, 0, a, b, r)
    grad.addColorStop(0, 'rgba(0,255,0,' + Math.min(0.7, 1.88 / h) + ')')
    grad.addColorStop(0.58, 'rgba(0,255,0,' + 0.52 / h + ')')
    grad.addColorStop(1, 'rgba(0,255,0,0)')
    ctx.fillStyle = grad
    ctx.fillRect(a - r, b - r, 2 * r, 2 * r)
  }
  return new T.CanvasTexture(ctx.canvas)
}

const heavens = `
uniform sampler2D mist;
uniform float clockAt;
const vec3 dawn=vec3(.111,.064,-1.);
vec3 skyColor(vec3 r){
 float y=max(0.,r.y);
 float da=length(normalize(dawn)-r);
 float aureole=exp(-da*3.54);
 float line=exp(-y*7.);
 vec3 c=mix(vec3(.20,.325,.535),vec3(.027,.075,.168),smoothstep(.015,.62,y));
 c+=vec3(.193,.068,.058)*line;
 c+=vec3(.95,.217,.026)*aureole;
 c+=vec3(.91,.373,.034)*exp(-da*13.);
 // A perspective cloud deck. The breaks are lit from below along the horizon.
 vec2 st=r.xz/(y+.067)*.064;
 st.x+=.44+clockAt*.0009;
 float base=texture2D(mist,st).r;
 float billow=texture2D(mist,st*2.93+base*.05).r;
 float cover=.5*base+.29*billow+.14*texture2D(mist,st*8.8).r+.07*texture2D(mist,st*18.25).r;
 float shade=smoothstep(.417,.67,cover);
 float edge=smoothstep(.18,.456,cover)*(1.-smoothstep(.438,.62,cover));
 float overcast=smoothstep(.272,.519,cover)*(.14+.84*smoothstep(.035,.24,y));
 vec3 puff=mix(vec3(.136,.2,.349),vec3(.022,.05,.114),shade);
 puff+=vec3(1.01,.198,.065)*(edge+.12)*aureole;
 puff+=vec3(.28,.118,.09)*line;
 c=mix(c,puff,overcast);
 c+=vec3(.84,.326,.047)*exp(-da*31.);
 c+=vec3(3.,2.3,.97)*(1.-smoothstep(.010,.012,da));
 return c;
}
`
function surroundings(scene, uniforms) {
  const sky = new T.Mesh(
    new T.SphereGeometry(384, 32, 16),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms,
      vertexShader: `varying vec3 ray;
   void main(){ray=position;gl_Position=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.);}`,
      fragmentShader:
        heavens +
        `
   varying vec3 ray;
   void main(){
     gl_FragColor=vec4(skyColor(normalize(ray)),1.);
     #include <colorspace_fragment>
   }`,
    }),
  )
  sky.frustumCulled = false
  sky.renderOrder = 3
  scene.add(sky)
  const sea = new T.Mesh(
    new T.PlaneGeometry(456, 456),
    new T.ShaderMaterial({
      uniforms,
      vertexShader: `varying vec3 at;
   void main(){
     at=(modelMatrix*vec4(position,1.)).xyz;
     gl_Position=projectionMatrix*viewMatrix*vec4(at,1.);
   }`,
      fragmentShader:
        heavens +
        `
   uniform sampler2D reflection;
   uniform mat4 mirrorVP;
   varying vec3 at;
   void main(){
     vec2 q=at.xz;
     vec3 r=normalize(at-cameraPosition);
     vec3 n=texture2D(mist,q*vec2(.095,.75)+vec2(.007,.041)*clockAt).rgb;
     vec3 ripples=texture2D(mist,q*vec2(.019,.2)-vec2(.004,.025)*clockAt).rgb;
     vec2 slope=vec2(n.r-.5,ripples.r-.5)*vec2(.097,.24)+(n.gb-.5)*.037;
     vec3 lift=normalize(vec3(r.x+slope.x,-r.y+slope.y,r.z));
     vec3 c=vec3(.021,.081,.117)+vec3(.053,.064,.111)*ripples.r;
     vec4 ref=mirrorVP*vec4(at.x,0.,at.z,1.);
     vec2 uv=ref.xy/ref.w*.5+.5+slope*vec2(.14,.42);
     vec3 refl=skyColor(lift);
     if(min(uv.x,uv.y)>0.&&max(uv.x,uv.y)<1.){
       refl=mix(refl,texture2D(reflection,uv).rgb,.72);
     }
     c=mix(c,refl,.31*(1.+r.y));
     c+=vec3(2.,.79,.205)*pow(max(0.,dot(lift,normalize(dawn))),2050.);
     gl_FragColor=vec4(c,1.);
     #include <colorspace_fragment>
   }`,
    }),
  )
  sea.rotation.x = -Math.PI * 0.5
  sea.position.set(0, -1.12, -33)
  scene.add(sea)
  return sea
}
const common = `
varying vec3 at;
varying vec3 nC;
uniform sampler2D mist;
uniform sampler2D field;
uniform sampler2D reflection;
uniform mat4 mirrorVP;
`
const surfaceDetail = `
vec3 N=normalize(nC);
vec3 aN=abs(N);
vec2 st=aN.y>.69?at.xz:vec2(aN.x>aN.z?at.z:at.x,at.y);
vec3 p1=texture2D(mist,st*.105).rgb;
vec3 p2=texture2D(mist,st*.671).rgb;
float broad=texture2D(mist,st*.029+vec2(.28,.61)).r;
float rust=texture2D(mist,st*vec2(.64,.055)).r;
vec3 footprint=texture2D(field,(vec2(at.x,-at.z)+vec2(32.,10.))/64.).rgb;
float contact=mix(footprint.r,1.,smoothstep(.045,1.46,at.y));

float lamplight=footprint.g;
float d=distance(cameraPosition,at);
float wear=(p1.r-.5)*.45+(p2.r-.5)*.32+(p1.g-.5)*.37+(broad-.5)*.36;
vec3 camRay=normalize(cameraPosition-at);
float fres=pow(1.-clamp(abs(dot(N,camRay)),0.,1.),3.);
`
const details = {
  road: `
   float macro=.54*p1.r+.28*broad+.18*p2.r;
   float liquid=smoothstep(.514,.586,macro+(p1.g-.5)*.085);
   float film=.14+.86*liquid;
   float grit=(p1.g-.5)*.85+(p2.b-.5)*.97+(p2.r-.5)*.7;
   float pebble=texture2D(mist,st*vec2(.21,.38)).b;
   float remnant=smoothstep(.39,.66,broad*.36+p1.r*.54+pebble*.10);
   diffuseColor.rgb*=mix(vec3(.87,.86,.85),vec3(.51,.54,.68),remnant);
   diffuseColor.rgb*=max(.17,.82+grit*.63);
   diffuseColor.rgb*=1.-film*.58;
 `,
  panel: `
   float q=st.x*37.;
   float rib=sin(q);
   float rain=smoothstep(.55,.89,rust*.69+p2.r*.31);
   float fade=1.-smoothstep(.57,2.58,fwidth(q));
   diffuseColor.rgb*=.85+(.166*rib+.082*sin(q*2.25))*fade+.47*(rust-.48);
   diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.125,.045,.021),rain*.65);
   diffuseColor.rgb*=mix(.54,1.,smoothstep(.03,1.3,at.y+p1.r*.36));
 `,
  steel: `
   float weather=smoothstep(.585,.84,p2.r*.35+p1.r*.22+rust*.43);
   diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.57,.253,.114)+.024,weather*.85);
   diffuseColor.rgb*=.97+(rust-.5)*.45;
 `,
  stone: `
   vec2 grid=abs(fract(st/vec2(3.21,1.98))-.5);
   float lines=smoothstep(.492,.5,max(grid.x,grid.y));
   diffuseColor.rgb*=.91-.17*lines-.35*smoothstep(.68,.94,rust);
   diffuseColor.rgb*=mix(vec3(.55,.63,.58),vec3(1.),smoothstep(.03,1.,at.y+p2.r*.36));
 `,
  paint: `
   float edge=.35*p2.r+.33*p1.r+.32*p1.b;
   if(edge<.36)discard;
   diffuseColor.rgb*=mix(.29,1.,smoothstep(.28,.664,edge));
 `,
  glass: `diffuseColor.rgb+=vec3(.113,.21,.33)*(.36+fres)*smoothstep(.1,1.,p1.r+.31);`,
}
const wet = `
 vec4 projected=mirrorVP*vec4(at.x,0.,at.z,1.);
 vec2 uv=projected.xy/projected.w*.5+.5;
 vec3 reflectColor=vec3(.124,.16,.22);
 vec2 offset=((p2.rg-.5)*vec2(.006,.017)+(p1.gb-.5)*vec2(.009,.024))*(1.48-liquid);
 if(min(uv.x,uv.y)>0.&&max(uv.x,uv.y)<1.){
   reflectColor=texture2D(reflection,uv+offset).rgb;
   reflectColor+=texture2D(reflection,uv+offset*1.28+vec2(0.,.0027)).rgb;
   reflectColor*=.55;
 }
 float glint=dot(-camRay,normalize(vec3(.11,-.089,-1.)));
 outgoingLight=mix(outgoingLight,reflectColor,film*(.19+.64*fres)*contact);
 outgoingLight+=vec3(.72,.306,.087)*pow(max(0.,glint),227.)*film*(.15+pebble)*fres;
`
function islands(uniforms) {
  return new T.ShaderMaterial({
    uniforms,
    side: T.DoubleSide,
    vertexColors: true,
    vertexShader: `varying vec3 at;varying vec3 rock;
    void main(){
      at=(modelMatrix*vec4(position,1.)).xyz;
      rock=color;
      gl_Position=projectionMatrix*viewMatrix*vec4(at,1.);
    }`,
    fragmentShader: `varying vec3 at;varying vec3 rock;
    uniform sampler2D mist;
    void main(){
      vec3 b=normalize(at-cameraPosition);
      float warm=pow(max(0.,dot(b,normalize(vec3(.111,.064,-1.)))),9.);
      vec2 uv=vec2(atan(b.x,-b.z),b.y);
      float folds=texture2D(mist,uv*vec2(2.5,3.)+rock.r).r;
      float bank=texture2D(mist,uv*vec2(1.1,8.)).r;
      float trees=texture2D(mist,uv*vec2(14.,1.6)).r;
      float cloud=1.-smoothstep(-.007,.036,b.y+(bank-.5)*.105);
      vec3 c=rock*mix(vec3(.63,.62,.68),vec3(1.,.87,1.),folds);
      c*=.73+trees*.56;
      c+=vec3(.082,.105,.139)*cloud;
      c+=vec3(.27,.099,.077)*(rock.r*2.1+cloud*.32)*warm;
      gl_FragColor=vec4(c,1.);
      #include <colorspace_fragment>
    }`,
  })
}

function surface(kind, uniforms, baked) {
  if (kind === 'lit' || kind === 'glow')
    return new T.MeshBasicMaterial({ color: kind === 'lit' ? 0xffe6b6 : 0xffad56, side: T.DoubleSide })
  if (kind === 'island') return islands(uniforms)
  const Material = baked ? T.MeshBasicMaterial : T.MeshLambertMaterial
  const m = new Material({ side: T.FrontSide, vertexColors: true })
  m.customProgramCacheKey = () => kind
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader =
      'varying vec3 at;varying vec3 nC;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nat=(modelMatrix*vec4(transformed,1.)).xyz;nC=mat3(modelMatrix)*normal;',
      )
    shader.fragmentShader =
      common +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          '#include <color_fragment>\n' +
            surfaceDetail +
            (details[kind] || '') +
            `
     diffuseColor.rgb*=max(.19,.98+wear)*contact;
   `,
        )
        .replace(
          '#include <opaque_fragment>',
          `
      outgoingLight+=lamplight*contact*vec3(.019,.008,.004);
      outgoingLight+=vec3(.045,.082,.107)*fres*.35*contact;
      ${kind === 'road' ? wet : ''}
      #include <opaque_fragment>`,
        )
  }
  return m
}

export function daybreak(scene, model, level, renderer) {
  const reflection = new T.WebGLRenderTarget(1, 1),
    mirror = new T.PerspectiveCamera()
  const uniforms = {
    clockAt: { value: 0 },
    mist: { value: noise() },
    field: { value: groundField(level) },
    reflection: { value: reflection.texture },
    mirrorVP: { value: new T.Matrix4() },
  }
  const sea = surroundings(scene, uniforms)
  const materials = {},
    exclude = [sea],
    lite = new T.MeshBasicMaterial({ vertexColors: true })
  const cheap = [],
    trim = []
  model.traverse((o) => {
    if (!o.isMesh) return
    const kind = o.userData.surface
    o.material = materials[kind] ??= surface(kind, uniforms, o.userData.daylight)
    if (kind === 'road' || kind === 'paint') exclude.push(o)
    if (o.userData.trim) trim.push(o)
    // Low resolution reflections need the silhouettes of structures, not the
    // individual screws, hooks, wires and crates behind them.
    if (kind === 'steel' && parseInt(o.name, 10) >= 6) o.layers.set(1)
    if (kind === 'steel' || kind === 'stone') cheap.push([o, o.material])
  })
  scene.add(model)
  scene.background = new T.Color(0xedb89e)
  scene.fog = new T.FogExp2(0x958998, 0.0075)
  scene.add(new T.HemisphereLight(0xd3e1ff, 0x9c8688, 1.79))
  const sun = new T.DirectionalLight(0xffcc89, 3.28)
  sun.position.set(14, 24, -105)
  sun.target.position.set(0, 0, -22)
  scene.add(sun, sun.target)
  let updated = -Infinity,
    active = null
  function reflect(camera, time, low) {
    if (active !== low) {
      active = low
      for (const o of trim) o.visible = !low
      if (low) mirror.layers.disable(1)
      else mirror.layers.enable(1)
      for (const [o, m] of cheap) o.material = low ? lite : m
    }
    const width = Math.max(1, Math.min(low ? 288 : 836, renderer.domElement.width))
    const height = Math.max(1, Math.round(width / camera.aspect))
    uniforms.clockAt.value = time
    if (
      Math.abs(camera.projectionMatrix.elements[5] - mirror.projectionMatrix.elements[5]) < 0.05 &&
      width === reflection.width &&
      height === reflection.height &&
      Math.abs(updated - time) < (low ? 0.54 : 0.016) &&
      Math.abs(camera.position.x - mirror.position.x) + Math.abs(camera.position.z - mirror.position.z) <
        (low ? 1.85 : 0.23) &&
      Math.abs(camera.rotation.y - mirror.rotation.y) < (low ? 0.32 : 0.049) &&
      Math.abs(camera.rotation.x + mirror.rotation.x) < (low ? 0.22 : 0.049)
    )
      return
    updated = time
    reflection.setSize(width, height)
    mirror.position.copy(camera.position)
    mirror.position.y *= -1
    mirror.rotation.set(-camera.rotation.x, camera.rotation.y, -camera.rotation.z, 'YXZ')
    mirror.projectionMatrix.copy(camera.projectionMatrix)
    mirror.projectionMatrixInverse.copy(camera.projectionMatrixInverse)
    mirror.updateMatrixWorld()
    uniforms.mirrorVP.value.multiplyMatrices(mirror.projectionMatrix, mirror.matrixWorldInverse)
    for (const o of exclude) o.visible = false
    renderer.setRenderTarget(reflection)
    renderer.clear()
    renderer.render(scene, mirror)
    for (const o of exclude) o.visible = true
  }
  return { reflect, grain: uniforms.mist.value }
}
