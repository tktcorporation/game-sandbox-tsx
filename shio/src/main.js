import level from '../data/level.json' with { type: 'json' }
import { dt } from './physics.js'
import { game, end, tick } from './simulation.js'
import { controls } from './controls.js'
import { load, save, settle } from './locker.js'
import { sound } from './sound.js'
import { homeText, panels, downloadNotes, $ } from './panels.js'
import { view } from './view.js'
import { hud } from './hud.js'

async function init() {
  let store
  try {
    store = localStorage
  } catch {}
  const profile = load(store),
    stack = []
  let toast,
    drawn = -Infinity,
    last = performance.now(),
    spare = 0,
    sequence = 0,
    runId,
    dirty = true,
    lastAudio = -1
  let avg = 16,
    stable = 0
  const session = Date.now().toString(36)
  const app = {
    profile,
    mode: 'loading',
    volatile: !store,
    say(text) {
      clearTimeout(toast)
      $('note').textContent = text
      $('note').classList.add('shown')
      toast = setTimeout(() => $('note').classList.remove('shown'), 2500)
    },
    back() {
      if (app.mode === 'play') app.pause()
      else if (app.mode === 'result') home()
      else if (stack.length) pop()
    },
    pause() {
      if (app.mode === 'play') push('pause')
    },
    map() {
      if (app.mode === 'play' || app.mode === 'home') push('map')
      else if (app.mode === 'result') command('trail')
    },
    primary() {
      if (app.mode === 'home') launch()
      else if (app.mode === 'pause') pop()
      else if (app.mode === 'result') launch(false, app.g.end !== 'escaped')
    },
  }
  const input = controls($('field'), app),
    audio = sound(app)
  app.touch = input.touch
  const v = await view($('field'), level, app.touch, profile),
    overlay = hud(app, v)
  function resize() {
    v.size()
    overlay.size()
    dirty = true
  }
  window.addEventListener('resize', resize)
  $('field').addEventListener('webglcontextlost', (e) => {
    e.preventDefault()
    app.pause()
    app.say('描画を中断しました')
  })
  $('field').addEventListener('webglcontextrestored', () => {
    dirty = true
  })
  function remember() {
    if (!store)
      try {
        store = localStorage
      } catch {}
    app.volatile = !save(profile, store)
    if ($('storage'))
      $('storage').textContent = app.volatile
        ? '端末に保存できません。ページを閉じるまで有効です。'
        : '保存しました'
    if ($('saveRetry')) $('saveRetry').hidden = !app.volatile
  }
  function setMode(m) {
    const prior = app.mode
    app.mode = m
    app.prev = stack.at(-1)
    document.body.dataset.mode = m
    dirty = true
    spare = 0
    last = performance.now()
    stable = 0
    $('note').classList.remove('shown')
    document.activeElement?.blur()
    if (m === 'play') {
      input.reset()
      input.grab()
    } else input.release()
    if (m === 'home') homeText(app)
    panels(app)
    if (prior === 'trail' && m === 'result') {
      $('panel').scrollTop = app.beforeTrail
      $('panel').querySelector('[data-cmd="trail"]').focus({ preventScroll: true })
    }
    if (prior === 'play' || m === 'play') audio.update(app.g, m === 'play')
    if (m === 'pause') $('panel').querySelector('.primary')?.focus({ preventScroll: true })
  }
  function push(m) {
    stack.push(app.mode)
    setMode(m)
  }
  function pop() {
    setMode(stack.pop() || 'home')
  }
  function home() {
    stack.length = 0
    app.g = game(level, { phase: profile.runs % 4 })
    v.reset()
    setMode('home')
  }
  function launch(roam = false, retry = false) {
    stack.length = 0
    const phase = retry ? app.g.phase : profile.runs % 4
    runId = session + '-' + ++sequence
    app.report = null
    app.g = game(level, {
      phase,
      kit: profile.kit,
      assist: profile.prefs.assist,
      roam,
      onEvent: (e) => {
        audio.event(e)
        overlay.event(e)
        v.event(e)
      },
    })
    overlay.reset()
    v.reset()
    setMode('play')
  }
  function finish() {
    stack.length = 0
    app.report = settle(app.g, profile, runId)
    const marks = app.g.trail.marks
    const inspect = marks.find((m) => m.what === (app.g.end === 'escaped' ? 'found' : 'hurt'))
    app.review = inspect ? marks.indexOf(inspect) : marks.length - 1
    if (app.report) remember()
    setMode('result')
  }
  function command(cmd) {
    audio.begin()
    audio.event({ what: 'click' })
    switch (cmd) {
      case 'deploy':
      case 'next':
        launch()
        break
      case 'roam':
        launch(true)
        break
      case 'retry':
        launch(false, true)
        break
      case 'pause':
        app.pause()
        break
      case 'back':
        app.back()
        break
      case 'trail':
        if (app.mode !== 'result') return
        app.beforeTrail = $('panel').scrollTop
        push('trail')
        break
      case 'notes':
        if (app.mode === 'trail') downloadNotes(app)
        break
      case 'abandon':
        if (app.g.roam) home()
        else {
          end(app.g, 'retreat', '撤退')
          finish()
        }
        break
      case 'home':
        home()
        break
      case 'save':
        remember()
        app.say(app.volatile ? '端末に保存できません。ページを開いたままお試しください。' : '保存しました')
        break
      case 'aid':
      case 'lure':
        if (cmd === 'lure' && !profile.escapes) return
        profile.kit = cmd
        remember()
        panels(app)
        break
      case 'kit':
      case 'map':
      case 'settings':
      case 'locker':
        push(cmd)
        break
    }
  }
  for (const [id, cmd] of Object.entries({
    locker: 'locker',
    browse: 'map',
    config: 'settings',
    deploy: 'deploy',
    equip: 'kit',
    roam: 'roam',
    mapButton: 'map',
    pauseButton: 'pause',
  })) {
    $(id).addEventListener('click', () => command(cmd))
  }
  $('panel').addEventListener('click', (e) => {
    const b = e.target.closest('[data-cmd]')
    if (b) command(b.dataset.cmd)
  })
  $('panel').addEventListener('input', (e) => {
    const key = e.target.dataset.pref
    if (!key) return
    const value = e.target.value
    profile.prefs[key] = key === 'quality' ? value : Number(value)
    if ($('read' + key)) $('read' + key).textContent = Math.round(100 * value) + '%'
    if (key === 'assist') app.g.assist = +value
    if (key === 'quality') resize()
    if (key === 'noise') {
      audio.update(app.g, false)
      audio.event({ what: 'click' })
    }
    remember()
  })
  document.addEventListener('keydown', (e) => {
    if (!e.repeat) audio.begin()
  })
  function draw(t) {
    const base = stack[0] || app.mode
    v.draw(app.g, base === 'home', base === 'home' ? t / 1000 : app.g.time)
    if (app.mode === 'play') overlay.draw(app.g)
    drawn = t
    dirty = false
  }
  function frame(t) {
    requestAnimationFrame(frame)
    const elapsed = clampFrame(t - last)
    last = t
    const playing = app.mode === 'play',
      home = app.mode === 'home'
    if (document.hidden) return
    if (playing) {
      spare += elapsed / 1000
      while (spare >= dt && !app.g.end) {
        tick(app.g, input.read(app.g))
        spare -= dt
      }
      if (app.g.end) finish()
      if (!v.hardware.match(/swiftshader|llvmpipe/i) && profile.prefs.quality === 'auto') {
        avg = 0.94 * avg + 0.06 * elapsed
        if (++stable > 80) {
          const goal = app.touch ? 27 : 19
          const s =
            avg > goal * 1.22
              ? Math.max(0.68, v.scale - 0.1)
              : avg < goal * 0.86
                ? Math.min(1, v.scale + 0.08)
                : v.scale
          if (v.scale !== s) v.size(s)
          stable = 0
        }
      }
    }
    if (t - lastAudio > 83) {
      audio.update(app.g, app.mode === 'play')
      lastAudio = t
    }
    if (dirty || playing || (home && t - drawn > 41)) draw(t)
  }
  function clampFrame(k) {
    return Math.max(0, Math.min(100, k))
  }
  if (typeof __SHIO_TEST__ !== 'undefined' && __SHIO_TEST__) {
    window.__study = {
      app,
      v,
      profile,
      step: (count, tape) => {
        for (let n = 0; n < count && app.mode === 'play'; n++) {
          let controls
          if (tape) {
            const [yaw, pitch, k] = tape[n]
            app.g.p.yaw = yaw
            app.g.p.pitch = pitch
            controls = k
          } else controls = input.read(app.g)
          tick(app.g, controls)
          if (app.g.ticks % 10 === 0) audio.update(app.g, true)
          if (app.g.end) finish()
        }
        draw(performance.now())
      },
      draw: () => draw(performance.now()),
    }
  }
  home()
  draw(performance.now())
  if (!(typeof __SHIO_TEST__ !== 'undefined' && __SHIO_TEST__ && window.__SHIO_MANUAL__))
    requestAnimationFrame(frame)
}
init().catch((e) => {
  console.error(e)
  $('waiting').textContent = '港を表示できません。WebGL 2 が使えるブラウザで開き直してください。'
})
