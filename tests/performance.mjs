import { existsSync } from 'node:fs'
import { resolve, sep } from 'node:path'
import { chromium, devices } from 'playwright'

const sample = process.env.LIGHTNINGS_SAMPLE || 'desktop'
const seconds = Number(process.env.LIGHTNINGS_SECONDS || (sample === 'soak' ? 300 : 30))
const legacy = sample === 'baseline'
const root = resolve(legacy ? process.env.LIGHTNINGS_LEGACY_PATH || '_' : 'dist')
const desktop = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }

if (
  !['baseline', 'desktop', 'mobile', 'soak'].includes(sample) ||
  !Number.isFinite(seconds) ||
  seconds < 1
) {
  throw new Error('Use baseline, desktop, mobile, or soak with a positive duration in seconds.')
}
if (!existsSync(resolve(root, 'index.html'))) {
  throw new Error(
    legacy
      ? 'Set LIGHTNINGS_LEGACY_PATH to the archived baseline folder.'
      : 'Run npm run build first.',
  )
}

const browser = await chromium.launch()
try {
  const page = await browser.newPage(sample === 'mobile' ? devices['Pixel 7'] : desktop)
  await page.route('http://lightnings.test/**', (route) => {
    const path = decodeURIComponent(new URL(route.request().url()).pathname)
    const file = resolve(root, '.' + (path === '/' ? '/index.html' : path))
    return file.startsWith(root + sep) && existsSync(file)
      ? route.fulfill({ path: file })
      : route.abort()
  })
  await page.addInitScript(() => {
    const set = window.setInterval
    const clear = window.clearInterval
    const timers = new Set()
    let peakTimers = 0
    let intervals = 0
    let gaps
    let last
    let peak
    let started
    window.setInterval = (...args) => {
      const handle = set(...args)
      timers.add(handle)
      peakTimers = Math.max(peakTimers, timers.size)
      intervals++
      return handle
    }
    window.clearInterval = (handle) => {
      timers.delete(handle)
      return clear(handle)
    }
    window.beginSample = () => {
      gaps = []
      peak = { bolts: 0, sparks: 0, segments: 0 }
      last = undefined
      started = undefined
      peakTimers = timers.size
      intervals = 0
    }
    window.endSample = () => {
      const ordered = gaps.slice().sort((a, b) => a - b)
      const percentile = (ratio) =>
        Number(ordered[Math.floor((ordered.length - 1) * ratio)]?.toFixed(2))
      const elapsed = (last - started) / 1000
      return {
        elapsed: Number(elapsed.toFixed(2)),
        fps: Number((gaps.length / elapsed).toFixed(2)),
        medianFrameMs: percentile(0.5),
        p95FrameMs: percentile(0.95),
        p99FrameMs: percentile(0.99),
        intervals,
        peakTimers,
        peak,
        finalScene: window.lightningsDiagnostics?.(),
      }
    }
    function update(t) {
      if (gaps) {
        // Chromium always supplies the same cadence probe for both builds.
        started ??= t
        if (last !== undefined) gaps.push(t - last)
        last = t
        const scene = window.lightningsDiagnostics?.()
        if (scene) {
          for (const key of Object.keys(peak)) peak[key] = Math.max(scene[key], peak[key])
        } else if (typeof lightnings !== 'undefined') {
          peak.bolts = Math.max(lightnings.length, peak.bolts)
          const segments = lightnings.reduce((total, bolt) => total + bolt.array.length - 1, 0)
          peak.segments = Math.max(segments, peak.segments)
        }
      }
      requestAnimationFrame(update)
    }
    requestAnimationFrame(update)
  })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('HeapProfiler.enable')
  await page.goto('http://lightnings.test/?seed=3182026&diagnostics=1')
  await page.waitForTimeout(1000)

  const heap = []
  async function sampleHeap(atSeconds) {
    const { usedSize: before } = await cdp.send('Runtime.getHeapUsage')
    await cdp.send('HeapProfiler.collectGarbage')
    const { usedSize: after } = await cdp.send('Runtime.getHeapUsage')
    heap.push({ atSeconds, before, after })
  }

  if (sample === 'soak') {
    await page.getByText('Advanced settings').click()
    await page.getByLabel('Graphics').selectOption('high')
    await page.getByText('Advanced settings').click()
  }
  await sampleHeap(0)
  await page.evaluate(() => window.beginSample())
  if (sample === 'soak') {
    const modes = ['Energy Orb', 'Plasma Globe', 'Thunderstorm', 'Tesla Arc', 'Freeform']
    for (let elapsed = 0; elapsed < seconds; elapsed += 12) {
      await page
        .getByRole('button', { name: modes[(elapsed / 12) % modes.length], exact: true })
        .click()
      await page.waitForTimeout(Math.min(12, seconds - elapsed) * 1000)
      const mark = Math.min(elapsed + 12, seconds)
      if (mark % 60 === 0 || mark === seconds) {
        await page.getByRole('button', { name: 'Energy Orb', exact: true }).click()
        await page.getByRole('button', { name: 'Reset simulation' }).click()
        await sampleHeap(mark)
        process.stderr.write(`Soak measurement at ${mark}s\n`)
      }
    }
  } else {
    await page.waitForTimeout(seconds * 1000)
  }
  const frames = await page.evaluate(() => window.endSample())
  if (sample !== 'soak') await sampleHeap(seconds)
  const selected = { sample, chromium: browser.version(), ...frames, heap, errors }
  console.log(JSON.stringify(selected, null, 2))
  if (errors.length) process.exitCode = 1
} finally {
  await browser.close()
}
