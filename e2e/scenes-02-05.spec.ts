import { expect, test, type Page } from '@playwright/test'
import { beatEntered, unlockTo } from './roadmap'

/** Scenes 2-5: each mechanic is driven with keyboard and with the mouse; every run must reach consequence + Continue. */
const QA = process.env.QA_DIR // optional: save start / consequence screenshots here
const shot = async (page: Page, name: string) => {
  if (QA) await page.screenshot({ path: `${QA}/${name}.png` })
}

test.setTimeout(120_000)

async function enter(page: Page, id: number, errors: string[]) {
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  await page.goto('/?test&manual')
  await page.getByTestId('begin').click()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('graph-ui')).toBeVisible()
  await unlockTo(page, id)
  await page.getByTestId(`node-${id}`).evaluate((e) => (e as HTMLElement).click())
  await expect(page.getByTestId('scene-ui')).toHaveAttribute('data-scene', String(id))
  // the dissolve must be over (a slow machine remounts the scene behind the veil), then the sprites rasterise lazily in
  // software GL; give the scene a moment before input
  await expect(page.getByTestId('curtain')).not.toHaveClass(/curtain--on/, { timeout: 30_000 })
  await page.waitForTimeout(2500)
  // record every narrative line (some steps last barely a second; polling the DOM alone would miss them)
  await page.evaluate(() => {
    const w = window as unknown as { __said: string[] }
    w.__said = []
    const read = () => {
      const t = document.querySelector('[data-testid="narrative"]')?.textContent?.trim()
      if (t && w.__said[w.__said.length - 1] !== t) w.__said.push(t)
    }
    read()
    new MutationObserver(read).observe(document.body, { subtree: true, childList: true, characterData: true })
  })
}

const said = (page: Page, re: RegExp, timeout = 25_000) =>
  expect.poll(() => page.evaluate(() => (window as unknown as { __said: string[] }).__said.join('\n')), { timeout, intervals: [100, 200] }).toMatch(re)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const B = (page: Page, key: string): Promise<any> => page.evaluate((k) => (window as unknown as { __IT_B?: Record<string, unknown> }).__IT_B?.[k] ?? null, key)
const debug = (page: Page) => page.evaluate(() => (window as unknown as { __IT_DEBUG: { settled: boolean; completed: number[] } }).__IT_DEBUG)

/** The scene signalled complete() (consequence reached) and the Continue control appeared after its min dwell. */
async function expectContinue(page: Page, id: number) {
  await expect(page.getByTestId('continue')).toBeVisible({ timeout: 30_000 })
  const d = await debug(page)
  expect(d.settled).toBe(true)
  expect(d.completed).toContain(id)
}

// Retired with the narrative rebuild (wip/narrative): Curiosity no longer ends on Continue and its old copy lines are not
// played; every route now hands over to Following and Connection. Covered by e2e/narrative.spec.ts ("Curiosity then Following").
test.describe.skip('02 Curiosity (pre-rebuild mechanics)', () => {
  test('mouse drag approaches, their lights meet, Continue appears', async ({ page }) => {
    const errors: string[] = []
    await enter(page, 2, errors)
    await said(page, /Something draws you closer/)
    await shot(page, 'scenes-02-curiosity-start')
    await page.mouse.move(440, 418)
    await page.mouse.down()
    await page.mouse.move(560, 410, { steps: 2 }) // two big moves: robust when software GL drops the frame rate
    await page.mouse.up()
    await said(page, /Closer\. Violet light/)
    await said(page, /Their lights touch/)
    await expectContinue(page, 2)
    await shot(page, 'scenes-02-curiosity-consequence')
    expect(errors, errors.join('\n')).toEqual([])
  })

  test('keyboard: rushing makes them pull away; stepping back brings them closer', async ({ page }) => {
    const errors: string[] = []
    await enter(page, 2, errors)
    await page.keyboard.press('ArrowRight')
    await said(page, /Closer\. Violet light/)
    await page.keyboard.press('ArrowRight') // again, too soon
    await said(page, /Too fast\. They draw back/)
    await expectContinue(page, 2)
    await page.getByTestId('again').click()
    await page.waitForTimeout(2000)
    await page.keyboard.press('ArrowLeft')
    await said(page, /You step away/)
    await said(page, /You stepped back\. For once, they came closer/)
    await expectContinue(page, 2)
    expect(errors, errors.join('\n')).toEqual([])
  })

  test('waiting is an answer: they notice, then turn toward you', async ({ page }) => {
    const errors: string[] = []
    await enter(page, 2, errors)
    await said(page, /They notice/, 10_000)
    await said(page, /You stayed/, 10_000)
    await expectContinue(page, 2)
    expect(errors, errors.join('\n')).toEqual([])
  })
})

test.describe('03 Connection', () => {
  test('keyboard: Right touches, hold Space through held-1..3, release, answer the pulse with Enter', async ({ page }) => {
    const errors: string[] = []
    await enter(page, 3, errors)
    await said(page, /Two lights on the same loop/)
    await shot(page, 'scenes-03-connection-start')
    await page.keyboard.press('ArrowRight')
    await said(page, /They touch/)
    await page.keyboard.down('Space')
    await said(page, /Held\. Blue and violet/)
    await said(page, /Closer\. Their light leans/)
    await said(page, /Paths crossing/)
    await page.keyboard.up('Space')
    await said(page, /Close, and still not one/)
    await said(page, /A pulse from them/, 10_000)
    await page.keyboard.press('Enter')
    await said(page, /Answered\. For now\./)
    await expectContinue(page, 3)
    await shot(page, 'scenes-03-connection-consequence')
    expect(errors, errors.join('\n')).toEqual([])
  })

  test('mouse: an early release loosens the hold, and the black hole follows', async ({ page }) => {
    const errors: string[] = []
    await enter(page, 3, errors)
    await page.mouse.click(700, 450)
    await said(page, /They touch/)
    await page.mouse.move(760, 450)
    await page.mouse.down()
    await said(page, /Held\. Blue and violet/)
    await said(page, /Closer\. Their light leans/)
    await page.mouse.up() // let go at held-2
    await said(page, /You loosen your hold/)
    // every route through Connection ends in the black hole (storyboard p1)
    await expect.poll(() => beatEntered(page, 'blackhole'), { timeout: 60_000 }).toBe(true)
    expect(errors, errors.join('\n')).toEqual([])
  })

  test('mouse: click touches, press-and-hold holds, click the Partner answers', async ({ page }) => {
    const errors: string[] = []
    await enter(page, 3, errors)
    await page.mouse.click(700, 450)
    await page.mouse.move(760, 450)
    await page.mouse.down()
    await said(page, /Paths crossing/, 20_000)
    await page.mouse.up()
    await said(page, /A pulse from them/, 12_000)
    // the Partner's head, wherever the camera has framed it
    const at = await page.evaluate(() => (window as unknown as { __IT_B: { orbit: { otherOnScreen: { x: number; y: number } } } }).__IT_B.orbit.otherOnScreen)
    await page.mouse.click(at.x, at.y)
    await said(page, /Answered/)
    await expectContinue(page, 3)
    expect(errors, errors.join('\n')).toEqual([])
  })
})

// Retired with the narrative rebuild: scene 4 is now Overthinking (disturbances to tap / drag, control never gained),
// the "untangle the ring" mechanic and its copy are gone. Covered by e2e/narrative.spec.ts ("Overthinking").
test.describe.skip('04 Uncertainty (pre-rebuild mechanics)', () => {
  test('taps tangle the ring, holding still loosens it, a reply arrives', async ({ page }) => {
    const errors: string[] = []
    await enter(page, 4, errors)
    await said(page, /Silence\. What does it mean/)
    await shot(page, 'scenes-04-uncertainty-start')
    await page.mouse.click(720, 437)
    await said(page, /Every guess pulls tighter/)
    await page.keyboard.press('Enter')
    await said(page, /Doubt, louder/)
    await page.mouse.click(720, 437)
    await said(page, /Too tight to see them/)
    await page.keyboard.down('Space')
    await said(page, /Breathe\. The ring loosens/)
    await said(page, /Clearer\. Their light, still far/, 12_000)
    await page.keyboard.up('Space')
    await said(page, /A reply\. Late, and brief/)
    await expectContinue(page, 4)
    await shot(page, 'scenes-04-uncertainty-consequence')
    expect(errors, errors.join('\n')).toEqual([])
  })

  test('tangles decay on their own; turning away lets the distance grow', async ({ page }) => {
    const errors: string[] = []
    await enter(page, 4, errors)
    await page.mouse.click(720, 437)
    await said(page, /Every guess pulls tighter/)
    await said(page, /Silence\. What does it mean/, 8_000) // decayed after ~4 s
    await page.keyboard.press('ArrowLeft')
    await said(page, /You turn away/)
    await said(page, /The distance grows/)
    await expect(page.getByTestId('continue')).toBeVisible({ timeout: 30_000 })
    expect(errors, errors.join('\n')).toEqual([])
  })
})

test.describe('05 Rejection', () => {
  test('mouse drag toward the other figure: it drifts away, the Pet is rejected', async ({ page }) => {
    const errors: string[] = []
    await enter(page, 5, errors)
    await said(page, /Someone you hoped for/)
    await shot(page, 'scenes-05-rejection-start')
    await page.mouse.move(504, 359)
    await page.mouse.down()
    await page.mouse.move(640, 330, { steps: 20 })
    // the reach is narrated once the unanswered convergence that opens the scene is over (6.5 s of wall clock from
    // the scene's start, at most 1 s per frame): still holding on, the Pet is reaching, so it goes on to `acting`
    await said(page, /The closer you reach, the further they drift/, 20_000)
    await page.mouse.up()
    await said(page, /It wasn't about what you did/)
    await shot(page, 'scenes-05-rejection-consequence')
    // no Continue: rejection hands over to Darkness (storyboard p2)
    await expect.poll(() => beatEntered(page, 'darkness'), { timeout: 60_000 }).toBe(true)
    expect(errors, errors.join('\n')).toEqual([])
  })

  test('keyboard ArrowRight reaches, then Darkness', async ({ page }) => {
    const errors: string[] = []
    await enter(page, 5, errors)
    await page.keyboard.press('ArrowRight')
    await said(page, /The closer you reach/)
    await said(page, /It wasn't about what you did/)
    await expect.poll(() => beatEntered(page, 'darkness'), { timeout: 60_000 }).toBe(true)
    expect(errors, errors.join('\n')).toEqual([])
  })

  test('idle through the convergence (6.5 s) stops reaching (alt) and settles the same way, then Darkness', async ({ page }) => {
    const errors: string[] = []
    await enter(page, 5, errors)
    await said(page, /You stop reaching\. The space settles/, 40_000)
    expect(await page.evaluate(() => (window as unknown as { __said: string[] }).__said.join('\n'))).not.toMatch(/The closer you reach/)
    await said(page, /It wasn't about what you did/)
    await expect.poll(() => beatEntered(page, 'darkness'), { timeout: 60_000 }).toBe(true)
    expect(errors, errors.join('\n')).toEqual([])
  })
  test('the unanswered convergence opens the scene: the Pet signals, nothing answers, the world runs ahead of it', async ({ page }) => {
    const errors: string[] = []
    await enter(page, 5, errors)
    await expect.poll(() => beatEntered(page, 'convergence'), { timeout: 30_000 }).toBe(true)
    // sample the beat until it ends: time runs ahead (from the slowed 0.1 to above 1) and no signal is ever answered
    let maxTs = 0
    let answered = false
    await expect
      .poll(
        async () => {
          const c = await B(page, 'convergence')
          if (!c) return false
          answered ||= c.answered !== false
          maxTs = Math.max(maxTs, c.timeScale)
          return c.done
        },
        { timeout: 60_000, intervals: [100] },
      )
      .toBe(true)
    const c = await B(page, 'convergence')
    expect(answered).toBe(false)
    expect(maxTs).toBeGreaterThan(1)
    expect(c.signals).toBeGreaterThanOrEqual(2) // its own pulses went out (1.4 s and 3 s into the beat), unanswered
    expect(c.answered).toBe(false)
    expect(c.point).toBe(0) // the recalled point of convergence has gone out
    await expect.poll(() => page.evaluate(() => (window as unknown as { __IT_DEBUG: { relational: { shared: number } } }).__IT_DEBUG.relational.shared), { timeout: 20_000 }).toBeLessThan(0.1)
    expect(['acting', 'alt', 'consequence', 'compare', 'dark']).toContain((await B(page, 'rejection')).step)
    expect(errors, errors.join('\n')).toEqual([])
  })

  test('reduced motion: the convergence keeps time steady (no acceleration), the story still goes on to Darkness', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const errors: string[] = []
    await enter(page, 5, errors)
    const seen = new Set<number>()
    await expect
      .poll(
        async () => {
          const c = await B(page, 'convergence')
          if (!c) return false
          seen.add(c.timeScale)
          return c.done
        },
        { timeout: 60_000, intervals: [100] },
      )
      .toBe(true)
    expect([...seen]).toEqual([1])
    expect((await B(page, 'convergence')).signals).toBeGreaterThanOrEqual(2) // the signals still go out, unanswered
    await expect.poll(() => beatEntered(page, 'darkness'), { timeout: 90_000 }).toBe(true)
    expect(errors, errors.join('\n')).toEqual([])
  })

  test('jealousy plays out by itself: input has no effect, its progress completes, Darkness follows', async ({ page }) => {
    const errors: string[] = []
    await enter(page, 5, errors)
    await expect.poll(async () => (await B(page, 'rejection'))?.step, { timeout: 90_000, intervals: [50] }).toBe('compare')
    expect(await beatEntered(page, 'jealousy')).toBe(true)
    const r0 = await B(page, 'rejection')
    const c0 = await B(page, 'convergence')
    // try everything that acts elsewhere in the scene: reach (Right, Enter), let go (Left), drag the Pet
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('Enter')
    await page.keyboard.press('ArrowLeft')
    await page.mouse.move(c0.pet.x, c0.pet.y)
    await page.mouse.down()
    await page.mouse.move(c0.pet.x - 220, c0.pet.y + 200, { steps: 6 })
    await page.mouse.up()
    const r1 = await B(page, 'rejection')
    const c1 = await B(page, 'convergence')
    expect(['compare', 'dark']).toContain(r1.step) // never back to reaching
    expect(r1.tension).toBeLessThan(0.05)
    expect(r1.recoils).toBe(r0.recoils)
    expect(c1.signals).toBe(c0.signals)
    expect(Math.hypot(c1.pet.x - (c0.pet.x - 220), c1.pet.y - (c0.pet.y + 200))).toBeGreaterThan(150) // the Pet did not follow the drag
    await expect.poll(async () => { const p = await B(page, 'jealousy'); return p != null && p.done && p.p >= 1 }, { timeout: 60_000 }).toBe(true)
    await expect.poll(() => beatEntered(page, 'darkness'), { timeout: 60_000 }).toBe(true)
    expect(errors, errors.join('\n')).toEqual([])
  })
})
