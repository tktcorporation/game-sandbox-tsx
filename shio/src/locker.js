const KEY = 'shiomachi.1'
export const defaults = () => ({
  records: [],
  rescued: [],
  best: 0,
  kit: 'aid',
  escapes: 0,
  runs: 0,
  prefs: { assist: 2, sensitivity: 1, noise: 0.68, quality: 'auto', motion: 1 },
})
const caseIds = ['manifest', 'relay', 'pack', 'radio', 'flare']
const validCount = (n) => Number.isSafeInteger(n) && n >= 0
const value = (options, n, fallback) => (options.includes(n) ? n : fallback)
const within = (n, lo, hi, fallback) => (Number.isFinite(n) && n >= lo && n <= hi ? n : fallback)
export function load(store) {
  try {
    const data = JSON.parse(store.getItem(KEY))
    if (!data || !Array.isArray(data.records) || !Array.isArray(data.rescued)) return defaults()
    const fresh = defaults(),
      opts = data.prefs ?? {}
    fresh.rescued = [...new Set(data.rescued.filter((id) => caseIds.includes(id)))]
    fresh.best = within(data.best, 0, 10, 0)
    fresh.escapes = validCount(data.escapes) ? data.escapes : 0
    fresh.runs = validCount(data.runs) ? Math.max(data.runs, fresh.escapes) : fresh.escapes
    if (fresh.escapes && data.kit === 'lure') fresh.kit = 'lure'
    fresh.records = data.records
      .filter(
        (r) =>
          r &&
          typeof r.id === 'string' &&
          typeof r.end === 'string' &&
          typeof r.won === 'boolean' &&
          validCount(r.points) &&
          Number.isFinite(r.seconds) &&
          r.seconds >= 0,
      )
      .slice(0, 12)
    fresh.prefs.assist = value([0, 1, 2], opts.assist, 2)
    fresh.prefs.quality = value(['auto', 'high', 'low'], opts.quality, 'auto')
    fresh.prefs.motion = value([0, 1], opts.motion, 1)
    fresh.prefs.sensitivity = within(opts.sensitivity, 0.2, 2.8, 1)
    fresh.prefs.noise = within(opts.noise, 0, 1, 0.68)
    return fresh
  } catch {
    return defaults()
  }
}
export function save(profile, store) {
  try {
    store.setItem(KEY, JSON.stringify(profile))
    return true
  } catch {
    return false
  }
}
const parts = ['relay', 'pack', 'radio']
export const lit = (p) => parts.every((id) => p.rescued.includes(id))
export function needed(g, p) {
  return g.cases.filter((c) => parts.includes(c.id) && !p.rescued.includes(c.id) && (g.end || !c.got))
}
// The same short order is used at the harbour, on foot and on the return slip.
// Collecting the suggested item is never a condition of extraction.
export function order(g, p) {
  if (g.roam) return null
  if (!p.escapes && (g.end || !g.casePoints)) return g.cases.find((c) => c.id === 'manifest')
  return needed(g, p)[0] ?? g.cases.find((c) => (g.end || !c.got) && !p.rescued.includes(c.id))
}
export function settle(g, profile, id) {
  if (!g.end || g.roam || g.settled || profile.records.some((r) => r.id === id)) return null
  const won = g.end === 'escaped',
    got = g.cases.filter((c) => c.got)
  const list = got.map((c) => c.id)
  const newItems = won ? list.filter((item) => !profile.rescued.includes(item)) : []
  const oldBest = profile.best,
    first = profile.escapes === 0,
    light = lit(profile)
  g.settled = true
  if (won) {
    profile.escapes++
    profile.rescued.push(...newItems)
    profile.best = Math.max(profile.best, g.casePoints)
  }
  const record = {
    id,
    phase: g.phase,
    kit: g.kit,
    won,
    end: g.cause,
    items: list,
    points: won ? g.casePoints : 0,
    seconds: +g.time.toFixed(2),
    downs: g.downs,
    hits: g.hits,
    shots: g.shots,
  }
  profile.runs++
  profile.records.unshift(record)
  profile.records.length = Math.min(12, profile.records.length)
  return {
    record,
    newItems,
    newBest: profile.best > oldBest,
    unlock: first && won,
    beacon: !light && lit(profile),
  }
}
