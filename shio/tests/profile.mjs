// Full browser diagnostics on the configured renderer, including the second
// scene with first-person hands. The clock is real, the input path scripted.
import { chromium } from 'playwright-core'
import { readFileSync, writeFileSync } from 'node:fs'
import { performance } from 'node:perf_hooks'
const flags = process.argv.slice(2),
  quality = flags[0] || 'low'
const [width, height] = (flags[1] || '1120x630').split('x').map(Number)
const frames = Number(flags[2] || 60)
const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/chromium',
  args: ['--enable-unsafe-swiftshader'],
})
const page = await browser.newPage({ viewport: { width, height } })
const body = readFileSync('build/Test.html')
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text().slice(0, 500))
})
await page.route('https://shio.test/', (r) => r.fulfill({ body, contentType: 'text/html; charset=utf-8' }))
await page.addInitScript((quality) => {
  window.__SHIO_MANUAL__ = true
  localStorage.setItem(
    'shiomachi.1',
    JSON.stringify({ records: [], rescued: [], prefs: { quality, noise: 0 } }),
  )
}, quality)
try {
  const t = performance.now()
  await page.goto('https://shio.test/', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => !!window.__study)
  const init = performance.now() - t
  await page.screenshot()
  const first = performance.now() - t
  await page.locator('#deploy').click()
  await page.keyboard.down('w')
  const report = await page.evaluate(async (n) => {
    const { app, v, step } = __study
    const device = v.hardware,
      canvas = v.renderer.domElement,
      info = v.renderer.info
    info.autoReset = false
    const rows = []
    const next = () => new Promise((r) => requestAnimationFrame(r))
    let last = await next()
    for (let i = 0; i < n; i++) {
      info.reset()
      const t = performance.now()
      step(15)
      const cpu = performance.now() - t
      const now = await next()
      rows.push({
        frame: i,
        elapsed: Math.round(now - last),
        cpu: +cpu.toFixed(2),
        calls: info.render.calls,
        triangles: info.render.triangles,
        t: +app.g.time.toFixed(2),
      })
      last = now
    }
    return {
      device,
      rendered: [canvas.width, canvas.height],
      msaa: v.renderer.getContext().getContextAttributes().antialias,
      resources: info.memory,
      rows,
    }
  }, frames)
  const stats = (field) => {
    const list = report.rows.map((r) => r[field]).sort((a, b) => a - b)
    const p = (q) => list[Math.ceil(q * list.length) - 1]
    return [p(0.5), p(0.95), p(0.99)]
  }
  const s = {
    quality,
    viewport: [width, height],
    init: Math.round(init),
    firstScreenshot: Math.round(first),
    bytes: body.length,
    frames,
    elapsed: stats('elapsed'),
    cpu: stats('cpu'),
    calls: stats('calls'),
    triangles: stats('triangles'),
    above50: report.rows.filter((r) => r.elapsed > 50).length,
    errors,
  }
  console.log(JSON.stringify(s))
  writeFileSync(process.env.TO || 'build/profile.json', JSON.stringify({ ...s, ...report }, null, 2) + '\n')
  if (errors.length) process.exitCode = 1
} finally {
  await browser.close()
}
