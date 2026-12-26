// Restore the archived run, never regenerate the input by aiming at today's targets.
// The grouping emulates frame boundaries. No rendering or input latency is measured.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import data from '../data/level.json' with { type: 'json' }
import { defaults, settle } from '../src/locker.js'
import { game, tick } from '../src/simulation.js'
import { dt } from '../src/physics.js'

const folder = new URL('../../docs/prompts/extraction-fps/trials/shio/measurements/', import.meta.url)
const { tape, summary, stops } = JSON.parse(gunzipSync(readFileSync(new URL('quay-input.json.gz', folder))))
const recorded = JSON.parse(readFileSync(new URL('passage.json', folder)))
assert.equal(dt, 1 / 120)
assert.equal(tape.length, summary.steps)
assert.deepEqual(summary, recorded.summary)
assert.deepEqual(stops, recorded.stops)
const rows = []
for (const hz of [30, 60, 120]) {
  const g = game(data, { phase: summary.phase, assist: summary.assist })
  const profile = defaults()
  let frames = 0
  for (let i = 0; i < tape.length;) {
    const until = Math.min(i + 120 / hz, tape.length)
    frames++
    while (i < until) {
      assert(!g.end, `simulation ended before command ${i + 1}`)
      const [yaw, pitch, controls] = tape[i++]
      g.p.yaw = yaw
      g.p.pitch = pitch
      tick(g, controls)
    }
  }
  const report = settle(g, profile, 'quay')
  assert(report)
  assert.equal(g.ticks, summary.steps)
  assert.equal(g.cause, summary.cause)
  const { mode, ...expected } = recorded.result
  assert.equal(mode, 'result')
  assert.deepEqual({
    end: g.end,
    time: +g.time.toFixed(2),
    health: g.health,
    hits: g.hits,
    downs: g.downs,
    shots: g.shots,
    score: profile.best,
    lit: report.beacon,
    rescued: profile.rescued,
    events: g.events.map((e) => [e.what, e.time]),
  }, expected)
  assert.equal(settle(g, profile, 'quay'), null)
  assert.equal(profile.runs, 1)
  rows.push({ hz, frames, ticks: g.ticks, events: g.events.length, ...report.record })
}
console.log(JSON.stringify(rows, null, 2))
