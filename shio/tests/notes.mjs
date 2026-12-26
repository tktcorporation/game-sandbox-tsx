import assert from 'node:assert/strict'
import data from '../data/level.json' with { type: 'json' }
import { end, game, tick } from '../src/simulation.js'
import { walkTrail, fieldNotes, seconds } from '../src/trail.js'
import { pinAt } from '../src/chart.js'
import { passage } from './passage.mjs'
import { defaults, settle } from '../src/locker.js'

const profile = defaults()
for (const input of [
  { path: 'quay' },
  { path: 'five', phase: 1, assist: 1, rate: 2.38, delay: 0.45, accuracy: 0.09 },
  { path: 'five' },
]) {
  const { g, summary } = passage(input)
  const { path, marks } = g.trail
  assert.equal(marks[0].label, '出撃')
  assert.equal(marks.at(-1).t, g.ticks)
  assert.equal(marks.at(-1).hp, g.health)
  for (const m of marks) {
    assert(path.some((p) => p.t === m.t && p.x === m.x && p.y === m.y && p.z === m.z))
  }
  const damage = g.events.find((e) => e.what === 'hurt')
  assert.equal(seconds(marks.find((m) => m.what === 'hurt')), damage.time.toFixed(2))
  assert.equal(marks.filter((m) => m.what === 'found').length, g.cases.filter((c) => c.got).length)
  const upper = marks.findIndex((m) => m.label === '起動リレー')
  assert.equal(marks[upper].z, 3.2)
  const memo = fieldNotes(g, upper)
  const ok = summary.end === 'escaped'
  assert.equal(ok, input.phase !== 1)
  assert(memo.includes('確定 ' + (ok ? summary.score : 0) + ' 点'))
  assert(memo.includes('注目した時点　' + seconds(marks[upper]) + ' 秒　起動リレー'))
  const id = String(profile.runs)
  const snapshot = settle(g, profile, id)
  assert.equal(snapshot.record.points, ok ? summary.score : 0)
  assert(!JSON.stringify(profile).includes('path'))
  assert.equal(fieldNotes(g, upper), memo)
  assert.equal(settle(g, profile, id), null)
  if (!ok) {
    assert.deepEqual(profile.rescued, ['manifest', 'relay'])
    assert.equal(profile.best, 3)
    assert.equal(g.casePoints, 10)
  }
}
assert.equal(profile.best, 10)
const disabled = game(data, { roam: true })
for (let n = 0; n < 120; n++) tick(disabled, { forward: 1 })
assert.equal(disabled.trail, undefined)

// An exceptionally long walk must keep both ends of the trace, without
// retaining every sample. A stationary retreat also has a usable summary.
const g = game(data)
for (let i = 1; i <= 12_000; i++) {
  g.ticks = i * 15
  g.p.x = Math.sin(i / 3) * 3
  walkTrail(g)
}
end(g, 'retreat', '撤退')
assert(g.trail.path.length < 2401 && g.trail.interval > 15)
assert.equal(g.trail.path[0].t, 0)
assert.equal(g.trail.path.at(-1).t, g.ticks)
const noMove = game(data)
end(noMove, 'retreat', '撤退')
assert(fieldNotes(noMove, 1).includes('失った荷　なし'))
const same = [0, 1, 2].map(() => ({ x: 0, y: 0 }))
for (const height of [323, 485]) {
  const box = { x: 12, y: 18, width: 360, height }
  const frame = { getBoundingClientRect: () => box }
  const centre = box.y + box.height / 2 + 224 * Math.min(box.width / 648, height / 702)
  let index = -1
  for (const expected of [2, 1, 0, 2]) {
    index = pinAt(frame, same, box.width / 2 + box.x, centre, index)
    assert.equal(index, expected)
  }
  assert.equal(pinAt(frame, same, 10, 10, index), undefined)
}
console.log('trace agrees with actual steps, loss settles 0, three overlapping events, no profile retention')
