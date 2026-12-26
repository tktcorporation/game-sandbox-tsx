import {game,tick} from '../src/simulation.js'
import {dt,turn,clamp,yawTo,distance,clear,eyes,pos} from '../src/physics.js'
import level from '../data/level.json' with {type:'json'}
export const shore=[[-1,1],[-4,5.2],[-8.9,7.98,'manifest']]
export const truck=[[-14.3,6.65],[-16,2],[-19.95,-.5],[-21,-.5,'van']]
export const stairs=[[3.64,1.6],[6.3,1.65],[6.3,10],[6.35,14.55]]
export const upper=[[10.4,14.55],[12.97,11,'relay'],[11.7,14.45],[6.35,14.62]]
export const radio=[[-14.66,12.6],[-13.54,17],[-13.51,21.1],[-13.2,22.3],[-13.2,30.49],[-17.98,31.17],[-18.9,34.6],[-19,39.6],[-20.87,40.86,'radio']]
export const berth=[[6.25,32],[4.4,32.65],[4.65,38.9],[7.5,42.55],[12,45.26],[19.5,48.65,'boat']]
export const all=[...shore,[-7,7.12],[-1,7],[2,6.5],[3.64,1.6],...stairs.slice(1),...upper,[6.4,23.85],[6.4,31],[1,35],[-2.6,37.35,'flare'],[-9,38.46],[-12.7,38.8],[-13.85,43.12],[-19.31,42.27,'radio'],[-15.67,44.64],[-15.69,49.6],[-1,49.55],[5,49.4],[12,48.4],[19.72,48.64,'boat']]
export function run(path,options={}){
  const g=game(options.level||level,options),p=g.p
  const times=[]
  const stall=(where,kind)=>({g,times,fail:[kind,where,p.x.toFixed(1),p.y.toFixed(1),p.z.toFixed(1)]})
  for(let n=0;n<Math.round((options.wait||0)/dt);n++)tick(g,{})
  let lastUse=-100
  for(const [x,y,id,speed] of path){
    const until=g.time+8
    let use=0
    while(!g.end&&g.time<until){
      const d=Math.hypot(x-p.x,y-p.y),at=d<.24
      if(at&&!id||id&&g.cases.find(c=>c.id===id)?.got)break
      const relative=Math.atan2(x-p.x,y-p.y)
      const k={sprint:speed!=='walk',crouch:speed==='low'}
      let aim=null
      if(options.fight){
        const targets=g.guards.filter(a=>a.hp>0 && Math.abs(turn(yawTo(p,a)-p.yaw))<1.78&&distance(a,p)<22&&clear(g.level,eyes(p),eyes(a)))
          .sort((a,b)=>distance(a,p)-distance(b,p))
        aim=targets[0]
      }
      const desired=aim?yawTo(p,aim):relative
      p.yaw+=clamp(turn(desired-p.yaw),-7*dt,7*dt)
      const angle=aim?Math.atan2(eyes(aim).z-eyes(p).z-.13,Math.hypot(aim.x-p.x,aim.y-p.y)):0
      p.pitch+=clamp(angle-p.pitch,-3.8*dt,3.8*dt)
      const speedK=at?0:Math.min(1,d*1.66)
      k.forward=Math.cos(relative-p.yaw)*speedK;k.side=Math.sin(relative-p.yaw)*speedK
      if(id&&at){k.use=true;use+=dt}
      else if(aim&&Math.abs(turn(desired-p.yaw))<.1&&Math.abs(p.pitch-angle)<.1){k.fire=true;k.aim=true}
      if(options.heal&&g.health<=49&&!g.used&&g.time>lastUse+2){k.kit=true;lastUse=g.time}
      if(g.heal)k.fire=false
      tick(g,k)
      if(use>2.2)return stall(id,'interact')
    }
    times.push([x,y,id||'-',+g.time.toFixed(2),+p.z.toFixed(2),g.health,g.casePoints])
    if(g.end)break
    if(g.time>=until)return stall([x,y],'blocked')
  }
  return {g,times}
}
