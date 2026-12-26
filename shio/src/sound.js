// The harbour is environmental sound, with no score. No remote audio or music.
import { distance, yawTo, eyes, pos, clear } from './physics.js'
import { compressor, nearPlant } from './guards.js'
export function sound(app) {
  let ctx,
    main,
    noise,
    motor,
    sea,
    rumble,
    prev = false
  const rollers = []
  function wheel() {
    const hiss = ctx.createBufferSource(),
      fan = ctx.createBiquadFilter()
    const engine = ctx.createOscillator(),
      whine = ctx.createGain()
    const volume = ctx.createGain(),
      cut = ctx.createBiquadFilter(),
      lr = ctx.createStereoPanner()
    hiss.buffer = noise
    hiss.loop = true
    fan.type = 'bandpass'
    fan.Q.value = 2.8
    volume.gain.value = 0
    engine.type = 'triangle'
    whine.gain.value = 0.112
    engine.connect(whine).connect(volume)
    hiss.connect(fan).connect(volume)
    cut.type = 'lowpass'
    volume.connect(cut).connect(lr).connect(main)
    engine.start()
    hiss.start(0, Math.random())
    return { fan, engine, volume, cut, lr }
  }
  // Keep a stable sound source per chassis. Distance is 3D, so a rover on
  // the walkway is also audible below it, filtered by the floor and rail.
  function rolling(g, playing, t) {
    for (let i = 0; i < Math.max(rollers.length, g.guards.length); i++) {
      const a = g.guards[i],
        d = a ? distance(a, g.p) : Infinity
      if (!playing || !a?.hp || !a.speed || d > 17) {
        rollers[i]?.volume.gain.setTargetAtTime(0, t, 0.063)
        continue
      }
      const { fan, engine, volume, cut, lr } = (rollers[i] ??= wheel())
      const pitch = a.type === 'rush' ? 174 : a.type === 'watch' ? 71 : 110
      const open = clear(g.level, eyes(g.p), pos(a, a.eye * 0.61))
      const turn = Math.sin(yawTo(g.p, a) - g.p.yaw)
      const rotation = 0.8 + 0.2 * Math.cos(a.steps * 11.5)
      const amplitude = (0.178 * (open ? 1 : 0.39) * rotation) / (1 + (d * 0.22) ** 2)
      volume.gain.setTargetAtTime(amplitude * Math.min(1, (17 - d) * 0.24), t, 0.053)
      engine.frequency.setTargetAtTime(pitch + a.speed * 23 + rotation * 13, t, 0.051)
      fan.frequency.setTargetAtTime(435 + pitch * 4 + a.speed * 186, t, 0.077)
      cut.frequency.setTargetAtTime(open ? 2880 : 410, t, 0.042)
      lr.pan.setTargetAtTime(turn * 0.92, t, 0.045)
    }
  }
  function begin() {
    if (!window.AudioContext) return
    if (ctx) {
      ctx.resume()?.catch(() => {})
      return
    }
    try {
      ctx = new AudioContext()
      main = ctx.createGain()
      main.gain.value = app.profile.prefs.noise
      main.connect(ctx.destination)
      noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate)
      const b = noise.getChannelData(0)
      for (let i = 0; i < b.length; i++) b[i] = Math.random() * 2 - 1
      function bed(freq, type) {
        const node = type ? ctx.createOscillator() : ctx.createBufferSource(),
          f = ctx.createBiquadFilter(),
          gain = ctx.createGain()
        f.type = 'lowpass'
        f.frequency.value = freq
        if (type) {
          node.type = type
          node.frequency.value = freq
        } else {
          node.buffer = noise
          node.loop = true
        }
        gain.gain.value = 0.0001
        node.connect(f).connect(gain).connect(main)
        node.start()
        return gain.gain
      }
      sea = bed(620)
      motor = bed(1150)
      rumble = bed(70, 'triangle')
    } catch {
      ctx = null
    }
  }
  function pulse(freq, tail, len, amp, type = 'sine', delay = 0, where = null) {
    if (!ctx || !app.profile.prefs.noise || document.hidden) return
    const tm = ctx.currentTime + delay,
      src = type === 'noise' ? ctx.createBufferSource() : ctx.createOscillator(),
      gain = ctx.createGain()
    let start = src,
      pan = 0
    if (type === 'noise') {
      src.buffer = noise
      start = ctx.createBiquadFilter()
      start.type = 'bandpass'
      src.connect(start)
    } else src.type = type
    const p = app.g?.p
    if (p && where) {
      amp /= 1 + distance(p, where) * 0.085
      pan = Math.sin(yawTo(p, where) - p.yaw) * 0.91
      if (!clear(app.g.level, eyes(p), pos(where, 0.15))) amp *= 0.58
    }
    start.frequency.setValueAtTime(freq, tm)
    start.frequency.exponentialRampToValueAtTime(tail, tm + len)
    gain.gain.setValueAtTime(0.0001, tm)
    gain.gain.exponentialRampToValueAtTime(Math.max(0.001, amp), tm + 0.004)
    gain.gain.exponentialRampToValueAtTime(0.0001, tm + len)
    const lr = ctx.createStereoPanner()
    lr.pan.value = pan
    start.connect(gain).connect(lr).connect(main)
    if (type === 'noise') src.start(tm, Math.random())
    else src.start(tm)
    src.stop(tm + len + 0.016)
  }
  function event(e) {
    if (!ctx) return
    const p = e.at
    switch (e.what) {
      case 'shot':
        pulse(2170, 320, 0.24, 0.8, 'noise')
        pulse(223, 48, 0.22, 0.46, 'triangle')
        pulse(496, 103, 0.076, 0.16, 'sawtooth')
        pulse(437, 225, 0.43, 0.11, 'noise', 0.084)
        break
      case 'step':
        pulse(e.floor === 'metal' ? 231 : 112, 48, 0.143, e.land ? 0.27 : 0.14, 'triangle')
        pulse(e.floor === 'wet' ? 4200 : 1710, 750, 0.177, 0.11, 'noise', 0.018)
        break
      case 'spot':
        pulse(410, 710, 0.22, 0.21, 'triangle', 0, p)
        break
      case 'listen':
        pulse(511, 288, 0.197, 0.12, 'sine', 0, p)
        break
      case 'warn':
        pulse(327, 1233, 0.57, 0.32, 'sawtooth', 0, p)
        pulse(288, 860, 0.45, 0.23, 'sine', 0.11, p)
        break
      case 'commit':
        pulse(2423, 1680, 0.093, 0.26, 'triangle', 0, p)
        pulse(3710, 610, 0.109, 0.15, 'noise', 0, p)
        break
      case 'incoming':
        pulse(132, 39, 0.43, 0.62, 'sawtooth', 0, p)
        pulse(2756, 443, 0.22, 0.84, 'noise', 0, p)
        break
      case 'hurt':
        pulse(153, 51, 0.32, 0.45, 'triangle')
        pulse(1024, 138, 0.24, 0.62, 'noise')
        break
      case 'down':
        pulse(923, 170, 0.39, 0.36, 'square', 0, p)
        pulse(814, 62, 0.72, 0.93, 'noise', 0.018, p)
        break
      case 'strike':
        pulse(e.critical ? 2110 : 1190, 440, 0.133, 0.12, 'sine')
        break
      case 'break':
        pulse(3047, 935, 0.35, 0.28, 'noise', 0, p)
        break
      case 'load':
      case 'loaded':
      case 'working':
        pulse(411, 192, 0.14, 0.23, 'noise')
        pulse(970, 310, 0.075, 0.13, 'triangle', 0.081)
        break
      case 'found':
      case 'healed':
        pulse(593, 1174, 0.31, 0.16, 'sine')
        pulse(1672, 1520, 0.22, 0.055, 'sine', 0.12)
        break
      case 'heal':
      case 'toss':
        pulse(1750, 690, 0.48, 0.14, 'noise')
        break
      case 'ping':
        pulse(1550, 436, 0.22, 0.27, 'sine', 0, p)
        pulse(1900, 234, 0.4, 0.6, 'noise', 0, p)
        break
      case 'end':
        pulse(e.outcome === 'escaped' ? 431 : 290, e.outcome === 'escaped' ? 966 : 44, 0.7, 0.17, 'triangle')
        break
      case 'click':
        pulse(590, 250, 0.083, 0.11, 'triangle')
        pulse(1260, 430, 0.11, 0.14, 'noise')
        break
    }
  }
  function update(g, playing) {
    if (!ctx) return
    const t = ctx.currentTime
    rolling(g, playing && app.profile.prefs.noise > 0, t)
    const on = playing && compressor(g.time).on
    const volume = playing ? (nearPlant(g.p) ? 1 : 0.32) : 0
    if (on && !prev) pulse(128, 28, 0.65, 0.21, 'triangle')
    prev = on
    main.gain.setTargetAtTime(document.hidden ? 0 : app.profile.prefs.noise, t, 0.04)
    motor.setTargetAtTime(on ? 0.31 * volume : 0.0001, t, 0.23)
    rumble.setTargetAtTime(on ? 0.103 * volume : 0.0001, t, 0.18)
    sea.setTargetAtTime((0.025 + 0.018 * Math.sin(t * 0.74)) * (playing ? 1 : 0.46), t, 0.25)
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) ctx?.suspend()?.catch(() => {})
    else ctx?.resume()?.catch(() => {})
  })
  return { begin, event, update }
}
