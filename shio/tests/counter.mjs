// Same start, path, turn and use timing. Three ways to spend the one kit slot,
// and one early intercept experiment. All actors go through tick(), including
// the lure. No actors are spawned or removed artificially.
import { run, shore, truck, radioTrip } from './journey.mjs'
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
const rows = [],
  round = (n) => Math.round(n * 100) / 100
const routes = { close: [...shore, ...truck], far: radioTrip }
const waits = process.argv.includes('long') ? [0, 1, 2, 3, 4, 5, 6, 7] : [0, 3, 6]
for (const [route, path] of Object.entries(routes)) {
  for (const approach of ['save', 'north', 'road', 'heal', 'intercept']) {
    const batch = []
    for (let phase = 0; phase < 4; phase++)
      for (const wait of waits) {
        const heard = new Set(),
          hits = [],
          lure = approach === 'north' || approach === 'road'
        let claim = false,
          homeAt = null,
          detectAt = null,
          firstHeal = false,
          firstToss = false
        const { g, fail } = run(path, {
          phase,
          wait,
          kit: lure ? 'lure' : 'aid',
          fight: approach === 'intercept',
          engage: (g) => !g.downs && !g.cases[0].got,
          input(g, k) {
            // Face along the auction hall during the same short stop, even with no throw.
            if (!claim && k.use && g.held?.id === 'manifest' && g.use > 0.1) {
              claim = true
              g.p.yaw = approach === 'road' ? 1.05 : 0.08
              g.p.pitch = 0.1
              if (lure) {
                k.kit = true
                firstToss = round(g.time)
              }
            }
            if (approach === 'heal' && !firstHeal && g.health <= 65 && !k.use) {
              k.kit = true
              firstHeal = round(g.time)
            }
            if (g.heal) k.use = false
            if (g.decoy) for (const a of g.guards) if (a.blame === 'lure' && a.hear > 0) heard.add(a.id)
            if (!detectAt && g.guards.some((a) => a.lock > 0))
              detectAt = [round(g.time), round(g.p.x), round(g.p.y)]
            if (!homeAt && g.cases.find((c) => c.id === (route === 'close' ? 'manifest' : 'radio')).got)
              homeAt = [round(g.time), g.health, g.ammo]
          },
          onEvent: (e) => {
            if (e.what === 'hurt') hits.push([round(e.time), e.id])
          },
        })
        assert(!fail, 'unreachable ' + JSON.stringify([phase, wait, route, approach, fail]))
        const ping = g.events.find((e) => e.what === 'ping')?.at
        const downs = g.events.filter((e) => e.what === 'down').map((e) => [round(e.time), e.id])
        batch.push({
          route,
          approach,
          phase,
          wait,
          homeAt,
          detectAt,
          hits,
          downs,
          firstToss,
          firstHeal,
          source: ping ? [round(ping.x), round(ping.y), round(ping.z)] : null,
          heard: [...heard],
          seconds: round(g.time),
          health: g.health,
          ammo: g.ammo,
          score: g.end === 'escaped' ? g.casePoints : 0,
          end: g.end,
        })
      }
    rows.push(...batch)
    console.log(
      route,
      approach,
      'carried',
      batch.filter((x) => x.score).length + '/' + batch.length,
      'no-hit',
      batch.filter((x) => !x.hits.length).length,
      'hits',
      batch.reduce((a, r) => a + r.hits.length, 0),
      'HP',
      round(batch.reduce((a, r) => a + r.health, 0) / batch.length),
    )
  }
}
const pair = (r) =>
  rows.find((x) => x.route === r.route && x.approach === 'save' && x.phase === r.phase && x.wait === r.wait)
const changes = rows.filter((x) => x.approach === 'north' && x.hits.length < pair(x).hits.length)
assert(changes.length, 'no throw ever avoided a shot')
assert(rows.some((x) => x.approach === 'heal' && x.score && !pair(x).score))
assert(rows.some((x) => x.approach === 'intercept' && x.downs.length && x.hits.length < pair(x).hits.length))
const dest = process.env.TO || 'build/counter.json'
mkdirSync(dirname(dest), { recursive: true })
writeFileSync(dest, JSON.stringify(rows) + '\n')
