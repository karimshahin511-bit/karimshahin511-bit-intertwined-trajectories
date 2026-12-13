import { expect, test, type Page } from '@playwright/test'
import { beatEntered, enterUnlocked } from './roadmap'

/** Stroke gently back and forth over the meeting point until `done` resolves (at most 40 back-and-forths). */
async function strokeUntil(page: Page, x: number, y: number, done: () => Promise<unknown>): Promise<void> {
  let finished = false
  const watcher = done().then(() => {
    finished = true
  })
  // a caress is slow (the scene weighs speed): steps of about 70 px with a pause
  const glide = async (from: number, to: number) => {
    for (let k = 1; k <= 3 && !finished; k++) {
      await page.mouse.move(from + ((to - from) * k) / 3, y)
      await page.waitForTimeout(150)
    }
  }
  for (let i = 0; i < 40 && !finished; i++) {
    await glide(x - 110, x + 110)
    await glide(x + 110, x - 110)
  }
  await watcher
}

/**
 * Interaction pass B: the activities layered on genesis and scenes 5-10. Each scene publishes what it simulates
 * on window.__IT_B (`?test` builds only), so the physical behaviour is asserted directly, by pointer and keyboard.
 */
const QA = 'test-results/qa/interaction-b-'
type Dbg = { phase: string; genesisStep: string; sceneId: number | null; settled: boolean; completed: number[] }
const dbg = (page: Page) => page.evaluate(() => (window as unknown as { __IT_DEBUG: Dbg }).__IT_DEBUG)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const B = (page: Page, key: string): Promise<any> => page.evaluate((k) => (window as unknown as { __IT_B?: Record<string, unknown> }).__IT_B?.[k] ?? null, key)
const narrative = (page: Page) => page.getByTestId('narrative')
const waitNarrative = (page: Page, text: string | RegExp, timeout = 20_000) => expect(narrative(page)).toContainText(text, { timeout })
const untilNarrative = (page: Page, text: string, timeout = 25_000) =>
  page.waitForFunction((t) => document.querySelector('[data-testid=narrative]')?.textContent?.includes(t), text, { polling: 40, timeout })
const until = (page: Page, key: string, pred: (v: any) => boolean, timeout = 15_000) => // eslint-disable-line @typescript-eslint/no-explicit-any
  expect.poll(async () => pred(await B(page, key)), { timeout, intervals: [100] }).toBe(true)

function watchErrors(page: Page): string[] {
  const errors: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  return errors
}

async function gotoScene(page: Page, id: number, firstLine: string) {
  await page.addInitScript(() => {
    ;(window as unknown as { __curtainOnAt: number }).__curtainOnAt = performance.now()
    setInterval(() => {
      const c = document.querySelector('[data-testid=curtain]')
      if (c && c.className.includes('curtain--on')) (window as unknown as { __curtainOnAt: number }).__curtainOnAt = performance.now()
    }, 40)
  })
  await page.goto('/?test&manual')
  await page.getByTestId('begin').click()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('graph-ui')).toBeVisible()
  await enterUnlocked(page, id)
  await expect.poll(async () => (await dbg(page)).sceneId, { timeout: 15_000 }).toBe(id)
  await waitNarrative(page, firstLine, 25_000)
  await page.waitForTimeout(400)
  await page.waitForFunction(() => performance.now() - (window as unknown as { __curtainOnAt: number }).__curtainOnAt > 1800, null, { polling: 100, timeout: 30_000 })
  await waitNarrative(page, firstLine, 10_000)
}

async function genesisTo0c(page: Page) {
  await page.goto('/?test&manual')
  await page.getByTestId('begin').click()
  // the old wake / thread steps are no longer on the default path: jump to them explicitly
  await page.waitForFunction(() => (window as unknown as { __IT_GO?: unknown }).__IT_GO)
  await page.evaluate(() => (window as unknown as { __IT_GO: { genesis: (id: string) => void } }).__IT_GO.genesis('0a'))
  await expect
    .poll(
      async () => {
        const step = (await dbg(page)).genesisStep
        if (step === '0a') await page.mouse.click(720, 450)
        return step
      },
      { timeout: 20_000, intervals: [400] },
    )
    .not.toBe('0a')
  await expect.poll(async () => (await dbg(page)).genesisStep, { timeout: 15_000 }).toBe('0c')
  await page.waitForTimeout(1200) // the thread fades in
}

test.describe('interaction B: genesis and scenes 5-10', () => {
  test.setTimeout(170_000)

  test('00 Genesis: touch rings the void, sweeping the pointer plucks the thread, drawing it down still advances', async ({ page }) => {
    const errors = watchErrors(page)
    await genesisTo0c(page)
    // the void answered the wake touch
    await until(page, 'genesis', (g) => g && g.ripples >= 1)
    const before = (await B(page, 'genesis')).ripples
    expect((await B(page, 'genesis')).plucks).toBe(0)
    // sweep across the thread (it hangs below the Pet)
    await page.mouse.move(640, 500)
    await page.mouse.move(820, 505, { steps: 8 })
    await until(page, 'genesis', (g) => g.ropeMaxAmp > 5 && g.plucks >= 1)
    await until(page, 'genesis', (g) => g.ripples > before)
    await page.screenshot({ path: QA + '00-pluck.png' })
    // the thread settles back to rest (a real spring, not a tween)
    await until(page, 'genesis', (g) => g.ropeAmp < 2, 8_000)
    // a touch anywhere rings the void again
    const r2 = (await B(page, 'genesis')).ripples
    await page.mouse.click(300, 250)
    await until(page, 'genesis', (g) => g.ripples > r2)
    // and the original mechanic still works: drag down
    await page.mouse.move(720, 450)
    await page.mouse.down()
    await page.mouse.move(720, 560, { steps: 8 })
    await page.mouse.up()
    await expect.poll(async () => (await dbg(page)).genesisStep, { timeout: 15_000 }).not.toBe('0c')
    await page.keyboard.press('Escape') // skip intro
    await expect.poll(async () => (await dbg(page)).phase, { timeout: 30_000 }).toBe('graph')
    expect(errors, errors.join('\n')).toEqual([])
  })

  test('00 Genesis: keyboard strums the thread (Left / Right), Down draws it', async ({ page }) => {
    const errors = watchErrors(page)
    await genesisTo0c(page)
    expect((await B(page, 'genesis')).plucks).toBe(0)
    await page.keyboard.press('ArrowRight')
    await until(page, 'genesis', (g) => g.plucks >= 1)
    await page.keyboard.press('ArrowLeft')
    await page.waitForTimeout(300)
    await page.keyboard.press('ArrowDown')
    await expect.poll(async () => (await dbg(page)).genesisStep, { timeout: 10_000 }).not.toBe('0c')
    expect(errors, errors.join('\n')).toEqual([])
  })

  test('05 Rejection: the pull is continuous (drift follows it), letting go recoils and cools, then consequence and Darkness', async ({ page }) => {
    const errors = watchErrors(page)
    await gotoScene(page, 5, 'Someone you hoped for')
    const rest = await B(page, 'rejection')
    // pull only a little: the figure drifts a little
    await page.mouse.move(504, 359)
    await page.mouse.down()
    // few steps: the scene lets go by itself after 6 s of pulling, and a slow machine takes over a second per move
    await page.mouse.move(560, 350)
    await until(page, 'rejection', (r) => r.tension > 0.15 && r.tension < 0.6)
    const light = await B(page, 'rejection')
    // pull harder: more tension, further drift
    await page.mouse.move(610, 335)
    await until(page, 'rejection', (r) => r.tension > light.tension + 0.05)
    await until(page, 'rejection', (r) => r.otherX > rest.otherX + 25)
    await page.screenshot({ path: QA + '05-tug.png' })
    const hard = await B(page, 'rejection')
    await page.mouse.up()
    await until(page, 'rejection', (r) => r.recoils >= 1)
    await until(page, 'rejection', (r) => r.tension < hard.tension * 0.5, 6_000) // letting go relaxes the tug
    await waitNarrative(page, /It wasn't about what you did/, 20_000)
    await expect.poll(async () => (await B(page, 'rejection')).cool, { timeout: 10_000 }).toBeGreaterThan(0.3)
    // the story goes on without a button: rejection hands over to Darkness (storyboard p2)
    await expect.poll(() => beatEntered(page, 'darkness'), { timeout: 60_000 }).toBe(true)
    expect(errors, errors.join('\n')).toEqual([])
  })

  test('05 Rejection: holding Right is the keyboard pull; releasing lets go, Darkness follows', async ({ page }) => {
    const errors = watchErrors(page)
    await gotoScene(page, 5, 'Someone you hoped for')
    await page.keyboard.down('ArrowRight')
    await until(page, 'rejection', (r) => r.tension > 0.45, 8_000)
    await page.keyboard.up('ArrowRight')
    await until(page, 'rejection', (r) => r.recoils >= 1, 8_000)
    await waitNarrative(page, /It wasn't about what you did/, 20_000)
    // the story goes on without a button: rejection hands over to Darkness (storyboard p2)
    await expect.poll(() => beatEntered(page, 'darkness'), { timeout: 60_000 }).toBe(true)
    expect(errors, errors.join('\n')).toEqual([])
  })

  test('06 Withdrawal: a held breath leaves a ring sized by its length, it can be taken back (pointer and keyboard)', async ({ page }) => {
    const errors = watchErrors(page)
    await gotoScene(page, 6, 'Stay as long as you need.')
    await page.mouse.move(720, 359)
    await page.mouse.down()
    await page.waitForTimeout(1900)
    await page.mouse.up()
    await until(page, 'withdrawal', (w) => w.rings >= 1 && w.segs === 1 && w.hold > 1)
    const kept = (await B(page, 'withdrawal')).hold
    await page.screenshot({ path: QA + '06-breath.png' })
    // tap in the empty space: the last breath is taken back
    await page.mouse.click(200, 760)
    await until(page, 'withdrawal', (w) => w.segs === 0 && w.hold < kept - 1)
    // keep another and take it back with Left
    await page.keyboard.down('Space')
    await page.waitForTimeout(1500)
    await page.keyboard.up('Space')
    await until(page, 'withdrawal', (w) => w.segs === 1)
    await page.keyboard.press('ArrowLeft')
    await until(page, 'withdrawal', (w) => w.segs === 0 && w.hold < 0.5)
    // small taps curl the Pet deeper
    await page.keyboard.press('Enter')
    await waitNarrative(page, 'Darker now. Rest here a while.', 10_000)
    await page.keyboard.press('Enter')
    await page.waitForTimeout(150)
    await page.keyboard.press('Enter')
    await until(page, 'withdrawal', (w) => w.curls >= 2)
    // the original mechanic completes it
    await waitNarrative(page, 'Stay as long as you need.', 20_000)
    await page.keyboard.down('Space')
    await waitNarrative(page, 'Lighter. Able to look outward again.', 40_000)
    await page.keyboard.up('Space')
    await expect.poll(async () => (await dbg(page)).settled, { timeout: 5_000 }).toBe(true)
    await until(page, 'withdrawal', (w) => w.level > 0.8, 8_000) // the space has reopened
    expect(errors, errors.join('\n')).toEqual([])
  })

  test('07 Real meeting: the Partner follows your height, sustained nearness warms the light, then stroke them to meet', async ({ page }) => {
    const errors = watchErrors(page)
    await gotoScene(page, 7, 'A warm light, already turning toward you.')
    const rest = await B(page, 'meeting')
    await page.mouse.move(300, 460)
    await page.mouse.down()
    await page.mouse.move(560, 430, { steps: 14 })
    // drawn toward each other: nearness and the field between them grow
    await until(page, 'meeting', (m) => m.near > 0.3 && m.dist < rest.dist - 300)
    await page.screenshot({ path: QA + '07-field.png' })
    await until(page, 'meeting', (m) => m.prox > 0.05 && m.light > 0.03, 12_000)
    // the Partner meets the Pet's height
    await until(page, 'meeting', (m) => Math.abs(m.partnerY - m.petY) < 120)
    await page.mouse.move(640, 395, { steps: 6 })
    await page.mouse.up()
    await waitNarrative(page, 'There you are.', 30_000)
    // the camera frames the pair, so find them on screen
    const mid = (await B(page, 'meeting')).mid as { x: number; y: number }
    await page.mouse.move(mid.x, mid.y)
    await page.mouse.down()
    // a press held still is not the gesture: nothing fills
    await page.waitForTimeout(1_200)
    expect((await B(page, 'meeting')).stroke).toBe(0)
    await strokeUntil(page, mid.x, mid.y, () => waitNarrative(page, 'Real. Two lights in the same room.', 45_000))
    await page.mouse.up()
    await expect.poll(async () => (await dbg(page)).settled, { timeout: 5_000 }).toBe(true)
    await expect(page.getByTestId('continue')).toBeVisible({ timeout: 30_000 })
    expect(errors, errors.join('\n')).toEqual([])
  })

  test('07 Real meeting: by keyboard, nearness accumulates warmth on its own', async ({ page }) => {
    const errors = watchErrors(page)
    await gotoScene(page, 7, 'A warm light, already turning toward you.')
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowRight')
    await waitNarrative(page, 'There you are.', 30_000)
    await until(page, 'meeting', (m) => m.prox > 0.15, 10_000)
    await page.keyboard.down('Space')
    await waitNarrative(page, 'Real. Two lights in the same room.', 20_000)
    await page.keyboard.up('Space')
    await expect.poll(async () => (await dbg(page)).settled, { timeout: 5_000 }).toBe(true)
    expect(errors, errors.join('\n')).toEqual([])
  })

  test('08 Shared moments: beads chain, can be flung, a miss is forgiven, undo takes a bead back (pointer + keyboard)', async ({ page }) => {
    const errors = watchErrors(page)
    await gotoScene(page, 8, 'Small moments, shared.')
    const answer = async (via: 'mouse' | 'key') => {
      await untilNarrative(page, 'They call, softly.', 30_000)
      if (via === 'mouse') await page.mouse.click(576, 405)
      else await page.keyboard.press('Space')
      await expect(narrative(page)).not.toContainText('They call, softly.', { timeout: 10_000 })
    }
    await answer('mouse')
    await until(page, 'shared', (s) => s.count === 1)
    // an answer with no call open is a miss: it costs nothing
    await page.mouse.click(576, 405)
    await until(page, 'shared', (s) => s.misses >= 1)
    expect((await B(page, 'shared')).count).toBe(1)
    await answer('key')
    await until(page, 'shared', (s) => s.count === 2 && s.links === 1)
    await page.waitForTimeout(1500) // let the shock settle
    // grab the first bead and fling it: the chain follows
    await page.mouse.move(541, 258)
    await page.mouse.down()
    await page.mouse.move(470, 200, { steps: 8 })
    await page.screenshot({ path: QA + '08-chain.png' })
    await page.mouse.move(430, 170, { steps: 4 })
    await page.mouse.up()
    await until(page, 'shared', (s) => s.flings >= 1)
    await page.waitForTimeout(1500)
    // undo with the keyboard, then again with a tap on the last lit bead
    await page.keyboard.press('Backspace')
    await until(page, 'shared', (s) => s.count === 1 && s.undos === 1)
    await answer('mouse')
    await until(page, 'shared', (s) => s.count === 2)
    await page.waitForTimeout(1800)
    const lit = (await B(page, 'shared')).beads[1] as number[] // wherever the chain has left it
    await page.mouse.click(lit[0], lit[1])
    await until(page, 'shared', (s) => s.count === 1 && s.undos === 2)
    // and the rhythm still completes
    await answer('key')
    await answer('mouse')
    await until(page, 'shared', (s) => s.count >= 3 && s.links >= 2)
    await answer('key')
    await waitNarrative(page, 'Moments, adding up.', 15_000)
    await expect.poll(async () => (await dbg(page)).settled, { timeout: 5_000 }).toBe(true)
    await expect(page.getByTestId('continue')).toBeVisible({ timeout: 30_000 })
    expect(errors, errors.join('\n')).toEqual([])
  })

  test('08 Shared moments: draw variant can step back with Left', async ({ page }) => {
    const errors = watchErrors(page)
    await gotoScene(page, 8, 'Small moments, shared.')
    await page.keyboard.press('ArrowRight')
    await waitNarrative(page, 'Together, a little higher.', 10_000)
    await page.keyboard.press('ArrowRight')
    await waitNarrative(page, 'Higher. A path forms below.', 10_000)
    await page.keyboard.press('ArrowLeft')
    await waitNarrative(page, 'Together, a little higher.', 10_000)
    await until(page, 'shared', (s) => s.undos >= 1)
    for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight')
    await waitNarrative(page, 'Moments, adding up.', 15_000)
    expect(errors, errors.join('\n')).toEqual([])
  })

  test('09 Ending: stations jump, the handle is 1:1, holding an arrow scrubs both ways, history lights up', async ({ page }) => {
    const errors = watchErrors(page)
    await gotoScene(page, 9, 'Look back along the path.')
    // tap a station to jump
    await page.mouse.click(144 + 144 * 5, 548)
    await until(page, 'ending', (e) => Math.abs(e.goal - 5) < 0.01 && e.taps >= 1)
    await until(page, 'ending', (e) => e.passes >= 4) // the stations on the way lit up
    await page.screenshot({ path: QA + '09-history.png' })
    await page.waitForTimeout(1200)
    // grab the handle and follow the pointer 1:1, backwards
    await page.mouse.move(144 + 144 * 5, 548)
    await page.mouse.down()
    await page.mouse.move(144 + 144 * 3.4, 548, { steps: 8 })
    await until(page, 'ending', (e) => Math.abs(e.goal - 3.4) < 0.2)
    await page.mouse.up()
    await until(page, 'ending', (e) => e.goal === 3)
    // hold Left: continuous scrub back
    await page.keyboard.down('ArrowLeft')
    await until(page, 'ending', (e) => e.goal < 2.2, 6_000)
    await page.keyboard.up('ArrowLeft')
    await until(page, 'ending', (e) => Number.isInteger(e.goal))
    // hold Right to the end
    await page.keyboard.down('ArrowRight')
    await until(page, 'ending', (e) => e.goal >= 8, 12_000)
    await page.keyboard.up('ArrowRight')
    await waitNarrative(page, 'Intertwined Trajectories', 15_000)
    await expect.poll(async () => (await dbg(page)).settled, { timeout: 5_000 }).toBe(true)
    await expect(page.getByTestId('continue')).toBeVisible({ timeout: 30_000 })
    expect(errors, errors.join('\n')).toEqual([])
  })

  test('10 Reveal: the whole graph is explorable (drag with inertia, keys, wheel), scenes light as you pass', async ({ page }) => {
    const errors = watchErrors(page)
    await gotoScene(page, 9, 'Look back along the path.')
    await page.keyboard.press('n')
    await expect(page.getByTestId('reveal-ui')).toBeVisible({ timeout: 10_000 })
    await page.getByTestId('reveal-skip').click()
    await expect(page.getByTestId('reveal-end-controls')).toBeVisible({ timeout: 30_000 })
    await until(page, 'reveal', (r) => r.open, 15_000)
    const start = await B(page, 'reveal')
    // drag the graph: it follows the pointer, and keeps going after a fast release
    await page.mouse.move(900, 600)
    await page.mouse.down()
    await page.mouse.move(700, 300, { steps: 3 })
    await page.mouse.move(520, 120, { steps: 3 })
    await page.mouse.up()
    await until(page, 'reveal', (r) => Math.abs(r.fx - start.fx) > 60 || Math.abs(r.fy - start.fy) > 60)
    await page.screenshot({ path: QA + '10-drag.png' })
    // keyboard: fly to scene 5 and scene 9; they light up (a ring the first time)
    await page.keyboard.press('5')
    await until(page, 'reveal', (r) => r.s > 0.9 && r.seen >= 1 && r.rings >= 1, 12_000)
    await page.screenshot({ path: QA + '10-scene5.png' })
    await page.keyboard.press('9')
    await until(page, 'reveal', (r) => r.seen >= 2, 12_000)
    // zoom out with the keyboard and the wheel, Home pulls back to the whole
    await page.keyboard.press('-')
    await page.mouse.move(720, 450)
    await page.mouse.wheel(0, 400)
    await until(page, 'reveal', (r) => r.s < 0.9, 6_000)
    await page.keyboard.press('Home')
    await until(page, 'reveal', (r) => Math.abs(r.s - r.whole) < 0.05, 8_000)
    // a tap on empty space when zoomed in also pulls back
    await page.keyboard.press('3')
    await until(page, 'reveal', (r) => r.s > 0.9, 8_000)
    // (find a spot at least 120 px from every scene)
    const pos = (await B(page, 'reveal')).pos as number[][]
    const spot = [[1100, 200], [200, 200], [1100, 700], [300, 700], [720, 150], [720, 750]].find(([x, y]) => pos.every(([nx, ny]) => Math.hypot(nx - x, ny - y) > 120))!
    await page.mouse.click(spot[0], spot[1])
    await until(page, 'reveal', (r) => Math.abs(r.s - r.whole) < 0.05, 8_000)
    await page.screenshot({ path: QA + '10-whole.png' })
    // the end controls still work
    await page.getByTestId('back-to-graph').click()
    await expect(page.getByTestId('graph-ui')).toBeVisible()
    expect(errors, errors.join('\n')).toEqual([])
  })
})
