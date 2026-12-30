import * as T from 'three'
import { environment, makeGlow, point } from './world.js'
import { models } from './actors.js'
import { along, clamp, eyes, forward, trace } from './physics.js'
import { lit } from './locker.js'
import { rules } from './tuning.js'
export async function view(field, level, mobile, profile) {
  const renderer = new T.WebGLRenderer({ canvas: field, powerPreference: 'high-performance', alpha: false })
  renderer.autoClear = false
  const gl = renderer.getContext(),
    dbg = gl.getExtension('WEBGL_debug_renderer_info')
  const hardware = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : 'unknown'
  const slow = /swiftshader|llvmpipe/i.test(hardware)
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(57, 1, 0.045, 500)
  camera.layers.enable(1)
  const glow = makeGlow(scene),
    env = await environment(scene, level, renderer, glow)
  const actor = models(scene, renderer, glow, env.grain)
  const beams = Array.from({ length: 24 }, () => {
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.BufferAttribute(new Float32Array(6), 3))
    const line = new T.Line(
      geo,
      new T.LineBasicMaterial({ transparent: true, color: 0xffffff, depthWrite: false }),
    )
    line.frustumCulled = false
    line.visible = false
    scene.add(line)
    return line
  })
  const marks = Array.from({ length: 14 }, () => glow(0xff5b2e, 1, 0))
  let aspect = 1,
    low = true,
    scale = 1,
    lastNear = 0,
    active,
    lastTime = 0,
    sprint = 0,
    lean = 0
  function size(res = 1) {
    scale = res
    aspect = innerWidth / innerHeight
    const q = profile.prefs.quality
    low = q === 'low' || (q === 'auto' && (mobile || slow))
    // Explicit high quality supersamples where possible. Automatic resolution
    // can back off without paying a fixed multisample cost on a software GPU.
    const cap = (low ? (slow ? 672 : 1160) : q === 'high' ? 2560 : 2112) * scale
    const density = low ? devicePixelRatio : Math.max(devicePixelRatio, q === 'high' ? 1.5 : 1.22)
    const w = Math.floor(Math.min(innerWidth * density, cap, aspect * cap))
    renderer.setSize(Math.max(w, 1), Math.max(1, Math.round(w / aspect)), false)
    camera.aspect = aspect
  }
  size()
  function line(i, from, to, color, alpha) {
    const s = beams[i],
      a = s.geometry.attributes.position
    a.setXYZ(0, from.x, from.y, from.z)
    a.setXYZ(1, to.x, to.y, to.z)
    a.needsUpdate = true
    s.visible = true
    s.material.opacity = alpha
    s.material.color.setHex(color)
  }
  const to3 = (v) => point(v.x, v.y, v.z)
  const recent = []
  function event(e) {
    if (['shot', 'incoming', 'strike', 'down'].includes(e.what)) {
      recent.unshift(e)
      recent.length = Math.min(10, recent.length)
    }
  }
  function draw(g, atHome, time) {
    const p = g.p,
      prefs = profile.prefs
    const motion = prefs.motion
    if (active !== g) {
      active = g
      lastNear = sprint = lean = 0
      lastTime = time
    }
    const delta = Math.max(0, Math.min(time - lastTime, 0.19))
    lastTime = time
    const ease = 1 - Math.exp(-delta * 17)
    const speed = clamp(p.speed / 7, 0, 1)
    sprint += ((p.running ? speed : 0) - sprint) * ease
    lean += (clamp((p.dx * Math.cos(p.yaw) - p.dy * Math.sin(p.yaw)) * 0.17, -1, 1) - lean) * ease
    const aim = p.ads * p.ads * (3 - 2 * p.ads)
    const run = sprint * (1 - aim)
    const bob = motion * (1 - aim) * speed * (p.ground ? Math.sin(3.16 * p.step) * 0.019 : 0)
    const o = eyes(p)
    const drift = atHome ? Math.sin(time * 0.28) * 0.014 * motion : 0
    camera.position.set(o.x, o.z + bob - p.land * motion, -o.y)
    camera.rotation.order = 'YXZ'
    camera.rotation.set(
      p.pitch + g.kick,
      -p.yaw + drift,
      (-0.008 * run * Math.sin(p.step * 1.58) - (1 - aim) * (p.slide * 0.045 + lean * 0.016)) * motion,
    )
    const hfov = atHome ? 91 : 100 + run * 5 * motion - aim * 33
    camera.fov = (2 * Math.atan(Math.tan((hfov * Math.PI) / 360) / clamp(aspect, 1.18, 2.08)) * 180) / Math.PI
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    const near = 1 - trace(level, o, along(o, forward(p.yaw, p.pitch), 1.18))
    lastNear += ease * (near - lastNear)
    actor.update(g, time, low)
    beams.forEach((x) => (x.visible = false))
    marks.forEach((m) => (m.visible = false))
    let n = 0,
      j = 0
    for (const a of g.guards) {
      if (a.lock > 0 && a.fireAt && a.hp > 0) {
        const ep = eyes(a),
          f = trace(level, ep, a.fireAt)
        const last = to3(ep).lerp(to3(a.fireAt), Math.min(f, 0.965))
        const locked = a.lock <= rules.commit
        line(n++, to3(ep), last, locked ? 0xffe077 : 0xff4933, locked ? 0.98 : 0.73)
      }
    }
    for (const e of recent) {
      const age = g.time - e.time
      if (age < 0 || age > 0.22) continue
      if (e.what === 'shot' || e.what === 'incoming') {
        if (age > 0.068) continue
        const a =
          e.what === 'shot'
            ? new T.Vector3(0.156 * (1 - p.ads), -0.116, -0.78).applyMatrix4(camera.matrixWorld)
            : to3(e.at)
        const b = to3(e.to || e.end)
        line(n++, a, b, e.what === 'shot' ? 0xffe49b : 0xff5126, 0.98 * (1 - age / 0.07))
        const m = marks[j++]
        m.position.copy(b)
        m.visible = true
        m.scale.setScalar(0.69)
        m.material.color.set(0xffbd71)
        m.material.opacity = 0.9
      } else {
        const m = marks[j++]
        m.visible = true
        m.position.copy(to3(e.at))
        m.scale.setScalar(e.what === 'down' ? 2.65 : 1.32)
        m.material.color.set(e.what === 'down' ? 0xff6322 : 0xffe088)
        m.material.opacity = Math.max(0, 1 - age / 0.22)
      }
    }
    env.update(camera, g, time, low, lit(profile))
    renderer.setRenderTarget(null)
    renderer.clear()
    renderer.render(scene, camera)
    actor.drawHands(g, aspect, Number(atHome), time, prefs.motion, lastNear, aim, run, lean)
  }
  const v = new T.Vector3()
  function project(p, h = 0) {
    v.set(p.x, p.z + h, -p.y).project(camera)
    return { x: ((1 + v.x) * innerWidth) / 2, y: ((1 - v.y) * innerHeight) / 2, front: v.z < 1 && v.z > 0 }
  }
  return {
    draw,
    event,
    size,
    project,
    camera,
    hardware,
    renderer,
    reset() {
      recent.length = 0
    },
    get low() {
      return low
    },
    get scale() {
      return scale
    },
  }
}
