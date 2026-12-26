// Ask a specific question from a failed trip: how late could the
// traveller have started toward the boat? Test both forks, including misses.
import assert from 'node:assert/strict'
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { passage } from './passage.mjs'

const out = process.env.TO || 'build/forks.json'
const records = []
const trips = ['bank', 'flare', 'five', 'coast']
const sum = { early: 0, late: 0, both: 0, none: 0 }
for (const accuracy of [0.09, 0.155])
  for (const assist of [0, 1, 2])
    for (let phase = 0; phase < 4; phase++) {
      const opts = { phase, accuracy, assist, rate: 2.38, delay: 0.45 }
      const routes = trips.map((path) => passage({ path, ...opts }))
      const results = routes.map(({ summary, g }) => ({
        ...summary,
        secured: g.end === 'escaped' ? g.casePoints : 0,
        carries: g.trail.marks
          .filter((m) => m.what === 'found')
          .map((m) => [m.label, m.t, m.hp, m.ammo, m.points]),
        events: g.events
          .filter((e) => ['hurt', 'down', 'warn'].includes(e.what))
          .map((e) => [e.what, e.id, +e.time.toFixed(2)]),
      }))
      assert(
        results.every((r) => r.end),
        'did not complete ' + JSON.stringify(results),
      )
      const common = []
      for (const [a, b, goal] of [
        [0, 1, '冷却セル'],
        [1, 2, '信号弾'],
        [1, 3, '信号弾'],
      ]) {
        const ma = routes[a].g.trail.marks.find((m) => m.label === goal)
        const mb = routes[b].g.trail.marks.find((m) => m.label === goal)
        assert.deepEqual(ma, mb)
        const ta = routes[a].tape,
          tb = routes[b].tape
        let n = 0
        while (n < Math.min(ta.length, tb.length) && JSON.stringify(ta[n]) === JSON.stringify(tb[n])) n++
        assert(n >= (ma?.t || ta.length))
        common.push({ a: trips[a], b: trips[b], goal, reached: !!ma, sameThroughTick: n })
      }
      const [a, b, c] = results
      const key = b.secured ? (c.secured ? 'both' : 'early') : c.secured ? 'late' : 'none'
      if (common[1].reached) sum[key]++
      records.push({ opts, common, results })
      console.log(
        accuracy,
        assist,
        phase,
        'secured',
        ...results.map((r) => r.secured),
        'same',
        common.map((t) => t.sameThroughTick).join('/'),
      )
    }
console.log('after flare', sum)
const sample = records.find((r) => r.opts.phase === 1 && r.opts.accuracy === 0.09 && r.opts.assist === 1)
assert.deepEqual(
  sample.results.map((r) => r.secured),
  [5, 0, 0, 0],
)
assert.equal(sample.common[0].sameThroughTick, 3291)
assert.equal(sample.common[1].sameThroughTick, 3629)
mkdirSync(dirname(out), { recursive: true })
writeFileSync(out, JSON.stringify(records) + '\n')
