import * as T from 'three'

// One billboard batch for the glow from every fixed lamp in the harbour.
// Camera-facing quads still depth test against columns, soffits and cargo.
export function lights(scene, fixtures) {
  const geo = new T.BufferGeometry(),
    material = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader: `attribute vec2 local; attribute vec2 strength;
      varying vec2 off; varying float glow;
      void main(){
        off=local; glow=strength.y;
        vec4 p=modelViewMatrix*vec4(position,1.);
        p.xy+=local*strength.x;
        gl_Position=projectionMatrix*p;
      }`,
      fragmentShader: `varying vec2 off; varying float glow;
      void main(){
        float r=length(off);
        vec3 glowColor=vec3(1.,.372,.063);
        gl_FragColor=vec4(glowColor,glow*pow(max(0.,1.-r),4.8));
        #include <colorspace_fragment>
      }`,
    })
  const points = [],
    corners = [],
    strength = [],
    index = []
  for (const [x, y, z] of fixtures) {
    const i = points.length / 3
    for (const [u, v] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      points.push(x, z + 0.075, -y)
      corners.push(u, v)
      strength.push(z > 8 ? 2.32 : 1.47, z > 8 ? 0.97 : 0.71)
    }
    index.push(i, i + 1, i + 2, i, i + 2, i + 3)
  }
  for (const [name, data, size] of [
    ['position', points, 3],
    ['local', corners, 2],
    ['strength', strength, 2],
  ]) {
    geo.setAttribute(name, new T.Float32BufferAttribute(data, size))
  }
  geo.setIndex(index)
  const m = new T.Mesh(geo, material)
  scene.add(m)
}
