// A fixed, controlled sight-line inspection. Five seconds of a scripted test
// level here would not measure the time or success of a normal extraction.
import { chromium } from 'playwright-core'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
const dir = resolve(process.argv[2])
const out = resolve(dir, 'camera')
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/chromium',
  args: ['--enable-unsafe-swiftshader'],
})
const shots = [],
  errors = []
try {
  for (const variant of ['edition', 'shift']) {
    const shifted = variant === 'shift'
    const qa = resolve(out, variant + '.html')
    const build = spawnSync(process.execPath, ['build.mjs', resolve(dir, variant), qa, 'test'], {
      stdio: 'inherit',
    })
    assert.equal(build.status, 0)
    const page = await browser.newPage({ viewport: { width: 1120, height: 630 } })
    await page.route('https://shio.test/', (r) =>
      r.fulfill({ body: readFileSync(qa), contentType: 'text/html; charset=utf-8' }),
    )
    await page.addInitScript(() => {
      window.__SHIO_MANUAL__ = true
      localStorage.setItem(
        'shiomachi.1',
        JSON.stringify({
          rescued: [],
          records: [],
          prefs: { quality: 'high', motion: 0, assist: 0, noise: 0 },
        }),
      )
    })
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text().slice(0, 140))
    })
    await page.goto('https://shio.test/')
    await page.waitForFunction(() => !!window.__study)
    await page.locator('#deploy').click()
    const camera = await page.evaluate(() => {
      const { app, v, step } = __study,
        { g } = app
      const bot = g.guards[0]
      g.guards = [bot]
      Object.assign(g.p, { x: -11.26, y: 29.7, z: 0, yaw: 0, pitch: Math.atan2(bot.eye - g.p.eye, 3.1) })
      Object.assign(bot, { x: -11.26, y: 32.8, z: 0, yaw: Math.PI })
      step(1)
      return { eye: v.camera.position.toArray(), pitch: g.p.pitch, yaw: g.p.yaw, assist: g.assist }
    })
    assert.equal(camera.assist, 0)
    if (shifted) assert.deepEqual(camera, shots[0].camera)
    const snap = (tag) => page.screenshot({ path: resolve(out, variant + '-' + tag + '.jpg'), quality: 92 })
    await snap('before')
    await page.keyboard.down('f')
    const state = await page.evaluate(() => {
      const { app, step } = __study
      step(1)
      const { g } = app
      return { time: g.time, hits: g.hits, seen: g.guards[0].seen, ammo: g.ammo, hp: g.guards[0].hp }
    })
    await page.keyboard.up('f')
    await snap('after')
    assert.equal(state.hits, Number(shifted))
    assert.equal(state.seen, shifted)
    assert.equal(state.ammo, 17)
    console.log(variant, state)
    shots.push({ variant, camera, state })
    await page.close()
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  writeFileSync(resolve(out, 'report.json'), JSON.stringify({ shots, errors }, null, 2) + '\n')
}
