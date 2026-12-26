// Smoke test the distributed HTML or an already built, locally served /shio/.
// Uses only the controls a player can see. No QA port and no virtual clock.
import { chromium } from 'playwright-core'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

const target = process.env.PAGE || 'build/Shiomachi.html'
const file = !/^https?:/.test(target)
const isolated = file && process.argv.includes('isolated')
const url = isolated ? 'https://shio.test/' : file ? pathToFileURL(resolve(target)).href : target
const variant = isolated ? 'isolated' : file ? 'file' : 'web'
const out = resolve(process.env.OUT || 'build/releases')
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/chromium',
  args: ['--enable-unsafe-swiftshader'],
})
const errors = [],
  requests = [],
  notes = []
try {
  const page = await browser.newPage({ viewport: { width: 1120, height: 630 } })
  const $ = (s) => page.locator(s)
  const mode = (m) => page.waitForFunction((m) => document.body.dataset.mode === m, m)
  const press = async (k) => page.keyboard.press(k)
  const click = (s) => $(s).click()
  const shot = (name) => page.screenshot({ path: resolve(out, variant + '-' + name + '.jpg'), quality: 94 })
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 300)))
  page.on('console', (m) => {
    if (m.type() === 'error')
      errors.push((m.location().url || '').slice(0, 150) + ' ' + m.text().slice(0, 250))
  })
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push([r.status(), r.url().slice(0, 150)])
  })
  page.on('requestfailed', (r) => errors.push(r.failure().errorText))
  page.on('request', (r) => {
    if (r.url().startsWith('http')) requests.push(new URL(r.url()).pathname)
  })
  if (isolated) {
    // Managed browser profiles may forbid file: navigation. Intercept just the
    // first-party document (also on reload) and block every external resource.
    const body = readFileSync(target)
    await page.route('**/*', (r) =>
      r.request().url() === url ? r.fulfill({ body, contentType: 'text/html; charset=utf-8' }) : r.abort(),
    )
  } else if (file) await page.context().setOffline(true)
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  await mode('home')
  assert(await page.evaluate(() => !('__study' in window)))
  assert.equal(await $('#shelf').innerText(), '0 / 5')
  await shot('ready')
  await click('#config')
  await mode('settings')
  assert.equal(await $('[data-pref=assist]').inputValue(), '2')
  await $('[data-pref=motion]').selectOption('0')
  await click('.primary[data-cmd=back]')
  await click('#roam')
  await mode('play')
  await page.waitForFunction(() => document.getElementById('held').textContent === '散策')
  await press('Escape')
  await mode('pause')
  await click('[data-cmd=abandon]')
  await mode('home')
  await click('#locker')
  assert(!/直近の出撃/.test(await $('#panel').innerText()))
  await press('Escape')
  await mode('home')
  await click('#deploy')
  await mode('play')
  await page.waitForFunction(() => document.querySelector('#ammo b').textContent === '18')
  const lock = await page.evaluate(() => document.pointerLockElement?.id === 'field')
  notes.push({ pointerLocked: lock })
  await page.keyboard.down('w')
  await page.keyboard.down('f')
  await page.waitForFunction(() => Number(document.querySelector('#ammo b').textContent) < 18)
  await page.keyboard.up('f')
  await page.keyboard.up('w')
  notes.push({ fire: await $('#ammo').innerText() })
  await shot('playing')
  await press('m')
  await mode('map')
  assert(await $('#plan').isVisible())
  await press('Escape')
  await mode('play')
  await press('Escape')
  await mode('pause')
  await click('[data-cmd=settings]')
  await press('Escape')
  await mode('pause')
  await click('[data-cmd=abandon]')
  await mode('result')
  assert.match(await $('#panel').innerText(), /未帰還/)
  await click('[data-cmd=retry]')
  await mode('play')
  await press('Escape')
  await mode('pause')
  await click('[data-cmd=abandon]')
  await mode('result')
  await click('[data-cmd=home]')
  await page.reload()
  await mode('home')
  await click('#locker')
  assert.equal(await $('.line').filter({ hasText: '未帰還' }).count(), 2)
  await click('.primary[data-cmd=back]')
  await click('#config')
  assert.equal(await $('[data-pref=motion]').inputValue(), '0')
  notes.push({ roamUnrecorded: true, retried: true, recordsAfterReload: 2, motion: 0, debug: false })
  if (isolated) assert.deepEqual(requests, ['/', '/'])
  else if (file) assert.equal(requests.length, 0)
  else assert(requests.some((r) => r.endsWith('.glb')))
  assert.deepEqual(errors, [])
  console.log(variant, notes, 'OK')
} finally {
  await browser.close()
  writeFileSync(
    resolve(out, variant + '.json'),
    JSON.stringify({ variant, notes, errors, requests }, null, 2) + '\n',
  )
}
