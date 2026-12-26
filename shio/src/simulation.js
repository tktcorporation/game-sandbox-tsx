import { start, move, dt, eyes, pos, forward, clamp, trace, clear, along } from './physics.js'
import { guardSet, hear, guards } from './guards.js'
import { rifle, rules, types, lure } from './tuning.js'
import { beginTrail, noteTrail, walkTrail } from './trail.js'

export function game(
  level,
  { phase = 0, kit = 'aid', assist = 2, roam = false, mask = true, onEvent = () => {} } = {},
) {
  const p = start()
  const g = {
    level,
    p,
    kit,
    assist,
    phase,
    roam,
    disableMask: !mask,
    time: 0,
    ticks: 0,
    health: 100,
    ammo: rifle.mag,
    reserve: rifle.reserve,
    guards: roam ? [] : guardSet(level, phase),
    attackGap: 0,
    weaponTime: 0,
    kick: 0,
    heal: 0,
    used: false,
    reload: 0,
    steps: 0,
    shots: 0,
    hits: 0,
    downs: 0,
    use: 0,
    focus: null,
    held: null,
    decoy: null,
    casePoints: 0,
    settled: false,
    cases: level.cases.map(([id, name, x, y, z, value, area]) => ({
      id,
      name,
      x,
      y,
      z,
      value,
      area,
      got: false,
    })),
    exits: level.exits.map(([id, name, x, y, z]) => ({ id, name, x, y, z, exit: true })),
    end: null,
    cause: '',
    lastHit: null,
    events: [],
    emit(what, data = {}) {
      const event = { what, time: g.time, ...data }
      if (!['step', 'shot', 'strike', 'incoming'].includes(what)) g.events.push(event)
      noteTrail(g, event)
      onEvent(event)
    },
  }
  beginTrail(g)
  return g
}
export function end(g, outcome, cause) {
  if (g.end) return
  g.end = outcome
  g.cause = cause
  g.emit('end', { outcome, cause })
}
function hurt(g, a, damage) {
  if (g.end) return
  g.health = Math.max(0, g.health - damage)
  g.lastHit = { id: a.id, time: g.time, name: types[a.type].name, at: pos(a) }
  g.emit('hurt', g.lastHit)
  if (!g.health) end(g, 'lost', g.lastHit.name + 'の射撃')
}
export function focus(g) {
  let best = null,
    closest = Infinity
  const eye = eyes(g.p)
  function consider(item) {
    if (item.got) return
    const d = Math.hypot(g.p.x - item.x, g.p.y - item.y)
    if (d >= closest || d > (item.exit ? 2.51 : 2.07) || Math.abs(item.z - g.p.z) > (item.exit ? 0.7 : 1.88))
      return
    if (!clear(g.level, eye, pos(item, item.exit ? 0.88 : 0.288))) return
    closest = d
    best = item
  }
  g.cases.forEach(consider)
  g.exits.forEach(consider)
  return best
}
function use(g, k) {
  const item = g.focus
  if (!item || !k.use || k.fire || g.heal > 0 || (item.exit && !g.casePoints) || g.roam) {
    g.held = null
    g.use = 0
    return
  }
  if (g.held !== item) {
    g.use = 0
    g.held = item
    g.emit('working')
  }
  g.use += dt / (item.exit ? rules.exit : rules.use)
  if (g.use < 1 - 1e-6) return
  if (item.exit) {
    end(g, 'escaped', item.name)
    return
  }
  item.got = true
  g.casePoints += item.value
  g.focus = null
  g.held = null
  g.use = 0
  g.emit('found', { id: item.id, name: item.name, value: item.value })
  hear(g, g.p, 6.2, 'case')
}
function reload(g) {
  if (g.reload > 0 || !g.reserve || g.ammo === rifle.mag || g.heal > 0) return
  g.reload = rifle.reload
  g.emit('load')
}

// Compare the nearest real silhouette before considering visible assistance targets.
export function aimTarget(g, eye, dir, aid = g.assist) {
  let nearest = null,
    support = null,
    least = Infinity
  for (const a of g.guards) {
    if (a.hp <= 0) continue
    const large = a.type === 'watch',
      low = a.type === 'rush'
    for (const [offset, r, critical] of [
      [a.eye, 0.323 + (large ? 0.084 : 0), true],
      [a.eye * 0.595, low ? 0.402 : large ? 0.59 : 0.504, false],
    ]) {
      const t = pos(a, offset),
        x = t.x - eye.x,
        y = t.y - eye.y,
        z = t.z - eye.z
      const d = x * dir.x + y * dir.y + z * dir.z
      if (d < 0 || d > rifle.range) continue
      const error = Math.sqrt(Math.max(0, x * x + y * y + z * z - d * d))
      const margin = Math.min(0.91, 0.1 + d * 0.041) * (aid === 2 ? 1 : aid === 1 ? 0.45 : 0)
      if (error > r + margin || !clear(g.level, eye, t)) continue
      const hit = { a, critical, t, d }
      if (error <= r) {
        if (!nearest || d < nearest.d - 0.27) nearest = hit
      } else if (aid && d > 1.25) {
        const score = (error - r + 0.12) / (d + 1) + d * 0.0015
        if (score < least) {
          support = { ...hit, critical: false }
          least = score
        }
      }
    }
  }
  return nearest || support
}
function fire(g) {
  const p = g.p,
    o = eyes(p),
    dir = forward(p.yaw, p.pitch + g.kick)
  const hit = aimTarget(g, o, dir)
  let to = along(o, dir, rifle.range)
  to = hit ? hit.t : along(o, dir, rifle.range * trace(g.level, o, to))
  g.ammo--
  g.shots++
  g.weaponTime += rifle.period
  g.kick = Math.min(0.098, g.kick + (p.ads > 0.6 ? 0.0095 : 0.018))
  g.emit('shot', { at: o, to, hit: !!hit })
  hear(g, p, 23, 'shot')
  if (hit) {
    const a = hit.a,
      damage = hit.critical ? rifle.critical : rifle.body
    g.hits++
    const hp = a.hp
    a.hp = Math.max(0, a.hp - damage)
    a.flinch = 0.16
    a.last = pos(p)
    a.track = 5
    a.next = 0
    if (a.hp <= 0) {
      a.dead = g.time
      a.mode = 'down'
      a.lock = 0
      g.downs++
      g.emit('down', { at: pos(a), id: a.id, kind: types[a.type].name })
    } else if (hp > types[a.type].health * 0.5 && a.hp <= types[a.type].health * 0.5) {
      a.stun = 0.23
      a.lock = 0
      a.cool = 0.26
      a.fireAt = null
      g.emit('break', { at: eyes(a) })
    }
    g.emit('strike', { at: hit.t, damage: Math.min(damage, hp), critical: hit.critical, down: !a.hp })
  }
  if (!g.ammo) reload(g)
}
function tool(g) {
  if (g.used || g.reload > 0 || g.heal > 0) return
  if (g.kit === 'aid') {
    if (g.health === 100) {
      g.emit('tip', { text: '体力は満タン' })
      return
    }
    g.heal = rules.healTime
    g.emit('heal')
  } else {
    // The displayed throw and sounds follow the same ballistic arc.
    const begin = eyes(g.p),
      v = forward(g.p.yaw, clamp(g.p.pitch + 0.31, -0.5, 1.24))
    g.used = true
    g.decoy = { ...begin, vx: v.x * 12, vy: v.y * 12, vz: v.z * 12, rest: false, next: 0, beats: lure.beats }
    g.emit('toss')
  }
}
function stepDecoy(g) {
  const d = g.decoy
  if (!d) return
  if (!d.rest) {
    d.vz -= 18 * dt
    const t = { x: d.x + d.vx * dt, y: d.y + d.vy * dt, z: d.z + d.vz * dt }
    const f = trace(g.level, d, t)
    if (f < 1 || Math.abs(t.x) > 26.5 || t.y < -7.4 || t.y > 51.35 || t.z < 0.1) {
      d.rest = true
      d.z += 0.08
    } else Object.assign(d, t)
  } else if ((d.next -= dt) <= 0) {
    if (!d.beats) {
      g.decoy = null
      return
    }
    g.emit('ping', { at: pos(d) })
    hear(g, d, lure.reach, 'lure')
    d.next = lure.spacing
    d.beats--
  }
}
export function surface(p) {
  if (p.z > 1.8 || (p.x > 5.08 && p.x < 7.6 && p.y > 3 && p.y < 31)) return 'metal'
  if ((p.x < -4.4 && p.y > 2 && p.y < 29) || (p.x > 8.3 && p.y > 3 && p.y < 26)) return 'inside'
  return 'wet'
}
export function tick(g, k = {}) {
  if (g.end) return
  g.time = ++g.ticks * dt
  const p = g.p,
    air = !p.ground
  move(g.level, p, k)
  walkTrail(g)
  g.attackGap = Math.max(0, g.attackGap - dt)
  g.kick *= Math.exp(-dt * (k.fire ? 6.6 : 17))
  if ((air && p.ground) || p.step - g.steps > (p.running ? 1.96 : 1.57)) {
    g.steps = p.step
    const floor = surface(p)
    g.emit('step', { floor, land: air })
    hear(
      g,
      p,
      (p.slide ? 13 : air ? 9 : p.crouch ? 1.7 : p.running ? 11.25 : 5.1) * (floor === 'metal' ? 1.23 : 1),
      'step',
    )
  }
  stepDecoy(g)
  if (!g.roam) {
    if (g.reload > 0 && (g.reload = Math.max(0, g.reload - dt)) === 0) {
      const n = Math.min(g.reserve, rifle.mag - g.ammo)
      g.ammo += n
      g.reserve -= n
      g.emit('loaded')
    }
    // A stray touch must not cancel a nearly complete handover. A deliberate
    // release of the use key still cancels immediately and allows first aid.
    if (k.kit && (g.kit === 'lure' || !k.use || !g.use)) tool(g)
    if (g.heal > 0) {
      if (k.fire) {
        g.heal = 0
        g.emit('cancel')
      } else if ((g.heal = Math.max(0, g.heal - dt)) === 0) {
        g.used = true
        g.health = Math.min(100, g.health + rules.med)
        g.emit('healed')
      }
    }
    g.weaponTime = Math.max(-dt, g.weaponTime - dt)
    if (k.reload) reload(g)
    if (k.fire && g.weaponTime <= 0 && !g.reload && !g.heal && g.ammo > 0) fire(g)
    guards(g, hurt)
    if (g.end) return
  }
  g.focus = focus(g)
  use(g, k)
}
