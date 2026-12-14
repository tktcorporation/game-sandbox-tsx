export function input(el,active,pause,settings){
 const keys={}, map=e=>settings.bind?.[e.code]||e.code
 function clear(){for(const k in keys) delete keys[k]}
 addEventListener('keydown',e=>{
  if(!active())return
  e.preventDefault()
  if(e.code==='Escape')pause()
  else keys[map(e)]=true
 })
 addEventListener('keyup',e=>keys[map(e)]=false)
 addEventListener('blur',()=>{clear();if(active())pause()})
 el.oncontextmenu=e=>e.preventDefault()
 el.onmousedown=e=>{if(active()){keys[e.button===2?'Aim':'Fire']=true;if(!document.pointerLockElement)lock()}}
 addEventListener('mouseup',e=>keys[e.button===2?'Aim':'Fire']=false)
 function look(dx,dy){
  const p=active()
  if(!p)return
  const s=.002*settings.sens*(1-p.ads*(1-settings.aim))
  p.yaw-=dx*s
  p.pitch=Math.min(1.53,Math.max(-1.53,p.pitch-dy*s*(settings.invert?-1:1)))
 }
 addEventListener('mousemove',e=>{if(document.pointerLockElement||e.buttons)look(e.movementX,e.movementY)})
 document.addEventListener('pointerlockchange',()=>{if(!document.pointerLockElement&&active())pause()})
 function lock(){if(!matchMedia('(pointer:coarse)').matches)el.requestPointerLock?.()?.catch(()=>{})}
 return {keys,lock,clear,look}
}
