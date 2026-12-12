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
  await page.goto('/?test&manual')
  await page.getByTestId('begin').click()
  await step(page).toBe('0d') // Begin opens directly on the cinematic flight
}

/** Flight time (s): the flight clock advances by the frame time, clamped, so on a slow machine it runs behind the wall clock. */
const flightAt = (page: Page, t: number) => until(page, 'flight', (f) => f.t >= t, 60_000)
const FLIGHT_MOON = 11.5

async function flightToShape(page: Page) {
  await toFlight(page)
  await flightAt(page, 2.6) // a press jumps to the moon only once the flight is under way (>= 2.5 s)
  await page.keyboard.press('Enter') // jump to the moon
  await flightAt(page, FLIGHT_MOON + 1.25) // the moon must have been seen (>= 1.2 s) before a press hands over
  await page.waitForTimeout(750) // and two presses are never closer than 0.7 s
  await page.keyboard.press('Enter') // hand over
  await step(page).toBe('shape')
  await page.waitForTimeout(900)
}

test('genesis: flight, shape by pointer, zoom out, crowd with hold-to-slow, the other entity is found and tapped, Curiosity begins', async ({ page }) => {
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
  await step(page).toBe('zoom')
  await page.mouse.move(720, 450)
  for (let i = 0; i < 6; i++) await page.mouse.wheel(0, 400)
  await until(page, 'story', (s) => s.Z < 0.6, 12_000)
  await step(page).toBe('crowd')
  const before = (await B(page, 'story')).ts
  await page.keyboard.down('Space')
  await until(page, 'story', (s) => s.ts < Math.min(0.5, before), 6_000)
  await until(page, 'story', (s) => s.slowed, 12_000)
  // keep holding: the other entity (its own luminous field) resolves and is discovered; time then STAYS slowed
  await until(page, 'story', (s) => s.discovered, 60_000)
  await page.keyboard.up('Space')
  await page.waitForTimeout(1500)
  expect((await B(page, 'story')).ts).toBeLessThan(0.2)
  // a tap on its light is the transition into Curiosity (the signifier ring sits on it)
  const o = (await B(page, 'story')).other
  await page.mouse.click(o.x, o.y)
  await expect.poll(async () => (await dbg(page)).phase, { timeout: 40_000 }).toBe('scene')
  expect((await dbg(page)).sceneId).toBe(2)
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
  await step(page).toBe('zoom')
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
  await flightAt(page, 2.6)
  await page.waitForTimeout(750)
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
  await page.goto('/?test&manual')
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
