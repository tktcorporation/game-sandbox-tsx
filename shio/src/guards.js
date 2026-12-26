import { types, rules, patrols, lure } from './tuning.js'
import { pos, dt, distance, yawTo, turn, clamp, eyes, clear, trace } from './physics.js'
import { graph } from './path.js'
import { noteTrail } from './trail.js'

export function guardSet(level, phase) {
  const nav = graph(level)
  return patrols.map(([type, ...points], id) => {
    const route = points.map(([x, y, z = 0]) => nav.nearest({ x, y, z }))
    const i = (phase * (1 + (id % 2))) % route.length
    const source = route[i],
      target = (i + 1) % route.length
    return {
      ...pos(source),
      id,
      type,
      route,
      target,
      yaw: yawTo(source, route[target]),
      eye: types[type].eye,
      hp: types[type].health,
      mode: 'patrol',
      seen: false,
      check: id * 0.009,
      track: 0,
      hear: 0,
      sense: 0,
      last: null,
      lock: 0,
      cool: 0,
      fireAt: null,
      stun: 0,
      steps: 0,
      speed: 0,
      flinch: 0,
      flash: 0,
      next: 0,
      path: [],
      cursor: 0,
      edge: 0,
      blame: null,
      dead: 0,
      burst: 0,
    }
  })
}
export function compressor(t) {
  const c = (t + rules.cycle - rules.quietStart) % rules.cycle
  return { on: c < rules.masked, remaining: c < rules.masked ? rules.masked - c : rules.cycle - c }
}
// Ice plant masks footsteps in the crossing, never gunshots or line of sight.
export function nearPlant(p) {
  return p.x >= -7.6 && p.x <= 16 && p.y >= 3 && p.y <= 29
}
export function hear(g, source, radius, reason) {
  const masked = reason === 'step' && !g.disableMask && nearPlant(source) && compressor(g.time).on
  for (const a of g.guards) {
    if (a.hp <= 0 || a.seen || a.lock > 0 || a.stun > 0) continue
    const d = distance(a, source)
    if (d > radius) continue
    let gain = masked ? 0.14 : 1
    if (!clear(g.level, pos(source, 0.64), eyes(a))) gain *= 0.52
    if (d > radius * gain) continue
    if (a.hear <= 0 && a.track <= 0) g.emit('listen', { id: a.id, at: pos(a), reason })
    // Short sounds reveal just the place they were made.
    if (reason !== 'step' || a.hear < 2.2) {
      a.last = pos(source)
      a.hear = 2.8
      a.next = 0
      a.mode = 'listen'
      a.blame = reason
      if (reason === 'lure') {
        a.track = 0
        a.hear = lure.inspect
      }
    }
  }
}
export const distracted = (a) => a.blame === 'lure' && a.hear > lure.inspect - lure.focus
function scan(g, a, info) {
  const self = eyes(a),
    p = g.p,
    eye = eyes(p),
    d = distance(p, a)
  // Ordinary sounds make a unit scan wider. A lure briefly draws the optics
  // toward its source. Close targets and anything in that cone still register.
  const fov =
    ((distracted(a) ? info.fov * lure.fov : info.fov + (a.hear > 0 || a.track > 0 ? 38 : 0)) * Math.PI) / 360
  const hasAngle = d < 2.45 || Math.abs(turn(yawTo(a, p) - a.yaw)) < fov
  const aware = a.track > 0 || a.hear > 0
  const far = info.sight * (aware ? 1.17 : p.crouch ? 0.67 : 1)
  const sees = d <= far && hasAngle && clear(g.level, self, eye)
  if (sees) {
    if (!a.seen) noteTrail(g, { what: 'sight', type: a.type })
    const interval = g.time - (a.observed ?? -1)
    if (a.seen && a.last && interval > 0 && interval < 0.14) {
      // Lead from two consecutive, visible samples only. Reversing or
      // stopping after the sensor commits causes the predicted shot to miss.
      a.vx = clamp((p.x - a.last.x) / interval, -7.12, 7.12)
      a.vy = clamp((p.y - a.last.y) / interval, -7.12, 7.12)
    } else a.vx = a.vy = 0
    a.observed = g.time
    if (!a.seen && a.track <= 0) {
      a.burst = 0
      g.emit('spot', { id: a.id, at: pos(a) })
      a.cool = Math.max(a.cool, 0.33)
    }
    a.track = 4.1
    a.last = pos(p)
    a.hear = 0
  }
  if (a.seen !== sees) a.next = 0
  a.seen = sees
}
function steer(g, a, goal, speed, look) {
  let heading = look
  if (goal && speed > 0) {
    if (a.next <= 0) {
      a.path = graph(g.level).path(a, goal)
      a.cursor = 0
      a.next = 0.39 + a.id * 0.018
    }
    let n = a.path[a.cursor]
    while (n && distance(a, n) < 0.065) n = a.path[++a.cursor]
    if (n) {
      const d = distance(n, a) || 1
      let ds = speed * dt
      for (const other of g.guards)
        if (
          other !== a &&
          other.hp > 0 &&
          distance(a, other) < 0.92 &&
          distance(n, other) < distance(a, other)
        ) {
          if (a.id > other.id) ds *= 0.14
          else ds *= 0.68
        }
      const f = Math.min(1, ds / d)
      a.steps += Math.hypot(n.x - a.x, n.y - a.y) * f
      if (heading == null) heading = yawTo(a, n)
      a.x += (n.x - a.x) * f
      a.y += (n.y - a.y) * f
      a.z += (n.z - a.z) * f
    } else speed = 0
  }
  a.speed = speed
  if (heading != null) a.yaw += clamp(turn(heading - a.yaw), -5 * dt, 5 * dt)
}
function target(g, a, info) {
  const eye = eyes(g.p),
    torso = pos(g.p, g.p.eye * 0.76)
  const goal = clear(g.level, eyes(a), torso) ? torso : clear(g.level, eyes(a), eye) ? eye : null
  if (!goal) return a.fireAt
  if (info.lead && a.burst >= (info.calibrate || 0)) {
    goal.x += a.vx * info.lead
    goal.y += a.vy * info.lead
  }
  return goal
}
function fire(g, a, info, hurt) {
  const o = eyes(a),
    p = g.p,
    goal = a.fireAt
  const t = { x: o.x + (goal.x - o.x) * 1.12, y: o.y + (goal.y - o.y) * 1.12, z: o.z + (goal.z - o.z) * 1.12 }
  const vx = t.x - o.x,
    vy = t.y - o.y,
    vz = t.z - o.z
  const f = clamp(((p.x - o.x) * vx + (p.y - o.y) * vy) / (vx * vx + vy * vy || 1), 0, 1)
  const wall = trace(g.level, o, t),
    limit = Math.min(wall, f)
  const cross = { x: o.x + limit * vx, y: o.y + limit * vy, z: o.z + limit * vz }
  const hit =
    wall >= f - 0.0001 &&
    Math.hypot(cross.x - p.x, cross.y - p.y) < 0.43 &&
    cross.z >= p.z &&
    cross.z <= p.z + p.eye + 0.13
  g.emit('incoming', {
    id: a.id,
    at: o,
    end: hit ? cross : { x: o.x + wall * vx, y: o.y + wall * vy, z: o.z + wall * vz },
    hit,
  })
  a.flash = 0.108
  a.fireAt = null
  a.cool = info.interval
  a.burst++
  if (hit) hurt(g, a, info.damage)
}
function flank(g, a, info) {
  if (a.edge <= 0 && a.cool > 0.4) {
    a.edge = 0.68
    const dir = (a.id + Math.round(g.time)) % 2 ? 1 : -1
    const x = a.x + Math.cos(a.yaw) * dir * 2.35,
      y = a.y - Math.sin(a.yaw) * dir * 2.35
    const n = graph(g.level).nearest({ x, y, z: a.z })
    if (n && distance(a, n) < 3.1) {
      a.strafe = pos(n)
      a.next = 0
    }
  }
  if (a.edge > 0 && a.strafe) steer(g, a, a.strafe, info.patrol * 1.36, yawTo(a, a.last))
  else steer(g, a, null, 0, yawTo(a, a.last))
}
export function guards(g, hurt) {
  let locks = 0
  for (const a of g.guards) if (a.lock > 0 && a.hp > 0) locks++
  for (const a of g.guards) {
    if (a.hp <= 0) continue
    const info = types[a.type]
    for (const key of ['next', 'cool', 'check', 'track', 'hear', 'flash', 'edge', 'stun', 'flinch'])
      if (a[key] > 0) a[key] = Math.max(0, a[key] - dt)
    if (a.stun > 0) {
      a.mode = 'stunned'
      a.speed = 0
      continue
    }
    if (a.check <= 0) {
      scan(g, a, info)
      a.check = 0.075
    }
    if (a.lock > 0) {
      if (a.lock > rules.commit && a.lock - dt <= rules.commit) g.emit('commit', { id: a.id, at: eyes(a) })
      a.lock = Math.max(0, a.lock - dt)
      a.speed = 0
      if (a.seen && a.lock > rules.commit) a.fireAt = target(g, a, info)
      if (!a.lock) fire(g, a, info, hurt)
      continue
    }
    if (a.seen) {
      const d = distance(a, a.last),
        aim = yawTo(a, a.last)
      a.mode = 'pursue'
      if (
        a.cool <= 0 &&
        locks < rules.maxShooters &&
        Math.abs(turn(aim - a.yaw)) < 0.35 &&
        g.attackGap <= 0
      ) {
        a.fireAt = target(g, a, info)
        if (!a.fireAt) continue
        a.lock = info.wind
        a.mode = 'warn'
        a.speed = 0
        locks++
        g.attackGap = 0.43
        g.emit('warn', { id: a.id, at: eyes(a) })
        continue
      }
      const reach = a.type === 'rush' ? 3.8 : a.type === 'watch' ? 17 : 9.2
      if (d > reach) steer(g, a, a.last, info.hunt, aim)
      else {
        a.mode = 'fight'
        flank(g, a, info)
      }
    } else if (a.track > 0 || a.hear > 0) {
      a.mode = a.track > 0 ? 'search' : 'listen'
      if (distance(a, a.last) > 0.59) steer(g, a, a.last, info.hunt * 0.9, null)
      else {
        a.mode = 'search'
        a.yaw += dt * 2.7
        a.speed = 0
      }
    } else {
      const goal = a.route[a.target]
      if (distance(a, goal) < 0.29) {
        a.target = (a.target + 1) % a.route.length
        a.next = 0
        a.last = null
      }
      a.mode = a.last ? 'return' : 'patrol'
      steer(g, a, goal, info.patrol, null)
    }
  }
}
