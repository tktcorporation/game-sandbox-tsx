// Metres, z-up. Runtime rendering only converts at the view boundary.
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
export const decay = (r, dt) => 1 - Math.exp(-r * dt)
export const turn = (a) => Math.atan2(Math.sin(a), Math.cos(a))
export const yawTo = (p, t) => Math.atan2(t.x - p.x, t.y - p.y)
export const distance = (p, t) => Math.hypot(t.x - p.x, t.y - p.y, t.z - p.z)
export const pos = (p, off = 0) => ({ x: p.x, y: p.y, z: p.z + off })
export const eyes = (p) => pos(p, p.eye + (p.offset || 0))
export const forward = (yaw, pitch = 0) => ({
  x: Math.sin(yaw) * Math.cos(pitch),
  y: Math.cos(yaw) * Math.cos(pitch),
  z: Math.sin(pitch),
})
export const along = (p, dir, d) => ({ x: p.x + d * dir.x, y: p.y + d * dir.y, z: p.z + d * dir.z })
export const dt = 1 / 120
export const BODY = { radius: 0.325, standing: 1.79, low: 1.17, step: 0.285 }
export const MOVE = { walk: 4.55, run: 7.12, slow: 2.24, aim: 3.2, jump: 5.93, gravity: 21 }

export function start() {
  return {
    x: 0,
    y: -5,
    z: 0,
    eye: 1.635,
    offset: 0,
    yaw: 0.016,
    pitch: 0.047,
    step: 0,
    dx: 0,
    dy: 0,
    dz: 0,
    speed: 0,
    ground: true,
    grace: 0,
    jumpBuf: 0,
    crouch: false,
    land: 0,
    ads: 0,
    running: false,
    slide: 0,
    slideLock: false,
  }
}
const stairHeight = (r, y) => r[4] + (r[5] - r[4]) * clamp((y - r[2]) / (r[3] - r[2]), 0, 1)
function intersects(x, y, r, b) {
  return (x - clamp(x, b[0], b[1])) ** 2 + (y - clamp(y, b[2], b[3])) ** 2 < r * r - 1e-8
}
// Compile the continuous solid under each stair into the same treads seen by shots.
const caches = new WeakMap()
export function prepare(level) {
  if (caches.has(level)) return caches.get(level)
  const solid = level.colliders.slice(),
    sight = solid.filter((c) => c[6] !== 'rail')
  sight.push(...(level.sight || []))
  for (const [x0, x1, y0, y1, h0, h1] of level.ramps) {
    for (let i = 0; i < 18; i++) {
      const t = (h0 < h1 ? i + 1 : i) / 18
      sight.push([
        x0,
        x1,
        y0 + ((y1 - y0) * i) / 18,
        y0 + ((y1 - y0) * (i + 1)) / 18,
        0,
        h0 + (h1 - h0) * t,
        'step',
      ])
    }
  }
  const cells = new Map(),
    key = (x, y) => Math.floor(x / 4) * 1000 + Math.floor(y / 4)
  for (const c of solid) {
    for (let i = Math.floor((c[0] - 1) / 4); i <= Math.floor((c[1] + 1) / 4); i++) {
      for (let j = Math.floor((c[2] - 1) / 4); j <= Math.floor((c[3] + 1) / 4); j++) {
        const k = i * 1000 + j
        if (!cells.has(k)) cells.set(k, [])
        cells.get(k).push(c)
      }
    }
  }
  const none = [],
    cache = { sight, local: (x, y) => cells.get(key(x, y)) || none }
  caches.set(level, cache)
  return cache
}

// Segment fraction until the nearest blocking surface. Railings have real gaps.
export function trace(level, p, t) {
  const dx = t.x - p.x || 1e-9,
    dy = t.y - p.y || 1e-9,
    dz = t.z - p.z || 1e-9
  const ix = 1 / dx,
    iy = 1 / dy,
    iz = 1 / dz
  let f = 1
  if (t.z < 0 && p.z >= 0) f = -p.z / dz
  for (const b of prepare(level).sight) {
    if (
      (p.x < b[0] && t.x < b[0]) ||
      (p.x > b[1] && t.x > b[1]) ||
      (p.y < b[2] && t.y < b[2]) ||
      (p.y > b[3] && t.y > b[3]) ||
      (p.z < b[4] && t.z < b[4]) ||
      (p.z > b[5] && t.z > b[5])
    )
      continue
    const near = Math.max(
      0.00001,
      (b[dx < 0 ? 1 : 0] - p.x) * ix,
      (b[dy < 0 ? 3 : 2] - p.y) * iy,
      (b[dz < 0 ? 5 : 4] - p.z) * iz,
    )
    if (near >= f) continue
    const far = Math.min(
      (b[dx < 0 ? 0 : 1] - p.x) * ix,
      (b[dy < 0 ? 2 : 3] - p.y) * iy,
      (b[dz < 0 ? 4 : 5] - p.z) * iz,
    )
    if (near < far) f = near
  }
  return f
}
export const clear = (level, p, t) => trace(level, p, t) > 0.99999

// Circle vs. horizontal box projection, with separate head/floor limits.
// Called on small fixed steps even when the browser drops render frames.
export function move(level, p, k) {
  const R = BODY.radius,
    clips = prepare(level).local(p.x, p.y)
  const mustCrouch = clips.some(
    (b) => intersects(p.x, p.y, R, b) && b[4] >= p.z + BODY.low - 0.001 && b[4] < p.z + BODY.standing,
  )
  if (!k.crouch) p.slideLock = false
  if (k.crouch && !p.slideLock && p.ground && p.speed > 6.15) {
    p.slide = 0.49
    p.slideLock = true
    p.dx *= 1.28
    p.dy *= 1.28
  }
  p.slide = Math.max(0, p.slide - dt)
  if (!k.crouch) p.slide = 0
  p.crouch = !!(k.crouch || mustCrouch)
  const H = p.crouch ? BODY.low : BODY.standing
  const side = k.side || 0,
    fw = k.forward || 0,
    len = Math.max(1, Math.hypot(side, fw))
  const vx = (Math.sin(p.yaw) * fw + Math.cos(p.yaw) * side) / len
  const vy = (Math.cos(p.yaw) * fw - Math.sin(p.yaw) * side) / len
  p.running = !!(k.sprint && fw > 0.1 && !p.crouch && !k.aim)
  const speed = p.crouch ? MOVE.slow : k.aim ? MOVE.aim : p.running ? MOVE.run : MOVE.walk
  const a = decay(p.slide ? 1.35 : p.ground ? (side || fw ? 18 : 25) : 2.35, dt)
  p.dx += (vx * speed - p.dx) * a
  p.dy += (vy * speed - p.dy) * a
  p.grace = p.ground ? 0.087 : Math.max(0, p.grace - dt)
  p.jumpBuf = k.jump ? 0.13 : Math.max(0, p.jumpBuf - dt)
  if (p.jumpBuf > 0 && p.grace > 0 && !mustCrouch) {
    p.dz = MOVE.jump
    p.ground = false
    p.grace = p.jumpBuf = 0
    p.slide = 0
  }
  p.x += p.dx * dt
  p.y += p.dy * dt
  const [xl, xr, yn, yf] = level.bounds
  p.x = clamp(p.x, xl + R, xr - R)
  p.y = clamp(p.y, yn + R, yf - R)
  let floor = 0,
    ceil = 100
  for (const r of level.ramps) {
    if (p.x < r[0] || p.x > r[1] || p.y < r[2] - 0.19 || p.y > r[3] + 0.19) continue
    floor = Math.max(floor, stairHeight(r, p.y))
  }
  for (let pass = 0; pass < 2; pass++)
    for (const b of clips) {
      if (b[5] <= p.z + BODY.step || b[4] >= p.z + H - 0.0001 || !intersects(p.x, p.y, R, b)) continue
      let u = p.x - clamp(p.x, b[0], b[1]),
        v = p.y - clamp(p.y, b[2], b[3])
      let d = Math.hypot(u, v)
      if (d < 0.00001) {
        const edges = [p.x - b[0], b[1] - p.x, p.y - b[2], b[3] - p.y],
          min = Math.min(...edges),
          i = edges.indexOf(min)
        u = [-1, 1, 0, 0][i]
        v = [0, 0, -1, 1][i]
        d = -min
      } else {
        u /= d
        v /= d
      }
      p.x += u * (R - d)
      p.y += v * (R - d)
      const into = Math.min(0, u * p.dx + v * p.dy)
      p.dx -= into * u
      p.dy -= into * v
    }
  for (const b of clips) {
    if (!intersects(p.x, p.y, R, b)) continue
    if (b[5] <= p.z + BODY.step) floor = Math.max(floor, b[5])
    else if (b[4] >= p.z + H - 0.001) ceil = Math.min(ceil, b[4] - H)
  }
  const prevZ = p.z
  p.dz -= MOVE.gravity * dt
  p.z += p.dz * dt
  if (p.z > ceil) {
    p.z = ceil
    p.dz = Math.min(0, p.dz)
  }
  p.land *= Math.exp(-14 * dt)
  if (p.z <= floor || (p.ground && p.z - floor < 0.29)) {
    if (!p.ground) p.land = clamp(-p.dz * 0.013, 0, 0.16)
    p.ground = true
    p.z = floor
    p.dz = 0
    if (Math.abs(p.z - prevZ) > 0.07) p.offset += prevZ - p.z
  } else p.ground = false
  p.offset *= Math.exp(-22 * dt)
  p.speed = Math.hypot(p.dx, p.dy)
  if (p.ground) p.step += p.speed * dt
  p.eye += ((p.crouch ? 1.0 : 1.635) - p.eye) * decay(24, dt)
  // Keep the camera below a physical overhang, without snapping it down
  // half a metre on the first tick of an ordinary crouch or slide.
  p.eye = Math.min(p.eye, ceil + H - p.z - 0.09)
  p.ads = clamp(p.ads + ((k.aim ? 1 : -1) * dt) / 0.168, 0, 1)
}
