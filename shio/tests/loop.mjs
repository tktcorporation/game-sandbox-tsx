import assert from 'node:assert/strict'
import { run, shore, truck, stairs, upper, berth, all } from './journey.mjs'
import { save, load, settle, defaults } from '../src/locker.js'
import { game, tick, end, aimTarget } from '../src/simulation.js'
import { forward, eyes, dt } from '../src/physics.js'
import { hear, nearPlant } from '../src/guards.js'
import { graph } from '../src/path.js'
import data from '../data/level.json' with { type: 'json' }
import { rules, rifle } from '../src/tuning.js'
for (let phase = 0; phase < 4; phase++) {
  assert.equal(run([], { phase, wait: 25 }).g.health, 100, 'quiet entry')
}
for (const [name, k] of [
  ['straight', { forward: 1, sprint: true }],
  ['fire', { forward: 1, fire: true }],
]) {
  const g = game(data)
  for (let i = 0; i < 60 / dt && !g.end; i++) tick(g, k)
  assert.equal(g.end, 'lost', name)
}
const routes = [[...shore, ...truck], [...stairs, ...upper, ...berth], all]
for (const path of routes)
  for (const fight of [false, true]) {
    const { g, fail } = run(path, { fight, heal: true })
    assert(!fail)
    assert.equal(g.end, 'escaped')
    assert(g.casePoints >= 1)
  }
const nav = graph(data),
  guards = game(data).guards
for (const a of guards)
  for (const [i, p] of a.route.entries()) {
    assert(nav.path(p, a.route[(i + 1) % a.route.length]).length)
  }
assert(nav.path({ x: 0, y: -4, z: 0 }, { x: 6.26, y: 15, z: 3.2 }).length)
const frame = []
for (const hz of [30, 60, 120]) {
  const g = game(data)
  let slide = 0,
    peak = 0
  for (let f = 0; f < 2 * hz; f++) {
    const i = Math.floor((f * 120) / hz)
    for (let j = 0; j < 120 / hz; j++) {
      tick(g, { sprint: true, forward: 1, fire: i < 60, crouch: i >= 72 && i < 108, jump: i === 96 && !j })
      slide = Math.max(slide, g.p.slide)
      peak = Math.max(peak, g.p.z)
    }
  }
  frame.push([g.p.x, g.p.y, g.p.z, g.ammo, g.health, g.hits])
  assert(peak > 0.7 && slide > 0.4)
}
assert.deepEqual(frame[0], frame[1])
assert.deepEqual(frame[0], frame[2])
const duck = game(data, { roam: true })
const upright = duck.p.eye
tick(duck, { crouch: true })
assert(duck.p.eye < upright && duck.p.eye > upright - 0.15, 'avoid instant crouch camera snap')
for (let i = 0; i < 36; i++) tick(duck, { crouch: true })
assert(Math.abs(duck.p.eye - 1) < 0.005)
const roof = game(
  { ...data, colliders: [...data.colliders, [-1, 1, -6, -4, 1.25, 2, 'roof']] },
  { roam: true },
)
tick(roof, {})
assert(roof.p.crouch && roof.p.eye < 1.25)
const near = run(shore.slice(0, -1).concat([[-8.9, 7.98]])).g
for (let i = 0; i < 18; i++) tick(near, { use: true })
assert(near.use > 0)
near.health = 67
const progress = near.use
tick(near, { use: true, kit: true })
assert(near.use > progress && !near.heal && !near.used)
tick(near, {})
assert.equal(near.use, 0)
assert.equal(near.casePoints, 0)
for (let i = 0; i < 100; i++) tick(near, { use: true })
assert.equal(near.casePoints, 1)
const first = run(routes[0]).g
const profile = defaults(),
  fake = {
    getItem() {
      return this.value
    },
    setItem(k, v) {
      this.value = v
    },
  }
assert(settle(first, profile, 'run1').unlock)
assert.equal(settle(first, profile, 'run1'), null)
assert.equal(settle(run(routes[0]).g, profile, 'run1'), null)
assert(save(profile, fake))
assert.deepEqual(load(fake), profile)
assert(
  !save(profile, {
    setItem() {
      throw Error()
    },
  }),
)
assert.equal(load(null).rescued.length, 0)
end(near, 'lost', 'test')
settle(near, profile, 'run2')
assert.equal(profile.runs, 2)
assert.equal(profile.escapes, 1)
assert.equal(profile.records[0].points, 0)
const g = game(data)
g.guards = g.guards.slice(0, 1)
const a = g.guards[0]
Object.assign(g.p, { x: 0, y: 15, z: 0 })
Object.assign(a, { x: 0, y: 24, z: 0 })
assert(nearPlant(g.p))
g.time = rules.quietStart + 1
hear(g, g.p, 12, 'step')
assert.equal(a.hear, 0)
hear(g, g.p, 12, 'shot')
assert(a.hear > 0)
assert(aimTarget(g, eyes(g.p), forward(0, 0), 2))
assert.equal(aimTarget(g, eyes(g.p), forward(Math.PI, 0), 2), null)
Object.assign(g.p, { x: 1, y: 11.9, z: 0 })
Object.assign(a, { x: 6, y: 11.9, z: 0 })
assert.equal(aimTarget(g, eyes(g.p), forward(Math.PI * 0.5, -0.1), 2), null)
tick(g, { fire: true })
assert.equal(g.ammo, rifle.mag - 1)
for (let i = 0; i < 202; i++) tick(g, { reload: i === 0 })
assert.equal(g.ammo, rifle.mag)
const tool = game(data, { kit: 'lure' })
tick(tool, { kit: true })
for (let i = 0; i < 600; i++) tick(tool, { kit: true })
assert.equal(tool.events.filter((e) => e.what === 'ping').length, 3)
const aid = game(data)
aid.health = 25
tick(aid, { kit: true })
tick(aid, { fire: true })
assert(!aid.used)
tick(aid, { kit: true })
for (let i = 0; i < 100; i++) tick(aid, {})
assert.equal(aid.health, 25 + rules.med)
console.log('entry, patrols, routes, frame timing, save, aiming, cover, reload, aid and lure OK')
