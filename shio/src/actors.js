import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { point } from './world.js'
import { types, rifle, rules, lure as decoyRules } from './tuning.js'
import { distracted } from './guards.js'
import { coating } from './coating.js'
const group = (parent) => {
  const g = new T.Group()
  parent.add(g)
  return g
}
const materials = new Map()
function material(c) {
  if (!materials.has(c)) {
    const m =
      c[0] === '!'
        ? new T.MeshBasicMaterial({ color: c.slice(1) })
        : new T.MeshPhongMaterial({ color: c, shininess: 18, specular: 0x35322e })
    materials.set(c, m)
  }
  return materials.get(c)
}
function mesh(p, g, c, x, y, z) {
  const m = new T.Mesh(g, material(c))
  p.add(m)
  m.position.set(x, y, z)
  return m
}
function bx(p, c, x, y, z, w, h, d, r = 0) {
  const g =
    r && (!p.userData.simple || r > 0.043)
      ? new RoundedBoxGeometry(w, h, d, 1, r)
      : new T.BoxGeometry(w, h, d)
  return mesh(p, g, c, x, y, z)
}
function tube(p, c, x, y, z, r, len, axis = 'z', n = 12) {
  if (p.userData.simple) n = Math.min(n, 8)
  const m = mesh(p, new T.CylinderGeometry(r, r, len, n), c, x, y, z)
  if (axis === 'z') m.rotation.x = Math.PI / 2
  if (axis === 'x') m.rotation.z = Math.PI / 2
  return m
}
// Bake static parts into a handful of draws without flattening animated joints.
function bake(g, grain) {
  const batches = { lit: [], plain: [] }
  for (const m of g.children.slice()) {
    if (!m.isMesh) continue
    m.updateMatrix()
    const b = (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()).applyMatrix4(m.matrix)
    let n = b.getAttribute('position').count
    b.deleteAttribute('uv')
    const data = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) m.material.color.toArray(data, i * 3)
    b.setAttribute('color', new T.BufferAttribute(data, 3))
    batches[m.material.isMeshBasicMaterial ? 'lit' : 'plain'].push(b)
    g.remove(m)
    m.geometry.dispose()
  }
  for (const [k, v] of Object.entries(batches)) {
    if (!v.length) continue
    const material =
      k === 'plain'
        ? new T.MeshPhongMaterial({ vertexColors: true, specular: 0x272929, shininess: 24 })
        : new T.MeshBasicMaterial({ vertexColors: true })
    if (grain && k === 'plain') coating(material, grain)
    const merged = new T.Mesh(mergeGeometries(v), material)
    g.add(merged)
    for (const b of v) b.dispose()
  }
}
const graphite = '#303433',
  rubber = '#121717',
  metal = '#595f5a',
  olive = '#b5b8a3',
  dark = '#344552',
  moss = '#1d434b',
  alum = '#9c9a88',
  brass = '#eea834',
  yellow = '#c78232'
function gear(model, grain) {
  const g = group(model)
  // Fore-end, casing, cooling fins, separate latch, cable duct and optics.
  bx(g, graphite, 0, 0, -0.069, 0.105, 0.122, 0.426, 0.017)
  bx(g, olive, 0, 0, -0.318, 0.097, 0.119, 0.253, 0.016)
  bx(g, metal, 0, 0.065, -0.149, 0.066, 0.017, 0.51, 0.006)
  bx(g, graphite, 0, -0.064, -0.309, 0.086, 0.019, 0.22, 0.004)
  bx(g, moss, 0, -0.087, -0.116, 0.097, 0.09, 0.14, 0.012)
  bx(g, rubber, 0, -0.174, -0.117, 0.063, 0.135, 0.096, 0.008).rotation.x = -0.14
  for (const s of [-1, 1]) {
    bx(g, rubber, s * 0.053, 0.001, -0.06, 0.013, 0.06, 0.24, 0.005)
    bx(g, olive, s * 0.058, 0.003, -0.072, 0.011, 0.052, 0.18, 0.004)
    bx(g, metal, s * 0.051, 0.042, -0.089, 0.01, 0.015, 0.286, 0.003)
    bx(g, brass, s * 0.059, 0.02, -0.112, 0.006, 0.008, 0.095, 0.002)
    for (let i = 0; i < 8; i++) {
      bx(g, rubber, s * 0.048, 0.019, -0.428 + 0.021 * i, 0.004, 0.028, 0.012, 0.002).rotation.x = 0.25
    }
    for (const z of [-0.153, 0.008]) {
      tube(g, metal, s * 0.063, 0.004, z, 0.007, 0.008, 'x')
      tube(g, rubber, s * 0.067, 0.004, z, 0.0038, 0.002, 'x', 6)
    }
  }
  for (let i = 0; i < 25; i++) bx(g, graphite, 0, 0.079, 0.091 - 0.021 * i, 0.078, 0.016, 0.014, 0.003)
  // Open reflex frame with chamfered guards
  bx(g, rubber, 0, 0.09, -0.074, 0.1, 0.018, 0.123, 0.005)
  bx(g, olive, 0, 0.102, -0.068, 0.111, 0.024, 0.092, 0.005)
  for (const s of [-1, 1]) {
    bx(g, graphite, s * 0.052, 0.153, -0.08, 0.011, 0.092, 0.067, 0.003)
    bx(g, metal, s * 0.044, 0.199, -0.08, 0.01, 0.028, 0.067, 0.003).rotation.z = s * 0.62
    tube(g, graphite, s * 0.063, 0.124, -0.081, 0.021, 0.031, 'x')
    tube(g, moss, s * 0.078, 0.124, -0.081, 0.017, 0.01, 'x')
  }
  bx(g, graphite, 0, 0.209, -0.08, 0.079, 0.013, 0.067, 0.004)
  bx(g, metal, 0, 0.105, -0.017, 0.073, 0.015, 0.033, 0.004)
  bx(g, rubber, 0, 0.107, 0.002, 0.033, 0.01, 0.005, 0.001)
  tube(g, metal, 0, 0.009, -0.472, 0.033, 0.081)
  tube(g, graphite, 0, 0.009, -0.557, 0.029, 0.14)
  for (let i = 0; i < 6; i++) tube(g, metal, 0, 0.009, -0.51 - 0.018 * i, 0.032, 0.006)
  bx(g, dark, 0, -0.022, 0.146, 0.091, 0.108, 0.124, 0.012)
  bx(g, metal, 0, 0.036, 0.128, 0.11, 0.039, 0.033, 0.008)
  // Reinforced sleeve and grasp
  const sleeve = bx(g, moss, -0.204, -0.224, -0.136, 0.156, 0.148, 0.424, 0.038)
  sleeve.rotation.set(-0.53, -0.6, -0.1)
  for (let i = 0; i < 6; i++) {
    const cuff = bx(
      g,
      i === 5 ? rubber : dark,
      -0.143 + i * 0.009,
      -0.16 + i * 0.008,
      -0.224 - i * 0.012,
      0.152,
      0.14,
      0.032,
      0.012,
    )
    cuff.rotation.set(-0.53, -0.6, 0.1)
  }
  bx(g, graphite, -0.078, -0.088, -0.315, 0.124, 0.117, 0.141, 0.032).rotation.x = -0.4
  for (let i = 0; i < 4; i++) {
    const z = -0.388 + i * 0.031
    bx(g, rubber, -0.021, -0.089, z, 0.119, 0.046, 0.029, 0.01)
    bx(g, dark, 0.035, -0.061, z, 0.036, 0.064, 0.028, 0.012).rotation.z = 0.08
  }
  bx(g, dark, -0.073, -0.011, -0.334, 0.05, 0.058, 0.146, 0.02).rotation.x = -0.27
  bx(g, metal, -0.077, 0.005, -0.33, 0.047, 0.017, 0.041, 0.007)
  // Amber safety catch, wrist braid, glove thumb joints, side charging handle
  for (let j = 0; j < 8; j++) {
    bx(
      g,
      j === 6 ? yellow : rubber,
      -0.154 + j * 0.006,
      -0.17 + j * 0.004,
      -0.21 - j * 0.006,
      0.155,
      0.13,
      0.013,
      0.005,
    ).rotation.set(-0.53, -0.6, 0.1)
  }
  bx(g, rubber, -0.097, -0.031, -0.33, 0.035, 0.059, 0.073, 0.013).rotation.x = -0.28
  bx(g, graphite, -0.085, -0.02, -0.279, 0.04, 0.068, 0.079, 0.016).rotation.x = 0.55
  for (const s of [-1, 1]) {
    bx(g, graphite, s * 0.064, 0.011, -0.081, 0.003, 0.023, 0.094, 0.001)
    bx(g, brass, s * 0.054, -0.004, -0.253, 0.019, 0.105, 0.035, 0.006)
    // Knurled turret, fasteners, split front ring and factory witness marks.
    tube(g, alum, s * 0.084, 0.124, -0.081, 0.013, 0.005, 'x', 20)
    tube(g, rubber, s * 0.087, 0.124, -0.081, 0.009, 0.004, 'x', 12)
    bx(g, metal, s * 0.09, 0.124, -0.081, 0.003, 0.002, 0.014).rotation.x = 0.52
    for (let j = 0; j < 10; j++) {
      const a = (j * Math.PI) / 5
      bx(
        g,
        metal,
        s * 0.075,
        0.124 + 0.017 * Math.sin(a),
        -0.081 + 0.017 * Math.cos(a),
        0.014,
        0.002,
        0.003,
      ).rotation.x = -a
    }
    for (const y of [0.143, 0.19]) {
      tube(g, rubber, s * 0.052, y, -0.046, 0.0037, 0.002)
      tube(g, alum, s * 0.052, y, -0.045, 0.0017, 0.002, 'z', 6)
    }
    bx(g, moss, s * 0.052, 0.168, -0.047, 0.006, 0.026, 0.006, 0.002)
    bx(g, '!#f0cf96', s * 0.052, 0.159, -0.043, 0.004, 0.0019, 0.002)
    bx(g, metal, s * 0.04, 0.106, -0.02, 0.008, 0.015, 0.036, 0.003)
    for (let j = 0; j < 4; j++)
      bx(g, j === 3 ? yellow : alum, s * 0.056, 0.167 + j * 0.005, -0.085, 0.003, 0.002, 0.026)
  }
  for (let i = 0; i < 7; i++)
    bx(g, i === 4 ? yellow : metal, -0.024 + i * 0.008, 0.209, -0.046, 0.005, 0.004, 0.003, 0.001)
  // Overlapping pads and stitch lines on the glove, and a band on the wrist.
  for (let i = 0; i < 5; i++) {
    bx(g, dark, -0.116, -0.052 - i * 0.012, -0.341, 0.015, 0.009, 0.064, 0.003).rotation.z = 0.22
    bx(g, moss, -0.087, -0.012 - i * 0.009, -0.273, 0.04, 0.005, 0.01, 0.002).rotation.x = 0.4
  }
  for (let i = 0; i < 9; i++) {
    const t = i * 0.009
    bx(
      g,
      '#967a52',
      -0.111 - t * 0.42,
      -0.102 - t * 0.52,
      -0.262 + t * 0.66,
      0.01,
      0.002,
      0.003,
    ).rotation.set(-0.4, -0.56, 0.12)
  }
  bx(g, '#9b7348', 0.027, -0.201, 0.02, 0.107, 0.116, 0.219, 0.025).rotation.x = 0.41
  bx(g, rubber, 0.047, -0.162, 0.04, 0.107, 0.091, 0.166, 0.029).rotation.x = 0.27
  for (let j = 0; j < 4; j++) bx(g, graphite, 0.004, -0.115 - j * 0.019, -0.032, 0.089, 0.021, 0.062, 0.007)
  bx(g, rubber, 0, 0.001, 0.22, 0.12, 0.12, 0.065, 0.018)
  bx(g, metal, 0, 0.056, 0.207, 0.139, 0.027, 0.103, 0.01)
  bx(g, graphite, 0, 0.057, 0.261, 0.098, 0.014, 0.009, 0.002)
  for (let j = 0; j < 10; j++)
    bx(g, j === 4 || j === 5 ? yellow : metal, -0.039 + j * 0.0086, 0.057, 0.266, 0.004, 0.008, 0.002)
  bake(g, grain)
  const cell = group(model),
    lever = group(model)
  bx(cell, graphite, 0, -0.134, -0.108, 0.084, 0.18, 0.111, 0.016)
  bx(cell, moss, 0, -0.211, -0.108, 0.091, 0.042, 0.122, 0.006)
  for (let i = 0; i < 3; i++) bx(cell, yellow, 0, -0.156 + i * 0.015, -0.108, 0.086, 0.005, 0.107)
  for (const s of [-1, 1]) {
    tube(lever, rubber, s * 0.05, 0.06, 0.039, 0.013, 0.053, 'x')
    tube(lever, olive, s * 0.087, 0.06, 0.039, 0.012, 0.022, 'x')
    for (let k = 0; k < 4; k++)
      tube(lever, k === 0 ? yellow : metal, s * (0.08 + k * 0.005), 0.06, 0.039, 0.013, 0.002, 'x')
  }
  bake(cell, grain)
  bake(lever, grain)
  const lamps = []
  for (let j = 0; j < 4; j++) {
    const band = group(model)
    bx(band, '!#58d5c1', -0.067, 0.011, -0.113 + j * 0.021, 0.004, 0.014, 0.014, 0.001)
    bx(band, '!#58d5c1', -0.011 + j * 0.007, 0.107, 0.005, 0.005, 0.004, 0.003, 0.001)
    bake(band)
    const m = band.children[0].material
    lamps.push(m)
  }
  const flash = bx(model, '!#ffedb0', 0, 0.009, -0.68, 0.068, 0.068, 0.25, 0.031)
  return { flash, lever, cell, lamps }
}
// Cargo inspection rovers. The geometry of the chassis is shared within each family.
function rover(root, type, simple) {
  const pod = group(root),
    drive = group(root)
  pod.userData.simple = drive.userData.simple = simple
  const high = type === 'watch',
    fast = type === 'rush',
    eye = types[type].eye
  const paint = high ? '#d6cbb4' : fast ? '#f3a42f' : '#cc5230'
  const r = high ? 0.255 : fast ? 0.154 : 0.206,
    span = high ? 0.492 : fast ? 0.333 : 0.379
  const y = eye * 0.54
  bx(drive, graphite, 0, r + 0.104, 0, span * 2, 0.304, 0.81, 0.06)
  bx(drive, metal, 0, y - 0.06, 0, span * 1.78, 0.19, 0.72, 0.063)
  for (const s of [-1, 1])
    for (const d of [-1, 1]) {
      const x = span * s,
        z = d * (fast ? 0.37 : 0.326)
      tube(drive, rubber, x, r, z, r, r * 0.95, 'x', 16)
      tube(drive, metal, x + s * r * 0.44, r, z, r * 0.69, 0.06, 'x', 12)
      tube(drive, paint, x + s * r * 0.6, r, z, r * 0.44, 0.034, 'x', 10)
      tube(drive, rubber, x + s * r * 0.68, r, z, r * 0.17, 0.025, 'x', 8)
      bx(drive, paint, x, 0.9 * r * 2 + 0.07, z, 0.225, 0.08, r * 2.2, 0.016).rotation.x = d * 0.08
      bx(drive, rubber, x * 0.9, y - 0.073, z * 0.86, 0.089, y - r, 0.11, 0.02).rotation.x = -d * 0.25
    }
  bx(drive, paint, 0, y, 0, span * 2.01, 0.234, 0.781, 0.055)
  bx(drive, rubber, 0, y + 0.04, -0.396, span * 1.46, 0.08, 0.11, 0.016)
  for (let s of [-1, 1]) {
    bx(drive, '!#ff8855', s * span * 0.84, y + 0.099, 0.395, 0.084, 0.031, 0.021)
    bx(drive, olive, s * span * 0.9, y - 0.019, -0.399, 0.083, 0.097, 0.049, 0.02)
  }
  tube(drive, metal, 0, (y + eye) * 0.5, 0, span * 0.42, eye - y, 'y')
  tube(drive, graphite, 0, eye - 0.23, 0, span * 0.62, 0.08, 'y')
  bake(drive)
  pod.position.y = eye
  const h = high ? 0.52 : fast ? 0.34 : 0.433
  bx(pod, graphite, 0, 0, 0, span * 2.16, h, 0.68, 0.09)
  bx(pod, paint, 0, h * 0.34, 0.04, span * 2.22, h * 0.54, 0.73, 0.065)
  bx(pod, paint, 0, -h * 0.3, 0.04, span * 2.18, h * 0.28, 0.72, 0.035)
  bx(pod, rubber, 0, 0.008, -0.31, span * 1.89, h * 0.669, 0.19, 0.041)
  tube(pod, metal, 0, 0, -0.393, 0.147, 0.098)
  tube(pod, graphite, 0, 0, -0.452, 0.122, 0.043)
  for (const s of [-1, 1]) {
    bx(pod, high ? paint : olive, s * span * 1.1, 0.03, 0, 0.071, h * 0.75, 0.52, 0.018)
    for (let j = 0; j < 5; j++)
      bx(pod, graphite, s * (span * 1.1 + 0.04), 0.04, 0.136 - j * 0.057, 0.016, 0.116, 0.023)
    if (high || s === 1) {
      tube(pod, graphite, s * span * 0.83, -0.116, -0.39, 0.073, 0.348)
      tube(pod, metal, s * span * 0.83, -0.116, -0.51, 0.088, 0.041)
      tube(pod, rubber, s * span * 0.83, -0.116, -0.582, 0.051, 0.05)
    }
    if (high) {
      bx(pod, paint, s * span * 1.49, -0.02, 0.023, 0.217, 0.666, 0.602, 0.044).rotation.z = -s * 0.18
      bx(pod, graphite, s * span * 1.49, -0.02, -0.31, 0.176, 0.53, 0.067, 0.02).rotation.z = -s * 0.18
    }
  }
  if (!fast) {
    tube(pod, rubber, 0.239, h * 0.72, 0.24, 0.022, 0.33, 'y', 8)
    tube(pod, paint, 0.239, h * 0.78 + 0.16, 0.24, 0.028, 0.072, 'y', 8)
  }
  bake(pod)
  const lens = tube(pod, '!#ff4b27', 0, 0, -0.483, 0.113, 0.027, 'z', 20)
  lens.material = lens.material.clone()
  return { root, pod, drive, lens }
}

export function models(scene, renderer, glow, grain) {
  const hands = new T.Scene(),
    view = new T.PerspectiveCamera(52, 1, 0.015, 3.3)
  hands.add(new T.HemisphereLight(0xd1e9ff, 0x9a9286, 1.65))
  const sun = new T.DirectionalLight(0xffc488, 2.84)
  sun.position.set(4, 3, -2.5)
  hands.add(sun)
  const edge = new T.DirectionalLight(0xa2d6ff, 1.2)
  edge.position.set(-5, 4, 1.4)
  hands.add(edge)
  const gun = group(hands),
    { flash, lever, cell, lamps } = gear(gun, grain)
  const light = new T.PointLight(0xffad4a, 0, 0.94)
  light.position.set(0, 0, -0.45)
  gun.add(light)
  const fleets = [[], []],
    prototypes = {}
  const circles = {}
  function disc(c, t, r) {
    if (!circles[r]) circles[r] = new T.RingGeometry(r - 0.048, r, 64)
    const m = new T.Mesh(
      circles[r],
      new T.MeshBasicMaterial({
        color: c,
        transparent: true,
        opacity: t,
        side: T.DoubleSide,
        depthWrite: false,
      }),
    )
    m.rotation.x = -Math.PI / 2
    scene.add(m)
    return m
  }
  const exits = [disc(0x95ffe3, 0.97, 2.46), disc(0x95ffe3, 0.97, 2.46)]
  const packages = Array.from({ length: 5 }, () => {
    const m = group(scene)
    bx(m, '#f8a424', 0, 0.205, 0, 0.759, 0.38, 0.462, 0.044)
    bx(m, '#ffbc3c', 0, 0.398, 0, 0.795, 0.113, 0.501, 0.046)
    bx(m, graphite, 0, 0.352, 0, 0.791, 0.025, 0.48, 0.005)
    for (const s of [-1, 1]) {
      bx(m, graphite, s * 0.265, 0.225, 0, 0.04, 0.422, 0.491, 0.009)
      bx(m, rubber, 0, 0.265, s * 0.248, 0.261, 0.089, 0.034, 0.018)
      bx(m, '!#ffdf68', 0, 0.268, s * 0.27, 0.199, 0.045, 0.014, 0.004)
      bx(m, metal, s * 0.166, 0.34, 0.252, 0.061, 0.105, 0.025, 0.004)
    }
    bx(m, rubber, 0, 0.479, 0, 0.307, 0.054, 0.055, 0.014)
    bake(m)
    return { m, halo: glow(0xffab32, 1.72, 0.44) }
  })
  const lure = group(scene)
  tube(lure, graphite, 0, 0, 0, 0.104, 0.13, 'y')
  tube(lure, '!#4afcd5', 0, 0.013, 0, 0.11, 0.035, 'y')
  tube(lure, metal, 0, 0.072, 0, 0.086, 0.02, 'y')
  tube(lure, '!#b3fffd', 0, 0.088, 0, 0.039, 0.02, 'y')
  bake(lure)
  const echo = disc(0x83ffea, 0.82, 1.1)
  const flare = glow(0x5affca, 1, 0.88)
  const shadeCtx = document.createElement('canvas')
  shadeCtx.width = shadeCtx.height = 96
  const ctx = shadeCtx.getContext('2d'),
    grad = ctx.createRadialGradient(48, 48, 12, 48, 48, 48)
  grad.addColorStop(0, '#000')
  grad.addColorStop(1, '#0000')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 96, 96)
  const shadow = new T.Mesh(
    new T.PlaneGeometry(1.95, 1.91),
    new T.MeshBasicMaterial({
      map: new T.CanvasTexture(shadeCtx),
      color: 0x081117,
      transparent: true,
      depthWrite: false,
      opacity: 0.83,
    }),
  )
  shadow.rotation.x = -Math.PI / 2
  const dummy = new T.Vector3()
  function create(type, simple) {
    const key = type + Number(simple)
    if (!prototypes[key]) prototypes[key] = rover(new T.Group(), type, simple)
    const { root: original } = prototypes[key],
      root = original.clone()
    scene.add(root)
    const pod = root.children[0],
      lens = pod.children.at(-1)
    lens.material = lens.material.clone()
    const sh = shadow.clone()
    scene.add(sh)
    return { root, pod, lens, sh, eye: glow(0xff4c24, 1.18, 0.58) }
  }
  return {
    update(g, time, low) {
      for (const b of fleets[Number(!low)]) b.root.visible = b.sh.visible = b.eye.visible = false
      const bots = fleets[Number(low)]
      for (let i = 0; i < Math.max(bots.length, g.guards.length); i++) {
        const a = g.guards[i]
        const { root, pod, lens, eye, sh } = (bots[i] ??= create(a.type, low))
        root.visible = sh.visible = eye.visible = !!a
        if (!a) continue
        const fall = a.hp > 0 ? 0 : Math.min((g.time - a.dead) * 3.6, 1)
        root.position.set(a.x, a.z - fall * 0.02, -a.y)
        root.rotation.order = 'YXZ'
        root.rotation.y = -a.yaw
        root.rotation.z = fall * 0.17
        pod.position.y =
          a.eye + 0.022 * Math.sin(time * 3.1 + i) + 0.012 * Math.sin(a.steps * 7) - fall * a.eye * 0.41
        pod.rotation.x = -fall * 0.72 + a.flinch * 0.95 + (a.lock ? 0.035 * Math.sin(32 * time) : 0)
        pod.rotation.y = a.mode === 'patrol' ? 0.19 * Math.sin(time * 1.2 + i) : 0
        const fixed = a.lock > 0 && a.lock <= rules.commit
        lens.material.color.set(
          !a.hp
            ? 0x291e1c
            : a.flash
              ? 0xffffff
              : fixed
                ? 0xffed93
                : distracted(a)
                  ? 0x8affe7
                  : a.seen
                    ? 0xff3822
                    : 0xff682f,
        )
        lens.getWorldPosition(dummy)
        eye.position.copy(dummy)
        eye.material.color.set(fixed ? 0xffc351 : distracted(a) ? 0x71ffde : 0xff4c24)
        eye.material.opacity = a.hp
          ? (a.lock ? 0.97 : a.track ? 0.71 : 0.5) + 0.08 * Math.sin(i + time * 8)
          : 0
        eye.scale.setScalar(fixed ? 2.14 : a.lock ? 1.77 : 1.1)
        sh.position.set(a.x, a.z + 0.026, -a.y)
      }
      packages.forEach(({ m, halo }, i) => {
        const c = g.cases[i]
        m.visible = halo.visible = !c.got
        m.position.set(c.x, c.z, -c.y)
        halo.position.copy(m.position)
        halo.position.y += 0.44
        halo.material.opacity = 0.38 + 0.11 * Math.sin(i + time * 3.21)
      })
      exits.forEach((m, i) => {
        const x = g.exits[i]
        m.visible = g.casePoints > 0 || g.roam
        m.position.set(x.x, 0.026, -x.y)
      })
      const d = g.decoy
      lure.visible = !!d
      echo.visible = flare.visible = !!d?.rest
      if (d) {
        lure.position.copy(point(d.x, d.y, d.z))
        lure.rotation.z = d.rest ? 0 : time * 11
        const beat = Math.max(0, d.next / decoyRules.spacing)
        echo.position.copy(lure.position)
        echo.position.y -= 0.045
        echo.scale.setScalar(0.3 + 1.5 * (1 - beat))
        echo.material.opacity = 0.84 * beat * beat
        flare.position.copy(lure.position)
        flare.position.y += 0.19
        flare.scale.setScalar(2.45 * beat + 0.32)
        flare.material.opacity = 0.92 * beat
      }
    },
    drawHands(g, ratio, rest, time, motion, near, a, sprint, lean) {
      if (g.roam) return
      const p = g.p,
        walk = Math.min(1, p.speed * 0.175) * Number(p.ground),
        lift = Math.sin((Math.PI * g.reload) / rifle.reload),
        lower = Math.sin((Math.PI * g.heal) / rules.healTime)
      const kick = Math.max(0, g.weaponTime / rifle.period) ** 2
      const run = sprint * motion
      const part = g.reload ? 1 - g.reload / rifle.reload : 0
      cell.position.y = -0.12 * Math.sin(Math.PI * Math.min(1, Math.max(0, part - 0.11) / 0.55)) ** 2
      lever.position.z =
        0.083 * Math.sin(Math.PI * Math.min(1, Math.max(0, part - 0.57) / 0.3)) ** 2 + 0.017 * kick
      lamps.forEach((m, j) => {
        const n = g.ammo / rifle.mag
        m.color.set(g.reload ? 0xffab44 : n <= 0.25 ? 0xff7045 : 0x62ffe4)
        m.color.multiplyScalar(
          g.reload ? 0.21 + 0.74 * Math.sin(part * 12 - j * 0.77) ** 2 : j < n * 4 ? 0.84 : 0.036,
        )
      })
      const angle = p.yaw + 0.14
      sun.position.set(4 * Math.sin(angle), 2.6, -4 * Math.cos(angle))
      const recoil = kick * (1 - a * 0.84)
      const side = (ratio < 1 ? 0.134 : 0.218) * (1 - a)
      gun.position.set(
        side +
          (Math.sin(p.step * 1.58) * 0.011 * walk - 0.011 * lean) * motion * (1 - a) -
          0.041 * run -
          0.087 * lift,
        -0.159 -
          (1 - a) *
            (0.06 +
              rest * 0.026 +
              motion *
                (0.013 * walk * Math.sin(p.step * 3.16) +
                  0.004 * Math.sin(time * 2.8) +
                  (0.038 * p.dz) / 6 +
                  p.land * 0.31)) -
          0.065 * lift +
          0.014 * recoil -
          0.24 * lower -
          0.034 * run -
          0.094 * near * (1 - a),
        -0.536 + 0.15 * a + 0.047 * kick + 0.028 * lift + 0.041 * near * (1 - a),
      )
      gun.rotation.set(
        0.049 * (1 - a) + 0.058 * recoil + 0.31 * lift - 0.29 * lower - 0.15 * near * (1 - a),
        0.157 * (1 - a) + 0.26 * lift + 0.32 * run,
        -0.59 * lift - (0.076 + motion * lean * 0.046) * (1 - a) - 0.32 * run,
      )
      flash.visible = kick > 0.42
      light.intensity = kick * 0.59
      view.aspect = ratio
      view.fov = ratio < 1 ? 69 : ratio < 1.45 ? 59 : 52
      view.updateProjectionMatrix()
      renderer.clearDepth()
      renderer.render(hands, view)
    },
  }
}
