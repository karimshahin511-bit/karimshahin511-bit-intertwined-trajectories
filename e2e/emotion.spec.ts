import { expect, test, type Page } from '@playwright/test'

/**
 * The emotional layer (group review 2026-12-13): the camera frames the pair as they come close, two fingers brought
 * together bring the lights together, frantic tapping makes the heart race. Speed weighting itself is unit-tested
 * (src/scenes/kit/gestures.test.ts) because pointer timing on a CI machine is not reliable enough to compare speeds here.
 */
type Dbg = { phase: string; sceneId: number | null; camera: { zoom: number; x: number; y: number }; heart: { bpm: number } }
const dbg = (page: Page) => page.evaluate(() => (window as unknown as { __IT_DEBUG: Dbg }).__IT_DEBUG)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const B = (page: Page, key: string): Promise<any> => page.evaluate((k) => (window as unknown as { __IT_B?: Record<string, unknown> }).__IT_B?.[k] ?? null, key)

function watchErrors(page: Page): string[] {
  const errors: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  return errors
}

async function enter(page: Page, id: number) {
  await page.goto('/?test&manual')
  await page.getByTestId('begin').click()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('graph-ui')).toBeVisible()
  await page.evaluate((n) => {
    const go = (window as unknown as { __IT_GO: { progress: (n: number) => void; scene: (id: number) => void; store: { setState: (s: object) => void } } }).__IT_GO
    go.progress(n - 1)
    if (n >= 7) go.store.setState({ choice: 'yes' })
    go.scene(n)
  }, id)
  await expect.poll(async () => (await dbg(page)).sceneId, { timeout: 15_000 }).toBe(id)
  await page.waitForTimeout(3_500) // the dissolve settles
}

test('the camera stays wide while the two are apart and tightens on them when they meet', async ({ page }) => {
  test.setTimeout(120_000)
  const errors = watchErrors(page)
  await enter(page, 7)
  const wide = (await dbg(page)).camera.zoom
  expect(wide).toBeLessThan(1.1)
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await expect(page.getByTestId('narrative')).toContainText('There you are.', { timeout: 40_000 })
  await expect.poll(async () => (await dbg(page)).camera.zoom, { timeout: 20_000 }).toBeGreaterThan(wide + 0.12)
  expect(errors, errors.join('\n')).toEqual([])
})

test.describe('two fingers', () => {
  test.use({ hasTouch: true })
  test('Connection: bringing two fingers together holds the two lights; spreading them lets go', async ({ page }) => {
    test.setTimeout(120_000)
    const errors = watchErrors(page)
    await enter(page, 3)
    expect((await B(page, 'orbit')).step).toBe('apart')
    const cdp = await page.context().newCDPSession(page)
    const touch = (type: string, a: number, b: number) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: type === 'touchEnd' ? [] : [{ x: 720 - a, y: 450, id: 1 }, { x: 720 + b, y: 450, id: 2 }],
      })
    await touch('touchStart', 220, 220)
    for (let d = 220; d >= 120; d -= 20) await touch('touchMove', d, d)
    await expect.poll(async () => (await B(page, 'orbit')).step, { timeout: 10_000 }).toMatch(/^held/)
    for (let d = 120; d <= 260; d += 20) await touch('touchMove', d, d)
    await expect.poll(async () => (await B(page, 'orbit')).step, { timeout: 10_000 }).not.toMatch(/^held/)
    await touch('touchEnd', 0, 0)
    expect(errors, errors.join('\n')).toEqual([])
  })
})

test('Uncertainty: frantic tapping makes the heart race', async ({ page }) => {
  test.setTimeout(120_000)
  const errors = watchErrors(page)
  await enter(page, 4)
  // the scene really runs (it remounts once after the dissolve), then the heart settles at its calm pace
  await expect.poll(async () => (await B(page, 'overthinking'))?.t ?? 0, { timeout: 30_000 }).toBeGreaterThan(1.5)
  await page.waitForTimeout(6_000)
  const calm = (await dbg(page)).heart.bpm
  let peak = 0
  for (let i = 0; i < 24; i++) {
    await page.mouse.click(300 + (i % 10) * 70, 760)
    peak = Math.max(peak, (await B(page, 'frenzy')) ?? 0)
  }
  expect(peak).toBeGreaterThan(0.3)
  await expect.poll(async () => (await dbg(page)).heart.bpm, { timeout: 15_000 }).toBeGreaterThan(calm + 6)
  expect(errors, errors.join('\n')).toEqual([])
})
