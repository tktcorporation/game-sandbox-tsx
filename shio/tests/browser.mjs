// Use real Playwright keyboard/mouse/touch input. Optional deterministic tick scheduling
// for machines where a single software-rendered frame can take hundreds of ms.
// Build the test-only harness with node build.mjs data build/Test.html test
import {chromium} from 'playwright-core'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
import {dirname,resolve} from 'node:path'
process.chdir(dirname(fileURLToPath(import.meta.url))+'/..')
const source=readFileSync(process.env.PAGE||'build/Test.html')
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',args:['--enable-unsafe-swiftshader']})
const folder=process.env.OUT||'build/shots'
mkdirSync(folder,{recursive:true})
const errors=[]
const traces=[]
const report=(event,values)=>{traces.push({event,values});console.log(event,values)}
const mobile=process.argv.includes('touch')
const ctx=await browser.newContext({hasTouch:mobile,isMobile:mobile,viewport:mobile?{width:844,height:390}:{width:1120,height:630}})
const page=await ctx.newPage()
page.setDefaultTimeout(20000)
page.on('pageerror',err=>{console.error(err.message);errors.push(err.message)})
page.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.error(m.text().slice(0,700))}})
page.route('https://shio.test/',r=>r.fulfill({body:source,contentType:'text/html; charset=utf-8'}))
const url='https://shio.test/'
const $=s=>page.locator(s)
const snap=async (name)=>page.screenshot({path:resolve(folder,name+'.jpg'),quality:93})
const click=async selector=>{
  if(mobile)await $(selector).tap()
  else await $(selector).click()
}
const step=async n=>page.evaluate(n=>window.__study.step(n),n)
const state=()=>page.evaluate(()=>{
  const {app}=window.__study,{g}=app,{x,y,z,ads}=g.p
  return {mode:app.mode,x:+x.toFixed(2),y:+y.toFixed(2),z:+z.toFixed(2),ads,time:+g.time.toFixed(2),
    hp:g.health,kit:g.kit,phase:g.phase,goods:g.casePoints,ammo:g.ammo,aim:g.hits,downs:g.downs,focus:g.focus?.id,score:app.profile.best,records:app.profile.records.length}
})
const down=k=>page.keyboard.down(k),up=k=>page.keyboard.up(k)
async function hold(keys,frames){
  for(const key of keys)await down(key)
  await step(frames)
  for(const key of keys)await up(key)
}
// Feedback controller: steer only by keyboard, release near the requested corner.
// Position is read from the simulation; movement, collisions, damage and timers are live.
async function walk(x,y){
 let n=0
 while(n++<14){
    const p=await state(),u=x-p.x,v=y-p.y
    if(p.mode!=='play')return
    if(Math.hypot(u,v)<.32)return
    const keys=[]
    if(Math.abs(u)>.18)keys.push(u<0?'a':'d')
    if(Math.abs(v)>.18)keys.push(v<0?'s':'w')
    const span=Math.min(...[u,v].map(Math.abs).filter(v=>v>.18))
    if(v>.18)keys.push('Shift')
    const k=Math.round(120*span*(Math.abs(u)>.18&&Math.abs(v)>.18?1.414:1)/(v>.18?7.12:4.55))
    await hold(keys,Math.min(110,Math.max(6,k)))
    await step(12)
 }
 throw new Error('Cannot reach '+[x,y]+JSON.stringify(await state()))
}
try{
 const single=process.argv.includes('live')
 const storage=process.argv.includes('storage')
 if(storage)await page.addInitScript(()=>{
    const put=Storage.prototype.setItem
    window.denySave=true
    Storage.prototype.setItem=function(k,v){
      if(k==='shiomachi.1'&&window.denySave)throw new DOMException('Fixture','QuotaExceededError')
      return put.call(this,k,v)
    }
 })
 if(!single)await page.addInitScript(()=>{
   // Keep the browser animation clock for DOM and driver events, pause game scheduling.
   window.__SHIO_MANUAL__=true
 })
 await page.goto(url,{waitUntil:'domcontentloaded'})
 await page.waitForFunction(()=>!!window.__study)
 report('gpu',await page.evaluate(()=>__study.v.hardware))
 await snap(mobile?'phone':'home')
 await click('#deploy')
 if(single){
   await down('w');await page.waitForTimeout(620);await up('w')
   await page.mouse.down({button:'right'});await page.waitForTimeout(420);await snap('live-aim');await page.mouse.up({button:'right'})
   await page.mouse.down();await page.waitForTimeout(360);await page.mouse.up()
   await page.keyboard.press('Escape')
   const st=await state();report('real-time inputs',st)
   assert(st.y>-5&&st.ammo<18&&st.mode==='pause')
   await click('[data-cmd="back"].primary')
   await page.waitForTimeout(320);assert.equal((await state()).mode,'play')
 }else if(process.argv.includes('combat')){
   // The scout crosses in front of the crane. Use the sight and a real mouse
   // delta under pointer lock, then release left while keeping the sight up.
   await page.waitForFunction(()=>document.pointerLockElement?.id==='field')
   await page.mouse.down({button:'right'})
   await step(36)
   const pitch=()=>page.evaluate(()=>__study.app.g.p.pitch)
   const before=await pitch()
   const mouse=await $('#deploy').evaluate(e=>({x:innerWidth/2,y:innerHeight/2}))
   await page.mouse.move(mouse.x,mouse.y)
   const adjusted=await pitch()
   const target=await page.evaluate(()=>{
      const {g}=__study.app
      return [-.025-g.p.pitch,.014-g.p.yaw]
   })
   await page.mouse.move(mouse.x+Math.round(target[1]/(.00215*.68)),mouse.y-Math.round(target[0]/(.00215*.68)))
   const after=await pitch()
   report('move',{before,adjusted,after})
   assert(Math.abs(after+.025)<.003,'mouse did not aim down')
   await step(6);await snap('sighted')
   await page.mouse.down();await step(3);await snap('contact')
   await step(53);await page.mouse.up();await step(1);await snap('stopped')
   const fought=await state();report('scout',fought)
   assert.equal(fought.downs,1);assert(fought.aim>=4&&fought.ads===1)
   await page.mouse.up({button:'right'})
   await hold(['r'],64);await snap('cell');await step(118)
   assert.equal((await state()).ammo,18)
 }else if(process.argv.includes('chord')){
   // Two mouse buttons must remain independent in Pointer Lock.
   await page.waitForFunction(()=>document.pointerLockElement?.id==='field')
   for(const [first,second] of [['right','left'],['left','right']]){
      await page.mouse.down({button:first})
      await step(24)
      await page.mouse.down({button:second})
      await step(27)
      const both=await state()
      report('both '+first,both);await snap('both-'+first)
      assert(both.ads===1&&both.ammo<18)
      await page.mouse.up({button:'left'});await step(30)
      const hold=await state()
      report('only aim',hold)
      assert(hold.ads===1&&hold.ammo===both.ammo)
      await page.mouse.up({button:'right'});await step(28)
      assert.equal((await state()).ads,0)
   }
 }else if(mobile){
   await step(1)
   await snap('phone-play')
   const cdp=await ctx.newCDPSession(page)
   const send=(type,points)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points})
   await send('touchStart',[{x:114,y:242,id:1}])
   await send('touchMove',[{x:114,y:179,id:1}])
   const box=await $('#fire').boundingBox()
   await send('touchStart',[{x:114,y:179,id:1},{x:box.x+20,y:box.y+20,id:2}])
   await step(70)
   await send('touchEnd',[])
   const st=await state();report('touch',st);assert(st.y>-3&&st.ammo<18)
   await step(80);assert.equal((await state()).ammo,st.ammo)
   await click('#pauseButton');await snap('phone-pause')
 }else{
   await step(1);report('start',await state());await snap('start')
   await walk(-1,1);await walk(-4,5.2);await walk(-8.9,7.98)
   report('at-case',await state());assert.equal((await state()).focus,'manifest')
   await snap('item');await hold(['e'],68);assert.equal((await state()).goods,1)
   await walk(-14.3,6.65);await walk(-16,2);await walk(-19.95,-.5);await walk(-21,-.5)
   report('by-van',await state());await hold(['e'],240)
   report('result',await state());await snap('success')
   assert.equal((await state()).score,1)
   if(storage){
     assert(await $('#saveRetry').isVisible())
     assert.equal(await page.evaluate(()=>localStorage.getItem('shiomachi.1')),null)
     await click('#saveRetry')
     assert(await $('#saveRetry').isVisible())
     await page.evaluate(()=>window.denySave=false)
     await click('#saveRetry')
     assert(!await $('#saveRetry').isVisible())
     report('resaved',await state())
     assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('shiomachi.1')).records.length),1)
   }
   await click('[data-cmd=kit]');await click('[data-cmd=lure]');await click('[data-cmd=back].primary')
   await click('[data-cmd=next]');await step(5)
   await snap('second')
   assert.match(await $('#onboard').textContent(),/起動リレー/)
   assert.equal((await state()).kit,'lure')
   await hold(['q'],48)
   assert(await page.evaluate(()=>__study.app.g.used))
   await hold(['w','Shift'],130)
   await down('c');await step(15);assert(await page.evaluate(()=>__study.app.g.p.slide>0))
   await hold(['Space'],20);await up('c');await step(15);assert((await state()).z>.15)
   await step(65)
   await page.mouse.down({button:'right'});await step(26);await snap('aim');assert.equal((await state()).ads,1)
   await page.mouse.up({button:'right'});await step(24);assert.equal((await state()).ads,0)
   await hold(['f'],45);await snap('fight')
   const fired=(await state()).ammo
   await hold(['r'],55);await snap('reload');await step(140)
   assert.equal((await state()).ammo,18);assert(fired<18)
   await page.keyboard.press('m');assert.equal((await state()).mode,'map');await snap('map')
   const pauseTime=(await state()).time;await step(80);assert.equal((await state()).time,pauseTime)
   await click('[data-cmd=back].primary')
   await hold(['w','Shift'],580)
   await step(120*60)
   report('loss',await state());await snap('loss')
   assert.equal((await state()).mode,'result')
   const prev=(await state()).phase;await click('[data-cmd=retry]');await step(5)
   assert.equal((await state()).phase,prev)
   await page.keyboard.press('Escape');await click('[data-cmd=settings]')
   await $('select[data-pref=assist]').selectOption('0')
   await click('[data-cmd=back].primary')
   assert.equal((await state()).mode,'pause')
   await click('[data-cmd=abandon]');await click('[data-cmd=home]')
   await page.reload();await page.waitForFunction(()=>!!window.__study)
   report('restored',await state())
   assert.equal((await state()).score,1)
   assert.equal((await state()).records,3)
   assert.equal(await page.evaluate(()=>__study.app.profile.prefs.assist),0)
 }
 assert.deepEqual(errors,[])
 console.log('PASSED')
}finally{
 writeFileSync(resolve(folder,'input-'+(process.argv[2]||'pc')+'.json'),JSON.stringify({traces,errors},null,2)+'\n')
 await browser.close()
}
