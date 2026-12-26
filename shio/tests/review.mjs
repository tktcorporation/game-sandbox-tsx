// Play a set of input commands through the QA-only port. No positions,
// health, outcomes or inventory are written to the running game.
// 'film' renders every 4 simulation ticks. It is not a live FPS benchmark.
import { passage } from './passage.mjs'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
const path = process.argv[2] || 'quay',
  film = process.argv.includes('film')
const { tape, summary, stops, g } = passage({ path })
const dest = process.env.OUT || 'build/' + path + (film ? '-film' : '-review')
mkdirSync(dest, { recursive: true })
const w = Number(process.env.WIDTH || 1120),
  h = Math.round((w * 9) / 16)
const frames = 30,
  perFrame = 120 / frames
const endTime = summary.steps / 120
const seconds = Math.ceil(endTime * frames) / frames + 2
const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/chromium',
  args: ['--enable-unsafe-swiftshader'],
})
const page = await browser.newPage({ viewport: { width: w, height: h } })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text().slice(0, 800))
})
const url = 'https://shio.test/'
await page.route(url, (r) =>
  r.fulfill({ contentType: 'text/html; charset=utf-8', body: readFileSync('build/Test.html') }),
)
await page.addInitScript(
  ({ seconds, quality }) => {
    window.__SHIO_MANUAL__ = true
    // All sound is the game's own Web Audio mix. Submit it against the same
    // simulation time as the video even when GPU emulation is slower than real time.
    window.AudioContext = function () {
      const ac = new OfflineAudioContext(2, Math.ceil(44100 * seconds), 44100)
      Object.defineProperty(ac, 'currentTime', { get: () => window.__study?.app?.g?.time || 0 })
      ac.resume = async () => {}
      ac.suspend = async () => {}
      window.mix = ac
      return ac
    }
    if (!localStorage.getItem('shiomachi.1'))
      localStorage.setItem('shiomachi.1', JSON.stringify({ records: [], rescued: [], prefs: { quality } }))
  },
  { seconds, quality: process.env.QUALITY || 'high' },
)
const name = (i) => resolve(dest, 'frame-' + String(i).padStart(4, '0') + '.jpg')
async function snap(i) {
  await page.screenshot({ path: name(i), quality: 93, animations: 'disabled' })
}
try {
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => !!window.__study)
  await page.locator('#deploy').click()
  await page.evaluate((t) => {
    window.inputTape = t
  }, tape)
  const keyTimes = [
    0.02, 1, 2.1, 3.45, 4.2, 4.88, 5.12, 5.9, 6.55, 7.45, 8.6, 9.36, 10.2, 11.48, 12.88, 14.1, 15.1, 16.3,
    17.9, 19.7, 22.6, 24.72,
  ]
  const moments = new Set(
    keyTimes.concat(stops.filter((s) => s.id).map((s) => s.time - 0.16)).map((n) => Math.floor(n * frames)),
  )
  const count = Math.ceil(tape.length / perFrame)
  let last = 0
  await page.evaluate(() => __study.step(0))
  await snap(0)
  for (let frame = 1; frame <= count; frame++) {
    if (!film && frame !== count && !moments.has(frame)) continue
    const until = Math.min(frame * perFrame, tape.length)
    await page.evaluate(([i, j]) => __study.step(j - i, inputTape.slice(i, j)), [last, until])
    last = until
    await snap(frame)
    if (!film || frame % 30 === 0 || frame === count) console.log(frame, count)
    if (errors.length) throw Error(errors[0])
  }
  const result = await page.evaluate(() => {
    const { g, mode, profile, report } = __study.app
    return {
      mode,
      end: g.end,
      time: +g.time.toFixed(2),
      health: g.health,
      hits: g.hits,
      downs: g.downs,
      shots: g.shots,
      score: profile.best,
      lit: report?.beacon,
      rescued: profile.rescued,
      events: g.events.map((e) => [e.what, e.time]),
    }
  })
  assert.equal(result.mode, 'result')
  for (const k of ['time', 'end', 'score', 'shots', 'hits', 'downs']) assert.equal(result[k], summary[k], k)
  assert.equal(result.health, summary.hp)
  assert.deepEqual(
    result.events,
    g.events.map((e) => [e.what, e.time]),
  )
  assert.equal(result.lit, path === 'five')
  const samples = await page.evaluate(async () => {
    const rendered = await window.mix.startRendering()
    const [left, right] = [rendered.getChannelData(0), rendered.getChannelData(1)]
    const ints = new Int16Array(left.length * 2)
    let power = 0,
      peak = 0,
      delta = 0,
      clips = 0
    for (let i = 0; i < left.length; i++) {
      const l = left[i],
        r = right[i]
      power += l * l + r * r
      delta += Math.abs(l - r)
      peak = Math.max(peak, Math.abs(l), Math.abs(r))
      if (Math.max(Math.abs(l), Math.abs(r)) > 1) clips++
      ints[2 * i] = Math.max(-32767, Math.min(32767, l * 32767))
      ints[2 * i + 1] = Math.max(-32767, Math.min(32767, r * 32767))
    }
    const bytes = new Uint8Array(ints.buffer),
      chunks = []
    for (let i = 0; i < bytes.length; i += 24576)
      chunks.push(btoa(String.fromCharCode(...bytes.subarray(i, i + 24576))))
    return { chunks, stats: { peak, clips, rms: Math.sqrt(power / ints.length), delta: delta / left.length } }
  })
  const pcm = Buffer.concat(samples.chunks.map((s) => Buffer.from(s, 'base64')))
  assert(samples.stats.rms > 0.001 && samples.stats.delta > 0.0001)
  writeFileSync(resolve(dest, 'mix.pcm'), pcm)
  writeFileSync(
    resolve(dest, 'report.json'),
    JSON.stringify({ summary, stops, result, sound: samples.stats, errors }, null, 2) + '\n',
  )
  console.log('checked', summary, samples.stats)
  if (path === 'five') {
    await page.locator('[data-cmd=home]').click()
    await page.evaluate(() => __study.draw())
    assert.match(await page.locator('#story').textContent(), /灯台が復旧/)
    await page.locator('#locker').click()
    await snap('log')
    await page.locator('.primary[data-cmd=back]').click()
    await page.reload()
    await page.waitForFunction(() => !!window.__study)
    assert.equal(await page.locator('#shelf').textContent(), '5 / 5')
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
if (film) {
  const r = spawnSync(
    'ffmpeg',
    [
      '-v',
      'error',
      '-y',
      '-framerate',
      String(frames),
      '-i',
      resolve(dest, 'frame-%04d.jpg'),
      '-f',
      's16le',
      '-ar',
      '44100',
      '-ac',
      '2',
      '-i',
      resolve(dest, 'mix.pcm'),
      '-vf',
      'tpad=stop_mode=clone:stop_duration=2',
      '-r',
      String(frames),
      '-c:v',
      'libx264',
      '-preset',
      'medium',
      '-crf',
      '17',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-b:a',
      '160k',
      '-shortest',
      '-movflags',
      '+faststart',
      resolve(dest, 'passage.mp4'),
    ],
    { stdio: 'inherit' },
  )
  assert.equal(r.status, 0)
}
