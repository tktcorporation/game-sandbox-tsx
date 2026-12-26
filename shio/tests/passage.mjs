// Deterministic controller for visual inspection and replay, using only
// directional input and camera angles. It knows the turns. It can measure
// centres of visible rovers (no image recognition, no human play claim).
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { mkdirSync, writeFileSync } from 'node:fs'
import { turn, dt, clamp, yawTo, distance, clear, eyes } from '../src/physics.js'
import { tick, game } from '../src/simulation.js'
import level from '../data/level.json' with { type: 'json' }
import { all, five, shore, truck, berth } from './journey.mjs'

const cut = all.findIndex((t) => t[2] === 'relay') + 3
const quay = [...all.slice(0, cut), [6.4, 24], [6.4, 31], ...berth.slice(1)]
const direct = [...shore, ...truck]
// The same trip as 'five' until the flare is in hand. Choose the boat
// immediately instead of turning towards the radio office for four more points.
const crossroads = five.findIndex((t) => t[2] === 'flare')
const flare = [...five.slice(0, crossroads + 1), [1.2, 37.65], ...berth.slice(2)]
const bank = [...five.slice(0, crossroads - 1), ...berth.slice(1)]
const coast = [
  ...five.slice(0, crossroads + 1),
  [-0.32, 37.73],
  [-0.31, 42.6],
  [-0.28, 48.7],
  [6.2, 48.8],
  [12, 48.42],
  [19.73, 48.57, 'boat'],
]
const paths = { quay, all, five, direct, flare, bank, coast }
export function passage({
  path = 'quay',
  phase = 0,
  assist = 2,
  delay = 0.18,
  accuracy = 0,
  rate = 3.57,
} = {}) {
  const route = paths[path]
  const g = game(level, { phase, assist }),
    p = g.p,
    tape = [],
    stops = []
  let aim,
    started = 0
  function send(k) {
    tape.push([p.yaw, p.pitch, k])
    tick(g, k)
  }
  for (let i = 0; i < 48; i++) send({})
  for (let step = 0; step < route.length; step++) {
    const [x, y, id] = route[step]
    const goal = g.cases.find((x) => x.id === id) || g.exits.find((x) => x.id === id)
    const next = route[step + 1]
    const t0 = g.time
    let arrived
    while (!g.end && g.time - t0 < 9) {
      const d = Math.hypot(x - p.x, y - p.y),
        at = d < 0.275
      if ((at && !id) || goal?.got) break
      if (at) arrived ??= g.time
      const k = {}
      const a = Math.atan2(x - p.x, y - p.y)
      const rateOfTurn = p.ads > 0.75 ? rate * 0.8 : rate
      const detectable = (o) =>
        o?.hp > 0 &&
        distance(p, o) < 22 &&
        Math.abs(turn(yawTo(p, o) - p.yaw)) < 1.01 &&
        clear(level, eyes(p), eyes(o))
      if (!detectable(aim)) {
        aim = g.guards.filter(detectable).sort((a, b) => distance(p, a) - distance(p, b))[0]
        started = g.time
      }
      const watch = !g.reload && !g.heal && (!goal || (!at && d > 1.32)) && aim && g.time - started >= delay
      let yaw = a,
        tilt = -0.047
      if (watch) {
        const t = eyes(aim),
          o = eyes(p)
        yaw = yawTo(p, t) + accuracy * Math.sin(g.time * 7.78)
        tilt =
          Math.atan2(t.z - o.z - 0.061, Math.hypot(t.x - o.x, t.y - o.y)) +
          accuracy * Math.sin(g.time * 6.84 + 0.35)
        k.aim = distance(p, aim) > 8 && Math.abs(turn(yaw - p.yaw)) < 0.43
        if (Math.abs(turn(yaw - p.yaw)) < 0.081 && Math.abs(tilt - p.pitch) < 0.063) k.fire = true
      } else if (goal && d < 2.54) {
        if (goal.exit) {
          yaw = goal.id === 'boat' ? 0.052 : -1.07
          tilt = 0.058
        } else {
          yaw = yawTo(p, goal)
          tilt = Math.atan2(goal.z + 0.32 - eyes(p).z, Math.hypot(goal.x - p.x, goal.y - p.y))
        }
      } else if (next && d < 1 && !goal) {
        yaw = yawTo(p, { x: x + (next[0] - x) * 0.19, y: y + (next[1] - y) * 0.19 })
      }
      if (!watch && !goal && p.x > 5.18 && p.x < 7.51) {
        if (p.y > 1 && p.y < 9) tilt = 0.218
        if (p.y > 22 && p.y < 31) tilt = -0.26
      }
      p.yaw += clamp(turn(yaw - p.yaw) * dt * 10, -dt * rateOfTurn, dt * rateOfTurn)
      p.pitch += clamp((tilt - p.pitch) * dt * 11, -dt * 2.13, dt * 2.13)
      const drive = at ? 0 : Math.min(watch ? 0.74 : 0.92, d * 1.52)
      k.side = Math.sin(a - p.yaw) * drive
      k.forward = Math.cos(a - p.yaw) * drive
      k.sprint = !watch && d > 1.46
      if (goal && at && g.time - arrived > 0.29) k.use = true
      if (!k.use && !watch && g.ammo <= 5 && !g.reload && !g.heal) k.reload = true
      if (!g.used && !g.heal && !g.reload && !watch && !k.use && g.health < 58) k.kit = true
      send(k)
    }
    stops.push({
      x,
      y,
      id,
      time: +g.time.toFixed(2),
      z: +p.z.toFixed(2),
      health: g.health,
      points: g.casePoints,
    })
    if (g.end || g.time - t0 >= 9) break
  }
  const summary = {
    path,
    phase,
    assist,
    delay,
    accuracy,
    steps: tape.length,
    end: g.end,
    cause: g.cause,
    time: +g.time.toFixed(2),
    score: g.casePoints,
    hp: g.health,
    hits: g.hits,
    shots: g.shots,
    downs: g.downs,
  }
  return { tape, summary, stops, g }
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { g, summary, stops, tape } = passage({ path: process.argv[2] || 'quay' })
  console.log(summary)
  console.table(stops)
  assert.equal(g.end, 'escaped')
  const other = game(level)
  for (const [yaw, pitch, k] of tape) {
    other.p.yaw = yaw
    other.p.pitch = pitch
    tick(other, k)
  }
  for (const k of ['end', 'cause', 'health', 'shots', 'hits', 'time', 'casePoints', 'downs', 'events'])
    assert.deepEqual(other[k], g[k])
  mkdirSync('build', { recursive: true })
  writeFileSync('build/passage.json', JSON.stringify({ summary, stops, tape }) + '\n')
}
