import * as T from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

// Each rigid link uses one baked shell mesh and optionally a shared status light.
const shapes=new Map(), rigs=new Map()
const ceramic=0xe2e3da, seam=0x18222e, coat=0xa9b7bd, carbon=0x344452, metal=0x728390, orange=0xff5521, black=0x080f17, light=-1
const sides=[-1,1]
function group(parent,x=0,y=0,z=0){
 const g=new T.Group()
 g.position.set(x,y,z)
 parent.add(g)
 return g
}
function part(parent,shape,color,x,y,z,w,h,d,rx=0,ry=0,rz=0){
 const key=[shape,w,h,d].join()
 if(!shapes.has(key)){
  let geo=shape==='disc'?new T.CylinderGeometry(w,w,h,d):
   shape==='plate'?new RoundedBoxGeometry(w,h,d,1,Math.min(w,h,d)*.18):new T.BoxGeometry(w,h,d)
  if(geo.index)geo=geo.toNonIndexed()
  geo.deleteAttribute('uv')
  shapes.set(key,geo)
 }
 const geo=shapes.get(key).clone()
 geo.rotateX(rx);geo.rotateY(ry);geo.rotateZ(rz);geo.translate(x,y,z)
 const layer=color===light?'lit':'body'
 if(layer==='body'){
   const rgb=new T.Color(color)
   const arr=new Float32Array(geo.attributes.position.count*3)
   for(let i=0;i<arr.length;i+=3){
    const ao=.77+.23*geo.attributes.normal.getY(i/3)
    arr[i]=ao*rgb.r;arr[i+1]=ao*rgb.g;arr[i+2]=ao*rgb.b
   }
   geo.setAttribute('color',new T.BufferAttribute(arr,3))
 }
 ;(parent[layer]??=[]).push(geo)
}
const box=(p,...a)=>part(p,'plate',...a)
const bar=(p,...a)=>part(p,'bar',...a)
const disk=(p,c,x,y,z,r,h,axis='y',n=12)=>part(p,'disc',c,x,y,z,r,h,n,axis==='z'?Math.PI/2:0,0,axis==='x'?Math.PI/2:0)
function bake(parent){
 for(const child of parent.children)bake(child)
 for(const layer of ['body','lit'])if(parent[layer]){
  const m=new T.Mesh(mergeGeometries(parent[layer]),null)
  m.name=layer
  parent.add(m)
  delete parent[layer]
 }
}
function swivel(g,x,y,z,r,d){
 disk(g,seam,x,y,z,r,d,'x')
 for(const s of sides){
  disk(g,metal,x+s*d*.48,y,z,r*.8,d*.16,'x')
  disk(g,carbon,x+s*d*.57,y,z,r*.57,d*.05,'x')
  disk(g,orange,x+s*d*.6,y,z,r*.22,d*.05,'x',6)
 }
}
function optic(g,x,y,z,r){
 for(const [radius,depth,c] of [[1,0,black],[.88,.15,metal],[.77,.19,seam],[.66,.22,light],[.44,.24,black],[.28,.27,light]])
  disk(g,c,x,y,z-r*depth,r*radius,r*.16,'z',20)
}
function shell(head){
 box(head,seam,0,0,0,.41,.32,.39)
 box(head,black,0,0,-.146,.48,.21,.22,-.07)
 box(head,ceramic,0,.137,-.025,.47,.115,.468,-.13)
 box(head,ceramic,0,.052,.145,.43,.24,.16,-.2)
 box(head,coat,0,-.109,-.12,.32,.065,.27,-.16)
 for(let j=0;j<5;j++)bar(head,seam,-.148+j*.019,.115,-.259,.009,.04,.008,-.13)
 for(const s of sides){
  disk(head,carbon,s*.225,0,.018,.122,.048,'x')
  disk(head,ceramic,s*.257,0,.018,.101,.03,'x')
  disk(head,orange,s*.275,0,.018,.05,.017,'x')
  disk(head,seam,s*.287,0,.018,.032,.018,'x',6)
  bar(head,light,s*.26,0,-.106,.024,.024,.092)
  bar(head,light,s*.15,.042,-.26,.107,.014,.009)
  box(head,coat,s*.201,-.092,-.146,.062,.109,.19,.12,0,.3*s)
 }
 optic(head,.04,0,-.258,.105)
 optic(head,-.106,-.014,-.259,.037)
 bar(head,orange,0,.182,-.09,.07,.015,.30,-.13)
 for(let i=0;i<3;i++)bar(head,seam,.117,.176,-.08+i*.044,.065,.014,.018,-.13)
 disk(head,seam,-.196,.226,.129,.016,.32)
 disk(head,light,-.196,.398,.129,.014,.025)
}
function arm(torso,s,heavy){
 const a=group(torso,s*.39,.30,0)
 a.name='arm'+s
 swivel(a,0,0,0,.123,.24)
 disk(a,metal,0,-.20,0,.08,.26)
 for(let i=0;i<4;i++)disk(a,seam,0,-.15-i*.036,0,.085,.021)
 box(a,s===1?orange:ceramic,s*.036,.062,0,.324,.223,.357,0,0,-s*.23)
 box(a,s===1?orange:coat,s*.142,-.04,0,.107,.22,.36,0,0,.08*s)
 bar(a,carbon,s*.037,.015,-.181,.192,.053,.014,0,0,-s*.23)
 for(let i=0;i<3;i++)bar(a,ceramic,s*(.085-i*.05),.005+i*.012,-.19,.022,.038,.012,0,0,-s*.28)
 for(const z of [-.12,.12])disk(a,seam,s*.194,-.1,z,.024,.02,'x',6)
 swivel(a,0,-.339,0,.089,.19)
 const fore=group(a,0,-.339,0)
 fore.rotation.x=.48
 box(fore,carbon,0,-.19,0,.20,.316,.21,.05)
 box(fore,ceramic,s*.028,-.184,-.042,.216,.322,.189,-.11,0,-.05*s)
 bar(fore,carbon,s*.03,-.171,-.14,.066,.221,.014,-.11)
 bar(fore,light,s*.03,-.15,-.151,.021,.108,.01,-.11)
 disk(fore,seam,0,-.36,0,.078,.083)
 box(fore,seam,0,-.421,-.005,.168,.14,.183)
 for(let i=0;i<3;i++){
  box(fore,carbon,s*.033,-.485,-.066+i*.064,.099,.104,.057,0,0,-s*.26)
  bar(fore,metal,s*.033,-.483,-.068+i*.064,.102,.013,.058,0,0,-s*.26)
 }
 box(fore,carbon,-s*.069,-.44,-.095,.064,.11,.082,.33)
 if(heavy){
  box(a,orange,s*.14,-.168,-.17,.22,.76,.37,-.12)
  box(a,carbon,s*.14,-.178,-.29,.3,.68,.21,-.12)
  box(a,coat,s*.14,-.245,-.405,.251,.427,.077,.12)
  for(let j=0;j<5;j++)bar(a,carbon,s*.14,-.102-j*.071,-.419-j*.0085,.176,.033,.041,.12)
  for(const q of sides)disk(a,metal,s*.14+q*.075,.057,-.375,.022,.032,'z',6)
  bar(a,light,s*.14,.014,-.383,.122,.014,.045,.12)
 }
}
function leg(parent,s,q,dog){
 const g=group(parent,s*(dog?.21:.155),dog?.56:.825,dog?.33*q:.018)
 g.name='hip'+s+'_'+q
 swivel(g,0,0,0,.103,.22)
 box(g,carbon,0,-.165,0,.171,.267,.171)
 box(g,coat,s*.022,-.194,-.052,.174,.235,.161,.09)
 disk(g,metal,s*.082,-.18,.096,.024,.23)
 bar(g,seam,s*.022,-.183,-.133,.128,.036,.009,.09)
 for(let i=0;i<4;i++)bar(g,coat,s*(i*.025-.017),-.183,-.139,i===1?.014:.006,.024,.006,.09)

 const k=group(g,0,-.327,0)
 k.name='knee'+s+'_'+q
 swivel(k,0,0,0,.093,.214)
 box(k,seam,0,-.205,0,.157,.337,.159,-.06)
 box(k,ceramic,0,-.184,-.072,.188,.347,.147,-.09)
 box(k,carbon,0,0,-.077,.172,.147,.12,-.25)
 bar(k,orange,0,-.118,-.153,.172,.038,.014,-.09)
 for(let j=0;j<3;j++)bar(k,seam,s*.073,-.191-j*.03,-.129,.055,.012,.04,-.09)
 disk(k,metal,0,-.208,.104,.04,.322)
 const foot=group(k,0,-.39,0)
 foot.name='foot'+s+'_'+q
 swivel(foot,0,0,0,.079,.187)
 box(foot,black,0,-.063,-.045,.239,.088,.375)
 box(foot,coat,0,-.012,-.135,.23,.096,.19,-.235)
 for(let i=0;i<3;i++)bar(foot,carbon,0,-.075,-.235+i*.13,.245,.04,.062)
}
function design(type){
 const g=new T.Group(),body=group(g)
 body.name='torso'
 if(type==='Wisp'){
  body.position.y=.403
  box(body,seam,0,0,0,.348,.39,.472)
  box(body,ceramic,0,.105,0,.416,.269,.455,-.22)
  optic(body,0,-.04,-.238,.154)
  for(const s of sides){
   const wing=group(body,s*.361,.059,0)
   wing.rotation.z=s*.39
   disk(wing,carbon,0,0,0,.24,.103)
   disk(wing,orange,0,.043,0,.215,.042)
   disk(wing,black,0,.059,0,.196,.04)
   disk(wing,light,0,-.059,0,.149,.04)
   const rotor=group(wing)
   rotor.name='fan'+s
   for(let i=0;i<4;i++)bar(rotor,metal,0,.086,0,.38,.022,.024,0,i*.785)
   disk(rotor,seam,0,.108,0,.068,.059)
   box(body,coat,s*.116,.181,.177,.047,.38,.108,.59)
  }
 }else if(type==='Anchor'){
  for(const [y,r,h,c] of [[.12,.61,.24,carbon],[.31,.449,.201,metal],[.58,.27,.48,seam],[.67,.295,.07,orange],[.89,.386,.154,coat],[.975,.31,.116,light]])
   disk(g,c,0,y,0,r,h)
  for(let i=0;i<6;i++){
   const fin=group(g);fin.rotation.y=i*Math.PI/3
   box(fin,coat,0,.345,.423,.19,.593,.183,-.44)
  }
  body.position.y=1.32
  box(body,seam,0,0,0,.712,.568,.663)
  optic(body,0,0,-.338,.248)
  for(const s of sides){
   box(body,orange,s*.413,.028,0,.184,.823,.682,.18)
   for(let j=0;j<6;j++)bar(body,black,s*.417,.28-j*.087,-.316-j*.016,.129,.048,.07,.18)
  }
 }else if(type==='Hound'){
  body.position.y=.624
  box(body,seam,0,0,0,.41,.36,.952)
  box(body,ceramic,0,.113,.04,.484,.276,.719)
  box(body,orange,0,.112,-.399,.565,.275,.26,.26)
  const head=group(body,0,.045,-.579)
  head.name='head';shell(head)
  for(const s of sides)for(const q of sides)leg(g,s,q,true)
 }else{
  const heavy=type==='Bastion'
  body.position.y=1.035
  disk(body,carbon,0,-.13,0,.206,.21)
  disk(body,seam,0,0,0,.167,.31)
  for(const side of sides){
   disk(body,metal,side*.137,-.018,-.061,.038,.239)
   disk(body,black,side*.137,-.024,-.061,.043,.058)
  }
  box(body,seam,0,-.173,0,.39,.22,.325)
  box(body,carbon,0,.17,0,.545,.437,.368)
  box(body,coat,0,.25,.191,.446,.486,.21)
  for(let j=0;j<4;j++)bar(body,seam,0,.124+j*.064,.299,.312,.034,.018)
  for(let i=0;i<3;i++)box(body,metal,0,-.091+i*.069,-.146,.302+i*.04,.054,.144,-.18)
  for(const s of sides){
   box(body,ceramic,s*.162,.262,-.103,.288,.266,.283,-.257,s*.139,-s*.178)
   box(body,coat,s*.203,.142,-.104,.146,.197,.224,.12,.18*s,-s*.292)
   for(let i=0;i<3;i++)bar(body,seam,s*.217,.247+i*.034,-.239,.097,.017,.039,-.257,.139*s,-s*.178)
   bar(body,light,s*.177,.383,-.209,.119,.018,.022,-.257,.139*s,-s*.178)
   box(body,ceramic,s*.191,-.186,-.089,.123,.206,.245,0,0,s*.322)
   box(body,orange,s*.19,.406,.192,.159,.22,.22,.29)
   if(heavy)box(body,carbon,s*.29,.518,.128,.23,.451,.37,.16)
   leg(g,s,0,false)
   arm(body,s,heavy)
  }
  box(body,seam,0,.236,-.244,.166,.253,.101,-.23)
  optic(body,0,.243,-.304,.058)
  disk(body,seam,0,.45,0,.138,.192)
  const head=group(body,0,.641,-.098)
  head.name='head';shell(head)
 }
 bake(g)
 return g
}
let halo
function glow(){
 if(!halo){
  const bytes=new Uint8Array(64*64*4)
  for(let i=0;i<4096;i++){
   const r=Math.hypot(i%64-31.5,Math.floor(i/64)-31.5)/32
   bytes.set([255,255,255,Math.round(255*Math.max(0,1-r)**3)],i*4)
  }
  halo=new T.DataTexture(bytes,64,64)
  halo.magFilter=T.LinearFilter
  halo.needsUpdate=true
 }
 return new T.Sprite(new T.SpriteMaterial({map:halo,transparent:true,blending:T.AdditiveBlending,depthWrite:false}))
}
export function robot(type,friendly=false){
 if(!rigs.has(type))rigs.set(type,design(type))
 const root=rigs.get(type).clone(),links={}
 const armor=new T.MeshStandardMaterial({vertexColors:true,roughness:.45,metalness:.3})
 const lamp=new T.MeshBasicMaterial({toneMapped:false})
 root.traverse(o=>{
   if(o.isMesh){
    o.material=o.name==='lit'?lamp:armor
    o.castShadow=true
    o.receiveShadow=true
   }else links[o.name]=o
 })
 const {torso,head}=links
 const height=torso.position.y
 const dog=type==='Hound',drone=type==='Wisp',tank=type==='Bastion'
 if(tank)root.scale.set(1.46,1.235,1.27)
 const flare=glow()
 flare.position.set(head?.04:0,0,head?-.302:drone?-.31:-.43)
 ;(head||torso).add(flare)
 const shadow=new T.Mesh(new T.PlaneGeometry(1,1),new T.MeshBasicMaterial({
  map:halo,transparent:true,opacity:drone?.36:.95,depthWrite:false,color:0x020916
 }))
 shadow.scale.set(type==='Anchor'?3.6:2.45,dog?3.2:2.35,1)
 shadow.rotation.x=-Math.PI/2
 root.add(shadow)
 let last=0,speed=0,prev=0,forward=0,sideways=0
 root.update=(e,t)=>{
  root.visible=(e.hp??1)>0
  if(!root.visible)return
  const walk=e.walk||0,dt=Math.max(.001,t-prev)
  speed=T.MathUtils.damp(speed,Math.min(1,(walk-last)/(dt*1.7)),16,dt)
  prev=t;last=walk
  const stride=dog?1.16:1
  const phase=walk*(Math.PI*2/stride)
  const yaw=e.yaw||0,dx=e.x-root.position.x,dz=e.z-root.position.z
  const travel=Math.hypot(dx,dz)
  if(travel>.0001){
   forward=T.MathUtils.damp(forward,(Math.cos(yaw)*dz+Math.sin(yaw)*dx)/travel,21,dt)
   sideways=T.MathUtils.damp(sideways,(Math.cos(yaw)*dx-Math.sin(yaw)*dz)/travel,21,dt)
  }
  shadow.position.y=.014-(drone?e.y||0:0)
  const warning=e.warn>0,disabled=e.state==='disabled',flash=e.flash||0
  const pulse=warning?.8+.2*Math.sin(t*42):.55+.05*Math.sin(t*3)
  root.position.set(e.x,e.y||0,e.z)
  root.rotation.y=e.yaw||0
  lamp.color.setHex(disabled?0x303443:warning?0xffbd21:friendly?0x2efaff:0xff1637)
  flare.material.color.copy(lamp.color)
  flare.scale.setScalar(warning?1.35:.77)
  flare.material.opacity=disabled?0:pulse
  armor.emissive.setHex(0xffab79).multiplyScalar(flash*15)
  torso.position.y=height+(drone?.123:.013)*Math.sin(t*2.6)+speed*.025*Math.sin(phase*2)-(warning?.04:0)
  torso.rotation.x=flash*1.9-(warning?.091:0)-speed*.064
  torso.rotation.z=flash*.61+speed*.053*Math.sin(phase)
  if(head){
   head.rotation.y=e.state==='idle'||e.state==='patrol'||friendly?.275*Math.sin(t*1.61):0
   head.rotation.x=.044*Math.sin(t*1.84)+(warning?.073:0)
  }
  for(const s of sides){
   if(drone){links['fan'+s].rotation.y=s*t*29;continue}
   if(!dog&&head)links['arm'+s].rotation.x=-(warning?.96:.087)+s*(.032*Math.cos(t*2.6)+speed*.45*Math.cos(phase))
   if(!head)continue
   for(const q of dog?sides:[0]){
    const key=s+'_'+q
    const hip=links['hip'+key],knee=links['knee'+key],foot=links['foot'+key]
    // Stance travels backwards over half a stride. Use a two-link solve to
    // keep the sole on the ground until the return arc starts.
    const cycle=(walk/stride+(s*(q||1)>0?.5:0))%1
    const swing=Math.max(0,2*cycle-1)
    const offset=(.25-cycle+swing)*speed*stride
    const x=sideways*offset*.75,z=forward*offset
    const y=(dog?.451:.666)-speed*.125*Math.sin(swing*Math.PI)
    const bend=(dog?q:-1)*Math.acos(T.MathUtils.clamp((x*x+y*y+z*z-.327**2-.39**2)/(2*.327*.39),-1,1))
    const roll=Math.atan2(x,y)
    const tilt=Math.atan2(-z,Math.hypot(x,y))-Math.atan2(.39*Math.sin(bend),.327+.39*Math.cos(bend))
    hip.rotation.set(tilt,0,roll,'ZXY')
    knee.rotation.x=bend
    foot.rotation.set(-tilt-bend,0,-roll,'XYZ')
    hip.position.y=dog?.56:.775
   }
  }
 }
 root.update({x:0,z:0},0)
 return root
}
