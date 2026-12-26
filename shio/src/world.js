import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import glb from '../data/harbor.glb?url'
export const point=(x,y,z=0)=>new T.Vector3(x,z,-y)
export function canvas(w,h=w){
 const c=document.createElement('canvas');c.width=w;c.height=h;return c.getContext('2d')
}
export async function loadScene(){
 let buf
 if(glb.startsWith('gzip:')){
   const bytes=Uint8Array.from(atob(glb.slice(5)),c=>c.charCodeAt(0))
   buf=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
 }else{
   const r=await fetch(glb)
   if(!r.ok)throw Error('GLB '+r.status)
   buf=await r.arrayBuffer()
 }
 return (await new GLTFLoader().parseAsync(buf,'')).scene
}
export function makeGlow(scene){
 const ctx=canvas(128),grad=ctx.createRadialGradient(64,64,0,64,64,64)
 grad.addColorStop(0,'#fff');grad.addColorStop(.1,'#ffffffaf')
 grad.addColorStop(.28,'#ffffff51');grad.addColorStop(.64,'#ffffff12');grad.addColorStop(1,'#fff0')
 ctx.fillStyle=grad;ctx.fillRect(0,0,128,128)
 const map=new T.CanvasTexture(ctx.canvas)
 return (color,size,opacity)=>{
   const sprite=new T.Sprite(new T.SpriteMaterial({color,map,opacity,transparent:true,blending:T.AdditiveBlending,depthWrite:false}))
   sprite.scale.setScalar(size);scene.add(sprite);return sprite
 }
}
export async function environment(scene,level,renderer,glow){
 const model=await loadScene()
 model.traverse(o=>{
   if(!o.isMesh)return
   o.material=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})
 })
 scene.add(model)
 scene.background=new T.Color(0xb7cee6)
 scene.fog=new T.FogExp2(0xd3ccd1,.009)
 scene.add(new T.HemisphereLight(0xfff9fe,0x817568,1.6))
 const light=new T.DirectionalLight(0xffdc9c,2.45)
 light.position.set(17,25,-45)
 scene.add(light)
 return {model,update(){}}
}
