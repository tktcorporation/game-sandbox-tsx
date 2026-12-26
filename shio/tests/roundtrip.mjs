// One stack before and after a 1 m shift. The body, the route chosen by a rover,
// the rover's own scan, and a real shot can give four different answers.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { Raycaster, Vector3 } from 'three'
import { move, start, trace } from '../src/physics.js'
import { graph } from '../src/path.js'
import { game, tick } from '../src/simulation.js'

const root = process.argv[2] || 'build'
const x = -11.26,
  from = { x, y: 29.7, z: 1.5 },
  to = { x, y: 32.8, z: 1.5 }
async function edge(buffer) {
  const { scene } = await new GLTFLoader().parseAsync(
    buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength),
    '',
  )
  scene.updateMatrixWorld()
  let objects = 0
  scene.traverse((o) => {
    assert.equal(o.userData?.reference, undefined)
    if (o.isMesh) {
      objects++
      assert.equal(typeof o.userData.surface, 'string')
      assert(o.geometry.attributes.color)
    }
  })
  assert(objects > 0)
  const ray = new Raycaster(new Vector3(x, from.z, -from.y), new Vector3(0, 0, -1), 0, to.y - from.y)
  const result = ray.intersectObject(scene)[0]
  return { objects, visible: result ? -result.point.z : null }
}
async function check(name, shifted, detailed) {
  const get = (f) => readFileSync(root + '/' + name + '/' + f)
  const level = JSON.parse(get('level.json')),
    body = start()
  const before = await edge(get('harbor.glb'))
  const { visible, objects } = await edge(get('reopened.glb'))
  assert.deepEqual(before, { visible, objects })
  const fraction = trace(level, from, to)
  if (shifted) {
    assert.equal(fraction, 1)
    assert.equal(visible, null)
  } else {
    assert(fraction < 1)
    assert(Math.abs(from.y + fraction * (to.y - from.y) - visible) < (detailed ? 0.05 : 0.001))
  }
  Object.assign(body, from, { z: 0, yaw: 0 })
  for (let i = 0; i < 88; i++) move(level, body, { forward: 1 })
  const nav = graph(level)
  const route = nav.path({ ...from, z: 0 }, { ...to, z: 0 })
  assert.equal(body.y > 32.5, shifted)
  // Both endpoints are in open space, but the far one is at a wall.
  // The nearest walkable graph node lies on the seaward side of the wall corner.
  assert(route.length > 0)
  const g = game(level, { assist: 0 }),
    bot = g.guards[0]
  g.guards = [bot]
  Object.assign(g.p, from, { yaw: 0, z: 0, pitch: Math.atan2(bot.eye - g.p.eye, to.y - from.y) })
  Object.assign(bot, to, { yaw: Math.PI, z: 0 })
  tick(g)
  const detected = bot.seen
  tick(g, { fire: true })
  assert.equal(detected, shifted)
  assert.equal(g.hits, Number(shifted))
  const crossing = route.find((p) => Math.abs(p.y - 31.5) < 0.2)
  assert(crossing)
  const entry = {
    name,
    meshes: objects,
    meshFace: visible?.toFixed(3) ?? '-',
    body: body.y.toFixed(3),
    detected,
    hits: g.hits,
    nodes: route.length,
    xAtStack: crossing.x.toFixed(2),
  }
  console.log(entry)
  return entry
}
const detailedTest = process.argv.includes('desk')
const base = await check('B', false, detailedTest),
  shift = await check('shift', true, detailedTest)
assert(shift.nodes > base.nodes)
assert(Number(shift.xAtStack) > Number(base.xAtStack) + 0.9)
const final = await check('edition', false, true)
for (const k of ['body', 'detected', 'hits', 'nodes', 'xAtStack']) assert.equal(final[k], base[k])
console.log('same gameplay after restoring the stack and adding detail')
