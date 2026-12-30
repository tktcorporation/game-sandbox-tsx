// Two walkable sheets. Nodes on the stairs connect the sheets only at the landings.
import { distance, prepare } from './physics.js'
const maps = new WeakMap()
const S = 0.54,
  R = 0.43
function build(level) {
  const { local } = prepare(level),
    [xmin, xmax, ymin, ymax] = level.bounds
  const cols = Math.floor((xmax - xmin) / S),
    rows = Math.floor((ymax - ymin) / S)
  const nodes = [],
    table = new Array(rows * cols)
  const cells = (i, j) => table[j * cols + i]
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const x = xmin + S * (i + 0.5),
        y = ymin + S * (j + 0.5),
        idx = j * cols + i
      table[idx] = []
      if (x < xmin + R || x > xmax - R || y < ymin + R || y > ymax - R) continue
      const boxes = local(x, y)
      const r = level.ramps.find((r) => x >= r[0] && x <= r[1] && y >= r[2] && y <= r[3])
      const floors = r ? [r[4] + ((r[5] - r[4]) * (y - r[2])) / (r[3] - r[2])] : [0]
      for (const b of boxes)
        if (b[4] > 1.8 && b[5] <= 3.25 && x > b[0] && x < b[1] && y > b[2] && y < b[3]) floors.push(b[5])
      for (const z of floors) {
        if (
          boxes.some(
            (b) =>
              b[4] < z + 1.63 &&
              b[5] > z + 0.28 &&
              x > b[0] - R &&
              x < b[1] + R &&
              y > b[2] - R &&
              y < b[3] + R,
          )
        )
          continue
        const n = { id: nodes.length, x, y, z, neighbors: [] }
        for (const [u, v] of [
          [-1, 0],
          [0, -1],
          [-1, -1],
          [1, -1],
        ]) {
          for (const prev of cells(i + u, j + v) || []) {
            if (Math.abs(prev.z - z) > 0.345) continue
            if (
              u &&
              v &&
              (!cells(i + u, j)?.some((p) => Math.abs(p.z - z) < 0.345) ||
                !cells(i, j + v)?.some((p) => Math.abs(p.z - z) < 0.345))
            )
              continue
            n.neighbors.push(prev)
            prev.neighbors.push(n)
          }
        }
        nodes.push(n)
        table[idx].push(n)
      }
    }
  function nearest(p) {
    let best,
      least = Infinity
    const i = Math.floor((p.x - xmin) / S),
      j = Math.floor((p.y - ymin) / S)
    for (let d = 0; d <= 10; d++) {
      for (let v = -d; v <= d; v++)
        for (let u = -d; u <= d; u++) {
          if (Math.abs(v) !== d && Math.abs(u) !== d) continue
          for (const n of cells(i + u, j + v) || []) {
            const a = (p.x - n.x) ** 2 + (p.y - n.y) ** 2 + 1.7 * (p.z - n.z) ** 2
            if (a < least) {
              best = n
              least = a
            }
          }
        }
      if (least <= S * S * (d + 0.1) ** 2) return best
    }
    return best
  }
  // Uniform cost graph. A wave from each destination is shared by all pursuing guards.
  const fields = new Map()
  function field(goal) {
    if (fields.has(goal.id)) return fields.get(goal.id)
    const f = new Int16Array(nodes.length).fill(-1),
      queue = [goal]
    f[goal.id] = 0
    for (let h = 0; h < queue.length; h++) {
      const n = queue[h]
      for (const b of n.neighbors)
        if (f[b.id] < 0) {
          f[b.id] = f[n.id] + 1
          queue.push(b)
        }
    }
    if (fields.size >= 40) fields.delete(fields.keys().next().value)
    fields.set(goal.id, f)
    return f
  }
  function path(start, goal) {
    let n = nearest(start)
    const to = nearest(goal)
    if (!n || !to) return []
    const f = field(to),
      out = []
    while (n !== to && f[n.id] > 0) {
      let best,
        least = Infinity
      for (const other of n.neighbors) {
        if (f[other.id] !== f[n.id] - 1) continue
        const score = distance(other, to)
        if (score < least) {
          least = score
          best = other
        }
      }
      if (!best) break
      out.push(best)
      n = best
    }
    return out
  }
  return { path, nearest, size: nodes.length }
}
export function graph(level) {
  if (!maps.has(level)) maps.set(level, build(level))
  return maps.get(level)
}
