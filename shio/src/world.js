import { lights } from './harbor-lights.js'
import { daybreak } from './daybreak.js'
import { compressor } from './guards.js'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import glb from '../data/harbor.glb?url'
export const point = (x, y, z = 0) => new T.Vector3(x, z, -y)
export function canvas(w, h = w) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c.getContext('2d')
}
export async function loadScene() {
  let buf
  if (glb.startsWith('gzip:')) {
    const bytes = Uint8Array.from(atob(glb.slice(5)), (c) => c.charCodeAt(0))
    buf = await new Response(
      new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')),
    ).arrayBuffer()
  } else {
    const r = await fetch(glb)
    if (!r.ok) throw Error('GLB ' + r.status)
    buf = await r.arrayBuffer()
  }
  return (await new GLTFLoader().parseAsync(buf, '')).scene
}
export function makeGlow(scene) {
  const ctx = canvas(128),
    grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  grad.addColorStop(0, '#fff')
  grad.addColorStop(0.1, '#ffffffaf')
  grad.addColorStop(0.28, '#ffffff51')
  grad.addColorStop(0.64, '#ffffff12')
  grad.addColorStop(1, '#fff0')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 128, 128)
  const map = new T.CanvasTexture(ctx.canvas)
  return (color, size, opacity) => {
    const sprite = new T.Sprite(
      new T.SpriteMaterial({
        color,
        map,
        opacity,
        transparent: true,
        blending: T.AdditiveBlending,
        depthWrite: false,
      }),
    )
    sprite.scale.setScalar(size)
    scene.add(sprite)
    return sprite
  }
}

function lettering(scene, signs) {
  // One atlas for the entire street. Four-pixel gutters prevent distant
  // labels from bleeding into their neighbours. No per-frame canvas uploads.
  const edge = 2048,
    height = 160,
    rows = [],
    positions = [],
    coords = [],
    indices = []
  const c = canvas(edge)
  for (const [x, y, z, w, h, word, axis, style] of signs.slice().sort((a, b) => b[3] / b[4] - a[3] / a[4])) {
    const width = Math.min(1280, Math.round((w / h) * height))
    let row = rows.findIndex((used) => used + width + 8 <= edge)
    if (row < 0) {
      row = rows.length
      rows.push(0)
    }
    const sx = rows[row] + 4,
      sy = row * (height + 8) + 4
    rows[row] += width + 8
    if (sy + height > edge) throw Error('Sign atlas is full')
    c.save()
    c.translate(sx, sy)
    const bg = ['#0c2531', '#065d5a', null, null, '#e9ad38'][style]
    if (bg) {
      c.fillStyle = bg
      c.fillRect(0, 0, width, height)
      c.lineWidth = 6
      c.strokeStyle = style === 4 ? '#293333' : '#ede9d3'
      c.strokeRect(11, 11, width - 22, height - 22)
    }
    c.fillStyle = style === 3 || style === 4 ? '#142732' : '#fff9e0'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.font = '900 ' + Math.round(height * (bg ? 0.69 : 0.97)) + 'px "Noto Sans CJK JP","Yu Gothic",sans-serif'
    c.fillText(word, width * 0.5, height * 0.53, width * (bg ? 0.88 : 0.99))
    if (!bg) {
      c.lineWidth = 4
      c.strokeStyle = c.fillStyle
      c.strokeText(word, width * 0.5, height * 0.53, width * 0.99)
    }
    c.restore()
    const start = positions.length / 3,
      angle = axis * Math.PI * 0.5
    for (const [u, v] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ]) {
      positions.push(
        x + (u - 0.5) * w * Math.cos(angle),
        z + (v - 0.5) * h,
        -y - (u - 0.5) * w * Math.sin(angle),
      )
      coords.push((sx + u * width) / edge, 1 - (sy + (1 - v) * height) / edge)
    }
    indices.push(start, start + 1, start + 2, start + 2, start + 3, start)
  }
  if (!positions.length) return
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new T.Float32BufferAttribute(coords, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const map = new T.CanvasTexture(c.canvas)
  map.anisotropy = 4
  map.colorSpace = T.SRGBColorSpace
  const m = new T.Mesh(
    geometry,
    new T.MeshLambertMaterial({
      map,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    }),
  )
  scene.add(m)
}
function vapour(scene) {
  const body = canvas(96)
  const cloud = body.createRadialGradient(48, 48, 2, 48, 48, 46)
  cloud.addColorStop(0, '#fff')
  cloud.addColorStop(0.43, '#fff8')
  cloud.addColorStop(1, '#fff0')
  body.fillStyle = cloud
  body.fillRect(0, 0, 96, 96)
  const tex = new T.CanvasTexture(body.canvas),
    puffs = []
  for (const [x, y, z] of [
    [3.93, 10.8, 2.83],
    [4.08, 17.71, 2.94],
    [24.94, 11.3, 2.81],
  ]) {
    for (let k = 0; k < 10; k++) {
      const m = new T.Sprite(
        new T.SpriteMaterial({ color: 0xebeaff, transparent: true, map: tex, depthWrite: false }),
      )
      scene.add(m)
      puffs.push({ m, x: x + (k % 2 ? 0.43 : -0.43), y, z, k })
    }
  }
  return function (time) {
    const { on, remaining } = compressor(time)
    for (const { m, x, y, z, k } of puffs) {
      m.visible = on
      if (!on) continue
      const a = (time * 0.69 + k * 0.1) % 1
      m.position.set(
        x - a * 0.88 + Math.sin(time * 3 + k) * a * 0.25,
        z + 0.84 * a * a + 0.08 * a * Math.sin(k + time * 4),
        -y + 1.34 * a,
      )
      m.scale.setScalar(0.44 + 1.52 * a)
      m.material.opacity = 0.35 * (1 - a) * Math.min(1, remaining * 3)
    }
  }
}
export async function environment(scene, level, renderer, glow) {
  const model = await loadScene()
  const { reflect, grain } = daybreak(scene, model, level, renderer)
  lettering(scene, level.signs)
  const steam = vapour(scene)
  lights(scene, level.lights)
  const lens = new T.Mesh(
    new T.CylinderGeometry(1.19, 1.19, 1.66, 18),
    new T.MeshBasicMaterial({ color: 0xfff1ac }),
  )
  lens.position.copy(point(25, 115, 14.17))
  scene.add(lens)
  const beam = glow(0xffc555, 19, 1.4)
  beam.position.copy(point(25, 112.34, 14.17))
  return {
    model,
    grain,
    update(camera, g, time, low, lit) {
      lens.visible = beam.visible = lit
      beam.material.opacity = 0.52 + 1.51 * Math.pow(0.5 + 0.5 * Math.sin(time * 2.66), 6)
      steam(time)
      reflect(camera, time, low)
    },
  }
}
