// The same closed-loop controller, with bounded turning speed, waits for target
// acquisition and deliberate aim error. This is a sensitivity test, not human skill.
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { passage } from './passage.mjs'
const trials = []
const rate = 2.38,
  delay = 0.45
const output = process.env.TO || 'build/tracking.json'
for (const accuracy of [0, 0.09, 0.155])
  for (const assist of [0, 1, 2]) {
    const batch = []
    for (const path of ['direct', 'quay', 'all', 'five'])
      for (let phase = 0; phase < 4; phase++) {
        const { g, summary, stops } = passage({ path, accuracy, assist, phase, delay, rate })
        const trial = {
          ...summary,
          rate,
          pickups: stops.filter((s) => s.id).map((s) => [s.id, s.time, s.z, s.health, s.points]),
          firstSeen: g.events.find((e) => e.what === 'spot')?.time,
          firstHurt: g.events.find((e) => e.what === 'hurt')?.time,
          carriedOut: g.end === 'escaped' ? g.casePoints : 0,
          healed: g.used,
        }
        batch.push(trial)
        trials.push(trial)
      }
    const sum = (k) => batch.reduce((v, r) => v + r[k], 0)
    const wins = batch.filter((r) => r.end === 'escaped')
    const counts = ['direct', 'quay', 'all', 'five'].map((k) => wins.filter((r) => r.path === k).length)
    console.log(
      'wave',
      accuracy,
      'assist',
      assist,
      'escaped',
      wins.length,
      'of',
      batch.length,
      counts.join('/'),
      'hit',
      sum('hits'),
      'of',
      sum('shots'),
      'returned',
      sum('carriedOut'),
    )
  }
mkdirSync(dirname(output), { recursive: true })
writeFileSync(output, JSON.stringify(trials) + '\n')
assert.deepEqual(
  trials.filter((t) => !t.end).map((t) => [t.path, t.phase, t.accuracy, t.assist]),
  [],
  'check for blocked movements',
)
assert(trials.some((t) => t.end === 'lost') && trials.some((t) => t.end === 'escaped'))
