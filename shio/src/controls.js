import { clamp } from './physics.js'
const touch =
  matchMedia('(pointer:coarse)').matches ||
  (navigator.maxTouchPoints > 0 && !matchMedia('(pointer:fine)').matches)
export function controls(canvas, app) {
  const keys = new Set(),
    one = new Set(),
    holds = new Map()
  const joystick = document.querySelector('#pad'),
    knob = joystick.querySelector('i')
  let crouch = false,
    aim = false,
    analog = [0, 0],
    lockedOnce = false
  const locked = () => document.pointerLockElement === canvas
  const play = () => app.mode === 'play'
  const setToggle = (key, state) => document.getElementById(key)?.setAttribute('aria-pressed', String(state))
  function centrePad() {
    analog = [0, 0]
    joystick.style.left = joystick.style.top = knob.style.transform = ''
  }
  const reset = () => {
    keys.clear()
    one.clear()
    holds.clear()
    centrePad()
    aim = false
    crouch = false
    setToggle('lower', false)
    setToggle('aim', false)
    document.querySelectorAll('.held').forEach((el) => el.classList.remove('held'))
  }
  function release() {
    lockedOnce = false
    reset()
    if (locked()) document.exitPointerLock?.()
  }
  function grab() {
    if (touch || locked()) return
    try {
      canvas.requestPointerLock?.()?.catch(() => app.say('右側をドラッグで視点移動　F で射撃'))
    } catch {
      app.say('ドラッグで視点移動　F で射撃')
    }
  }
  document.body.classList.toggle('touch', touch)
  document.addEventListener('pointerlockchange', () => {
    document.body.classList.toggle('locked', locked())
    if (locked()) {
      if (!play()) {
        release()
        return
      }
      lockedOnce = true
    } else if (lockedOnce && play()) {
      app.pause()
      app.escapeReleased = performance.now()
    }
  })
  const lost = () => {
    reset()
    if (play()) app.pause()
  }
  window.addEventListener('blur', lost)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) lost()
  })
  screen.orientation?.addEventListener('change', lost)
  window.addEventListener('contextmenu', (e) => e.preventDefault())
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.code !== 'ControlLeft' && !keys.has('ControlLeft')) return
    if (e.code === 'Escape') {
      if (!e.repeat && performance.now() - (app.escapeReleased || -500) > 220) app.back()
      e.preventDefault()
      return
    }
    if (!play()) {
      if (e.repeat) {
        if (e.code === 'Space' || e.code === 'Enter') e.preventDefault()
        return
      }
      if (e.code === 'KeyM' && ['map', 'home', 'result', 'trail'].includes(app.mode)) {
        e.preventDefault()
        ;['home', 'result'].includes(app.mode) ? app.map() : app.back()
        return
      }
      if (e.code === 'Enter' && !e.target.closest('button,input,select,summary')) app.primary()
      return
    }
    if (e.code === 'KeyM' || e.code === 'Tab') {
      e.preventDefault()
      if (!e.repeat) app.map()
      return
    }
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ControlLeft'].includes(e.code))
      e.preventDefault()
    if (!e.repeat) one.add(e.code)
    keys.add(e.code)
  })
  document.addEventListener('keyup', (e) => keys.delete(e.code))
  function look(dx, dy, scale) {
    if (!play()) return
    const p = app.g.p,
      v = app.profile.prefs.sensitivity * scale * (1 - 0.32 * p.ads)
    p.yaw += dx * v
    p.pitch = clamp(p.pitch - dy * v, -1.36, 1.36)
  }
  document.addEventListener('mousemove', (e) => {
    if (locked()) look(e.movementX, e.movementY, 0.00215)
  })
  // Pointer events only report the first button down and the last one up.
  // Under pointer lock both mouse buttons must work in either order.
  document.addEventListener('mousedown', (e) => {
    if (!play() || !locked()) return
    const code = e.button === 0 ? 'Shoot' : e.button === 2 ? 'Aim' : ''
    if (code) {
      keys.add(code)
      one.add(code)
      e.preventDefault()
    }
  })
  document.addEventListener('mouseup', (e) => {
    if (e.button === 0) keys.delete('Shoot')
    if (e.button === 2) keys.delete('Aim')
  })
  function down(e) {
    if (!play()) return
    const btn = e.target.closest('[data-hold]')
    if (e.target !== canvas && !btn) return
    const realTouch = e.pointerType !== 'mouse'
    if (!realTouch && locked()) return
    e.preventDefault()
    const { clientX: x, clientY: y } = e
    const action = btn?.dataset.hold || (realTouch && x < innerWidth * 0.43 ? 'move' : 'look')
    if (action === 'move' && [...holds.values()].some((h) => h.action === 'move')) return
    try {
      e.target.setPointerCapture(e.pointerId)
    } catch {}
    holds.set(e.pointerId, { action, x, y, lastX: x, lastY: y, btn, start: performance.now(), realTouch })
    if (btn) btn.classList.add('held')
    if (action === 'look' && !realTouch && e.button === 2) keys.add('Aim')
    if (action === 'move') {
      joystick.style.left = x + 'px'
      joystick.style.top = y + 'px'
    }
    if (action === 'Aim') {
      aim = !aim
      setToggle('aim', aim)
    }
    if (action === 'Low') {
      crouch = !crouch
      setToggle('lower', crouch)
    }
    if (['KeyR', 'KeyQ', 'Space', 'Shoot'].includes(action)) one.add(action)
  }
  document.addEventListener('pointerdown', down)
  document.addEventListener('pointermove', (e) => {
    const p = holds.get(e.pointerId)
    if (!p || !play() || locked()) return
    const x = e.clientX,
      y = e.clientY
    if (p.action === 'move') {
      const a = x - p.x,
        b = y - p.y,
        d = Math.hypot(a, b),
        f = Math.min(1, 44 / (d || 1))
      knob.style.transform = 'translate(' + a * f + 'px,' + b * f + 'px)'
      analog = d < 6 ? [0, 0] : [(a * f) / 41, (-b * f) / 41]
    }
    if (p.action === 'look' || p.action === 'Shoot')
      look(
        x - p.lastX,
        y - p.lastY,
        p.realTouch ? 3.15 / Math.max(410, Math.min(innerWidth, innerHeight * 1.65)) : 0.0045,
      )
    p.lastX = x
    p.lastY = y
  })
  function up(e) {
    const p = holds.get(e.pointerId)
    if (e.pointerType === 'mouse') {
      if (e.button === 0) keys.delete('Shoot')
      if (e.button === 2) keys.delete('Aim')
    }
    if (!p) return
    if (p.action === 'move') centrePad()
    if (
      !p.realTouch &&
      p.action === 'look' &&
      e.type === 'pointerup' &&
      e.button === 0 &&
      Math.hypot(e.clientX - p.x, e.clientY - p.y) < 5
    )
      one.add('Shoot')
    p.btn?.classList.remove('held')
    holds.delete(e.pointerId)
  }
  for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) document.addEventListener(k, up)
  const pressed = (code) => keys.has(code) || [...holds.values()].some((p) => p.action === code)
  function read(g) {
    const key = (k) => Number(keys.has(k)),
      p = g.p
    p.yaw += (key('ArrowRight') - key('ArrowLeft')) * 0.016
    p.pitch = clamp(p.pitch + (key('ArrowUp') - key('ArrowDown')) * 0.012, -1.36, 1.36)
    const input = {
      side: key('KeyD') - key('KeyA') + analog[0],
      forward: key('KeyW') - key('KeyS') + analog[1],
      jump: one.has('Space'),
      crouch: crouch || keys.has('KeyC') || keys.has('ControlLeft'),
      sprint: keys.has('ShiftLeft') || keys.has('ShiftRight') || analog[1] > 0.84,
      aim: aim || keys.has('Aim'),
      fire: pressed('Shoot') || keys.has('KeyF') || one.has('Shoot') || one.has('KeyF'),
      use: pressed('KeyE'),
      reload: one.has('KeyR'),
      kit: one.has('KeyQ'),
    }
    one.clear()
    return input
  }
  return { release, grab, read, touch, reset, locked }
}
