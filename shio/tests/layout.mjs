// Exercise the shipped HTML and HUD including a real collection prompt. The only
// replay control is the same first leg as in review.mjs. No rescaling the HUD.
import { passage } from './passage.mjs'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { chromium } from 'playwright-core'
const { tape } = passage()
const base = resolve(process.env.OUT || 'build/layout')
mkdirSync(base, { recursive: true })
const body = readFileSync('build/Test.html')
const url = 'https://shio.test/'
const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/chromium',
  args: ['--enable-unsafe-swiftshader'],
})
const checks = [],
  errors = [],
  images = process.argv.includes('shots')
const mobile = !process.argv.includes('desktop')
try {
  const page = await browser.newPage({
    viewport: { width: 844, height: 390 },
    hasTouch: mobile,
    isMobile: mobile,
  })
  await page.route(url, (r) => r.fulfill({ body, contentType: 'text/html; charset=utf-8' }))
  await page.addInitScript(() => {
    window.__SHIO_MANUAL__ = true
  })
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.goto(url)
  await page.waitForFunction(() => !!window.__study)
  const sizes = mobile
    ? [
        [390, 844],
        [844, 390],
        [360, 780],
        [320, 640],
        [667, 375],
        [568, 320],
        [932, 430],
      ]
    : [
        [1366, 768],
        [1920, 1080],
        [1024, 768],
        [1620, 675],
      ]
  async function inspect(label) {
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height })
      await page.waitForFunction((w) => innerWidth === w, width)
      if (await page.evaluate(() => __study.app.mode === 'pause')) {
        if (mobile) await page.locator('.primary[data-cmd=back]').tap()
        else await page.locator('.primary[data-cmd=back]').click()
      }
      await page.evaluate(() => __study.draw())
      const info = await page.evaluate(() => {
        const s =
          document.body.dataset.mode === 'home'
            ? '#home button,.mast,.brief,#story,#starter'
            : '#play button,#pad,#health,#items,#compressor,#onboard,#focus'
        const rect = (el) => {
          const { x, y, width: w, height: h } = el.getBoundingClientRect()
          return { id: el.id || el.className, x, y, w, h, button: el.tagName === 'BUTTON' }
        }
        const boxes = [...document.querySelectorAll(s)].map(rect).filter((b) => b.w > 0 && b.h > 0)
        const issues = []
        const field = rect(document.getElementById('field'))
        if (field.x || field.y || field.w !== innerWidth || field.h !== innerHeight)
          issues.push('canvas not full')
        if (visualViewport.scale !== 1 || document.documentElement.scrollWidth > innerWidth)
          issues.push('zoom or overflow')
        for (const [i, b] of boxes.entries()) {
          if (b.button && navigator.maxTouchPoints && Math.min(b.w, b.h) < 43.95) issues.push(b.id + ' small')
          if (b.x < 0 || b.y < 0 || b.x + b.w > innerWidth + 0.1 || b.y + b.h > innerHeight + 0.1)
            issues.push(b.id + ' clipped')
          if (!b.button) continue
          for (const [j, a] of boxes.entries()) {
            if (i === j || (a.button && i > j)) continue
            const u = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)
            const v = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)
            if (u > 1 && v > 1) issues.push([b.id, a.id, Math.round(u), Math.round(v)].join(' '))
          }
        }
        return { issues, mode: document.body.dataset.mode, boxes }
      })
      const sized = width + 'x' + height
      checks.push({ sized, label, ...info })
      console.log(label, sized, info.issues)
      assert.equal(info.mode, label === 'home' ? 'home' : 'play')
      if (images && width !== 320 && width !== 360 && width !== 932 && width !== 667)
        await page.screenshot({ path: resolve(base, sized + '-' + label + '.jpg'), quality: 91 })
    }
  }
  await inspect('home')
  if (mobile) await page.locator('#deploy').tap()
  else await page.locator('#deploy').click()
  await page.evaluate((k) => __study.step(1, [k]), tape[0])
  await inspect('first')
  await page.evaluate((t) => __study.step(t.length, t), tape.slice(1, 584))
  assert(await page.locator('#focus').isVisible())
  await inspect('pickup')
  assert.equal(checks.flatMap((t) => t.issues).length, 0)
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  writeFileSync(
    resolve(base, (mobile ? 'touch' : 'desktop') + '.json'),
    JSON.stringify({ checks, errors }, null, 2) + '\n',
  )
}
