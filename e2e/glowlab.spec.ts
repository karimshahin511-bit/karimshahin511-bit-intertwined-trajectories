import { expect, test, type Page } from '@playwright/test'

/** The GlowLab merge: flight, elastic Pet shape (pointer + keyboard), look, zoom, crowd (hold to slow time), soul flight. */
type Dbg = { phase: string; genesisStep: string; sceneId: number | null }
const dbg = (page: Page) => page.evaluate(() => (window as unknown as { __IT_DEBUG: Dbg }).__IT_DEBUG)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const B = (page: Page, key: string): Promise<any> => page.evaluate((k) => (window as unknown as { __IT_B?: Record<string, unknown> }).__IT_B?.[k] ?? null, key)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const until = (page: Page, key: string, pred: (v: any) => boolean, timeout = 15_000) =>
  expect.poll(async () => { const v = await B(page, key); return v != null && pred(v) }, { timeout, intervals: [200] }).toBe(true)
const step = (page: Page) => expect.poll(async () => (await dbg(page)).genesisStep, { timeout: 30_000, intervals: [250] })

async function toFlight(page: Page) {
  await page.goto('/?test')
  await page.getByTestId('begin').click()
  await expect.poll(async () => {
    const s = (await dbg(page)).genesisStep
    if (s === '0a') await page.mouse.click(720, 450)
    return s
  }, { timeout: 20_000, intervals: [400] }).not.toBe('0a')
  await step(page).toBe('0c')
  await page.mouse.move(720, 450)
  await page.mouse.down()
  await page.mouse.move(720, 560, { steps: 8 })
  await page.mouse.up()
  await step(page).toBe('0d')
}

async function flightToShape(page: Page) {
  await toFlight(page)
  await page.waitForTimeout(2900)
  await page.keyboard.press('Enter') // jump to the moon
  await page.waitForTimeout(1500)
  await page.keyboard.press('Enter') // hand over
  await step(page).toBe('shape')
  await page.waitForTimeout(900)
}

test('genesis: flight, shape by pointer, look, zoom out, crowd with hold-to-slow, then the graph', async ({ page }) => {
  test.setTimeout(180_000)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  await flightToShape(page)
  await until(page, 'shape', (s) => s.points >= 48 && s.points <= 64)
  // pull the Pet's edge out: the shape stays legal (area within 3%)
  await page.mouse.move(720 + 130, 450)
  await page.mouse.down()
  await page.mouse.move(720 + 330, 450 - 30, { steps: 14 })
  await until(page, 'shape', (s) => s.grabbed && s.pulled > 0.4)
  const mid = await B(page, 'shape')
  expect(Math.abs(mid.area - 1)).toBeLessThanOrEqual(0.03)
  await page.mouse.up()
  await until(page, 'shape', (s) => !s.grabbed && s.deviation > 0.05)
  await page.getByTestId('shape-done').click()
  await step(page).toBe('look')
  // look: eyes follow the pointer on both sides
  await page.mouse.move(300, 450, { steps: 6 })
  await page.mouse.move(1150, 450, { steps: 10 })
  await until(page, 'story', (s) => s.L && s.R, 12_000)
  await step(page).toBe('zoom')
  await page.mouse.move(720, 450)
  for (let i = 0; i < 6; i++) await page.mouse.wheel(0, 400)
  await until(page, 'story', (s) => s.Z < 0.6, 12_000)
  await step(page).toBe('crowd')
  const before = (await B(page, 'story')).ts
  await page.keyboard.down('Space')
  await until(page, 'story', (s) => s.ts < Math.min(0.5, before), 6_000)
  await until(page, 'story', (s) => s.slowed, 12_000)
  await page.keyboard.up('Space')
  // time passes: every press is one day; four days accelerate into a blur and the journey goes on
  await step(page).toBe('time')
  await page.waitForTimeout(700)
  const d0 = (await B(page, 'story')).days
  expect(d0).toBe(0)
  for (let i = 0; i < 4; i++) {
    await page.mouse.click(900, 600)
    await page.waitForTimeout(350)
  }
  await until(page, 'story', (s) => s.days >= 4 && s.speed > 2, 8_000)
  await until(page, 'story', (s) => s.blur > 0, 12_000)
  await expect.poll(async () => (await dbg(page)).phase, { timeout: 40_000 }).toBe('graph')
  expect(errors, errors.join('\n')).toEqual([])
})

test('shape by keyboard: Tab cycles anchors, arrows nudge, Enter confirms, shape persists', async ({ page }) => {
  await flightToShape(page)
  await page.getByTestId('shape-editor').focus()
  await page.keyboard.press('Tab')
  const a0 = (await B(page, 'shape')).anchor
  for (let i = 0; i < 8; i++) await page.keyboard.press('ArrowRight')
  await until(page, 'shape', (s) => s.deviation > 0.03)
  const s = await B(page, 'shape')
  expect(Math.abs(s.area - 1)).toBeLessThanOrEqual(0.03)
  expect(a0).toBeGreaterThanOrEqual(0)
  await page.keyboard.press('Enter')
  await step(page).toBe('look')
  const saved = await page.evaluate(() => (window as unknown as { __IT_DEBUG: { petShape?: number } }).__IT_DEBUG.petShape ?? 0)
  expect(saved).toBeGreaterThanOrEqual(48)
})

test('reduced motion: the flight is a cut, no overshoot', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await toFlight(page)
  await expect.poll(async () => (await dbg(page)).genesisStep, { timeout: 20_000 }).toBe('shape')
})

test('a fast double press never skips the flight or the shape step', async ({ page }) => {
  await toFlight(page)
  // two quick presses right after the flight began: nothing is skipped
  await page.evaluate(() => {
    for (let i = 0; i < 3; i++) window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }))
  })
  await page.waitForTimeout(600)
  expect((await dbg(page)).genesisStep).toBe('0d')
  await page.waitForTimeout(2300)
  await page.evaluate(() => {
    // one press jumps to the moon; the second, in the same instant, must not hand over
    for (let i = 0; i < 2; i++) window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }))
  })
  await page.waitForTimeout(300)
  expect((await dbg(page)).genesisStep).toBe('0d')
  await step(page).toBe('shape')
  // an Enter / double click on arrival does not confirm the shape
  await page.evaluate(() => {
    for (let i = 0; i < 2; i++) window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }))
  })
  await page.waitForTimeout(400)
  expect((await dbg(page)).genesisStep).toBe('shape')
})

test('crowd: holding slows time to ~0.07, the crowd is dense and the Pet leans in; release springs back', async ({ page }) => {
  await page.goto('/?test')
  await page.getByTestId('begin').click()
  await page.evaluate(() => (window as unknown as { __IT_GO: { genesis(id: string): void } }).__IT_GO.genesis('crowd'))
  await until(page, 'story', (s) => s.step === 'crowd' && s.crowdOn >= 20, 10_000)
  const z0 = (await B(page, 'story')).zt
  await page.mouse.move(720, 450)
  await page.mouse.down()
  await until(page, 'story', (s) => s.ts < 0.12, 25_000)
  const held = await B(page, 'story')
  expect(held.zt).toBeGreaterThan(z0) // the camera eases closer
  await page.mouse.up()
  await until(page, 'story', (s) => s.ts > 0.85, 25_000)
})
