// An optional, single-run debrief. Observe the player's side of events only.
// Never send the trail to the profile or derive a hit position from the enemy.
import { dt, turn } from './physics.js'
import { types } from './tuning.js'

const point = (g) => ({ t: g.ticks, x: g.p.x, y: g.p.y, z: g.p.z })
export const seconds = (s) => (s.t * dt).toFixed(2)
const toolName = (g) => (g.kit === 'lure' ? 'デコイ' : '救急キット')
const pose = (s) => [s.x, s.y, s.z].map((n) => n.toFixed(2)).join(', ')
const deg = (a) => ((turn(a) * 180) / Math.PI).toFixed(1)
const aimName = (option) => ['オフ', '標準', '強'][option]
const sampleEvery = 15,
  limit = 2400

export function beginTrail(g) {
  if (g.roam) return
  g.trail = { path: [], marks: [], interval: sampleEvery }
  noteTrail(g, { what: 'depart' })
}

// Keep the exact landmarks even if a long walk needs coarser line segments.
function add(g, exact) {
  const r = g.trail,
    last = r.path.at(-1)
  if (last?.t === g.ticks) return last
  if (!exact && Math.hypot(last.x - g.p.x, last.y - g.p.y, last.z - g.p.z) < 0.22) return
  if (r.path.length >= limit) {
    r.path = r.path.filter((p, i) => p.event || i % 2 === 0)
    r.interval *= 2
  }
  const p = point(g)
  r.path.push(p)
  return p
}
export function walkTrail(g) {
  if (g.trail && g.ticks % g.trail.interval === 0) add(g, false)
}
export function noteTrail(g, e) {
  if (!g.trail) return
  let label, detail
  switch (e.what) {
    case 'depart':
      label = '出撃'
      detail = toolName(g) + 'を携行'
      break
    case 'sight':
    case 'hurt':
      if (g.trail.marks.some((m) => m.what === e.what)) return
      label = e.what === 'sight' ? '敵が発見' : '初被弾'
      detail = e.what === 'sight' ? types[e.type].name + 'がこちらを視認' : e.name + 'から被弾'
      break
    case 'found':
      label = e.name
      detail = '回収　+' + e.value + ' 点'
      break
    case 'toss':
      label = 'デコイ投擲'
      detail = '投げた地点'
      break
    case 'healed':
      label = '手当て完了'
      detail = '救急キットを使用'
      break
    case 'end':
      label = g.end === 'escaped' ? '生還' : g.end === 'retreat' ? '撤退' : '未帰還'
      detail = g.end === 'escaped' ? g.cause + 'から脱出' : g.end === 'retreat' ? '撤退を選択' : g.cause
      break
    default:
      return
  }
  const p = add(g, true)
  p.event = true
  g.trail.marks.push({
    ...p,
    label,
    detail,
    what: e.what,
    yaw: g.p.yaw,
    pitch: g.p.pitch + g.kick,
    hp: g.health,
    ammo: g.ammo,
    reserve: g.reserve,
    points: g.casePoints,
    assist: g.assist,
  })
}

export function fieldNotes(g, number) {
  const { marks, path } = g.trail
  const focus = marks[number]
  const carried = g.cases
    .filter((c) => c.got)
    .map((c) => c.name)
    .join('・')
  const won = g.end === 'escaped'
  const lines = [
    '# 潮待ち｜汐見魚市場　試遊メモ',
    '',
    '## ゲームが記録したこと',
    '',
    '地形 ' +
      g.level.variant +
      '　／　巡回 ' +
      g.phase +
      '　／　持ち込み ' +
      toolName(g) +
      '　／　' +
      seconds(marks.at(-1)) +
      ' 秒',
    '',
    marks.at(-1).label +
      '（' +
      marks.at(-1).detail +
      '）　' +
      (won ? '持ち帰り' : '失った荷') +
      '　' +
      (carried || 'なし') +
      '　／　確定 ' +
      (won ? g.casePoints : 0) +
      ' 点',
    '',
    '撃破 ' + g.downs + ' 機　／　命中 ' + g.hits + ' 発　／　発射 ' + g.shots + ' 発',
    '',
    '注目した時点　' + seconds(focus) + ' 秒　' + focus.label + '　' + focus.detail,
    '',
    '|秒|出来事|足元 X, Y, Z（m）|水平, 仰角（度）|体力|装填 / 予備|携行点|補正|',
    '|---:|---|---|---|---:|---|---:|---|',
    ...marks.map(
      (m) =>
        '|' +
        [
          seconds(m),
          m.label + '・' + m.detail,
          pose(m),
          deg(m.yaw) + ', ' + deg(m.pitch),
          m.hp,
          m.ammo + ' / ' + m.reserve,
          m.points,
          aimName(m.assist),
        ].join('|') +
        '|',
    ),
    '',
    '座標は右が +X、海側が +Y、上が +Z。水平角は海側 0°、右回りが正。向きはその時点の照準。敵の発見は最初に警備機が視認した時。初被弾は自分の位置。終了時の携行点には未帰還で失う品も含む。',
    '',
    '## あとから書き足す観察',
    '',
    '- 収録版、実入力か自動か、機器、画質、画角、画像や映像の該当箇所　[ ]',
    '- 引き返すか先へ進むか迷った場所と、決める前に見えた物や聞こえた音　[ ]',
    '- 実際に選んだ行動と、違う手を選ぶ条件　[ ]',
    '- 次に一つ動かす物、固定する条件、仮説を取り下げる反例　[ ]',
    '- 再試験の差、悪化した点、採否、次に直すプロンプトの節　[ ]',
    '',
    '<details><summary>移動の採取点（' + path.length + ' 点）</summary>',
    '',
    '移動中の足元と出来事を抜粋。点の間の歩き方や敵の経路、弾道は記録していません。',
    '',
    '```csv',
    'seconds,x,y,z',
    ...path.map((p) => seconds(p) + ',' + pose(p).replaceAll(' ', '')),
    '```',
    '',
    '</details>',
    '',
  ]
  return lines.join('\n')
}
