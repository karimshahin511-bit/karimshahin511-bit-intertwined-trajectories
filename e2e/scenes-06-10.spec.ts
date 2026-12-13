import { expect, test, type Page } from '@playwright/test'
import { enterUnlocked } from './roadmap'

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

const QA = 'test-results/qa/'
type Dbg = { phase: string; sceneId: number | null; settled: boolean; completed: number[] }
const dbg = (page: Page) => page.evaluate(() => (window as unknown as { __IT_DEBUG: Dbg }).__IT_DEBUG)
const narrative = (page: Page) => page.getByTestId('narrative')
const waitNarrative = (page: Page, text: string | RegExp, timeout = 20_000) => expect(narrative(page)).toContainText(text, { timeout })

function watchErrors(page: Page): string[] {
  const errors: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  return errors
}

/** landing -> skip intro -> graph, then N repeatedly walks the prototype order (N counts a scene as passed). */
async function gotoScene(page: Page, id: number, firstLine: string) {
  // The app mounts the incoming scene under the outgoing world's key for half a dissolve and remounts it afterwards
  // (App.useDissolvedKey), which is slow on a software-GL CI machine. Track the curtain so we can wait for it to settle.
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

/** Narrative flashes by quickly on slow frames: poll in the page itself. */
const untilNarrative = (page: Page, text: string, timeout = 25_000) =>
  page.waitForFunction((t) => document.querySelector('[data-testid=narrative]')?.textContent?.includes(t), text, { polling: 40, timeout })

test.describe('scenes 6-9 and the final reveal', () => {
  test.setTimeout(150_000)

  test('06 Withdrawal: press and hold breathes the light back (mouse), the story reflects on the graph', async ({ page }) => {
    const errors = watchErrors(page)
    await gotoScene(page, 6, 'Stay as long as you need.')
    await page.screenshot({ path: QA + 'scenes-06-start.png' })
    await page.mouse.move(720, 359)
    await page.mouse.down()
    await waitNarrative(page, 'In. Out. A little light returns.', 10_000)
    await page.screenshot({ path: QA + 'scenes-06-acting.png' })
    await waitNarrative(page, 'Lighter. Able to look outward again.', 30_000)
    await page.mouse.up()
    await expect.poll(async () => (await dbg(page)).settled, { timeout: 5_000 }).toBe(true)
    await page.waitForTimeout(2_500)
    await page.screenshot({ path: QA + 'scenes-06-consequence.png' })
    // Withdrawal ends the first arc: the story reflects on the graph and asks the one question (no Continue button)
    await expect.poll(async () => (await dbg(page)).phase, { timeout: 60_000 }).toBe('graph')
    await expect(page.getByTestId('reflection')).toBeVisible()
    expect(errors, errors.join('\n')).toEqual([])
  })

  test('06 Withdrawal: Enter curls the Pet in (alt) and returns; Space hold finishes it (keyboard)', async ({ page }) => {
    const errors = watchErrors(page)
    await gotoScene(page, 6, 'Stay as long as you need.')
    await page.keyboard.press('Enter')
    await waitNarrative(page, 'Darker now. Rest here a while.', 10_000)
    await page.screenshot({ path: QA + 'scenes-06-alt.png' })
    await waitNarrative(page, 'Stay as long as you need.', 15_000)
    await page.keyboard.down('Space')
    await waitNarrative(page, 'In. Out. A little light returns.', 10_000)
    await waitNarrative(page, 'Lighter. Able to look outward again.', 30_000)
    await page.keyboard.up('Space')
    await expect.poll(async () => (await dbg(page)).settled, { timeout: 5_000 }).toBe(true)
    expect(errors, errors.join('\n')).toEqual([])
  })

  test('07 Real meeting: drag to meet halfway, stroke the two together (mouse), Continue appears', async ({ page }) => {
    const errors = watchErrors(page)
    await gotoScene(page, 7, 'A warm light, already turning toward you.')
    await page.screenshot({ path: QA + 'scenes-07-start.png' })
    await page.mouse.move(300, 460)
    await page.mouse.down()
    await page.mouse.move(450, 465, { steps: 10 })
    await waitNarrative(page, 'Every step is seen. They move too.', 10_000)
    await page.mouse.move(640, 395, { steps: 10 })
    await page.mouse.up()
    await waitNarrative(page, 'There you are.', 30_000)
    await page.screenshot({ path: QA + 'scenes-07-meet.png' })
    // the camera frames the pair, so find them on screen each time
    const mid = () => page.evaluate(() => (window as unknown as { __IT_B: { meeting: { mid: { x: number; y: number } } } }).__IT_B.meeting.mid)
    let at = await mid()
    await page.mouse.move(at.x, at.y)
    await page.mouse.down()
    await strokeUntil(page, at.x, at.y, () => untilNarrative(page, 'Their light answers yours.'))
    at = await mid()
    await strokeUntil(page, at.x, at.y, () => waitNarrative(page, 'Real. Two lights in the same room.', 45_000))
    await page.mouse.up()
    await expect.poll(async () => (await dbg(page)).settled, { timeout: 5_000 }).toBe(true)
    await page.waitForTimeout(2_000)
    await page.screenshot({ path: QA + 'scenes-07-consequence.png' })
    await expect(page.getByTestId('continue')).toBeVisible({ timeout: 30_000 })
    expect(errors, errors.join('\n')).toEqual([])
  })

  test('07 Real meeting: swiping across the veiled Partner uncovers its light', async ({ page }) => {
    const errors = watchErrors(page)
    await gotoScene(page, 7, 'A warm light, already turning toward you.')
    const meeting = () => page.evaluate(() => (window as unknown as { __IT_B: { meeting: { veil: number; swiped: number; partnerOnScreen: { x: number; y: number } } } }).__IT_B.meeting)
    const { partnerOnScreen: at } = await meeting()
    await page.mouse.move(at.x - 120, at.y)
    await page.mouse.down()
    for (let i = 0; i < 3; i++) {
      await page.mouse.move(at.x + 120, at.y + 10, { steps: 2 })
      await page.mouse.move(at.x - 120, at.y - 10, { steps: 2 })
    }
    await page.mouse.up()
    const m = await meeting()
    expect(m.swiped).toBeGreaterThan(400)
    await expect.poll(async () => (await meeting()).veil, { timeout: 10_000 }).toBeLessThan(0.3)
    expect(errors, errors.join('\n')).toEqual([])
  })

  test('07 Real meeting: keyboard (Right x2, then hold Space)', async ({ page }) => {
    const errors = watchErrors(page)
    await gotoScene(page, 7, 'A warm light, already turning toward you.')
    await page.keyboard.press('ArrowRight')
    await waitNarrative(page, 'Every step is seen. They move too.', 10_000)
    await page.keyboard.press('ArrowRight')
    await waitNarrative(page, 'There you are.', 30_000)
    await page.keyboard.down('Space')
    await waitNarrative(page, 'Real. Two lights in the same room.', 20_000)
    await page.keyboard.up('Space')
    await expect.poll(async () => (await dbg(page)).settled, { timeout: 5_000 }).toBe(true)
    expect(errors, errors.join('\n')).toEqual([])
  })

  test('08 Shared moments: answer the Partner in rhythm (mouse and Space) to build four beads', async ({ page }) => {
    const errors = watchErrors(page)
    await gotoScene(page, 8, 'Small moments, shared.')
    await page.screenshot({ path: QA + 'scenes-08-start.png' })
    for (let n = 1; n <= 4; n++) {
      await untilNarrative(page, 'They call, softly.', 30_000)
      if (n % 2) await page.mouse.click(576, 405)
      else await page.keyboard.press('Space')
      // the call line stays in the DOM until the Partner's echo replaces it; do not mistake it for the next call
      await expect(narrative(page)).not.toContainText('They call, softly.', { timeout: 10_000 })
      if (n === 2) {
        await waitNarrative(page, /In time|You answer/, 10_000)
        await page.screenshot({ path: QA + 'scenes-08-acting.png' })
      }
    }
    await waitNarrative(page, 'Moments, adding up.', 15_000)
    await expect.poll(async () => (await dbg(page)).settled, { timeout: 5_000 }).toBe(true)
    await page.waitForTimeout(2_000)
    await page.screenshot({ path: QA + 'scenes-08-consequence.png' })
    await expect(page.getByTestId('continue')).toBeVisible({ timeout: 30_000 })
    expect(errors, errors.join('\n')).toEqual([])
  })

  test('08 Shared moments: draw variant by keyboard (Right climbs the beads)', async ({ page }) => {
    const errors = watchErrors(page)
    await gotoScene(page, 8, 'Small moments, shared.')
    await page.keyboard.press('ArrowRight')
    await waitNarrative(page, 'Together, a little higher.', 10_000)
    await page.keyboard.press('ArrowRight')
    await waitNarrative(page, 'Higher. A path forms below.', 10_000)
    await page.keyboard.press('ArrowRight')
    await waitNarrative(page, 'They keep pace, unasked.', 10_000)
    await page.keyboard.press('ArrowRight')
    await waitNarrative(page, 'Almost there.', 10_000)
    await page.keyboard.press('ArrowRight')
    await waitNarrative(page, 'Moments, adding up.', 10_000)
    await expect.poll(async () => (await dbg(page)).settled, { timeout: 5_000 }).toBe(true)
    expect(errors, errors.join('\n')).toEqual([])
  })

  test('09 Ending: scrub with the pointer and keys, then Continue opens the reveal; Back to graph', async ({ page }) => {
    const errors = watchErrors(page)
    await gotoScene(page, 9, 'Look back along the path.')
    await page.screenshot({ path: QA + 'scenes-09-start.png' })
    await page.mouse.move(400, 500)
    await page.mouse.down()
    await page.mouse.move(700, 500, { steps: 12 })
    await waitNarrative(page, 'a closeness that drifted its own way,', 10_000)
    await page.screenshot({ path: QA + 'scenes-09-mid.png' })
    await page.mouse.up()
    // step the scrub back with the key until the first line shows (a slow frame may have carried it further than one step)
    // one press per moment, waiting for the moment to show: each press moves the target, and on a slow frame the
    // playhead lags behind it, so pressing on a timer would step past the first line to the intro
    for (let i = 0; i < 9; i++) {
      const now = (await narrative(page).textContent()) ?? ''
      if (now.includes('A first light at the edge of the night,')) break
      // past the first moment back to the intro line: one step forward again (Right), otherwise step back (Left)
      await page.keyboard.press(now.includes('Look back along the path.') ? 'ArrowRight' : 'ArrowLeft')
      await page.waitForFunction((t) => (document.querySelector('[data-testid=narrative]')?.textContent ?? '') !== t, now, { polling: 50, timeout: 20_000 })
    }
    await waitNarrative(page, 'A first light at the edge of the night,', 1_000)
    await page.keyboard.press('End')
    await waitNarrative(page, 'Intertwined Trajectories', 15_000)
    await expect.poll(async () => (await dbg(page)).settled, { timeout: 5_000 }).toBe(true)
    await page.waitForTimeout(2_500)
    await page.screenshot({ path: QA + 'scenes-09-consequence.png' })

    // Continue -> Final Reveal 9b close
    await page.getByTestId('continue').click()
    await expect(page.getByTestId('reveal-ui')).toBeVisible({ timeout: 10_000 })
    expect((await dbg(page)).phase).toBe('reveal')
    await expect(page.getByTestId('reveal-ui')).toHaveAttribute('data-step', '0')
    // the soul flight: two trajectories start apart, approach and phase-lock (Kuramoto order parameter -> 1)
    const flight = () => page.evaluate(() => (window as unknown as { __IT_B?: { reveal?: { flight?: { dist: number; r: number; phase: string } } } }).__IT_B?.reveal?.flight ?? null)
    await expect.poll(async () => ((await flight())?.dist ?? 0) > 150, { timeout: 8_000 }).toBe(true)
    await page.mouse.move(720, 450)
    await page.mouse.down() // leaning in quickens the approach
    await expect.poll(async () => (await flight())?.phase, { timeout: 40_000 }).toBe('dance')
    await page.mouse.up()
    expect((await flight())!.r).toBeGreaterThan(0.9)
    await page.waitForTimeout(2_500)
    await page.screenshot({ path: QA + 'scenes-10-close.png' })
    // keyboard: Enter -> pullback, Enter -> whole graph
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('reveal-ui')).toHaveAttribute('data-step', '1')
    await page.waitForTimeout(1_800)
    await page.screenshot({ path: QA + 'scenes-10-pullback.png' })
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('reveal-ui')).toHaveAttribute('data-step', '2')
    await expect(page.getByTestId('reveal-end-controls')).toBeVisible()
    await expect(page.getByText(/About the group/i)).toHaveCount(0)
    await page.waitForTimeout(3_000)
    await page.screenshot({ path: QA + 'scenes-10-whole.png' })
    await page.getByTestId('back-to-graph').click()
    await expect(page.getByTestId('graph-ui')).toBeVisible()
    expect(errors, errors.join('\n')).toEqual([])
  })

  test('10 Reveal: auto-plays close -> pullback -> whole graph and Again restarts the journey', async ({ page }) => {
    const errors = watchErrors(page)
    await gotoScene(page, 9, 'Look back along the path.')
    await page.keyboard.press('n')
    await expect(page.getByTestId('reveal-ui')).toBeVisible({ timeout: 10_000 })
    await page.getByTestId('reveal-skip').click()
    await expect(page.getByTestId('reveal-ui')).not.toHaveAttribute('data-step', '0')
    await expect(page.getByTestId('reveal-end-controls')).toBeVisible({ timeout: 30_000 })
    await page.getByTestId('again').click()
    await expect(page.getByTestId('graph-ui')).toBeVisible()
    expect((await dbg(page)).completed).toEqual([])
    expect(errors, errors.join('\n')).toEqual([])
  })
})
