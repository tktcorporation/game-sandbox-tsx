import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { run, stairs, upper, truck, shore, berth, all } from './journey.mjs'
import { clear } from '../src/physics.js'
const get = (name) => JSON.parse(readFileSync(new URL('../build/' + name + '/level.json', import.meta.url)))
const a = get('A'),
  b = get('B'),
  shifted = get('shift')
const cuts = a.colliders.filter((c) => c[6] === 'rail' && c[2] === 13.45 && c[3] === 16.5)
assert.equal(cuts.length, 1)
assert.deepEqual(
  a.colliders.filter((c) => c !== cuts[0]),
  b.colliders,
)
const paths = {
  gap: [...stairs, ...upper, [4.13, 14.96], [0.6, 14.96], [-1, 8.3], [-9.1, 5.5], ...truck],
  reverse: [...stairs, ...upper, [6.4, 2], [1, 2], [-2, 4.5], [-12, 5], ...truck],
  berth: [...stairs, ...upper, ...berth],
  short: [...shore, ...truck],
  many: all,
}
console.log('route,variant,shoot,status,time,hp,goods,shots,hits')
for (const [name, path] of Object.entries(paths))
  for (const level of [a, b])
    for (const fight of [false, true]) {
      const { g, fail } = run(path, { level, fight, heal: true })
      console.log(
        [
          name,
          level.variant,
          +fight,
          g.end || fail?.[0],
          g.time.toFixed(2),
          g.health,
          g.casePoints,
          g.shots,
          g.hits,
        ].join(','),
      )
      if (name === 'gap' && level === a) assert.equal(fail?.[0], 'blocked')
      else assert.equal(g.end, 'escaped')
    }
const road = [
  [-1, 4.3],
  [1, 9.3],
  [-1, 12.4],
  [-1, 20.45],
]
for (const mask of [true, false]) {
  const g = run(road, { level: b, phase: 1, wait: 2, mask }).g
  const events = g.events.filter((e) => e.id === 2)
  console.log(
    'mask',
    mask,
    events.map((e) => e.what + '@' + e.time.toFixed(2)),
  )
  assert.equal(
    events.some((e) => e.what === 'spot'),
    !mask,
  )
}
const x = -11.26,
  from = { x, y: 29.7, z: 1.5 },
  to = { x, y: 32.8, z: 1.5 }
assert(!clear(b, from, to) && clear(shifted, from, to))
console.log('shot at x=-11.26 hits the stack, then passes after the 1m shift')
