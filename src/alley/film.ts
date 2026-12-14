import * as T from "three";
const vertexShader = "varying vec2 tc;void main(){tc=uv;gl_Position=vec4(position.xy,0.,1.);}";
const fragmentShader = `
varying vec2 tc;
uniform sampler2D hdr,adapt,depth;
uniform vec2 size;
uniform float frame;
float zAt(vec2 p){
 float z=texture2D(depth,p).r;
 return .042/(1.-z*(1.-.042/155.));
}
float noise(vec2 p){return fract(52.982*fract(dot(p,vec2(.06711,.005837))));}
vec3 curve(vec3 x){
 return clamp(x*(2.51*x+.03)/(x*(2.43*x+.59)+.14),0.,1.);
}
void main(){
 vec2 q=tc*2.-1.;
 float r=dot(q,q);
 vec2 uv=.5+q*(.5-.012*r);
 vec2 edge=q*.00046*r;
 vec3 c=vec3(texture2D(hdr,uv+edge).r,texture2D(hdr,uv).g,texture2D(hdr,uv-edge).b);
 // Blend only high contrast discontinuities, preserving wet aggregate.
 vec3 local=textureLod(hdr,uv,1.).rgb;
 c=mix(c,local,.28*smoothstep(.1,.6,length(c-local)));
 float d=zAt(uv);
 float ao=0.;
 if(d<45.){
   vec2 stepD=vec2(dFdx(d),dFdy(d));
   vec2 unit=vec2(1.)/size;
   float a=noise(gl_FragCoord.xy)*6.28;
   for(int i=0;i<10;i++){
     a+=2.4;
     vec2 px=vec2(cos(a),sin(a))*min(42.,max(2.,(.021+.021*float(i))*size.y/d));
     float delta=d-zAt(uv+px*unit);
     float slope=delta+dot(stepD,px);
     ao+=smoothstep(.006,.065,slope)*(1.-smoothstep(.08,.64,abs(delta)));
   }
 }
 c*=1.-.063*ao;
 vec3 glow=vec3(0.);
 for(int i=1;i<=6;i++){
   vec3 b=clamp(textureLod(hdr,uv,float(i)).rgb,0.,15.);
   glow+=max(vec3(0.),b-.5)*.036;
 }
 float expVal=texture2D(adapt,vec2(.5)).r;
 vec3 rgb=curve((c*vec3(.83,.94,1.12)+glow)*expVal*(1.-.16*r));
 rgb=pow(rgb,vec3(.4545));
 float grain=noise(gl_FragCoord.xy+fract(frame*.734)*291.)-.5;
 rgb+=grain*.019;
 gl_FragColor=vec4(rgb,1.);
}`;
export function film(renderer: T.WebGLRenderer) {
  const hdr = new T.WebGLRenderTarget(1, 1, {
    type: T.HalfFloatType,
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
    depthTexture: new T.DepthTexture(1, 1),
  });
  const size = new T.Vector2();
  const view = new T.Camera();
  const plane = new T.PlaneGeometry(2, 2);
  const output = new T.Mesh(
    plane,
    new T.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        hdr: { value: hdr.texture },
        depth: { value: hdr.depthTexture },
        size: { value: size },
        adapt: { value: null as T.Texture | null },
        frame: { value: 0 },
      },
    }),
  );
  let current = new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, depthBuffer: false }),
    prior = current.clone();
  const meter = new T.Mesh(
    plane,
    new T.ShaderMaterial({
      vertexShader,
      uniforms: { source: { value: hdr.texture }, prior: { value: prior.texture }, blend: { value: 1 } },
      fragmentShader: `
 uniform sampler2D source,prior;
 uniform float blend;
 void main(){
 float luminance=0.;
 for(int i=0;i<8;i++)for(int j=0;j<6;j++){
  vec3 c=textureLod(source,(vec2(float(i),float(j))+.5)/vec2(8.,6.),5.).rgb;
  luminance+=log(.008+dot(c,vec3(.2126,.7152,.0722)))/48.;
 }
 float target=clamp(.092/exp(luminance),.44,2.1);
 gl_FragColor=vec4(mix(texture2D(prior,vec2(.5)).r,target,blend),0.,0.,1.);
 }`,
    }),
  );
  output.frustumCulled = meter.frustumCulled = false;
  return {
    resize(w: number, h: number) {
      size.set(w, h);
      hdr.setSize(w, h);
    },
    render(scene: T.Scene, cam: T.Camera, dt: number) {
      renderer.setRenderTarget(hdr);
      renderer.render(scene, cam);
      const u = output.material.uniforms,
        m = meter.material.uniforms;
      m.prior.value = prior.texture;
      m.blend.value = u.frame.value ? 1 - Math.exp(-dt * 1.85) : 1;
      renderer.setRenderTarget(current);
      renderer.render(meter, view);
      u.adapt.value = current.texture;
      u.frame.value++;
      renderer.setRenderTarget(null);
      renderer.render(output, view);
      [prior, current] = [current, prior];
    },
  };
}
