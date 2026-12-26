// The harbour is environmental sound, with no score. No remote audio or music.
import {distance,yawTo,eyes,pos,clear} from './physics.js'
import {compressor,nearPlant} from './guards.js'
export function sound(app){
 let ctx,main,noise,motor,sea,rumble,prev=false
 function begin(){
   if(!window.AudioContext)return
   if(ctx){ctx.resume()?.catch(()=>{});return}
   try {
    ctx=new AudioContext()
    main=ctx.createGain();main.gain.value=app.profile.prefs.noise;main.connect(ctx.destination)
    noise=ctx.createBuffer(1,ctx.sampleRate*3,ctx.sampleRate)
    const b=noise.getChannelData(0)
    for(let i=0;i<b.length;i++)b[i]=Math.random()*2-1
    function bed(freq,type){
      const node=type?ctx.createOscillator():ctx.createBufferSource(),f=ctx.createBiquadFilter(),gain=ctx.createGain()
      f.type='lowpass';f.frequency.value=freq
      if(type){node.type=type;node.frequency.value=freq}
      else{node.buffer=noise;node.loop=true}
      gain.gain.value=.0001
      node.connect(f).connect(gain).connect(main);node.start()
      return gain.gain
    }
    sea=bed(620);motor=bed(1150);rumble=bed(70,'triangle')
   }catch{ctx=null}
 }
 function pulse(freq,tail,len,amp,type='sine',delay=0,where=null){
   if(!ctx||!app.profile.prefs.noise||document.hidden)return
   const tm=ctx.currentTime+delay,src=type==='noise'?ctx.createBufferSource():ctx.createOscillator(),gain=ctx.createGain()
   let start=src,pan=0
   if(type==='noise'){
     src.buffer=noise
     start=ctx.createBiquadFilter();start.type='bandpass'
     src.connect(start)
   }else src.type=type
   const p=app.g?.p
   if(p&&where){
     amp/=1+distance(p,where)*.085
     pan=Math.sin(yawTo(p,where)-p.yaw)*.91
     if(!clear(app.g.level,eyes(p),pos(where,.15)))amp*=.58
   }
   start.frequency.setValueAtTime(freq,tm);start.frequency.exponentialRampToValueAtTime(tail,tm+len)
   gain.gain.setValueAtTime(.0001,tm);gain.gain.exponentialRampToValueAtTime(Math.max(.001,amp),tm+.004)
   gain.gain.exponentialRampToValueAtTime(.0001,tm+len)
   const lr=ctx.createStereoPanner();lr.pan.value=pan
   start.connect(gain).connect(lr).connect(main)
   if(type==='noise')src.start(tm,Math.random())
   else src.start(tm)
   src.stop(tm+len+.016)
 }
 function event(e){
   if(!ctx)return
   const p=e.at
   switch(e.what){
     case 'shot':pulse(2170,320,.24,.8,'noise');pulse(223,48,.22,.46,'triangle');pulse(496,103,.076,.16,'sawtooth');pulse(437,225,.43,.11,'noise',.084);break
     case 'step':pulse(e.floor==='metal'?231:112,48,.143,e.land?.27:.14,'triangle');pulse(e.floor==='wet'?4200:1710,750,.177,.11,'noise',.018);break
     case 'spot':pulse(410,710,.22,.21,'triangle',0,p);break
     case 'listen':pulse(511,288,.197,.12,'sine',0,p);break
     case 'warn':pulse(327,1233,.57,.32,'sawtooth',0,p);pulse(288,860,.45,.23,'sine',.11,p);break
     case 'commit':pulse(2423,1680,.093,.26,'triangle',0,p);pulse(3710,610,.109,.15,'noise',0,p);break
     case 'incoming':pulse(132,39,.43,.62,'sawtooth',0,p);pulse(2756,443,.22,.84,'noise',0,p);break
     case 'hurt':pulse(153,51,.32,.45,'triangle');pulse(1024,138,.24,.62,'noise');break
     case 'down':pulse(923,170,.39,.36,'square',0,p);pulse(814,62,.72,.93,'noise',.018,p);break
     case 'strike':pulse(e.critical?2110:1190,440,.133,.12,'sine');break
     case 'break':pulse(3047,935,.35,.28,'noise',0,p);break
     case 'load':case 'loaded':case 'working':pulse(411,192,.14,.23,'noise');pulse(970,310,.075,.13,'triangle',.081);break
     case 'found':case 'healed':pulse(593,1174,.31,.16,'sine');pulse(1672,1520,.22,.055,'sine',.12);break
     case 'heal':case 'toss':pulse(1750,690,.48,.14,'noise');break
     case 'ping':pulse(1550,436,.22,.27,'sine',0,p);pulse(1900,234,.4,.6,'noise',0,p);break
     case 'end':pulse(e.outcome==='escaped'?431:290,e.outcome==='escaped'?966:44,.7,.17,'triangle');break
     case 'click':pulse(590,250,.083,.11,'triangle');pulse(1260,430,.11,.14,'noise');break
   }
 }
 function update(g,playing){
   if(!ctx)return
   const t=ctx.currentTime
   const on=playing&&compressor(g.time).on
   const volume=playing?(nearPlant(g.p)?1:.32):0
   if(on&&!prev)pulse(128,28,.65,.21,'triangle')
   prev=on
   main.gain.setTargetAtTime(document.hidden?0:app.profile.prefs.noise,t,.04)
   motor.setTargetAtTime(on?.31*volume:.0001,t,.23)
   rumble.setTargetAtTime(on?.103*volume:.0001,t,.18)
   sea.setTargetAtTime((.025+.018*Math.sin(t*.74))*(playing?1:.46),t,.25)
 }
 document.addEventListener('visibilitychange',()=>{if(document.hidden)ctx?.suspend()?.catch(()=>{});else ctx?.resume()?.catch(()=>{})})
 return {begin,event,update}
}
