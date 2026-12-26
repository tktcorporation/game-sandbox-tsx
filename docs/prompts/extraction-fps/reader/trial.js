// Read only fields emitted by shio/src/trail.js. A memo is data, never HTML.
// Ignore free text including the player's personal comments and the CSV.
function observation(raw) {
  const lines = raw.replace(/^\uFEFF/, '').replaceAll('\r', '').split('\n## あとから書き足す観察', 1)[0].split('\n')
  if (lines[0] !== '# 潮待ち｜汐見魚市場　試遊メモ') return
  const run = lines[4]?.match(/^地形 ([AB])　／　巡回 ([0-3])　／　持ち込み (救急キット|デコイ)　／　(\d{1,8}\.\d\d) 秒$/)
  const end = lines[6]?.match(/^(生還|未帰還|撤退)（[^）]{1,20}）　(?:持ち帰り|失った荷)　.{1,80}　／　確定 (10|[0-9]) 点$/)
  const focus = lines[10]?.match(/^注目した時点　(\d{1,8}\.\d\d) 秒　(出撃|敵が発見|初被弾|水揚げ台帳|起動リレー|冷却セル|無線基板|信号弾|デコイ投擲|手当て完了|生還|未帰還|撤退)　/)
  if (!run || !end || !focus) return
  const [time, label] = focus.slice(1)
  const line = lines.slice(14).find(s => s.startsWith(`|${time}|${label}・`))
  if (!line || Number(time) > Number(run[4])) return
  const [, , , xyz, angle, hp, ammo, points, assist, tail] = line.split('|')
  if (tail !== '' || !/^-?\d{1,2}\.\d\d(, -?\d{1,2}\.\d\d){2}$/.test(xyz)
      || !/^-?\d{1,3}\.\d, -?\d{1,2}\.\d$/.test(angle)
      || !/^(?:100|\d{1,2})$/.test(hp) || !/^\d{1,2} \/ \d{1,2}$/.test(ammo)
      || !/^(?:10|\d)$/.test(points) || !/^(?:強|標準|オフ)$/.test(assist)) return
  return [
    `「潮待ち」の試遊記録　地形 ${run[1]}、巡回 ${run[2]}、${run[3]}、注目時の補正 ${assist}`,
    `${time} 秒に「${label}」。体力 ${hp}、装填 / 予備 ${ammo}、携行 ${points} 点。`,
    `足元（右, 海, 高さ）${xyz} m。水平, 仰角 ${angle} 度。海側が水平 0 度、右回りが正。`,
    `結末は ${run[4]} 秒で${end[1]}。確定 ${end[2]} 点。`,
    'この時点の直前を調べ、そこで違う行動を選んだ場合を比較してください。記録にない視線や本人の意図は推測で埋めないでください。',
  ].join('\n')
}

let pending = '', reading = 0
const fileInput = get('trial')
get('chooseTrial').onclick = () => fileInput.click()
fileInput.onchange = async () => {
  const file = fileInput.files[0]
  if (!file) return
  const id = ++reading
  fileInput.value = ''
  get('addTrial').hidden = true
  pending = ''
  get('fileStatus').textContent = '読み込んでいます…'
  try {
    const selected = file.size <= 512 * 1024 && observation(await file.text())
    if (id !== reading) return
    if (selected) {
      pending = selected
      get('fileStatus').textContent = selected
      get('addTrial').hidden = false
      return
    }
  } catch {}
  if (id === reading) get('fileStatus').textContent = '読み取れませんでした。「今回の足取り」から保存した試遊メモ（512 KB以下）を選んでください。'
}
get('addTrial').onclick = () => {
  if (!pending) return
  const m = get('memo')
  m.value = (m.value.trim() ? m.value + '\n\n' : '') + pending
  pending = ''
  count()
  m.focus()
  m.setSelectionRange(m.value.length, m.value.length)
  m.scrollTop = m.scrollHeight
  get('addTrial').hidden = true
  get('fileStatus').textContent = '条件に追記しました。上の欄で書き換えられます。'
}
