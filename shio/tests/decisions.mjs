// Fixed trajectories, no teleportation, no reward edits. Restrict vision before
// selecting an aim point; the driver knows the map and perfect enemy positions.
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { run, shore, truck, stairs, upper, berth, all, cold, five, office, radioTrip } from './journey.mjs'
const routes = {
  near: [...shore, ...truck],
  cold,
  balcony: [...stairs, ...upper, ...berth],
  office,
  radioTrip,
  many: all,
  five,
}
const out = [],
  n = (v) => Number(v.toFixed(2))
const waits = process.argv.includes('long') ? [0, 1, 2, 3, 4, 5, 6, 7] : [0, 3]
const paths = process.argv.slice(2).filter((k) => k in routes)
for (const [route, path] of Object.entries(routes)) {
  if (paths.length && !paths.includes(route)) continue
  for (const fight of [false, true]) {
    const batch = []
    for (let phase = 0; phase < 4; phase++)
      for (const wait of waits) {
        const items = []
        let shots = 0,
          hitTime = null
        const { g, times, fail } = run(path, {
          phase,
          wait,
          fight,
          input(g, k) {
            if (k.use && g.focus && !g.held) items.push([n(g.time), g.focus.id, g.health, g.ammo, g.reserve])
          },
          onEvent(e) {
            if (e.what === 'incoming') shots++
            if (e.what === 'hurt' && !hitTime) hitTime = n(e.time)
          },
        })
        const win = g.end === 'escaped'
        const spot = g.events.find((e) => e.what === 'spot')
        out.push({
          route,
          phase,
          wait,
          fight,
          spot: spot ? [spot.id, n(spot.time)] : null,
          hitTime,
          encounters: g.events
            .filter((e) => e.what === 'listen' || e.what === 'warn')
            .map((e) => [n(e.time), e.what, e.id]),
          items,
          downs: g.events.filter((e) => e.what === 'down').map((e) => [n(e.time), e.id]),
          trail: times,
          seconds: n(g.time),
          health: g.health,
          enemyShots: shots,
          attacks: g.shots,
          hits: g.hits,
          returned: win ? g.casePoints : 0,
          lost: win ? 0 : g.casePoints,
          result: g.cause || fail,
        })
        if (fail) console.error('FAILED', route, phase, wait, fail)
        batch.push(out.at(-1))
      }
    console.log(
      route,
      fight ? 'aim' : 'run',
      batch.filter((r) => r.returned).length + '/' + batch.length,
      'health',
      batch.map((r) => r.health).join(' '),
      'blocked',
      batch.filter((r) => typeof r.result !== 'string').length,
    )
  }
}
const dest = process.env.TO || 'build/decisions.json'
mkdirSync(dirname(dest), { recursive: true })
writeFileSync(dest, JSON.stringify(out, null, 0) + '\n')
assert(!out.some((r) => typeof r.result !== 'string'), 'route could not be completed')
