// Play two different raids in sequence through the QA-only input tape port.
// No end result, score, player transform or inventory is patched into the browser.
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { passage } from './passage.mjs'
import { fieldNotes } from '../src/trail.js'
const base = resolve(process.env.OUT || 'build/notes')
mkdirSync(base, { recursive: true })
const mobile = process.argv.includes('touch'),
  which = mobile ? 'touch' : 'desktop'
const url = 'https://shio.test/',
  body = readFileSync('build/Test.html')
const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/chromium',
  args: ['--enable-unsafe-swiftshader'],
})
const checks = [],
  errors = []
try {
  const page = await browser.newPage({
    hasTouch: mobile,
    isMobile: mobile,
    viewport: mobile ? { width: 390, height: 844 } : { width: 1120, height: 630 },
  })
  await page.route(url, (r) => r.fulfill({ body, contentType: 'text/html; charset=utf-8' }))
  await page.addInitScript(() => {
    window.__SHIO_MANUAL__ = true
  })
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 220))
  })
  const $ = (s) => page.locator(s)
  const click = (s) => (mobile ? $(s).tap() : $(s).click())
  const cmd = (s) => click('[data-cmd=' + s + ']')
  const mode = () => page.evaluate(() => document.body.dataset.mode)
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('shiomachi.1')))
  const snap = (name) => page.screenshot({ path: resolve(base, which + '-' + name + '.jpg'), quality: 94 })
  await page.goto(url)
  await page.waitForFunction(() => !!window.__study)
  await click('#browse')
  await snap('map')
  await click('.close')
  await click('#deploy')
  for (const [run, input, tag] of [
    [1, { path: 'quay' }, 'escaped'],
    [2, { path: 'five', phase: 1, assist: 1, accuracy: 0.09, rate: 2.38, delay: 0.45 }, 'lost'],
  ]) {
    const { tape, summary, g } = passage(input)
    assert.equal(summary.end, tag)
    const result = await page.evaluate((t) => {
      const start = performance.now()
      __study.step(t.length - 1, t)
      if (__study.app.mode !== 'play') throw Error('premature end')
      const justBefore = performance.now()
      __study.step(1, t.slice(-1))
      const after = performance.now()
      const { g, mode } = __study.app
      return {
        mode,
        marks: g.trail.marks,
        points: g.casePoints,
        phase: g.phase,
        end: g.end,
        available: !!document.querySelector('#panel.result button.primary:enabled'),
        simMs: justBefore - start,
        finalStepMs: after - justBefore,
      }
    }, tape)
    assert.equal(result.mode, 'result')
    assert(result.available)
    assert.equal(result.end, tag)
    assert.equal(result.points, run === 1 ? 3 : 10)
    assert.equal(result.phase, run - 1)
    assert.deepEqual(result.marks, g.trail.marks)
    const save = await saved()
    assert.equal(save.runs, run)
    assert.deepEqual(save.rescued, ['manifest', 'relay'])
    assert.equal(save.best, 3)
    assert.equal(save.records[0].points, run === 1 ? 3 : 0)
    assert(!('trail' in save || 'path' in save.records[0]))
    await snap(tag)
    if (mobile) await cmd('trail')
    else await page.keyboard.press('m')
    assert.equal(await mode(), 'trail')
    const mid = result.marks.findIndex((x) => x.label === '起動リレー')
    const primary = result.marks.findIndex((x) => x.what === (run === 1 ? 'found' : 'hurt'))
    assert.equal(await page.evaluate(() => __study.app.review), primary)
    await snap(tag + '-open')
    await click('[data-step="' + mid + '"]')
    assert.match(await $('#review').innerText(), /3\.2 m/)
    await snap(tag + '-upper')
    if (!mobile) {
      await page.keyboard.press('ArrowLeft')
      assert.equal(await page.evaluate(() => __study.app.review), mid - 1)
      await page.keyboard.press('ArrowRight')
    }
    const take = result.marks.find((x) => x.label === '水揚げ台帳')
    const point = await $('#plan').evaluate((el, p) => {
      const b = el.getBoundingClientRect(),
        scale = Math.min(b.width / 648, b.height / 702)
      return {
        x: b.x + b.width / 2 + p.x * 10.55 * scale,
        y: b.y + b.height / 2 + (224 - p.y * 10.55) * scale,
      }
    }, take)
    const tapPin = () =>
      mobile ? page.touchscreen.tap(point.x, point.y) : page.mouse.click(point.x, point.y)
    await tapPin()
    assert.equal(await page.evaluate(() => __study.app.review), result.marks.indexOf(take))
    if (run === 2) {
      await tapPin()
      assert.equal(
        await page.evaluate(() => __study.app.review),
        result.marks.findIndex((m) => m.what === 'healed'),
      )
      await tapPin()
      assert.equal(await page.evaluate(() => __study.app.review), result.marks.indexOf(take))
      assert.equal(await page.evaluate(() => visualViewport.scale), 1)
    }
    const [download] = await Promise.all([page.waitForEvent('download'), cmd('notes')])
    const body = readFileSync(await download.path(), 'utf8')
    assert.equal(body, fieldNotes(g, result.marks.indexOf(take)))
    writeFileSync(resolve(base, tag + '.md'), body)
    assert(download.suggestedFilename().endsWith('.md'))
    if (mobile) await click('.close')
    else await page.keyboard.press('Escape')
    assert.equal(await mode(), 'result')
    await cmd('trail')
    assert.equal(await page.evaluate(() => __study.app.review), result.marks.indexOf(take))
    await click('.primary[data-cmd=back]')
    assert.deepEqual(await saved(), save)
    checks.push({ tag, summary, result })
    console.log('PASS', tag, which, result.marks.length, 'marks', 'notes length', body.length)
    if (run === 1) {
      await cmd('home')
      if (mobile) await page.setViewportSize({ width: 844, height: 390 })
      await click('#config')
      await $('select[data-pref=assist]').selectOption('1')
      await click('.primary[data-cmd=back]')
      await click('#deploy')
    }
  }
  await cmd('kit')
  await cmd('lure')
  await click('.primary[data-cmd=back]')
  await cmd('retry')
  const next = await page.evaluate(() => {
    const { g } = __study.app
    return [g.phase, g.kit, g.casePoints, g.trail.marks.length, g.trail.path.length]
  })
  assert.deepEqual(next, [1, 'lure', 0, 1, 1])
  assert.equal((await saved()).runs, 2)
  assert.deepEqual(errors, [])
  console.log('PASS retry', next)
} finally {
  await browser.close()
  writeFileSync(resolve(base, which + '.json'), JSON.stringify({ checks, errors }, null, 2) + '\n')
}
