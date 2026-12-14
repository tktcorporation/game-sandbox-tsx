import {init,tick} from '../sim.js'
import assert from 'node:assert/strict'
const g=init({p:{x:0,z:0,hp:45,shield:0,hurt:4},boxes:[],enemies:[]})
for(let i=0;i<120;i++)tick(g,{KeyE:true})
tick(g,{})
assert.equal(g.p.hp,45)
for(let i=0;i<240;i++)tick(g,{KeyE:true})
assert.equal(g.p.hp,90)
assert.equal(g.p.shield,0)
for(let i=0;i<840;i++)tick(g,{KeyE:true})
assert.equal(g.p.shield,75)
assert.equal(g.p.hp,90)
console.log('Interrupted treatment, single use and delayed shield OK')
