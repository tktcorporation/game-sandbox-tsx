// Freeze a split path at the last identical tick. The vertical labels in
// field notes refer to foot position. The camera's eye is measured separately.
import { chromium } from 'playwright-core'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { passage } from './passage.mjs'
import { eyes } from '../src/physics.js'
import assert from 'node:assert/strict'
const base = resolve(process.env.OUT || 'build/corner')
mkdirSync(base, { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/chromium',
  args: ['--enable-unsafe-swiftshader'],
})
const shots = [],
  errors = [],
  body = readFileSync(process.env.PAGE || 'build/Test.html')
const record = {},
  quality = process.env.QUALITY || 'high'
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  await page.route('https://shio.test/', (r) => r.fulfill({ body, contentType: 'text/html; charset=utf-8' }))
  await page.addInitScript((quality) => {
    window.__SHIO_MANUAL__ = true
    localStorage.setItem(
      'shiomachi.1',
      JSON.stringify({ records: [], rescued: [], prefs: { quality, noise: 0 } }),
    )
  }, quality)
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 220))
  })
  const click = (s) => page.locator(s).click()
  await page.goto('https://shio.test/')
  await page.waitForFunction(() => !!window.__study)
  // Settle the first sortie, then visit the turn with the same equipment and
  // patrol phase as the lost sample in notes-browser.mjs.
  await click('#deploy')
  await page.evaluate((t) => __study.step(t.length, t), passage().tape)
  await click('[data-cmd=home]')
  await click('#config')
  await page.locator('select[data-pref=assist]').selectOption('1')
  await click('.primary[data-cmd=back]')
  const params = { phase: 1, assist: 1, rate: 2.38, accuracy: 0.09, delay: 0.45 }
  const full = passage({ path: 'five', ...params })
  for (const path of ['five', 'bank']) {
    await click(path === 'five' ? '#deploy' : '[data-cmd=retry]')
    const { summary, tape, g } = path === 'five' ? full : passage({ ...params, path })
    assert.deepEqual(tape.slice(0, 3291), full.tape.slice(0, 3291))
    let previous = 0
    for (const tick of [3020, 3230, 3291, 3360, 3430, 3581, 3629, tape.length]) {
      const chunk = tape.slice(previous, tick)
      previous = tick
      const shot = await page.evaluate((chunk) => {
        __study.step(chunk.length, chunk)
        const { app, v } = __study,
          { g } = app
        return {
          time: g.time,
          ticks: g.ticks,
          mode: app.mode,
          hp: g.health,
          ammo: g.ammo,
          points: g.casePoints,
          yaw: g.p.yaw,
          pitch: g.p.pitch + g.kick,
          foot: [g.p.x, g.p.y, g.p.z],
          eye: v.camera.position.toArray(),
          verticalFov: v.camera.fov,
          aspect: v.camera.aspect,
          enemyLock: g.guards.filter((a) => a.hp > 0 && a.lock).map((a) => [a.id, a.lock]),
        }
      }, chunk)
      assert.equal(shot.ticks, tick)
      if (tick <= 3291) {
        if (path === 'five') record[tick] = shot
        else assert.deepEqual(shot, record[tick])
      }
      shots.push({ path, quality, ...shot })
      const snap = (tag) => page.screenshot({ path: resolve(base, tag + '.jpg'), quality: 94 })
      if (tick === 3291 && path === 'five') {
        await page.locator('#play').evaluate((el) => (el.style.visibility = 'hidden'))
        await snap('no-markers')
        await page.locator('#play').evaluate((el) => (el.style.visibility = ''))
      }
      if (tick > 3291 || path === 'five') await snap(path + '-' + tick)
    }
    assert.equal(await page.evaluate(() => __study.app.g.end), summary.end)
    assert.equal(await page.evaluate(() => __study.app.g.health), g.health)
    const last = eyes(g.p)
    console.log(
      path,
      summary.end,
      'score',
      summary.score,
      'hp',
      summary.hp,
      'time',
      summary.time,
      'eye',
      last,
    )
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  writeFileSync(resolve(base, 'shots.json'), JSON.stringify({ shots, errors }, null, 2) + '\n')
}
