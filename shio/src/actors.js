import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {point} from './world.js';
import {types,rifle,rules,lure as decoyRules} from './tuning.js';
import {distracted} from './guards.js'
import {coating} from './coating.js';
const group=(parent)=>{const g=new T.Group();parent.add(g);return g};
const materials=new Map();
function material(c){
 if(!materials.has(c)){
    const m=c[0]==='!'?new T.MeshBasicMaterial({color:c.slice(1)}):new T.MeshPhongMaterial({color:c,shininess:18,specular:0x35322e});
    materials.set(c,m);
 }
 return materials.get(c)
}
function mesh(p,g,c,x,y,z){
 const m=new T.Mesh(g,material(c));p.add(m);m.position.set(x,y,z);return m;
}
function bx(p,c,x,y,z,w,h,d,r=0){
 const g=r&&(!p.userData.simple||r>.043)?new RoundedBoxGeometry(w,h,d,1,r):new T.BoxGeometry(w,h,d);
 return mesh(p,g,c,x,y,z);
}
function tube(p,c,x,y,z,r,len,axis='z',n=12){
 if(p.userData.simple)n=Math.min(n,8)
 const m=mesh(p,new T.CylinderGeometry(r,r,len,n),c,x,y,z);
 if(axis==='z')m.rotation.x=Math.PI/2;
 if(axis==='x')m.rotation.z=Math.PI/2;
 return m;
}
// Bake static parts into a handful of draws without flattening animated joints.
function bake(g,grain){
 const batches={lit:[],plain:[]};
 for(const m of g.children.slice()){
    if(!m.isMesh)continue;
    m.updateMatrix();
    const b=(m.geometry.index?m.geometry.toNonIndexed():m.geometry.clone()).applyMatrix4(m.matrix);
    let n=b.getAttribute('position').count;
    b.deleteAttribute('uv');
    const data=new Float32Array(n*3);
    for(let i=0;i<n;i++)m.material.color.toArray(data,i*3);
    b.setAttribute('color',new T.BufferAttribute(data,3));
    batches[m.material.isMeshBasicMaterial?'lit':'plain'].push(b);
    g.remove(m);m.geometry.dispose();
 }
 for(const [k,v] of Object.entries(batches)){
   if(!v.length)continue;
   const material=k==='plain'?new T.MeshPhongMaterial({vertexColors:true,specular:0x272929,shininess:24}):new T.MeshBasicMaterial({vertexColors:true});
   if(grain&&k==='plain')coating(material,grain)
   const merged=new T.Mesh(mergeGeometries(v),material);
   g.add(merged);
   for(const b of v)b.dispose();
 }
}
const graphite='#303433',rubber='#121717',metal='#595f5a',olive='#b5b8a3',dark='#344552',moss='#1d434b',alum='#9c9a88',brass='#eea834',yellow='#c78232';
function gear(model,grain){
 const g=group(model);
 // Fore-end, casing, cooling fins, separate latch, cable duct and optics.
 bx(g,graphite,0,0,-.069,.105,.122,.426,.017);
 bx(g,olive,0,0,-.318,.097,.119,.253,.016);
 bx(g,metal,0,.065,-.149,.066,.017,.51,.006);
 bx(g,graphite,0,-.064,-.309,.086,.019,.22,.004);
 bx(g,moss,0,-.087,-.116,.097,.09,.14,.012);
 bx(g,rubber,0,-.174,-.117,.063,.135,.096,.008).rotation.x=-.14;
 for(const s of [-1,1]){
   bx(g,rubber,s*.053,.001,-.06,.013,.06,.24,.005);
   bx(g,olive,s*.058,.003,-.072,.011,.052,.18,.004);
   bx(g,metal,s*.051,.042,-.089,.01,.015,.286,.003);
   bx(g,brass,s*.059,.02,-.112,.006,.008,.095,.002);
   for(let i=0;i<8;i++){
      bx(g,rubber,s*.048,.019,-.428+.021*i,.004,.028,.012,.002).rotation.x=.25;
   }
   for(const z of [-.153,.008]){
     tube(g,metal,s*.063,.004,z,.007,.008,'x');
     tube(g,rubber,s*.067,.004,z,.0038,.002,'x',6)
   }
 }
 for(let i=0;i<25;i++)bx(g,graphite,0,.079,.091-.021*i,.078,.016,.014,.003);
 // Open reflex frame with chamfered guards
 bx(g,rubber,0,.09,-.074,.1,.018,.123,.005);
 bx(g,olive,0,.102,-.068,.111,.024,.092,.005);
 for(const s of [-1,1]){
   bx(g,graphite,s*.052,.153,-.08,.011,.092,.067,.003);
   bx(g,metal,s*.044,.199,-.08,.01,.028,.067,.003).rotation.z=s*.62;
   tube(g,graphite,s*.063,.124,-.081,.021,.031,'x');
   tube(g,moss,s*.078,.124,-.081,.017,.01,'x');
 }
 bx(g,graphite,0,.209,-.08,.079,.013,.067,.004);
 bx(g,metal,0,.105,-.017,.073,.015,.033,.004);
 bx(g,rubber,0,.107,.002,.033,.01,.005,.001)
 tube(g,metal,0,.009,-.472,.033,.081);
 tube(g,graphite,0,.009,-.557,.029,.14);
 for(let i=0;i<6;i++)tube(g,metal,0,.009,-.51-.018*i,.032,.006);
 bx(g,dark,0,-.022,.146,.091,.108,.124,.012);
 bx(g,metal,0,.036,.128,.11,.039,.033,.008);
 // Reinforced sleeve and grasp
 const sleeve=bx(g,moss,-.204,-.224,-.136,.156,.148,.424,.038);sleeve.rotation.set(-.53,-.6,-.1);
 for(let i=0;i<6;i++){
    const cuff=bx(g,i===5?rubber:dark,-.143+i*.009,-.16+i*.008,-.224-i*.012,.152,.14,.032,.012);
    cuff.rotation.set(-.53,-.6,.1);
 }
 bx(g,graphite,-.078,-.088,-.315,.124,.117,.141,.032).rotation.x=-.4;
 for(let i=0;i<4;i++){
   const z=-.388+i*.031;
   bx(g,rubber,-.021,-.089,z,.119,.046,.029,.01);
   bx(g,dark,.035,-.061,z,.036,.064,.028,.012).rotation.z=.08;
 }
 bx(g,dark,-.073,-.011,-.334,.05,.058,.146,.02).rotation.x=-.27;
 bx(g,metal,-.077,.005,-.33,.047,.017,.041,.007);
 // Amber safety catch, wrist braid, glove thumb joints, side charging handle
 for(let j=0;j<8;j++){
   bx(g,j===6?yellow:rubber,-.154+j*.006,-.17+j*.004,-.21-j*.006,.155,.13,.013,.005).rotation.set(-.53,-.6,.1)
 }
 bx(g,rubber,-.097,-.031,-.33,.035,.059,.073,.013).rotation.x=-.28
 bx(g,graphite,-.085,-.02,-.279,.04,.068,.079,.016).rotation.x=.55
 for(const s of [-1,1]){
   bx(g,graphite,s*.064,.011,-.081,.003,.023,.094,.001)
   bx(g,brass,s*.054,-.004,-.253,.019,.105,.035,.006)
   // Knurled turret, fasteners, split front ring and factory witness marks.
   tube(g,alum,s*.084,.124,-.081,.013,.005,'x',20)
   tube(g,rubber,s*.087,.124,-.081,.009,.004,'x',12)
   bx(g,metal,s*.09,.124,-.081,.003,.002,.014).rotation.x=.52
   for(let j=0;j<10;j++){
     const a=j*Math.PI/5
     bx(g,metal,s*.075,.124+.017*Math.sin(a),-.081+.017*Math.cos(a),.014,.002,.003).rotation.x=-a
   }
   for(const y of [.143,.19]){
     tube(g,rubber,s*.052,y,-.046,.0037,.002)
     tube(g,alum,s*.052,y,-.045,.0017,.002,'z',6)
   }
   bx(g,moss,s*.052,.168,-.047,.006,.026,.006,.002)
   bx(g,'!#f0cf96',s*.052,.159,-.043,.004,.0019,.002)
   bx(g,metal,s*.04,.106,-.02,.008,.015,.036,.003)
   for(let j=0;j<4;j++)bx(g,j===3?yellow:alum,s*.056,.167+j*.005,-.085,.003,.002,.026)
 }
 for(let i=0;i<7;i++)bx(g,i===4?yellow:metal,-.024+i*.008,.209,-.046,.005,.004,.003,.001)
 // Overlapping pads and stitch lines on the glove, and a band on the wrist.
 for(let i=0;i<5;i++){
   bx(g,dark,-.116,-.052-i*.012,-.341,.015,.009,.064,.003).rotation.z=.22
   bx(g,moss,-.087,-.012-i*.009,-.273,.04,.005,.01,.002).rotation.x=.4
 }
 for(let i=0;i<9;i++){
   const t=i*.009
   bx(g,'#967a52',-.111-t*.42,-.102-t*.52,-.262+t*.66,.01,.002,.003).rotation.set(-.4,-.56,.12)
 }
 bx(g,'#9b7348',.027,-.201,.02,.107,.116,.219,.025).rotation.x=.41
 bx(g,rubber,.047,-.162,.04,.107,.091,.166,.029).rotation.x=.27
 for(let j=0;j<4;j++)bx(g,graphite,.004,-.115-j*.019,-.032,.089,.021,.062,.007)
 bx(g,rubber,0,.001,.22,.12,.12,.065,.018)
 bx(g,metal,0,.056,.207,.139,.027,.103,.01)
 bx(g,graphite,0,.057,.261,.098,.014,.009,.002)
 for(let j=0;j<10;j++)bx(g,j===4||j===5?yellow:metal,-.039+j*.0086,.057,.266,.004,.008,.002)
 bake(g,grain);
 const cell=group(model),lever=group(model)
 bx(cell,graphite,0,-.134,-.108,.084,.18,.111,.016)
 bx(cell,moss,0,-.211,-.108,.091,.042,.122,.006)
 for(let i=0;i<3;i++)bx(cell,yellow,0,-.156+i*.015,-.108,.086,.005,.107)
 for(const s of [-1,1]){
   tube(lever,rubber,s*.05,.06,.039,.013,.053,'x')
   tube(lever,olive,s*.087,.06,.039,.012,.022,'x')
   for(let k=0;k<4;k++)tube(lever,k===0?yellow:metal,s*(.08+k*.005),.06,.039,.013,.002,'x')
 }
 bake(cell,grain);bake(lever,grain)
 const lamps=[]
 for(let j=0;j<4;j++){
   const band=group(model)
   bx(band,'!#58d5c1',-.067,.011,-.113+j*.021,.004,.014,.014,.001)
   bx(band,'!#58d5c1',-.011+j*.007,.107,.005,.005,.004,.003,.001)
   bake(band)
   const m=band.children[0].material
   lamps.push(m)
 }
 const flash=bx(model,'!#ffedb0',0,.009,-.68,.068,.068,.25,.031);
 return {flash,lever,cell,lamps};
}
// Cargo inspection rovers. The geometry of the chassis is shared within each family.
function rover(root,type,simple) {
 const pod=group(root),drive=group(root)
 pod.userData.simple=drive.userData.simple=simple
 const high=type==='watch',fast=type==='rush',eye=types[type].eye
 const paint=high?'#d6cbb4':fast?'#f3a42f':'#cc5230'
 const r=high?.255:fast?.154:.206,span=high?.492:fast?.333:.379
 const y=eye*.54
 bx(drive,graphite,0,r+.104,0,span*2,.304,.81,.06)
 bx(drive,metal,0,y-.06,0,span*1.78,.19,.72,.063)
 for(const s of [-1,1])for(const d of [-1,1]){
   const x=span*s,z=d*(fast?.37:.326)
   tube(drive,rubber,x,r,z,r,r*.95,'x',16)
   tube(drive,metal,x+s*r*.44,r,z,r*.69,.06,'x',12)
   tube(drive,paint,x+s*r*.6,r,z,r*.44,.034,'x',10)
   tube(drive,rubber,x+s*r*.68,r,z,r*.17,.025,'x',8)
   bx(drive,paint,x,.9*r*2+.07,z,.225,.08,r*2.2,.016).rotation.x=d*.08
   bx(drive,rubber,x*.9,y-.073,z*.86,.089,y-r,.11,.02).rotation.x=-d*.25
 }
 bx(drive,paint,0,y,0,span*2.01,.234,.781,.055)
 bx(drive,rubber,0,y+.04,-.396,span*1.46,.08,.11,.016)
 for(let s of [-1,1]){
   bx(drive,'!#ff8855',s*span*.84,y+.099,.395,.084,.031,.021)
   bx(drive,olive,s*span*.9,y-.019,-.399,.083,.097,.049,.02)
 }
 tube(drive,metal,0,(y+eye)*.5,0,span*.42,eye-y,'y')
 tube(drive,graphite,0,eye-.23,0,span*.62,.08,'y')
 bake(drive)
 pod.position.y=eye
 const h=high?.52:fast?.34:.433
 bx(pod,graphite,0,0,0,span*2.16,h,.68,.09)
 bx(pod,paint,0,h*.34,.04,span*2.22,h*.54,.73,.065)
 bx(pod,paint,0,-h*.3,.04,span*2.18,h*.28,.72,.035)
 bx(pod,rubber,0,.008,-.31,span*1.89,h*.669,.19,.041)
 tube(pod,metal,0,0,-.393,.147,.098)
 tube(pod,graphite,0,0,-.452,.122,.043)
 for(const s of [-1,1]){
   bx(pod,high?paint:olive,s*span*1.1,.03,0,.071,h*.75,.52,.018)
   for(let j=0;j<5;j++)bx(pod,graphite,s*(span*1.1+.04),.04,.136-j*.057,.016,.116,.023)
   if(high||s===1){
     tube(pod,graphite,s*span*.83,-.116,-.39,.073,.348)
     tube(pod,metal,s*span*.83,-.116,-.51,.088,.041)
     tube(pod,rubber,s*span*.83,-.116,-.582,.051,.05)
   }
   if(high){
     bx(pod,paint,s*span*1.49,-.02,.023,.217,.666,.602,.044).rotation.z=-s*.18
     bx(pod,graphite,s*span*1.49,-.02,-.31,.176,.53,.067,.02).rotation.z=-s*.18
   }
 }
 if(!fast){
   tube(pod,rubber,.239,h*.72,.24,.022,.33,'y',8)
   tube(pod,paint,.239,h*.78+.16,.24,.028,.072,'y',8)
 }
 bake(pod)
 const lens=tube(pod,'!#ff4b27',0,0,-.483,.113,.027,'z',20)
 lens.material=lens.material.clone()
 return {root,pod,drive,lens}
}

export function models(scene,renderer,glow,grain){
 const hands=new T.Scene(),view=new T.PerspectiveCamera(52,1,.015,3.3)
 hands.add(new T.HemisphereLight(0xd1e9ff,0x9a9286,1.65))
 const sun=new T.DirectionalLight(0xffc488,2.84)
 sun.position.set(4,3,-2.5);hands.add(sun)
 const edge=new T.DirectionalLight(0xa2d6ff,1.2);edge.position.set(-5,4,1.4);hands.add(edge)
 const gun=group(hands),{flash,lever,cell,lamps}=gear(gun,grain)
 const light=new T.PointLight(0xffad4a,0,.94);light.position.set(0,0,-.45);gun.add(light)
 const fleets=[[],[]],prototypes={}
 const circles={}
 function disc(c,t,r){
   if(!circles[r])circles[r]=new T.RingGeometry(r-.048,r,64)
   const m=new T.Mesh(circles[r],new T.MeshBasicMaterial({color:c,transparent:true,opacity:t,side:T.DoubleSide,depthWrite:false}))
   m.rotation.x=-Math.PI/2;scene.add(m);return m
 }
 const exits=[disc(0x95ffe3,.97,2.46),disc(0x95ffe3,.97,2.46)]
 const packages=Array.from({length:5},()=>{
   const m=group(scene)
   bx(m,'#f8a424',0,.205,0,.759,.38,.462,.044)
   bx(m,'#ffbc3c',0,.398,0,.795,.113,.501,.046)
   bx(m,graphite,0,.352,0,.791,.025,.48,.005)
   for(const s of [-1,1]){
     bx(m,graphite,s*.265,.225,0,.04,.422,.491,.009)
     bx(m,rubber,0,.265,s*.248,.261,.089,.034,.018)
     bx(m,'!#ffdf68',0,.268,s*.27,.199,.045,.014,.004)
     bx(m,metal,s*.166,.34,.252,.061,.105,.025,.004)
   }
   bx(m,rubber,0,.479,0,.307,.054,.055,.014)
   bake(m)
   return {m,halo:glow(0xffab32,1.72,.44)}
 })
 const lure=group(scene)
 tube(lure,graphite,0,0,0,.104,.13,'y')
 tube(lure,'!#4afcd5',0,.013,0,.11,.035,'y')
 tube(lure,metal,0,.072,0,.086,.02,'y')
 tube(lure,'!#b3fffd',0,.088,0,.039,.02,'y')
 bake(lure)
 const echo=disc(0x83ffea,.82,1.1)
 const flare=glow(0x5affca,1,.88)
 const shadeCtx=document.createElement('canvas');shadeCtx.width=shadeCtx.height=96
 const ctx=shadeCtx.getContext('2d'),grad=ctx.createRadialGradient(48,48,12,48,48,48)
 grad.addColorStop(0,'#000');grad.addColorStop(1,'#0000');ctx.fillStyle=grad;ctx.fillRect(0,0,96,96)
 const shadow=new T.Mesh(new T.PlaneGeometry(1.95,1.91),new T.MeshBasicMaterial({map:new T.CanvasTexture(shadeCtx),color:0x081117,transparent:true,depthWrite:false,opacity:.83}))
 shadow.rotation.x=-Math.PI/2
 const dummy=new T.Vector3()
 function create(type,simple){
   const key=type+Number(simple)
   if(!prototypes[key])prototypes[key]=rover(new T.Group(),type,simple)
   const {root:original}=prototypes[key],root=original.clone()
   scene.add(root)
   const pod=root.children[0],lens=pod.children.at(-1)
   lens.material=lens.material.clone()
   const sh=shadow.clone();scene.add(sh)
   return {root,pod,lens,sh,eye:glow(0xff4c24,1.18,.58)}
 }
 return {
   update(g,time,low){
     for(const b of fleets[Number(!low)])b.root.visible=b.sh.visible=b.eye.visible=false
     const bots=fleets[Number(low)]
     for(let i=0;i<Math.max(bots.length,g.guards.length);i++){
       const a=g.guards[i]
       const {root,pod,lens,eye,sh}=bots[i]??=create(a.type,low)
       root.visible=sh.visible=eye.visible=!!a
       if(!a)continue
       const fall=a.hp>0?0:Math.min((g.time-a.dead)*3.6,1)
       root.position.set(a.x,a.z-fall*.02,-a.y)
       root.rotation.order='YXZ';root.rotation.y=-a.yaw
       root.rotation.z=fall*.17
       pod.position.y=a.eye+.022*Math.sin(time*3.1+i)+.012*Math.sin(a.steps*7)-fall*a.eye*.41
       pod.rotation.x=-fall*.72+a.flinch*.95+(a.lock?.035*Math.sin(32*time):0)
       pod.rotation.y=a.mode==='patrol'?.19*Math.sin(time*1.2+i):0
       const fixed=a.lock>0&&a.lock<=rules.commit
       lens.material.color.set(!a.hp?0x291e1c:a.flash?0xffffff:fixed?0xffed93:distracted(a)?0x8affe7:a.seen?0xff3822:0xff682f)
       lens.getWorldPosition(dummy);eye.position.copy(dummy)
       eye.material.color.set(fixed?0xffc351:distracted(a)?0x71ffde:0xff4c24)
       eye.material.opacity=a.hp?((a.lock?.97:a.track?.71:.5)+.08*Math.sin(i+time*8)):0
       eye.scale.setScalar(fixed?2.14:a.lock?1.77:1.1)
       sh.position.set(a.x,a.z+.026,-a.y)
     }
     packages.forEach(({m,halo},i)=>{
       const c=g.cases[i]
       m.visible=halo.visible=!c.got
       m.position.set(c.x,c.z,-c.y)
       halo.position.copy(m.position);halo.position.y+=.44
       halo.material.opacity=.38+.11*Math.sin(i+time*3.21)
     })
     exits.forEach((m,i)=>{
       const x=g.exits[i]
       m.visible=g.casePoints>0||g.roam
       m.position.set(x.x,.026,-x.y)
     })
     const d=g.decoy
     lure.visible=!!d
     echo.visible=flare.visible=!!d?.rest
     if(d){
       lure.position.copy(point(d.x,d.y,d.z))
       lure.rotation.z=d.rest?0:time*11
       const beat=Math.max(0,d.next/decoyRules.spacing)
       echo.position.copy(lure.position);echo.position.y-=.045
       echo.scale.setScalar(.3+1.5*(1-beat))
       echo.material.opacity=.84*beat*beat
       flare.position.copy(lure.position);flare.position.y+=.19
       flare.scale.setScalar(2.45*beat+.32);flare.material.opacity=.92*beat
     }
   },
   drawHands(g,ratio,rest,time,motion,near,a,sprint,lean){
     if(g.roam)return
     const p=g.p,walk=Math.min(1,p.speed*.175)*Number(p.ground),lift=Math.sin(Math.PI*g.reload/rifle.reload),lower=Math.sin(Math.PI*g.heal/rules.healTime)
     const kick=Math.max(0,g.weaponTime/rifle.period)**2
     const run=sprint*motion
     const part=g.reload?1-g.reload/rifle.reload:0
     cell.position.y=-.12*Math.sin(Math.PI*Math.min(1,Math.max(0,part-.11)/.55))**2
     lever.position.z=.083*Math.sin(Math.PI*Math.min(1,Math.max(0,part-.57)/.3))**2+.017*kick
     lamps.forEach((m,j)=>{
       const n=g.ammo/rifle.mag
       m.color.set(g.reload?0xffab44:n<=.25?0xff7045:0x62ffe4)
       m.color.multiplyScalar(g.reload?(.21+.74*Math.sin(part*12-j*.77)**2):j<n*4?.84:.036)
     })
     const angle=p.yaw+.14
     sun.position.set(4*Math.sin(angle),2.6,-4*Math.cos(angle))
     const recoil=kick*(1-a*.84)
     const side=(ratio<1?.134:.218)*(1-a)
     gun.position.set(side+(Math.sin(p.step*1.58)*.011*walk-.011*lean)*motion*(1-a)-.041*run-.087*lift,
       -.159-(1-a)*(.06+rest*.026+motion*(.013*walk*Math.sin(p.step*3.16)+.004*Math.sin(time*2.8)+.038*p.dz/6+p.land*.31))-.065*lift+.014*recoil-.24*lower-.034*run-.094*near*(1-a),
       -.536+.15*a+.047*kick+.028*lift+.041*near*(1-a))
     gun.rotation.set(.049*(1-a)+.058*recoil+.31*lift-.29*lower-.15*near*(1-a),.157*(1-a)+.26*lift+.32*run,-.59*lift-(.076+motion*lean*.046)*(1-a)-.32*run)
     flash.visible=kick>.42;light.intensity=kick*.59
     view.aspect=ratio
     view.fov=ratio<1?69:ratio<1.45?59:52;view.updateProjectionMatrix()
     renderer.clearDepth();renderer.render(hands,view)
   }
 }
}
