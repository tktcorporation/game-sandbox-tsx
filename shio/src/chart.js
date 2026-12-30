// North is +Y in the play space. Always draw markers from the very same
// level and observations as this trip. No pin ever represents an enemy.
const paper = '#0c2531',
  ink = '#071b26',
  gold = '#ffcb62',
  white = '#fcf7e9',
  mint = '#74f1d4'
const xy = ({ x, y }) => [324 + x * 10.55, 575 - y * 10.55]
const clampLabel = (x) => Math.min(Math.max(x, -21), 21)
const high = (s) => s.z >= 2.91
const handoff = (mark) => mark.what === 'found'
export function drawPlan(canvas, g, index) {
  const ctx = canvas.getContext('2d')
  ctx.setTransform(2, 0, 0, 2, 0, 0)
  const route = index === undefined ? null : g.trail
  const focus = route?.marks[index] || g.p
  const [px, py] = xy(focus)
  ctx.fillStyle = paper
  ctx.fillRect(0, 0, 648, 702)
  function rect(x, y, w, h, c) {
    const [u, v] = xy({ x, y })
    ctx.fillStyle = c
    ctx.fillRect(u, v, w * 10.55, -h * 10.55)
  }
  rect(-27, -8, 54, 60, '#405761')
  for (let i = -25; i <= 25; i += 5) rect(i, -8, 0.07, 60, '#ffffff17')
  for (let i = -5; i <= 50; i += 5) rect(-27, i, 54, 0.07, '#ffffff17')
  // Separate overhead surfaces from the walkable level. Keep stairs readable
  // on both floors and show the mezzanine's footprint with a fine outline.
  const upper = focus.x > 5 && focus.x < 23.45 && focus.y > 2.9 && focus.y < 31 && high(focus)
  for (const [x, X, y, Y, h, z, type] of g.level.colliders) {
    if (type === 'rail' || h >= 5.9) continue
    const upstairs = h >= 2.91 && z > 3.25
    if (upstairs && !upper) continue
    if (upper && x >= 8.2 && X < 23.45 && y > 3.35 && Y < 25.7 && z < 3.23) continue
    rect(x, y, X - x, Y - y, z - h > 3 ? '#112b3b' : z - h > 1.5 ? '#213b49' : '#304854')
  }
  for (const [x, X, y, Y] of g.level.ramps)
    for (let i = 0; i < 12; i++) rect(x, y + i * 0.5, X - x, 0.34, '#c9b47b')
  ctx.save()
  ctx.strokeStyle = '#dfecf271'
  ctx.lineWidth = 2
  ctx.setLineDash(route ? [] : [6, 6])
  for (const [x, X, y, Y, z, Z] of g.level.colliders) {
    if (z < 2.92 || Z > 3.21 || X - x < 1) continue
    const [u, v] = xy({ x, y })
    ctx.strokeRect(u, v, (X - x) * 10.55, -(Y - y) * 10.55)
  }
  ctx.restore()
  const samples = route?.path.map(xy) || []
  const labels = []
  function text(w, p, c, font = 'bold 22px system-ui,sans-serif', dy = 0) {
    let [u, v] = xy(p)
    ctx.font = font
    ctx.textAlign = 'center'
    ctx.lineWidth = 5
    ctx.lineJoin = 'round'
    const ext = ctx.measureText(w).width / 2 + 8
    u = Math.max(ext, Math.min(648 - ext, u))
    const candidates = [
      [0, 0],
      [0, -32],
      [0, 32],
      [-38, 0],
      [38, 0],
      [-30, -28],
      [30, -28],
      [-30, 28],
      [30, 28],
      [0, -55],
      [0, 55],
      [-63, 0],
      [63, 0],
    ]
    const offsets = candidates.find(([dx, ddy]) => {
      const x = u + dx,
        y = v + dy + ddy - 8
      if (x < ext || x > 648 - ext || y < 20 || y > 682) return false
      if (Math.abs(px - x) < ext + 23 && Math.abs(py - y) < 40) return false
      if (labels.some((l) => Math.abs(l.x - x) < ext + l.ext && Math.abs(l.y - y) < 32)) return false
      return !samples.some(([a, b]) => Math.abs(a - x) < ext + 9 && Math.abs(b - y) < 22)
    })
    if (offsets && w !== '✓') {
      u += offsets[0]
      v += offsets[1]
    }
    labels.push({ x: u, y: v + dy - 8, ext })
    ctx.strokeStyle = ink
    ctx.strokeText(w, u, v + dy)
    ctx.fillStyle = c
    ctx.fillText(w, u, v + dy)
  }
  if (!route)
    for (const c of g.cases) {
      const [x, y] = xy(c)
      ctx.save()
      ctx.translate(x, y)
      ctx.rotate(Math.PI / 4)
      ctx.strokeStyle = ink
      ctx.lineWidth = 3
      ctx.strokeRect(-10, -10, 20, 20)
      ctx.fillStyle = c.got ? '#8198a2' : gold
      ctx.fillRect(-10, -10, 20, 20)
      ctx.restore()
      if (c.got) text('✓', c, white, 'bold 23px sans-serif', 8)
      else
        text(
          c.name + ' ' + c.value + '点' + (c.id === 'relay' ? '　2F' : ''),
          { ...c, x: clampLabel(c.x) },
          gold,
          'bold 19px system-ui,sans-serif',
          c.id === 'relay' ? -26 : 32,
        )
    }
  for (const e of g.exits) {
    const [x, y] = xy(e)
    ctx.beginPath()
    ctx.arc(x, y, 12, 0, Math.PI * 2)
    ctx.strokeStyle = mint
    ctx.lineWidth = 4
    ctx.stroke()
    text(e.name, e, mint, undefined, 40)
  }
  const plant = route ? [12.55, 22, '製氷所'] : [17, 17, upper ? '製氷所 2F' : '製氷所']
  for (const [x, y, w] of [[-12, 20, '競り場'], [0, 32.6, 'クレーン'], plant, [-18, 36, '無線室']])
    text(w, { x, y }, '#c5d6db')
  if (route) drawTrail(ctx, route, index)
  ctx.save()
  ctx.translate(px, py)
  ctx.rotate(focus.yaw)
  if (route) {
    ctx.beginPath()
    ctx.arc(0, 0, 23, 0, Math.PI * 2)
    ctx.fillStyle = ink
    ctx.fill()
    ctx.lineWidth = 3
    ctx.strokeStyle = white
    ctx.stroke()
  }
  ctx.beginPath()
  ctx.moveTo(0, -18)
  ctx.lineTo(-12, 13)
  ctx.lineTo(0, 8)
  ctx.lineTo(12, 13)
  ctx.closePath()
  ctx.strokeStyle = ink
  ctx.lineWidth = 4
  ctx.stroke()
  ctx.fillStyle = white
  ctx.fill()
  ctx.restore()
  canvas.setAttribute(
    'aria-label',
    route
      ? '今回の移動経路　' + focus.label + '　足元の高さ ' + focus.z.toFixed(1) + ' m'
      : '港の平面図　上が海側',
  )
}
function drawTrail(ctx, route, index) {
  const { path, marks } = route
  const pickup = marks.find(handoff)?.t ?? Infinity
  ctx.save()
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  function stroke(i, j, top, colour) {
    ctx.beginPath()
    ctx.moveTo(...xy(path[i]))
    for (let n = i + 1; n <= j; n++) ctx.lineTo(...xy(path[n]))
    ctx.lineWidth = 10
    ctx.strokeStyle = ink
    ctx.stroke()
    ctx.lineWidth = 5
    ctx.strokeStyle = colour
    ctx.setLineDash(top ? [9, 10] : [])
    ctx.stroke()
    ctx.setLineDash([])
  }
  let start = 0
  for (let i = 1; i < path.length; i++) {
    const top = high(path[start])
    if (i === path.length - 1 || path[i].t === pickup || high(path[i]) !== top) {
      stroke(start, i, top, path[start].t >= pickup ? gold : white)
      start = i
    }
  }
  marks.forEach((m, i) => {
    if (i === index) return
    const [x, y] = xy(m)
    ctx.save()
    ctx.translate(x, y)
    ctx.fillStyle = ink
    ctx.beginPath()
    ctx.arc(0, 0, 10, 0, Math.PI * 2)
    ctx.fill()
    if (m.what === 'hurt') {
      ctx.rotate(Math.PI / 4)
      ctx.fillStyle = '#ff7955'
      ctx.fillRect(-10, -2, 20, 4)
      ctx.fillRect(-2, -10, 4, 20)
    } else if (m.what === 'found') {
      ctx.rotate(Math.PI / 4)
      ctx.fillStyle = gold
      ctx.fillRect(-7, -7, 14, 14)
    } else {
      ctx.beginPath()
      ctx.arc(0, 0, 6, 0, Math.PI * 2)
      ctx.fillStyle = m.what === 'end' ? mint : white
      ctx.fill()
    }
    ctx.restore()
  })
  ctx.restore()
}

// The CSS canvas may be letterboxed. Convert a tap to the actual drawn area.
export function pinAt(canvas, marks, x, y, previous) {
  const box = canvas.getBoundingClientRect()
  const scale = Math.min(box.width / 648, box.height / 702)
  if (!scale) return
  const u = (x - box.x - box.width / 2) / scale + 324
  const v = (y - box.y - box.height / 2) / scale + 351
  const candidates = marks
    .map((m, i) => {
      const [a, b] = xy(m)
      return { i, d: Math.hypot(u - a, v - b) }
    })
    .filter((a) => a.d * scale < 22)
    .sort((a, b) => a.d - b.d)
  // The same stall can be the site of a heal and a pickup. Give the last
  // painted pin priority even when the touch device rounds to whole pixels.
  if (!candidates.length) return
  const top = marks[candidates[0].i]
  const layer = candidates
    .map((c) => c.i)
    .filter((i) => {
      const m = marks[i]
      return Math.hypot(m.x - top.x, m.y - top.y) * 10.55 * scale < 3
    })
    .sort((a, b) => b - a)
  return layer[(layer.indexOf(previous) + 1) % layer.length]
}
