// Foot coordinates: X east, Y north, Z up. Level data is authored in the same axes.
export const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const decay=(rate,dt)=>1-Math.exp(-dt*rate);
const distance=(p,t)=>Math.hypot(t.x-p.x,t.y-p.y,t.z-p.z);
export const heading=(x,y)=>Math.atan2(x,y);
function ramp(x,y,r) {
 let [x1,x2,y1,y2,z0,z1,axis]=r;
 return z0+(z1-z0)*clamp(axis?(x-x1)/(x2-x1):(y-y1)/(y2-y1),0,1);
}
function intersects(x,y,r,b) {
 return (x-clamp(x,b[0],b[1]))**2+(y-clamp(y,b[2],b[3]))**2<r*r-1e-8
}
export function walk(level,p,k,dt) {
 const R=.325;
 const clips=level.colliders.filter(b=>b[0]-1.2<=p.x&&b[1]+1.2>=p.x&&b[2]-1.2<=p.y&&b[3]+1.2>=p.y);
 const standing=1.8;
 p.crouch=k.crouch||clips.some(b=>intersects(p.x,p.y,R,b)&&b[4]>=p.z+1.12&&b[4]<p.z+standing);
 const H=p.crouch?1.16:standing;
 const len=Math.max(1,Math.hypot(k.side,k.forward));
 const dx=(Math.sin(p.yaw)*k.forward+Math.cos(p.yaw)*k.side)/len;
 const dy=(Math.cos(p.yaw)*k.forward-Math.sin(p.yaw)*k.side)/len;
 const spd=p.crouch?2.35:k.aim?3:k.sprint?7.12:4.46;
 const alpha=decay(p.ground?17:2.15,dt);
 p.dx+=(dx*spd-p.dx)*alpha;p.dy+=(dy*spd-p.dy)*alpha;
 p.speed=Math.hypot(p.dx,p.dy);
 p.grace=p.ground?.082:Math.max(0,p.grace-dt);
 p.jumpBuf=k.jump?.125:Math.max(0,p.jumpBuf-dt);
 if(p.jumpBuf>0&&p.grace>0&&!p.crouch) {
    p.dz=6.05;p.ground=false;p.grace=p.jumpBuf=0;
 }
 p.x+=p.dx*dt;p.y+=p.dy*dt;
 let floor=0,ceil=200;
 for(const r of level.ramps){
    if(p.x>=r[0]-.14&&p.x<=r[1]+.14&&p.y>=r[2]-.14&&p.y<=r[3]+.14) {
       const f=ramp(p.x,p.y,r);
       if(f<=p.z+.39&&p.dz<=0)floor=Math.max(floor,f);
    }
 }
 for(let pass=0;pass<2;pass++)for(const b of clips){
    if(b[5]<=p.z+.335||b[4]>=p.z+H-.00001||!intersects(p.x,p.y,R,b))continue;
    let u=p.x-clamp(p.x,b[0],b[1]),v=p.y-clamp(p.y,b[2],b[3]);
    let d=Math.hypot(u,v);
    if(d<.00001){
      const a=[p.x-b[0],b[1]-p.x,p.y-b[2],b[3]-p.y];const m=Math.min(...a),i=a.indexOf(m);
      u=[-1,1,0,0][i];v=[0,0,-1,1][i];d=-m;
    }else{u/=d;v/=d;}
    p.x+=u*(R-d);p.y+=v*(R-d);
    const into=Math.min(0,u*p.dx+v*p.dy);
    p.dx-=into*u;p.dy-=into*v;
 }
 p.x=clamp(p.x,-51.15,47.57);p.y=clamp(p.y,-5.58,90.52);
 for(const b of clips){
    if(!intersects(p.x,p.y,R,b))continue;
    if(b[5]<=p.z+.335)floor=Math.max(floor,b[5]);
    else if(b[4]>=p.z+H-.001)ceil=Math.min(ceil,b[4]-H);
 }
 const z0=p.z;
 p.dz-=20.81*dt;p.z+=p.dz*dt;
 if(p.z>ceil){p.z=ceil;p.dz=Math.min(0,p.dz)}
 if(p.z<=floor||(p.ground&&p.z-floor<.325)){
   p.ground=true;p.z=floor;p.dz=0;
   if(Math.abs(p.z-z0)>.088)p.offset+=z0-p.z;
 }else p.ground=false;
 p.offset*=1-decay(16,dt);
 if(p.ground)p.step+=p.speed*dt;
 p.eye+=( (p.crouch?1.00:1.635)-p.eye)*decay(21,dt);
 p.eye=Math.min(p.eye,H-.08);
}
export function start(){
 return {x:3.72,y:-3.4,z:0,eye:1.635,offset:0,yaw:-.116,pitch:.098,step:0,dx:0,dy:0,dz:0,speed:0,ground:true,grace:0,jumpBuf:0};
}
// Segment against static buildings. Mesh fences with holes do not block observation.
export function clear(level,p,t){
 for(const [a,b,c,d,e,f,label] of level.colliders){
    if(label==='net')continue;
    if((p.x<a&&t.x<a)||(p.x>b&&t.x>b)||(p.y<c&&t.y<c)||(p.y>d&&t.y>d)||(p.z<e&&t.z<e)||(p.z>f&&t.z>f))continue;
    const u=(t.x-p.x)||1e-9,v=(t.y-p.y)||1e-9,w=(t.z-p.z)||1e-9;
    const near=Math.max(.00001,((u<0?b:a)-p.x)/u,((v<0?d:c)-p.y)/v,((w<0?f:e)-p.z)/w);
    const far=Math.min(.99999,((u>0?b:a)-p.x)/u,((v>0?d:c)-p.y)/v,((w>0?f:e)-p.z)/w);
    if(near<far)return false;
 }
 for (const r of level.ramps){
    if(r[6]===1||r[4]===3.6||r[5]===3.6)continue;
    for(let i=1;i<16;i++){
      const k=i/16,x=p.x+(t.x-p.x)*k,y=p.y+(t.y-p.y)*k;
      if(x<r[0]||x>r[1]||y<r[2]||y>r[3])continue;
      if(p.z+(t.z-p.z)*k<ramp(x,y,r)-.055)return false;
    }
 }
 return true;
}

// Marked cases are optional choices; one of any kind is enough to leave.
export const exits=[{x:-44,y:88.15,z:0,label:"西門"},{x:45.3,y:83,z:.13,label:"霧沢橋"}];
export const goods=[
 [-8.03,21.49,4.57,"配車記録",1],
 [-26.5,11.71,.07,"整備工具",1],
 [14.86,50,.97,"交換電源",2],
 [-26,47,.96,"検査機",2],
 [-12.33,77.63,.07,"制御基板",4],
];
const circuits=[[-27,-21.5,16.78,.07], [3.1,7.4,36.23,2.8],[-48,-41.6,52.1,.63], [11,29,44.52,0],[-21,-4,68.27,.07],[31.11,43,77,0]];
export function game(free=false){
 const p=start();
 return {p,t:0,health:100,hurt:0,pulse:0,reload:0,ammo:8,loot:0,profit:0,free,notice:"",note:0,stamp:0,shot:0,end:"",aim:0,grip:0,task:null,alarm:0,focus:0,events:[],
   cases:goods.map(([x,y,z,label,value])=>({x,y,z,label,value,got:false})),
   guards:circuits.map(([a,b,y,z],i)=>({a,b,x:(a+b)/2,y,z,i,dir:i%2?1:-1,facing:i%2?1:-1,hp:2,scan:0,cool:0,alert:0,seen:false,lit:0,dead:0,heard:null})),
 };
}
export function surfaceAt(p){
 if(Math.abs(p.y-35)<8&&p.z<1.2)return 'water';
 if(p.z<.21&&Math.abs(p.x-(16.5+Math.min(p.y-26,0)*.4+Math.max(p.y-44,0)*.62))<2.2&&p.y<59)return 'water';
 if(p.z>2.6||p.y>5.8&&p.y<14&&p.x<-5.6&&p.x>-8.6)return 'metal';
 if(p.x<-10&&p.x>-33&&p.y>5&&p.y<24||p.y>62&&p.x>-33&&p.x<10)return 'cement';
 return 'gravel';
}
export function watch(g){return g.free?0:g.guards.reduce((a,b)=>b.hp?Math.max(a,b.scan):a,0)}
export function marker(g) {
 const {p}=g;
 const list=g.loot?exits:g.cases.filter(c=>!c.got);
 return list.slice().sort((a,b)=>distance(p,a)-distance(p,b))[0];
}
export const head=p=>({x:p.x,y:p.y,z:p.z+p.eye+p.offset});
const eyeBot=e=>({x:e.x,y:e.y,z:e.z+1.26});
function hitPoint(p,t){
 const a=head(p), yaw=p.yaw, pitch=p.pitch, dx=t.x-a.x,dy=t.y-a.y,dz=t.z-a.z;
 const proj=(Math.sin(yaw)*dx+Math.cos(yaw)*dy)*Math.cos(pitch)+Math.sin(pitch)*dz;
 const gap=Math.sqrt(Math.max(0,dx*dx+dy*dy+dz*dz-proj*proj));
 return [gap,proj];
}
export function aimed(level,g){
 let best=null,min=55;
 for(const e of g.guards){
   if(e.hp<=0)continue;
   const t=eyeBot(e);
   const [off,d]=hitPoint(g.p,t);
   if(d>0&&d<min&&off<.58+.021*d&&clear(level,head(g.p),t)){
     min=d;best=e;
   }
 }
 return best;
}
function notice(g,msg,n=2.4){g.notice=msg;g.note=n}
function nearThing(level,g){
 const p=g.p;
 for(const t of exits){
   if(Math.hypot(p.x-t.x,p.y-t.y)<2.96)return {target:t,exit:true,label:t.label};
 }
 for(const t of g.cases){
   if(t.got)continue;
   const q={x:t.x,y:t.y,z:t.z+.31};
   if(distance(head(p),q)<2.44&&clear(level,head(p),q))return {target:t,label:t.label};
 }
 return null;
}
export function tick(level,g,k,dt){
 if(g.end)return;
 const {p,guards}=g;
 g.t+=dt;g.pulse=Math.max(0,g.pulse-dt);g.note-=dt;g.hurt-=dt;g.shot-=dt;
 g.aim+=(Number(!!k.aim)-g.aim)*decay(17,dt);
 if(g.reload>0){
   g.reload=Math.max(0,g.reload-dt);
   if(!g.reload){g.ammo=8;g.events.push('loaded')}
 }
 walk(level,p,k,dt);
 if(g.free)return;
 const origin=head(p),ground=surfaceAt(p);
 const fired=k.fire&&!g.pulse&&!g.reload&&g.ammo>0;
 if(fired){
    const target=aimed(level,g);
    g.shot=.15;g.pulse=.245;g.ammo--;g.events.push('fire');
    if(target){
       target.hp--;target.lit=.18;
       g.events.push(target.hp?'hit':'down');
    }
 }
 if((k.reload||!g.ammo)&&g.ammo<8&&!g.reload){
   g.reload=1.46;g.events.push('reload');
 }
 const loud=fired?28:p.ground&&p.speed>1.25?(p.crouch?2:p.speed>5.6?13:5)*(ground==='water'||ground==='metal'?1.6:1):0;
 let warned=false;
 for(const e of guards) {
   e.lit-=dt;e.cool=Math.max(0,e.cool-dt);e.alert=Math.max(0,e.alert-dt);
   if(!e.hp){e.dead=Math.min(e.dead+dt,1);continue}
   const q=eyeBot(e);
   const dist=distance(q,origin);
   const dir=heading(p.x-e.x,p.y-e.y);
   const line=dist<31&&clear(level,q,origin);
   if(loud>0&&dist<loud*(line?1:.55)){e.alert=Math.max(e.alert,1.7);e.heard=dir}
   const sees=line&&(dist<6.2||Math.cos(dir-e.facing)>.29);
   if(sees){
      e.alert=2.5;e.heard=dir;
      if(!e.seen&&e.scan<.05)warned={id:'notice',bearing:dir+Math.PI,level:1};
   }
   e.seen=sees;
   if(!e.alert) {
     // Pairs of servos give away the side of a nearby patrol. A wall muffles them.
     if(!e.step)e.step=.14+e.i*.086;
     e.step-=dt;
     if(e.step<=0){
        if(dist<21)g.events.push({id:'servo',bearing:dir+Math.PI,level:(line?1:.28)*(1-dist/21)});
        e.step=.76-e.i*.056;
     }
     e.x+=e.dir*dt*(1.14+e.i*.125);
     if(e.x>=e.b||e.x<=e.a){e.dir*=-1;e.x=clamp(e.x,e.a,e.b)}
     // West inspection arm follows the short approach ramp.
     if(e.i===2)e.z=e.x>=-49&&e.x<=-41?.63:0;
   }
   const target=e.alert?e.heard:(e.dir>0?1.95:-1.95)+Math.sin(g.t*1.33+e.i)*.58;
   e.facing+=clamp(Math.atan2(Math.sin(target-e.facing),Math.cos(target-e.facing)),-dt*3.24,dt*3.24);
   if(!e.cool){
      e.scan=clamp(e.scan+(sees?dt/(1.32+dist*.013):-dt*1.75),0,1);
      if(e.scan>=1&&sees) {
         g.health=Math.max(0,g.health-25);g.hurt=.53;g.hurtYaw=dir;e.cool=1.09;e.scan=0;
         g.events.push({id:'damage',bearing:dir+Math.PI,level:1});
         if(!g.health){g.end='lost';return}
      }
   }
 }
 if(warned)g.events.push(warned);
 const u=nearThing(level,g);
 if(!u||u.target!==g.task?.target||!k.use)g.grip=0;
 g.task=u;
 if(u&&k.use&&!fired&&(!u.exit||g.loot)){
    g.grip+=dt/(u.exit?.68:.44);
    if(g.grip>=1){
      if(u.exit){g.end=u.label;g.events.push("exit")}
      else {
         u.target.got=true;g.loot++;g.profit+=u.target.value;
         g.health=Math.min(100,g.health+20);
         g.events.push('get');notice(g,u.label+' を回収　＋'+u.target.value+'点　／　脱出可能');
      }
      g.grip=0;g.task=null;
    }
 }
}
