import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

type Probe = {
  time: number
  bolts: number
  segments: number
  sparks: number
  running: boolean
  quality: string
  backingPixels: number
  pointer: { x: number; y: number; active: boolean; pressed: boolean }
  orb: { x: number; y: number }
  source: { x: number; y: number }
  target: { x: number; y: number }
  viewport: { x: number; y: number; width: number; height: number }
}

function probe(page: Page) {
  return page.evaluate(() =>
    (window as unknown as { lightningsDiagnostics: () => Probe }).lightningsDiagnostics(),
  )
}

test.beforeEach(async ({ page }) => {
  await page.goto('/?seed=3182026&diagnostics=1')
  await expect(page.getByRole('heading', { name: 'Energy Orb' })).toBeVisible()
  await expect.poll(async () => (await probe(page)).bolts).toBeGreaterThan(0)
})

test('all modes render, electrical settings persist, and defaults can be restored', async ({
  page,
}) => {
  for (const name of ['Plasma Globe', 'Thunderstorm', 'Tesla Arc', 'Freeform', 'Energy Orb']) {
    const button = page.getByRole('button', { name, exact: true })
    await button.click()
    await expect(button).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByRole('heading', { name, exact: true })).toBeVisible()
    await expect.poll(async () => (await probe(page)).bolts).toBeGreaterThan(0)
  }
  await page.getByRole('button', { name: 'Violet Storm', exact: true }).click()
  await expect(page.getByRole('slider', { name: 'Branching' })).toHaveValue('79')
  await page.getByRole('slider', { name: 'Glow' }).fill('84')
  await page.getByText('Advanced settings').click()
  await page.getByLabel('Background').selectOption('deep')
  await page.getByLabel('Graphics').selectOption('low')
  await expect.poll(async () => (await probe(page)).quality).toBe('low')
  await page.reload()
  await expect(page.getByRole('button', { name: 'Violet Storm' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(page.getByRole('slider', { name: 'Glow' })).toHaveValue('84')
  await page.getByText('Advanced settings').click()
  await expect(page.getByLabel('Background')).toHaveValue('deep')
  await expect(page.getByLabel('Graphics')).toHaveValue('low')
  await page.getByRole('button', { name: 'Restore default settings' }).click()
  await expect(page.getByRole('slider', { name: 'Glow' })).toHaveValue('64')
})

test('playback, reset, control visibility and native or in-page fullscreen work', async ({
  page,
}) => {
  await page.getByRole('button', { name: 'Pause', exact: true }).click()
  const frozen = await probe(page)
  expect(frozen.running).toBe(false)
  await page.waitForTimeout(180)
  expect((await probe(page)).time).toBe(frozen.time)
  await page.getByRole('button', { name: 'Reset simulation' }).click()
  expect((await probe(page)).time).toBe(0)
  await page.getByRole('button', { name: 'Resume' }).click()
  await expect.poll(async () => (await probe(page)).time).toBeGreaterThan(0.1)
  await page.getByRole('button', { name: 'Collapse controls' }).click()
  await expect(page.getByRole('complementary')).toBeHidden()
  await expect(page.getByRole('button', { name: 'Show controls' })).toBeFocused()
  await page.reload()
  await expect(page.getByRole('complementary')).toBeHidden()
  await page.getByRole('button', { name: 'Show controls' }).click()
  await page.getByRole('button', { name: 'Fullscreen', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Exit fullscreen' })).toBeVisible()
  expect(
    await page.evaluate(
      () => Boolean(document.fullscreenElement) || document.body.classList.contains('immersive'),
    ),
  ).toBe(true)
  await page.getByRole('button', { name: 'Exit fullscreen' }).click()
  await expect(page.getByRole('button', { name: 'Fullscreen', exact: true })).toBeVisible()
})

test('reduced motion stays still and enhanced effects always require an acknowledgement', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(page.getByRole('status')).toHaveText('Reduced motion')
  expect((await probe(page)).running).toBe(false)
  await page.getByText('Advanced settings').click()
  await page.getByRole('button', { name: 'Apply low intensity' }).click()
  await expect(page.getByRole('slider', { name: 'Intensity' })).toHaveValue('19')
  await page.getByLabel('Motion').selectOption('full')
  await expect(page.getByRole('status')).toHaveText('Live')
  await page.getByRole('button', { name: 'Enable enhanced effects' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  expect((await probe(page)).running).toBe(false)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(page.getByRole('button', { name: 'Enable enhanced effects' })).toHaveAttribute(
    'aria-pressed',
    'false',
  )
  await page.getByRole('button', { name: 'Enable enhanced effects' }).click()
  await page.getByRole('button', { name: 'Enable effects', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Disable enhanced effects' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await page.getByRole('slider', { name: 'Intensity' }).fill('91')
  await page.reload()
  await expect(page.getByRole('slider', { name: 'Intensity' })).toHaveValue('91')
  await page.getByText('Advanced settings').click()
  await expect(page.getByRole('button', { name: 'Enable enhanced effects' })).toHaveAttribute(
    'aria-pressed',
    'false',
  )
})

test('pointer input attracts the orb and Freeform allows placement and keyboard positioning', async ({
  page,
}, info) => {
  const canvas = (await page.locator('#field').boundingBox())!
  const before = await probe(page)
  const x = before.viewport.width * 0.76
  const y = before.viewport.y + before.viewport.height * 0.5
  if (info.project.name === 'mobile') {
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x, y: canvas.y + y }],
    })
    await expect.poll(async () => (await probe(page)).orb.x).toBeGreaterThan(before.orb.x + 18)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    expect((await probe(page)).pointer.active).toBe(false)
  } else {
    await page.mouse.move(x, canvas.y + y)
    await expect.poll(async () => (await probe(page)).orb.x).toBeGreaterThan(before.orb.x + 25)
    if (info.project.name === 'chromium') {
      const cdp = await page.context().newCDPSession(page)
      await cdp.send('Input.dispatchMouseEvent', {
        type: 'mousePressed',
        x,
        y: canvas.y + y,
        button: 'left',
        buttons: 1,
        clickCount: 1,
        pointerType: 'pen',
      })
      expect((await probe(page)).pointer.pressed).toBe(true)
      await cdp.send('Input.dispatchMouseEvent', {
        type: 'mouseReleased',
        x,
        y: canvas.y + y,
        button: 'left',
        buttons: 0,
        clickCount: 1,
        pointerType: 'pen',
      })
    }
  }
  await page.getByRole('button', { name: 'Freeform' }).click()
  const target = page.getByRole('button', { name: 'Target node' })
  const original = (await probe(page)).target.x
  await target.focus()
  await page.keyboard.press('ArrowLeft')
  expect((await probe(page)).target.x).toBe(original - 6)
  await target.click()
  await expect(target).toHaveAttribute('aria-pressed', 'true')
  const placeX = before.viewport.width * 0.55
  await page.mouse.click(placeX, canvas.y + y)
  expect(Math.abs((await probe(page)).target.x - placeX)).toBeLessThan(2)
  await expect(target).toHaveAttribute('aria-pressed', 'false')
  const position = (await probe(page)).target
  await page.mouse.move(position.x, canvas.y + position.y)
  await page.mouse.down()
  await page.mouse.move(position.x + 34, canvas.y + position.y - 18, { steps: 5 })
  await page.mouse.up()
  await expect.poll(async () => (await probe(page)).target.x).toBeCloseTo(position.x + 34)
})

test('resize stays inside pixel budget and the loop suspends on visibility changes', async ({
  page,
}) => {
  await page.setViewportSize({ width: 820, height: 820 })
  await expect.poll(async () => (await page.locator('#field').boundingBox())?.width).toBe(820)
  expect((await probe(page)).backingPixels).toBeLessThanOrEqual(3_850_000)
  expect(await page.evaluate(() => document.documentElement.scrollWidth === innerWidth)).toBe(true)
  await page.setViewportSize({ width: 320, height: 568 })
  await expect(page.getByRole('button', { name: 'Hide controls' })).toBeInViewport({ ratio: 1 })
  await expect(page.getByRole('button', { name: 'Energy Orb' })).toBeInViewport({ ratio: 1 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth === innerWidth)).toBe(true)
  await page.setViewportSize({ width: 780, height: 390 })
  await expect(page.getByRole('button', { name: 'Hide controls' })).toBeInViewport({ ratio: 1 })
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  const stopped = await probe(page)
  expect(stopped.running).toBe(false)
  await page.waitForTimeout(160)
  expect((await probe(page)).time).toBe(stopped.time)
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect.poll(async () => (await probe(page)).time).toBeGreaterThan(stopped.time)
})

test('the in-page fallback works when native fullscreen is denied', async ({ page }) => {
  await page.evaluate(() => {
    document.documentElement.requestFullscreen = () => Promise.reject(new Error('Unavailable'))
  })
  await page.getByRole('button', { name: 'Fullscreen', exact: true }).click()
  await expect(page.locator('body')).toHaveClass('immersive')
  await page.keyboard.press('Escape')
  await expect(page.locator('body')).not.toHaveClass('immersive')
  await expect(page.getByRole('button', { name: 'Fullscreen', exact: true })).toBeVisible()
})

test('controls and the warning dialog pass automated accessibility checks', async ({ page }) => {
  const scan = () =>
    new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  expect((await scan()).violations).toEqual([])
  await page.getByText('Advanced settings').click()
  await page.getByRole('button', { name: 'Enable enhanced effects' }).click()
  expect((await scan()).violations).toEqual([])
})

test('capture the live renderer in each mode', async ({ page }, info) => {
  test.skip(
    process.env.CAPTURE_LIGHTNINGS !== '1' || !['chromium', 'mobile'].includes(info.project.name),
    'Set CAPTURE_LIGHTNINGS=1 to refresh the committed images',
  )
  const screenshot = (path: string) =>
    page.screenshot({ path, type: 'jpeg', quality: 91, scale: 'css' })
  await page.evaluate(() => document.fonts.ready)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect.poll(async () => (await probe(page)).running).toBe(false)
  if (info.project.name === 'mobile') {
    await screenshot('docs/screenshots/mobile.jpg')
    return
  }
  const scenes = [
    ['Energy Orb', 'Electric Blue', 'energy-orb'],
    ['Plasma Globe', 'Emerald Plasma', 'plasma-globe'],
    ['Thunderstorm', 'Violet Storm', 'thunderstorm'],
    ['Tesla Arc', 'Golden Arc', 'tesla-arc'],
    ['Freeform', 'Crimson Energy', 'freeform'],
  ]
  for (const [name, palette, file] of scenes) {
    await page.getByRole('button', { name, exact: true }).click()
    await page.getByRole('button', { name: palette, exact: true }).click()
    await page.getByRole('button', { name: 'Reset simulation' }).click()
    const toolbar = (await page.getByRole('button', { name: 'Reset simulation' }).boundingBox())!
    await page.mouse.move(toolbar.x + 5, toolbar.y + 5)
    await screenshot(`docs/screenshots/${file}.jpg`)
  }
  await page.setViewportSize({ width: 1200, height: 630 })
  await page.getByRole('button', { name: 'Energy Orb', exact: true }).click()
  await page.getByRole('button', { name: 'Electric Blue', exact: true }).click()
  await page.getByRole('button', { name: 'Hide controls' }).click()
  await page.getByRole('button', { name: 'Reset simulation' }).click()
  await expect.poll(async () => (await probe(page)).viewport.width).toBe(1200)
  await screenshot('public/social-preview.jpg')
})
