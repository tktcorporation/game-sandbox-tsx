import { distance, turn, yawTo, eyes, pos, clear, clamp } from './physics.js'
import { compressor, distracted, nearPlant } from './guards.js'
import { types, rules } from './tuning.js'
import { $ } from './panels.js'
import { lit, order, needed } from './locker.js'
const show = (id, yes) => ($(id).hidden = !yes)
const set = (node, word) => {
  if (node.textContent !== word) node.textContent = word
}
const gold = '#ffca5e',
  mint = '#82ffe1',
  alert = '#ff7150'
export function hud(app, view) {
  const ctx = $('guides').getContext('2d')
  const screen = $('guides')
  const dpr = Math.min(1.6, devicePixelRatio)
  let w,
    h,
    markers = [],
    labelUntil = 0,
    tip = '',
    hit = 0,
    kill = 0,
    injury = 0
  function size() {
    w = innerWidth
    h = innerHeight
    screen.width = w * dpr
    screen.height = h * dpr
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  }
  size()
  function hint(text, span) {
    tip = text
    labelUntil = app.g.time + span
  }
  function reset() {
    markers = []
    injury = hit = kill = 0
    const next = order(app.g, app.profile)
    hint(
      app.g.roam
        ? '散策中　　敵・回収・記録なし'
        : !app.profile.escapes
          ? '競り場の黄色いケースへ' + (app.touch ? '' : '　　E 長押しで回収')
          : next
            ? next.area + '　' + next.name + '　／　一品から搬出可'
            : '一品から搬出可　／　最高 ' + app.profile.best + '点',
      3.6,
    )
  }
  function event(e) {
    const g = app.g
    if (e.what === 'strike') {
      hit = e.time + 0.144
      markers.push(e)
      if (e.down) kill = e.time + 0.32
    } else if (e.what === 'found') {
      const left = needed(g, app.profile)
      const radio = g.cases.find((c) => c.id === 'radio')
      const bonus =
        !lit(app.profile) && !left.length
          ? '帰還で灯台が復旧します'
          : g.casePoints === e.value && !radio.got
            ? '搬出可能　／　奥の無線基板は' + radio.value + '点'
            : '搬出車か桟橋で持ち帰れます'
      hint(e.name + '　+' + e.value + ' 点\n' + bonus, 3.1)
    } else if (e.what === 'hurt') {
      injury = e.time + 0.51
    } else if (e.what === 'down') hint(e.kind + '　停止', 1.2)
    else if (e.what === 'tip') hint(e.text, 1.1)
    else if (e.what === 'healed') hint('体力回復', 1)
    else if (e.what === 'ping') hint('デコイ作動', 0.7)
  }
  function caption(text, x, y, c = '#fff', bold = 14) {
    ctx.font = 'bold ' + bold + 'px system-ui,sans-serif'
    ctx.textAlign = 'center'
    ctx.lineWidth = 4
    ctx.strokeStyle = '#071724d4'
    ctx.lineJoin = 'round'
    ctx.strokeText(text, x, y)
    ctx.fillStyle = c
    ctx.fillText(text, x, y)
  }
  function pointer(item, exit, goal = false) {
    const g = app.g,
      d = Math.round(distance(item, g.p)),
      v = view.project(item, exit ? 1.35 : 1.03)
    const color = exit ? mint : gold
    const visible = exit || clear(g.level, eyes(g.p), pos(item, 0.34))
    if (!visible && !goal) return
    const name = visible ? item.name + '  ' + d + 'm' : item.area
    const left = turn(yawTo(g.p, item) - g.p.yaw) < 0
    const off = !v.front || v.x < 76 || v.x > w - 76 || v.y < 20 || v.y > h * 0.82
    if (off) {
      if (!exit && !goal) return
      const x = left ? 73 : w - 73
      caption(
        (left ? '‹  ' : '') + name + (left ? '' : '  ›'),
        x,
        h * (item.id === 'van' ? 0.34 : 0.43),
        color,
        14,
      )
      return
    }
    // A single bearing identifies the building. A case glyph needs line of sight.
    if (!visible) {
      caption('⌄  ' + name, v.x, Math.max(92, h * 0.235), color, 14)
      return
    }
    const x = v.x,
      y = clamp(v.y, 93, h - 90)
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(Math.PI * 0.25)
    ctx.fillStyle = '#081826c9'
    ctx.strokeStyle = color
    ctx.lineWidth = 2
    ctx.fillRect(-6, -6, 12, 12)
    ctx.strokeRect(-6, -6, 12, 12)
    ctx.restore()
    if (exit || d < 15 || !g.casePoints) caption(name, x, y - 17, color)
  }
  function draw(g) {
    const p = g.p,
      t = g.time,
      sm = h < 540 || w < 650
    ctx.clearRect(0, 0, w, h)
    document.body.classList.toggle('roam', g.roam)
    const zone = nearPlant(p),
      state = compressor(t)
    set($('held'), g.roam ? '散策' : g.casePoints + ' 点　/　' + g.cases.filter((s) => s.got).length + ' 品')
    $('compressor').classList.toggle('on', state.on && zone)
    set(
      $('compressor').lastChild,
      (state.on ? (zone ? '足音減衰' : '製氷中') : '製氷まで') + ' ' + Math.ceil(state.remaining) + '秒',
    )
    const item = g.focus
    const action = item && !g.roam,
      req = action && (!item.exit || g.casePoints)
    show('focus', action || g.heal)
    if (g.heal || action) {
      set($('focus').children[0], g.heal ? '回復中' : item.name + (item.exit ? '' : '　' + item.value + '点'))
      set(
        $('focus').children[1],
        g.heal
          ? ''
          : !req
            ? '一品必要'
            : (app.touch ? '' : 'E ') + (item.exit ? '長押しで搬出' : '長押しで回収'),
      )
      $('focus').lastChild.style.width = (g.heal ? 1 - g.heal / 0.65 : g.use) * 100 + '%'
    }
    show('use', req && !g.heal)
    if (req) set($('use'), item.exit ? '搬出' : '回収')
    show('onboard', t < labelUntil && !action && !g.heal && p.ads < 0.7)
    set($('onboard'), tip)
    set($('health').querySelector('b'), String(g.health))
    $('health').style.setProperty('--hp', g.health + '%')
    $('health').style.setProperty('--color', g.health <= 35 ? alert : mint)
    const kit = g.kit === 'aid' ? '救急' : 'デコイ'
    set($('qkey'), g.used ? kit + ' 使用済み' : 'Q　' + kit)
    set($('useKit'), kit)
    $('useKit').disabled = g.used
    $('ammo').classList.toggle('loading', g.reload > 0)
    set($('ammo').children[0], g.reload ? '再装填' : String(g.ammo).padStart(2, '0'))
    set($('ammo').children[1], g.reload ? g.reload.toFixed(1) : '/ ' + g.reserve)
    $('aiming').classList.toggle('ads', p.ads > 0.84)
    $('aiming').style.setProperty(
      '--spread',
      6 + Math.max(g.weaponTime, 0) * 56 + Math.min(4, p.speed * 0.57) + 'px',
    )
    if (!g.roam && p.ads < 0.7) {
      if (g.casePoints) for (const e of g.exits) if (e !== item) pointer(e, true)
      const goal = g.casePoints ? null : order(g, app.profile)
      if (!item)
        for (const c of g.cases) {
          if (!c.got && (distance(p, c) < 18 || c === goal)) pointer(c, false, c === goal)
        }
    }
    for (const a of g.guards) {
      if (!a.hp || !(a.lock || a.flinch || a.hear || a.seen)) continue
      const v = view.project(a, a.eye + 0.57)
      if (!clear(g.level, eyes(p), eyes(a))) continue
      if (v.front && v.x > 10 && v.x < w - 10 && v.y >= 0) {
        if (a.lock)
          caption(a.lock > rules.commit ? '!' : '!!', v.x, v.y - 11, a.lock > rules.commit ? alert : gold, 22)
        else if (distracted(a)) {
          ctx.save()
          ctx.translate(v.x, v.y - 11)
          ctx.lineWidth = 2.3
          ctx.shadowColor = '#081826'
          ctx.shadowBlur = 4
          ctx.strokeStyle = mint
          for (let i = -2; i <= 2; i++) {
            const b = i === 0 ? 10 : Math.abs(i) === 1 ? 6 : 3
            ctx.beginPath()
            ctx.moveTo(i * 4, -b)
            ctx.lineTo(i * 4, b)
            ctx.stroke()
          }
          ctx.restore()
        } else if (a.hear && !a.seen) caption('?', v.x, v.y - 3, gold, 18)
        if (a.flinch || a.lock) {
          ctx.fillStyle = '#061319'
          ctx.fillRect(v.x - 24, v.y - 5, 48, 5)
          ctx.fillStyle = a.lock ? alert : gold
          ctx.fillRect(v.x - 23, v.y - 4, (46 * a.hp) / types[a.type].health, 3)
        }
      } else if (a.lock) arc(a, p, '#ffb254', 2)
    }
    if (t < injury) {
      const f = (injury - t) / 0.51
      const grad = ctx.createRadialGradient(w / 2, h / 2, h * 0.25, w / 2, h / 2, 0.55 * Math.hypot(w, h))
      grad.addColorStop(0, 'rgba(217,51,16,0)')
      grad.addColorStop(1, 'rgba(217,51,16,' + f * 0.86 + ')')
      ctx.fillStyle = grad
      ctx.fillRect(0, 0, w, h)
      arc(g.lastHit.at, p, alert, 5)
    }
    for (const e of markers) {
      const age = t - e.time
      if (age > 0.54) continue
      const v = view.project(e.at)
      if (!v.front) continue
      ctx.globalAlpha = clamp(1.3 - age * 2.1, 0, 1)
      caption(
        String(e.damage),
        v.x + 23 + age * 47,
        v.y - 9 - age * 69,
        e.critical ? gold : '#fff',
        e.critical ? 18 : 15,
      )
      ctx.globalAlpha = 1
    }
    if (markers.length && t - markers[0].time > 0.54) markers.shift()
    if (t < hit || t < kill) {
      ctx.save()
      ctx.translate(w / 2, h / 2)
      ctx.rotate(Math.PI / 4)
      ctx.strokeStyle = t < kill ? alert : '#fff'
      ctx.lineWidth = t < kill ? 3.4 : 2
      for (let i = 0; i < 4; i++) {
        ctx.rotate(Math.PI * 0.5)
        ctx.beginPath()
        ctx.moveTo(8, 0)
        ctx.lineTo(t < kill ? 22 : 15, 0)
        ctx.stroke()
      }
      ctx.restore()
    }
  }
  function arc(target, p, color, width) {
    const a = turn(yawTo(p, target) - p.yaw) - Math.PI / 2
    ctx.beginPath()
    ctx.arc(w / 2, h / 2, Math.min(h * 0.18, 91), a - 0.34, a + 0.34)
    ctx.strokeStyle = color
    ctx.lineWidth = width
    ctx.stroke()
  }
  return { size, reset, draw, event }
}
