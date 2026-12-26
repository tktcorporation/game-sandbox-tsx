import { lit, needed, order } from './locker.js'
import { drawPlan, pinAt } from './chart.js'
import { seconds, fieldNotes } from './trail.js'
const chart = '<canvas width="1296" height="1404" id="plan" aria-label="港の平面図"></canvas>'
export const $ = (s) => document.getElementById(s)
const svg = (id) => '<svg aria-hidden="true"><use href="#' + id + '"/></svg>'
const button = (cmd, text, c = '') => '<button data-cmd="' + cmd + '" class="' + c + '">' + text + '</button>'
const primary = (cmd, text) => button(cmd, text + svg('arrow'), 'primary')
const head = (title) =>
  '<header><h1>' +
  title +
  '</h1><button aria-label="閉じる" data-cmd="back" class="close">' +
  svg('close') +
  '</button></header>'
const action = (buttons) => '<div class="row">' + buttons.join('') + '</div>'
const row = (title, value) => '<div class="line"><b>' + title + '</b><span>' + value + '</span></div>'
const text = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const saveStatus = (app, message = '') =>
  '<small id="storage">' +
  (app.volatile ? '端末に保存できません。記録はページを閉じるまで有効です。' : message) +
  '</small><button data-cmd="save" id="saveRetry" ' +
  (app.volatile ? '' : 'hidden') +
  '>保存を再試行</button>'
const tool = (k) => (k === 'aid' ? '救急キット' : 'デコイ')
const fmt = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0')
const lost = (g) => g.cases.filter((c) => c.got).map((c) => c.name)
export function homeText(app) {
  const { g, profile: p } = app
  $('shelf').textContent = p.rescued.length + ' / 5'
  $('equip').innerHTML = svg(p.kit === 'aid' ? 'cross' : 'tone') + '<span>' + tool(p.kit) + '</span>'
  $('order').textContent = !p.escapes
    ? '一品持って、港を出る。'
    : !lit(p)
      ? '灯台をもう一度ともす。'
      : p.best === 10
        ? '夜明けの港を駆ける。'
        : '一度に何点持ち帰れるか。'
  const next = order(g, p)
  $('story').textContent = !p.escapes
    ? '黄色いケースを回収し、搬出車か桟橋へ。'
    : !lit(p)
      ? next.area + 'の' + next.name + 'を回収　・　残り' + needed(g, p).length + '品'
      : next
        ? '未回収　' + next.area + 'の' + next.name + '　／　最高 ' + p.best + ' 点'
        : '灯台が復旧　／　最高搬出 ' + p.best + ' 点　／　生還 ' + p.escapes + ' 回'
  $('starter').textContent = app.touch ? '' : 'WASD　移動　　 E　回収　　 M　地図'
}
function setting(key, title, choices, value) {
  return (
    '<label>' +
    title +
    '<select data-pref="' +
    key +
    '">' +
    choices
      .map(
        ([v, label]) =>
          '<option ' + (v === value ? 'selected ' : '') + 'value="' + v + '">' + label + '</option>',
      )
      .join('') +
    '</select></label>'
  )
}
export function panels(app) {
  const { profile: p, mode, g, report, prev } = app
  const el = $('panel'),
    prefs = p.prefs
  el.className = mode === 'trail' ? 'map trail' : mode
  let s = ''
  if (mode === 'pause') {
    s =
      head('一時停止') +
      '<p>' +
      (g.roam
        ? '散策中　記録は残りません。'
        : '持ち物　' + (lost(g).join('・') || 'なし') + '　／　' + g.casePoints + '点') +
      '</p>'
    s += action([primary('back', '再開'), button('map', '港の地図'), button('settings', '設定')])
    s +=
      '<h2>回収を終える</h2><small>' +
      (g.roam ? '出発地点へ戻ります。' : '撤退すると、今回まだ運び出していない品を失います。') +
      '</small>' +
      action([button('abandon', g.roam ? '散策を終える' : '撤退する', 'negative')])
  } else if (mode === 'settings') {
    s =
      head('設定') +
      setting(
        'assist',
        '照準アシスト',
        [
          [2, '強'],
          [1, '標準'],
          [0, 'オフ'],
        ],
        prefs.assist,
      ) +
      setting(
        'quality',
        '表示品質',
        [
          ['auto', '自動'],
          ['high', '高画質'],
          ['low', '軽量'],
        ],
        prefs.quality,
      ) +
      setting(
        'motion',
        'カメラの揺れ',
        [
          [1, '標準'],
          [0, '抑える'],
        ],
        prefs.motion,
      )
    for (const [key, name, min, max] of [
      ['sensitivity', '視点感度', 0.2, 2.8],
      ['noise', '音量', 0, 1],
    ]) {
      s +=
        '<label><span>' +
        name +
        '　<b id="read' +
        key +
        '">' +
        Math.round(prefs[key] * 100) +
        '%</b></span><input type="range" data-pref="' +
        key +
        '" min="' +
        min +
        '" max="' +
        max +
        '" step="0.01" value="' +
        prefs[key] +
        '"></label>'
    }
    s +=
      saveStatus(app, '変更は端末に自動で保存します。') +
      action([primary('back', '戻る'), button('map', '操作を見る')])
  } else if (mode === 'kit') {
    s = head('持ち込む道具') + '<p>一つを選択。使えるのは一戦に一度。出撃時に補充されます。</p>'
    for (const [key, info] of [
      ['aid', '体力を55回復。完了まで0.65秒。射撃で中断。'],
      ['lure', '投げた先で3回鳴ります。見つかる前に進路と違う方へ。反応中の機体には波形が出ます。'],
    ]) {
      const locked = key === 'lure' && !p.escapes
      s +=
        '<button class="kit" aria-pressed="' +
        (key === p.kit) +
        '" data-cmd="' +
        key +
        '" ' +
        (locked ? 'disabled' : '') +
        '>' +
        tool(key) +
        (key === p.kit ? '　✓ 選択中' : '') +
        '<p>' +
        info +
        '</p>' +
        (locked ? '<small>一品持ち帰ると解放</small>' : '') +
        '</button>'
    }
    s += action([primary('back', '戻る')])
  } else if (mode === 'locker') {
    s =
      head('回収記録') +
      '<p>最高 ' +
      p.best +
      ' 点　／　生還 ' +
      p.escapes +
      ' 回</p><strong>' +
      (lit(p) ? '灯台が復旧しました' : 'リレー、セル、基板を持ち帰ると灯台が復旧') +
      '</strong>'
    for (const c of g.cases)
      s += row(
        (p.rescued.includes(c.id) ? '<span class="positive">✓</span> ' : '◇ ') + c.name,
        c.area + '　' + c.value + ' 点',
      )
    if (p.records.length)
      s +=
        '<h2>直近の出撃</h2>' +
        p.records
          .map((r) =>
            row((r.won ? '生還' : '未帰還') + '　' + text(r.end), fmt(r.seconds) + '　' + r.points + ' 点'),
          )
          .join('')
    if (app.volatile) s += saveStatus(app)
    s += action([primary('back', '戻る')])
  } else if (mode === 'map') {
    s =
      chart +
      '<div>' +
      head('汐見魚市場') +
      '<div class="legend"><b>▲ 現在地</b><strong>◆ 回収品</strong><b class="positive">◎ 出口</b></div>' +
      (g.roam
        ? '<p>散策中は戦闘と回収がありません。出撃すると、同じ位置にある黄色いケースを持ち帰れます。</p>'
        : '<p>黄色いケースを一品以上回収し、<b class="positive">搬出車</b>か<b class="positive">桟橋</b>で長押しして搬出。倒れると今回の荷を失います。</p>') +
      '<p>製氷機の蒸気で道路と製氷所の足音が紛れます。銃声は響きます。警備機の赤い線が黄色に変わったら、横へかわすか切り返しましょう。</p>' +
      '<p>' +
      (app.touch
        ? '左ドラッグで移動、外まで倒して走る。右で視点、射撃しながら照準、弾数タップで再装填。回収と搬出は長押し。'
        : 'WASD 移動　Shift 走る　C 低姿勢・滑走　Space 跳ぶ　マウス 視点　左 射撃　右 照準　R 再装填　Q 道具　E 長押しで回収・搬出　M 地図　Esc 中断') +
      '</p>' +
      '<small>' +
      (app.touch ? '横向き推奨。' : '視点を固定できない時はドラッグか矢印キー、F で射撃。') +
      '</small>' +
      action([primary('back', prev === 'play' ? '再開' : '戻る')]) +
      '</div>'
  } else if (mode === 'trail') {
    const marks = g.trail.marks
    s =
      '<div class="track">' +
      chart +
      '<div class="legend"><b>▲ 自分</b>' +
      (marks.some((m) => m.what === 'hurt') ? '<b class="negative">× 初被弾</b>' : '') +
      (g.casePoints ? '<strong>━ 回収後</strong>' : '') +
      (g.trail.path.some((p) => p.z >= 2.91) ? '<b>┄ 上階</b>' : '') +
      '</div></div>'
    s +=
      '<div class="events">' +
      head('今回の足取り <small id="readStep"></small>') +
      '<div id="review" aria-live="polite"></div>'
    s +=
      '<div class="timeline">' +
      marks
        .map(
          (m, i) => '<button data-step="' + i + '"><span>' + seconds(m) + '秒</span>' + m.label + '</button>',
        )
        .join('') +
      '</div>'
    s += action([primary('back', '戦果へ'), button('notes', '試遊メモを保存')]) + '</div>'
  } else if (mode === 'result') {
    const won = g.end === 'escaped'
    s =
      '<b class="' +
      (won ? 'positive' : 'negative') +
      '">' +
      (won ? g.cause + 'から脱出' : g.end === 'retreat' ? '自ら撤退' : g.cause + 'で停止') +
      '</b><h1>' +
      (won ? '生還' : '未帰還') +
      '</h1>'
    s +=
      '<p class="gain">' +
      (won ? '持ち帰り' : '失った荷') +
      '　<b>' +
      g.casePoints +
      ' 点</b></p><p>' +
      (lost(g).join('・') || '回収品なし') +
      '</p>'
    s +=
      '<small>' +
      fmt(g.time) +
      '　／　撃破 ' +
      g.downs +
      '　／　命中 ' +
      g.hits +
      '発 / ' +
      g.shots +
      '発</small>'
    // Lost cargo is eligible on the very next trip.
    const next = order(g, p)
    const news = []
    if (report?.unlock) news.push('デコイ解放　道具で選択できます')
    if (report?.beacon) news.push('灯台が復旧　光が港に戻りました')
    if (report?.newBest) news.push('最高搬出を更新')
    if (!report?.beacon && next)
      news.push(
        (!p.escapes ? '最寄りの品　' : lit(p) ? '未回収　' : '灯台の部品　') + next.area + 'に' + next.name,
      )
    s += '<p><strong>' + news.join('<br>') + '</strong></p>'
    if (app.volatile) s += saveStatus(app)
    s += action([
      primary(won ? 'next' : 'retry', won ? '次の出撃' : '再挑戦'),
      button('kit', tool(p.kit) + '　変更'),
      button('home', '港に戻る'),
    ])
    s += button('trail', svg('chart') + '今回の足取り', 'quiet')
  }
  el.hidden = !s
  el.innerHTML = s ? '<section class="sheet ' + el.className + '">' + s + '</section>' : ''
  el.scrollTop = 0
  if (mode === 'map') drawPlan($('plan'), g)
  if (mode === 'trail') showTrail(app, el)
}

function showTrail(app, el) {
  const { g } = app,
    { marks } = g.trail
  const canvas = $('plan'),
    buttons = [...el.querySelectorAll('[data-step]')]
  function focus(i) {
    const m = marks[i]
    if (!m) return
    app.review = i
    $('readStep').textContent = i + 1 + ' / ' + marks.length
    buttons.forEach((b, j) => b.setAttribute('aria-pressed', String(j === i)))
    const a = m.z > 0 ? '高さ ' + m.z.toFixed(1) + ' m' : '地上'
    const detail = m.what === 'found' ? m.label + '　+' + (m.points - marks[i - 1].points) + ' 点' : m.detail
    $('review').innerHTML =
      '<b>' +
      seconds(m) +
      ' 秒　' +
      text(detail) +
      '</b><div>' +
      a +
      '　体力 ' +
      m.hp +
      '　残弾 ' +
      m.ammo +
      '　携行 ' +
      m.points +
      ' 点</div>'
    const b = buttons[i],
      list = b.parentElement
    const row = b.offsetTop - list.offsetTop
    if (row < list.scrollTop) list.scrollTop = row
    else if (row + b.offsetHeight > list.scrollTop + list.clientHeight)
      list.scrollTop = row + b.offsetHeight - list.clientHeight
    drawPlan(canvas, g, i)
  }
  focus(app.review)
  buttons.forEach((b, i) => {
    b.onclick = () => focus(i)
    b.onkeydown = (e) => {
      const key = e.key
      if (key.startsWith('Arrow')) {
        e.preventDefault()
        const j = Math.min(
          buttons.length - 1,
          Math.max(0, i + (['ArrowRight', 'ArrowDown'].includes(key) ? 1 : -1)),
        )
        buttons[j].focus()
        focus(j)
      }
    }
  })
  canvas.onclick = (e) => focus(pinAt(canvas, marks, e.clientX, e.clientY, app.review))
}

export function downloadNotes(app) {
  const a = document.createElement('a')
  const url = URL.createObjectURL(
    new Blob([fieldNotes(app.g, app.review)], { type: 'text/markdown;charset=utf-8' }),
  )
  a.href = url
  a.download = '潮待ち-巡回' + app.g.phase + '-' + app.g.ticks + '.md'
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}
