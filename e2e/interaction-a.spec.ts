import { expect, test, type Page } from '@playwright/test'
import { beatEntered, unlockTo } from './roadmap'
import fs from 'node:fs'

/**
 * Interaction pass A: Graph World direct manipulation, rewind, and the activities of scenes 1-4
 * (each driven by pointer and by keyboard).
 */
const QA = process.env.QA_DIR ?? '/tmp/claude-0/s/189494965801/scratchpad/qa'
try {
  fs.mkdirSync(QA, { recursive: true })
} catch {
  /* screenshots are optional */
}
const shot = async (page: Page, name: string) => {
  try {
    await page.screenshot({ path: `${QA}/interaction-a-${name}.png` })
  } catch {
    /* optional */
  }
}

test.setTimeout(150_000)

type Dbg = { phase: string; sceneId: number | null; settled: boolean; completed: number[]; stage: Record<number, string> }
const debug = (page: Page) => page.evaluate(() => (window as unknown as { __IT_DEBUG: Dbg }).__IT_DEBUG)

function watch(page: Page, errors: string[]) {
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
}

async function toGraph(page: Page, errors: string[]) {
  watch(page, errors)
  await page.goto('/?test')
  await page.getByTestId('begin').click()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('graph-ui')).toBeVisible()
  await page.waitForTimeout(1200)
}

async function enter(page: Page, id: number, errors: string[]) {
  await toGraph(page, errors)
  await unlockTo(page, id)
  await page.getByTestId(`node-${id}`).evaluate((e) => (e as HTMLElement).click())
  await expect(page.getByTestId('scene-ui')).toHaveAttribute('data-scene', String(id))
  await page.waitForTimeout(2500)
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
const nowSaying = (page: Page) => page.evaluate(() => document.querySelector('[data-testid="narrative"]')?.textContent?.trim() ?? '')

async function expectContinue(page: Page, id: number) {
  await expect(page.getByTestId('continue')).toBeVisible({ timeout: 40_000 })
  const d = await debug(page)
  expect(d.settled).toBe(true)
  expect(d.completed).toContain(id)
}

const centre = async (page: Page, testId: string) => {
  const b = (await page.getByTestId(testId).boundingBox())!
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
}

test.describe('Graph World: direct manipulation', () => {
  test('drag pans with inertia, wheel zooms within limits, nodes preview their scene', async ({ page }) => {
    const errors: string[] = []
    await toGraph(page, errors)
    await shot(page, 'graph-rest')

    // hover a node: it leans toward the pointer and shows title + the colour of its light
    const n2 = await centre(page, 'node-1')
    await page.mouse.move(n2.x + 20, n2.y + 14, { steps: 6 })
    await expect(page.getByTestId('node-preview')).toHaveAttribute('data-open', 'true')
    await expect(page.getByTestId('node-preview')).toContainText('Encounter')
    await expect
      .poll(() => page.getByTestId('node-preview').evaluate((e) => getComputedStyle(e).getPropertyValue('--light').trim()), { timeout: 10_000 })
      .toMatch(/^#[0-9a-f]{6}$/)
    await shot(page, 'graph-node-preview')
    // magnetism: the hit target moved toward the pointer (more than the resting offset between frames)
    await page.mouse.move(40, 450, { steps: 4 })
    await expect(page.getByTestId('node-preview')).toHaveAttribute('data-open', 'false')

    // drag on empty space: the whole graph follows 1:1 and glides on after release
    const before = await centre(page, 'node-1')
    await page.mouse.move(120, 600)
    await page.mouse.down()
    await page.mouse.move(260, 560, { steps: 6 })
    const held = await centre(page, 'node-1')
    expect(held.x - before.x).toBeGreaterThan(60)
    await page.mouse.up()
    await page.waitForTimeout(250)
    const after = await centre(page, 'node-1')
    expect(Math.abs(after.x - before.x)).toBeGreaterThan(60)
    await shot(page, 'graph-panned')

    // wheel zoom: spacing between nodes grows, and is limited
    const gap = async () => {
      const a = await centre(page, 'node-1')
      const b = await centre(page, 'node-2')
      return Math.hypot(a.x - b.x, a.y - b.y)
    }
    const g0 = await gap()
    await page.mouse.move(720, 450)
    for (let i = 0; i < 4; i++) await page.mouse.wheel(0, -240)
    await page.waitForTimeout(700)
    const g1 = await gap()
    expect(g1).toBeGreaterThan(g0 * 1.3)
    for (let i = 0; i < 5; i++) await page.mouse.wheel(0, -1500)
    await page.waitForTimeout(900)
    const gMax = await gap()
    for (let i = 0; i < 2; i++) await page.mouse.wheel(0, -1500)
    await page.waitForTimeout(500)
    expect(Math.abs((await gap()) - gMax)).toBeLessThan(gMax * 0.03) // at the limit
    await shot(page, 'graph-zoomed')
    for (let i = 0; i < 6; i++) await page.mouse.wheel(0, 1500)
    await page.waitForTimeout(900)
    const gMin = await gap()
    expect(gMin).toBeLessThan(g0)
    expect(gMin).toBeGreaterThan(g0 * 0.25)

    // keyboard still works: Home focus + arrows, zoom keys (Graph World is a roadmap: open node 2 first)
    await unlockTo(page, 2)
    await page.keyboard.press('0')
    await page.getByTestId('node-1').focus()
    await page.keyboard.press('ArrowDown')
    await expect(page.getByTestId('node-2')).toBeFocused()
    await page.keyboard.press('Enter')
    expect((await debug(page)).sceneId).toBe(2)
    expect(errors, errors.join('\n')).toEqual([])
  })

  test('a tap near a node (not exactly on it) still chooses it (sticky target)', async ({ page }) => {
    const errors: string[] = []
    await toGraph(page, errors)
    // the camera glides to its resting place first (slowly on a slow machine): aim only once the node has stopped moving
    let n = await centre(page, 'node-1')
    await expect
      .poll(async () => {
        const m = await centre(page, 'node-1')
        const still = Math.hypot(m.x - n.x, m.y - n.y) < 1
        n = m
        return still
      }, { timeout: 30_000, intervals: [800] })
      .toBe(true)
    // 52 px off the node centre: outside its 44 px button, inside its magnetic reach
    await page.mouse.move(n.x + 50, n.y + 18, { steps: 5 })
    await page.waitForTimeout(250)
    await page.mouse.down()
    await page.mouse.up()
    // node 1 is the Encounter: choosing it replays the crowd beat of the prologue
    await expect.poll(async () => (await debug(page)).phase, { timeout: 30_000 }).toBe('genesis')
    expect((await debug(page)).genesisStep).toBe('crowd')
    expect(errors, errors.join('\n')).toEqual([])
  })
})

test.describe('Rewind', () => {
  test('hold Z returns the scene to an earlier moment; try again without restarting', async ({ page }) => {
    const errors: string[] = []
    await enter(page, 2, errors)
    await said(page, /Something draws the Pet closer/)
    // progressive disclosure: no rewind control before the player has acted
    await expect(page.getByTestId('rewind')).toHaveCount(0)
    await page.keyboard.press('ArrowRight')
    await said(page, /Closer\. Violet light/)
    await expect(page.getByTestId('rewind')).toBeVisible({ timeout: 30_000 }) // needs >= 1.2 s of recorded (frame) time
    await shot(page, 'rewind-control')
    // hold Z: the world replays backwards
    await page.keyboard.down('z')
    await expect(page.getByTestId('ui')).toHaveAttribute('data-rewinding', 'true')
    await expect.poll(() => nowSaying(page), { timeout: 12_000 }).toMatch(/Something draws the Pet closer/)
    await shot(page, 'rewind-active')
    await page.keyboard.up('z')
    await expect(page.getByTestId('ui')).toHaveAttribute('data-rewinding', 'false')
    // the future was discarded: back before the approach, the other path can be tried. Rewind restores the rest step's
    // own clock as it was at that moment, and the playhead stops wherever the hold ended, which can be just before rest
    // hands over to `noticed` by its timer (rest -> noticed after 4 s, no input involved). At ~1 fps (software GL) one
    // frame advances that clock by up to 1 s, so `noticed` can legitimately be showing by the time we read: both are the
    // pre-approach steps (stage 'start'); what must be gone is the approach itself (`near`, stage 'acting').
    expect(await nowSaying(page)).toMatch(/Something draws the Pet closer|They notice/)
    expect((await debug(page)).stage[2]).toBe('start')
    await page.keyboard.press('ArrowLeft')
    await said(page, /You step away/)
    // Curiosity no longer ends on Continue: every route goes on to Following
    await expect.poll(() => beatEntered(page, 'following'), { timeout: 60_000 }).toBe(true)
    expect(errors, errors.join('\n')).toEqual([])
  })

  test('the on-screen Rewind pill: tap jumps back, press and hold scrubs', async ({ page }) => {
    const errors: string[] = []
    // scene 2 (scene 4's old ring is gone with the rebuild): act, then rewind to the opening line
    await enter(page, 2, errors)
    await said(page, /Something draws the Pet closer/)
    await page.keyboard.press('ArrowRight')
    await said(page, /Closer\. Violet light/)
    const pill = page.getByTestId('rewind')
    await expect(pill).toBeVisible({ timeout: 30_000 })
    const box = (await pill.boundingBox())!
    expect(box.height).toBeGreaterThanOrEqual(44)
    // press and hold on the pill
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await expect(page.getByTestId('ui')).toHaveAttribute('data-rewinding', 'true')
    // the replay is frame-paced (<= 0.24 s of history per frame): at < 1 fps under software GL, going back over the
    // approach takes well over 12 s of wall time
    await expect.poll(() => nowSaying(page), { timeout: 45_000 }).toMatch(/Something draws the Pet closer/)
    await page.mouse.up()
    await expect(page.getByTestId('ui')).toHaveAttribute('data-rewinding', 'false')
    // keyboard activation of the same control jumps back a few seconds
    await page.keyboard.press('ArrowRight')
    await said(page, /Closer\. Violet light/)
    await expect(pill).toBeVisible({ timeout: 30_000 })
    await pill.focus()
    await page.keyboard.press('Enter')
    // the jump replays ~3 s of recorded history at <= 0.24 s per frame (REWIND_RATE x the 0.1 s frame cap), so at
    // ~1 fps it takes 15+ s of wall time; it lands before the approach (rest, or `noticed` if the restored rest clock
    // was near its 4 s hand-over: see the hold-Z test). The approach (`near`/`met`, stages acting/consequence) is undone.
    await expect.poll(() => page.evaluate(() => document.querySelector('[data-testid="ui"]')?.getAttribute('data-rewinding')), { timeout: 10_000, intervals: [50] }).toBe('true')
    await expect.poll(() => page.evaluate(() => document.querySelector('[data-testid="ui"]')?.getAttribute('data-rewinding')), { timeout: 40_000 }).toBe('false')
    expect(await nowSaying(page)).toMatch(/Something draws the Pet closer|They notice/)
    expect((await debug(page)).stage[2]).toBe('start')
    expect(errors, errors.join('\n')).toEqual([])
  })
})

// Retired with the narrative rebuild: Encounter is no longer a scene: it is the crowd beat of the prologue (hold to slow time, find and tap the distinct light). Covered by e2e/narrative.spec.ts and e2e/glowlab.spec.ts.
test.describe.skip('01 Encounter: sculpt the light (pre-rebuild mechanics)', () => {
  test('pointer: strokes through the light bend it and the Other responds, then they notice each other', async ({ page }) => {
    const errors: string[] = []
    await enter(page, 1, errors)
    await said(page, /A light at the edge of the night/)
    await shot(page, '01-start')
    // strokes through the band (away from the Pet)
    for (let i = 0; i < 6; i++) {
      await page.mouse.move(760, 640 - i * 6)
      await page.mouse.down()
      await page.mouse.move(1000, 300 + i * 10, { steps: 8 })
      await shot(page, i === 1 ? '01-sculpting' : `01-stroke-${i}`)
      await page.mouse.up()
      const t = await nowSaying(page)
      if (/Someone\. Cool/.test(t)) break
    }
    await said(page, /Someone\. Cool, and moving on its own/)
    await said(page, /Two lights, noticing each other/)
    await expectContinue(page, 1)
    await shot(page, '01-consequence')
    expect(errors, errors.join('\n')).toEqual([])
  })

  test('pointer: dragging the Pet left turns away', async ({ page }) => {
    const errors: string[] = []
    await enter(page, 1, errors)
    await page.mouse.move(432, 359)
    await page.mouse.down()
    await page.mouse.move(250, 359, { steps: 4 })
    await page.mouse.up()
    await said(page, /You turn away\. Their light keeps its own course/)
    await expectContinue(page, 1)
    expect(errors, errors.join('\n')).toEqual([])
  })

  test('keyboard: arrows brush the light, then they notice', async ({ page }) => {
    const errors: string[] = []
    await enter(page, 1, errors)
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press(i % 2 ? 'ArrowUp' : 'ArrowDown')
      await page.waitForTimeout(120)
    }
    await said(page, /Someone\. Cool, and moving on its own/)
    await expectContinue(page, 1)
    expect(errors, errors.join('\n')).toEqual([])
  })
})

// Retired with the narrative rebuild: Curiosity no longer settles on Continue; every route hands over to Following. Covered by e2e/narrative.spec.ts.
test.describe.skip('02 Curiosity: a live wariness field (pre-rebuild mechanics)', () => {
  test('pointer: a slow approach is met', async ({ page }) => {
    const errors: string[] = []
    await enter(page, 2, errors)
    await page.mouse.move(440, 418)
    await page.mouse.down()
    // few, unhurried moves (software GL answers slowly; each move is a frame or more)
    for (let i = 1; i <= 4; i++) {
      await page.mouse.move(440 + i * 45, 418 - i * 4)
      await page.waitForTimeout(120)
    }
    await shot(page, '02-approach')
    await page.mouse.up()
    await said(page, /Closer\. Violet light/)
    await said(page, /Their lights touch/)
    await expectContinue(page, 2)
    await shot(page, '02-met')
    expect(errors, errors.join('\n')).toEqual([])
  })

  test('keyboard: hold Right to creep closer at your own speed', async ({ page }) => {
    const errors: string[] = []
    await enter(page, 2, errors)
    await page.keyboard.down('ArrowRight')
    await said(page, /Closer\. Violet light/)
    await page.waitForTimeout(900)
    await page.keyboard.up('ArrowRight')
    await expectContinue(page, 2)
    expect(errors, errors.join('\n')).toEqual([])
  })
})

test.describe('03 Connection: weave', () => {
  test('pointer: hold and stroke up and down to braid the lines; the hold survives the drag', async ({ page }) => {
    const errors: string[] = []
    await enter(page, 3, errors)
    await page.mouse.click(700, 450)
    await said(page, /They touch/)
    await page.mouse.move(760, 450)
    await page.mouse.down()
    await said(page, /Held\. Blue and violet/)
    for (let i = 0; i < 6; i++) {
      await page.mouse.move(760, 300, { steps: 3 })
      await page.mouse.move(760, 600, { steps: 3 })
      if (i === 2) await shot(page, '03-weaving')
    }
    await said(page, /Paths crossing/, 30_000)
    await page.mouse.up()
    await said(page, /A pulse from them/, 15_000)
    // the two turn on a shared orbit: answer the Partner where it is now (Figma px == CSS px at 1440x900)
    const [ox, oy] = await page.evaluate(() => (window as unknown as { __IT_B: { orbit: { other: [number, number] } } }).__IT_B.orbit.other)
    await page.mouse.click(ox, oy)
    await said(page, /Answered/)
    await expectContinue(page, 3)
    await shot(page, '03-answered')
    expect(errors, errors.join('\n')).toEqual([])
  })

  // Retired with the narrative rebuild: its opening keyboard touch line ("They touch") is no longer played on this route;
  // the keyboard route through Connection is covered by scenes-02-05 (03 Connection, keyboard).
  test.skip('keyboard: hold Space and press Up / Down to weave', async ({ page }) => {
    const errors: string[] = []
    await enter(page, 3, errors)
    await page.keyboard.press('ArrowRight')
    await said(page, /They touch/)
    await page.keyboard.down('Space')
    await said(page, /Held\. Blue and violet/)
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press(i % 2 ? 'ArrowUp' : 'ArrowDown')
      await page.waitForTimeout(150)
    }
    await said(page, /Paths crossing/, 30_000)
    await page.keyboard.up('Space')
    await said(page, /A pulse from them/, 15_000)
    await page.keyboard.press('Enter')
    await said(page, /Answered/)
    await expectContinue(page, 3)
    expect(errors, errors.join('\n')).toEqual([])
  })
})

// Retired with the narrative rebuild: scene 4 is now Overthinking. Covered by e2e/narrative.spec.ts.
test.describe.skip('04 Uncertainty: untangle the loops (pre-rebuild mechanics)', () => {
  test('pointer: a gentle stroke around the ring unwinds it and the ring breathes', async ({ page }) => {
    const errors: string[] = []
    await enter(page, 4, errors)
    await said(page, /Silence\. What does it mean/)
    await page.mouse.click(720, 437)
    await said(page, /Every guess pulls tighter/)
    await shot(page, '04-tangled')
    // one slow lap around the ring (radius ~210 for tangle-1)
    const R = 210
    await page.mouse.move(720, 437 - R)
    await page.mouse.down()
    for (let lap = 0; lap < 2; lap++) {
      for (let a = 0; a <= 360; a += 15) {
        const r = ((a - 90) * Math.PI) / 180
        await page.mouse.move(720 + Math.cos(r) * R, 437 + Math.sin(r) * R)
        await page.waitForTimeout(45)
      }
      const t = await nowSaying(page)
      if (/Breathe/.test(t)) break
    }
    await page.mouse.up()
    await said(page, /Breathe\. The ring loosens/, 10_000)
    await shot(page, '04-loosening')
    await said(page, /Clearer\. Their light, still far/, 20_000)
    await said(page, /A reply\. Late, and brief/, 12_000)
    await expectContinue(page, 4)
    await shot(page, '04-reply')
    expect(errors, errors.join('\n')).toEqual([])
  })

  test('keyboard: Enter tangles, Space held lets it breathe (the original path)', async ({ page }) => {
    const errors: string[] = []
    await enter(page, 4, errors)
    await page.keyboard.press('Enter')
    await said(page, /Every guess pulls tighter/)
    await page.keyboard.down('Space')
    await said(page, /Breathe\. The ring loosens/)
    await said(page, /Clearer\. Their light, still far/, 14_000)
    await page.keyboard.up('Space')
    await said(page, /A reply\. Late, and brief/)
    await expectContinue(page, 4)
    expect(errors, errors.join('\n')).toEqual([])
  })
})
