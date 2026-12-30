import assert from 'node:assert/strict'
import { run, five, shore, truck } from './journey.mjs'
import data from '../data/level.json' with { type: 'json' }
import { defaults, lit, settle, order, load } from '../src/locker.js'
import { game, tick } from '../src/simulation.js'
import { rules } from '../src/tuning.js'
import { dt, eyes, pos } from '../src/physics.js'

// Isolated drill. The watch can see a straight run; after the beam hardens it
// cannot adjust the locked shot. Starting points are fixtures, not journey times.
function cross(dodge) {
  const incoming = []
  const g = game(data, {
    onEvent: (e) => {
      if (e.what === 'incoming') incoming.push(e)
    },
  })
  const a = g.guards.find((x) => x.type === 'watch')
  g.guards = [a]
  Object.assign(a, { x: 0, y: 17.2, yaw: Math.PI, check: 0 })
  Object.assign(g.p, { x: -3.7, y: 4.27, yaw: 0 })
  let line = null
  for (let i = 0; i < 240 && !incoming.length; i++) {
    if (a.lock > 0 && a.lock <= rules.commit) {
      line ??= pos(a.fireAt)
      assert.deepEqual(line, pos(a.fireAt))
    }
    tick(g, { side: line && dodge ? -1 : 1 })
  }
  assert(line && incoming.length)
  return [g.health, +line.x.toFixed(2), +g.p.x.toFixed(2)]
}
const straight = cross(false),
  reverse = cross(true)
console.log('watch: health, committed x, actual x', straight, reverse)
assert.deepEqual([straight[0], reverse[0]], [71, 100])
assert.equal(straight[1], reverse[1])

// Fatal fire on the final tick of a handover wins. No gift from the frame
// during which the player went down; a one-tick-later shot is too late.
for (const fatal of [false, true]) {
  const g = game(data)
  g.cases[0].got = true
  g.casePoints = 1
  Object.assign(g.p, { x: -21.03, y: -0.53 })
  g.held = g.exits[0]
  g.use = 1 - dt / rules.exit
  g.health = 5
  const a = g.guards[0]
  g.guards = [a]
  Object.assign(a, { x: -20.55, y: 1.46, lock: dt * (fatal ? 0.9 : 1.5), fireAt: eyes(g.p) })
  tick(g, { use: true })
  assert.equal(g.end, fatal ? 'lost' : 'escaped')
  tick(g, { use: true })
  assert.equal(settle(g, defaults(), 'id').record.points, fatal ? 0 : 1)
}
const back = defaults()
assert.equal(order(game(data), back).id, 'manifest')
const near = run([...shore, ...truck]).g
const basic = settle(near, back, '1')
assert(basic.unlock && !basic.beacon)
assert.equal(order(near, back).id, 'relay')
const missed = game(data)
missed.cases.find((c) => c.id === 'relay').got = true
missed.casePoints = 2
assert.equal(order(missed, back).id, 'pack')
missed.end = 'lost'
assert.equal(order(missed, back).id, 'relay')
const deep = run(five, { fight: true }).g
const news = settle(deep, back, '2')
assert.equal(news.record.points, 10)
assert(lit(back) && news.beacon && !news.unlock)
assert.equal(news.newItems.length, 4)
assert.equal(order(deep, back), undefined)
const repaired = load({
  getItem: () =>
    JSON.stringify({
      prefs: { assist: 'broken', motion: 0 },
      records: [null],
      kit: 'lure',
      rescued: ['pack', 'pack', 'other'],
    }),
})
assert.deepEqual(repaired.rescued, ['pack'])
assert.equal(repaired.records.length, 0)
assert.equal(repaired.kit, 'aid')
assert.equal(repaired.prefs.assist, 2)
assert.equal(repaired.prefs.motion, 0)
const repeat = settle(run(five, { fight: true }).g, back, '3')
assert(!repeat.beacon && !repeat.unlock && !repeat.newBest)
assert.equal(repeat.newItems.length, 0)
console.log('fatal tick precedence, two-floor trip, five prizes, light and previous rewards OK')
