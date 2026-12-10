import { expect, test, type Page } from '@playwright/test'

/**
 * The storyboard flow: crowd -> Curiosity + Following -> Connection + Black hole -> Overthinking -> Convergence + Rejection +
 * Comparison + Darkness ->
 * Withdrawal -> Reflection (Graph World) -> Yes (partner scenes) / No (peaceful ending). Software GL runs ~2.5 fps, so every
 * hop is driven through the `?test` hooks (__IT_GO, __IT_DEBUG, __IT_B, __IT_EVENTS) with generous timeouts.
 */
type Dbg = {
  phase: string
  sceneId: number | null
  genesisStep: string
  completed: number[]
  choice: 'yes' | 'no' | null
  paused: boolean
  replay: boolean
  epoch: number
  lightAfter: number[]
  relational: { individual: number; accent: number; shared: number; absorb: number; otherPresence: number }
}
type Ev = { type: string; beat?: string; target?: string; kind?: string; value?: string; replay?: boolean }
const dbg = (page: Page) => page.evaluate(() => (window as unknown as { __IT_DEBUG: Dbg }).__IT_DEBUG)
const events = (page: Page) => page.evaluate(() => (window as unknown as { __IT_EVENTS: Ev[] }).__IT_EVENTS)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const B = (page: Page, key: string): Promise<any> => page.evaluate((k) => (window as unknown as { __IT_B?: Record<string, unknown> }).__IT_B?.[k] ?? null, key)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const until = (page: Page, key: string, pred: (v: any) => boolean, timeout = 30_000) =>
  expect.poll(async () => { const v = await B(page, key); return v != null && pred(v) }, { timeout, intervals: [250] }).toBe(true)
const hasEvent = (page: Page, pred: (e: Ev) => boolean, timeout = 30_000) =>
  expect.poll(async () => (await events(page)).some(pred), { timeout, intervals: [250] }).toBe(true)
const go = (page: Page, fn: string, arg?: number | string) =>
  page.evaluate(([f, a]) => ((window as unknown as { __IT_GO: Record<string, (x?: unknown) => void> }).__IT_GO[f as string])(a), [fn, arg] as const)

test.setTimeout(240_000)

async function boot(page: Page, errors: string[] = []) {
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  await page.goto('/?test')
  await page.getByTestId('begin').click()
  await page.waitForFunction(() => (window as unknown as { __IT_GO?: unknown }).__IT_GO)
}
/** Skip the prologue, mark scenes 1..n as lived, and enter scene `id` through its Graph World node. */
async function enter(page: Page, id: number, errors: string[] = []) {
  await boot(page, errors)
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('graph-ui')).toBeVisible()
  await go(page, 'progress', Math.min(id - 1, 6))
  const node = page.getByTestId(`node-${id}`)
  await expect(node).toHaveAttribute('data-state', 'available')
  await node.evaluate((e) => (e as HTMLElement).click())
  await expect(page.getByTestId('scene-ui')).toHaveAttribute('data-scene', String(id), { timeout: 30_000 })
  await expect(page.getByTestId('curtain')).not.toHaveClass(/curtain--on/, { timeout: 30_000 })
  await page.waitForTimeout(2500)
}
const sceneIs = (page: Page, id: number, timeout = 90_000) => expect.poll(async () => (await dbg(page)).sceneId, { timeout, intervals: [400] }).toBe(id)
/**
 * Every scene hands over to Graph World: the scene just lived is completed, the trajectory is drawn to the next node
 * (the growth must finish), and Continue enters the next scene.
 */
const nextViaGraph = async (page: Page, id: number, timeout = 90_000) => {
  await expect.poll(async () => { const d = await dbg(page); return d.phase === 'graph' && d.completed.includes(id - 1) }, { timeout, intervals: [400] }).toBe(true)
  await expect.poll(() => page.evaluate(() => (window as unknown as { __IT_B?: { graphGrow?: { done: boolean } } }).__IT_B?.graphGrow?.done ?? false), { timeout: 60_000 }).toBe(true)
  // faculty review (2026-12-10): no page-turn stop; once the stretch is drawn the next scene starts by itself
  await sceneIs(page, id, 30_000)
}

test('crowd: hold slows time, one distinct entity is found, time stays slowed, a tap on its light enters Curiosity', async ({ page }) => {
  const errors: string[] = []
  await boot(page, errors)
  await go(page, 'genesis', 'crowd')
  await until(page, 'story', (s) => s.step === 'crowd' && s.crowdOn >= 20)
  expect((await B(page, 'story')).discovered).toBe(false)
  // the signifier is on the target only once it is found: before that, a tap in its place does nothing
  const o0 = (await B(page, 'story')).other
  await page.mouse.click(o0.x, o0.y)
  await page.waitForTimeout(600)
  expect((await dbg(page)).phase).toBe('genesis')
  await page.mouse.move(300, 760)
  await page.mouse.down()
  await until(page, 'story', (s) => s.ts < 0.12)
  await until(page, 'story', (s) => s.discovered, 60_000)
  await page.mouse.up()
  // released, yet time stays slowed (the other has been seen)
  await page.waitForTimeout(2000)
  expect((await B(page, 'story')).ts).toBeLessThan(0.2)
  // the touch target is generous (>= 44 px across): a tap a little off its centre still counts
  const o = (await B(page, 'story')).other
  await page.mouse.click(o.x + 30, o.y - 20)
  await expect.poll(async () => (await dbg(page)).phase, { timeout: 40_000 }).toBe('scene')
  const d = await dbg(page)
  expect(d.sceneId).toBe(2)
  expect(d.completed).toContain(1)
  const ev = await events(page)
  expect(ev.some((e) => e.type === 'hold-start' && e.beat === 'crowd')).toBe(true)
  expect(ev.some((e) => e.type === 'tap' && e.target === 'other-light')).toBe(true)
  expect(ev.some((e) => e.type === 'transition' && e.kind === 'tap-zoom-into-light')).toBe(true)
  expect(errors, errors.join('\n')).toEqual([])
})

test('crowd by keyboard: Space holds, Enter taps the found light (reduced motion)', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await boot(page)
  await go(page, 'genesis', 'crowd')
  await until(page, 'story', (s) => s.step === 'crowd' && s.crowdOn >= 20)
  await page.keyboard.down('Space')
  await until(page, 'story', (s) => s.discovered, 60_000)
  await page.keyboard.up('Space')
  await page.keyboard.press('Enter')
  await expect.poll(async () => (await dbg(page)).sceneId, { timeout: 40_000 }).toBe(2)
})

test('Curiosity then Following: the accent appears, the Pet follows an irregular line and catches up, Connection begins', async ({ page }) => {
  const errors: string[] = []
  await enter(page, 2, errors)
  await page.keyboard.press('ArrowRight') // a slow approach
  await hasEvent(page, (e) => e.type === 'beat-enter' && e.beat === 'following', 60_000)
  expect((await dbg(page)).relational.accent).toBeGreaterThan(0.15) // the other's colour is around the Pet's aura
  // the follow runs on frame time (~6 s at full frame rate); under software GL that is minutes of wall time
  test.setTimeout(420_000)
  await until(page, 'following', (f) => f.caught > 0, 240_000)
  await nextViaGraph(page, 3)
  const ev = await events(page)
  expect(ev.some((e) => e.type === 'transition' && e.kind === 'catch-up')).toBe(true)
  expect(errors, errors.join('\n')).toEqual([])
})

test('Connection then Black hole: shared light grows with the hold, is absorbed, the other detaches, Uncertainty begins', async ({ page }) => {
  await enter(page, 3)
  await page.keyboard.down('Space')
  await expect.poll(async () => (await dbg(page)).relational.shared, { timeout: 60_000 }).toBeGreaterThan(0.4)
  await page.keyboard.up('Space')
  await hasEvent(page, (e) => e.type === 'beat-enter' && e.beat === 'blackhole', 120_000)
  await expect.poll(async () => (await dbg(page)).relational.absorb, { timeout: 60_000 }).toBeGreaterThan(0.3)
  await expect.poll(async () => (await dbg(page)).relational.otherPresence, { timeout: 60_000 }).toBeLessThan(0.5)
  await nextViaGraph(page, 4, 120_000)
  expect((await events(page)).some((e) => e.type === 'transition' && e.kind === 'lensing')).toBe(true)
})

test('Overthinking: tapping and dragging disturbances answers locally, control is never gained, the story moves on', async ({ page }) => {
  await enter(page, 4)
  await until(page, 'overthinking', (o) => o.orbs.length === 7)
  // drag one disturbance across the stage: it follows the pointer
  const o0 = (await B(page, 'overthinking')).orbs[0]
  await page.mouse.move(o0[0], o0[1])
  await page.mouse.down()
  await page.mouse.move(o0[0] + 120, o0[1] + 60, { steps: 4 })
  await until(page, 'overthinking', (o) => o.grab === 0)
  await page.mouse.up()
  await until(page, 'overthinking', (o) => o.acts >= 1)
  // keyboard twin: Right selects, Enter soothes it
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('Enter')
    await page.waitForTimeout(300)
    const o = await B(page, 'overthinking')
    expect(o.chaos).toBeGreaterThan(0.3) // soothing one lets others flare: full control is impossible
  }
  expect((await events(page)).filter((e) => e.type === 'tap' && e.target === 'disturbance').length).toBeGreaterThanOrEqual(5)
  await nextViaGraph(page, 5, 120_000)
})

test('Overthinking memories: at most five fragments at once, Right reaches them after the disturbances, a dispelled one returns', async ({ page }) => {
  // the scene and its memories run on frame time (<= 0.05 s per frame): under software GL a return takes minutes of wall time
  test.setTimeout(480_000)
  await enter(page, 4)
  await until(page, 'memories', (m) => m.visible >= 1, 60_000)
  // never more than five on screen (sampled while they accumulate)
  for (let i = 0; i < 16; i++) {
    expect((await B(page, 'memories')).visible).toBeLessThanOrEqual(5)
    await page.waitForTimeout(250)
  }
  const taps = async () => (await events(page)).filter((e) => e.type === 'tap' && e.target === 'disturbance').length
  // keyboard: Right cycles the seven disturbances first; Enter there soothes a disturbance, not a memory
  for (let i = 0; i < 7; i++) await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Enter')
  await until(page, 'overthinking', (o) => o.acts === 1)
  expect((await B(page, 'memories')).dispelled).toBe(0)
  // ...then the fragments on screen: the next Right selects one, Enter dissipates it (an act, the same `tap` event)
  await until(page, 'memories', (m) => m.list.some((f: { phase: string; vis: number }) => (f.phase === 'hold' || f.phase === 'in') && f.vis > 0.5), 60_000)
  const t0 = await taps()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Enter')
  await until(page, 'memories', (m) => m.dispelled === 1 && m.touched)
  await until(page, 'overthinking', (o) => o.acts === 2)
  expect(await taps()).toBe(t0 + 1)
  // it cannot be put away for good: the first one dispelled comes back (4.5-8 s of scene time later)
  await until(page, 'memories', (m) => m.returned >= 1, 400_000)
  expect((await B(page, 'memories')).visible).toBeLessThanOrEqual(5)
  expect((await B(page, 'overthinking')).done).toBe(false)
  // pointer: drag a fragment off (away from the Pet): it is carried off and dissipates
  const m = await B(page, 'memories')
  const f = m.list.find((x: { phase: string; vis: number }) => x.phase === 'hold' && x.vis > 0.6) ?? m.list.find((x: { phase: string; vis: number }) => x.vis > 0.5)
  expect(f).toBeTruthy()
  await page.mouse.move(f.x, f.y)
  await page.mouse.down()
  await page.mouse.move(f.x + Math.sign(f.x - 720 || 1) * 160, f.y, { steps: 6 })
  await page.mouse.up()
  await until(page, 'memories', (x) => x.dispelled === 2)
  await nextViaGraph(page, 5, 240_000)
})

test('Rejection then Darkness: the other withdraws, the accent fades, a hold on the triangle goes on to Withdrawal', async ({ page }) => {
  await enter(page, 5)
  await page.keyboard.down('ArrowRight') // reach: the harder, the further it drifts away
  await hasEvent(page, (e) => e.type === 'beat-enter' && e.beat === 'darkness', 120_000)
  await page.keyboard.up('ArrowRight')
  // the revised scene 5 beats, in order: unanswered convergence, rejection, social comparison, darkness
  const order = (await events(page)).filter((e) => e.type === 'beat-enter').map((e) => e.beat)
  const at = (b: string) => order.indexOf(b)
  expect(at('convergence')).toBeGreaterThanOrEqual(0)
  expect(at('convergence')).toBeLessThan(at('rejection'))
  expect(at('rejection')).toBeLessThan(at('comparison'))
  expect(at('comparison')).toBeLessThan(at('darkness'))
  expect((await dbg(page)).relational.accent).toBeLessThan(0.1)
  await expect.poll(async () => (await dbg(page)).relational.individual, { timeout: 30_000 }).toBeLessThan(0.3)
  // the hold target on the triangle: progress accumulates, releasing keeps most of it
  await page.keyboard.down('Space')
  await until(page, 'darkness', (d) => d.holding && d.p > 0.1)
  await hasEvent(page, (e) => e.type === 'hold-complete' && e.target === 'darkness-triangle', 60_000)
  await page.keyboard.up('Space')
  await nextViaGraph(page, 6, 60_000)
})

test('Withdrawal: holding restores the Pet’s own light progressively, then the story reflects on the graph', async ({ page }) => {
  await enter(page, 6)
  // entered from the graph, the Pet's light first eases down to the withdrawal level (the beat's target is 0.05)
  await expect.poll(async () => (await dbg(page)).relational.individual, { timeout: 60_000 }).toBeLessThan(0.3)
  const l0 = (await dbg(page)).relational.individual
  await page.keyboard.down('Space')
  await expect.poll(async () => (await dbg(page)).relational.individual, { timeout: 60_000 }).toBeGreaterThan(Math.max(0.3, l0 + 0.2))
  await page.keyboard.up('Space')
  const kept = (await dbg(page)).relational.individual
  await page.waitForTimeout(1500)
  // releasing pauses the progress: no loss beyond a small decay
  expect((await dbg(page)).relational.individual).toBeGreaterThan(kept - 0.1)
  // under software GL the polls above overshoot by seconds, and the first hold may already have restored the light in full
  // (hold-complete). Then the scene hands over to the graph 3.2 s later and the Reflection takes focus on Yes: a second
  // Space press at that moment is a fresh press on Yes and rightly answers the question (scene 7 opens). Hold again only
  // while the light is not yet complete.
  const holdDone = async () => (await events(page)).some((e) => e.type === 'hold-complete' && e.target === 'withdrawal-pet')
  if (!(await holdDone())) {
    await page.keyboard.down('Space')
    await hasEvent(page, (e) => e.type === 'hold-complete' && e.target === 'withdrawal-pet', 120_000)
    await page.keyboard.up('Space')
  }
  expect(await holdDone()).toBe(true)
  await expect.poll(async () => (await dbg(page)).phase, { timeout: 60_000 }).toBe('graph')
  await expect(page.getByTestId('reflection')).toBeVisible({ timeout: 30_000 }) // the graph screen shows once the curtain lifts
  expect((await dbg(page)).relational.accent).toBeLessThan(0.1)
})

test('Graph World states: locked / available / completed, locked nodes do not open, completing a beat unlocks the next', async ({ page }) => {
  await boot(page)
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('graph-ui')).toBeVisible()
  await expect(page.getByTestId('node-1')).toHaveAttribute('data-state', 'available')
  await expect(page.getByTestId('node-2')).toHaveAttribute('data-state', 'locked')
  await page.getByTestId('node-2').evaluate((e) => (e as HTMLElement).click())
  await page.waitForTimeout(500)
  expect((await dbg(page)).phase).toBe('graph')
  await go(page, 'progress', 3)
  await expect(page.getByTestId('node-3')).toHaveAttribute('data-state', 'completed')
  await expect(page.getByTestId('node-4')).toHaveAttribute('data-state', 'available')
  await expect(page.getByTestId('node-5')).toHaveAttribute('data-state', 'locked')
  await expect(page.getByTestId('node-7')).toHaveAttribute('data-state', 'locked')
  await expect(page.getByTestId('reflection')).toHaveCount(0)
})

test('Reflection: Yes opens the partner trajectory and Real Meeting, Shared Moments, Ending; both buttons are keyboard accessible', async ({ page }) => {
  await boot(page)
  await page.keyboard.press('Escape')
  await go(page, 'progress', 6)
  const yes = page.getByTestId('choice-yes')
  const no = page.getByTestId('choice-no')
  await expect(yes).toBeVisible()
  expect((await yes.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  expect((await no.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  await expect(page.getByTestId('node-7')).toHaveAttribute('data-state', 'locked')
  await expect(yes).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(no).toBeFocused()
  await page.keyboard.press('ArrowLeft')
  await expect(yes).toBeFocused()
  await page.keyboard.press('Enter')
  // Real Meeting opens on its own 1.8 s (wall clock) after Yes: read both nodes in the same instant, in the page, as soon
  // as node 7 opens (a slow machine's round trips would otherwise outlast the graph screen)
  const states = await page.waitForFunction(() => {
    const st = (id: number) => document.querySelector(`[data-testid=node-${id}]`)?.getAttribute('data-state')
    return st(7) === 'available' ? { n7: st(7), n8: st(8) } : null
  }, null, { polling: 'raf', timeout: 10_000 })
  expect(await states.jsonValue()).toEqual({ n7: 'available', n8: 'locked' })
  expect((await dbg(page)).choice).toBe('yes')
  await sceneIs(page, 7, 40_000)
  expect((await events(page)).some((e) => e.type === 'choice' && e.value === 'yes')).toBe(true)
  await page.keyboard.press('n')
  await nextViaGraph(page, 8, 40_000)
})

test('Reflection: No leads to the peaceful ending (the Pet alone with its own light), the partner nodes stay locked', async ({ page }) => {
  await boot(page)
  await page.keyboard.press('Escape')
  await go(page, 'progress', 6)
  await page.getByTestId('choice-no').click()
  await expect.poll(async () => (await dbg(page)).phase, { timeout: 40_000 }).toBe('reveal')
  await expect(page.getByTestId('reveal-ui')).toHaveAttribute('data-ending', 'peaceful')
  const d = await dbg(page)
  expect(d.choice).toBe('no')
  expect(d.relational.individual).toBeGreaterThan(0.5)
  expect(d.relational.shared).toBeLessThan(0.1)
  expect(d.relational.otherPresence).toBeLessThan(0.1)
  expect((await events(page)).some((e) => e.type === 'beat-enter' && e.beat === 'ending-peaceful')).toBe(true)
  await expect.poll(async () => (await B(page, 'reveal'))?.step, { timeout: 60_000 }).toBe(2)
  await page.getByTestId('back-to-graph').click()
  await expect(page.getByTestId('node-7')).toHaveAttribute('data-state', 'locked')
  expect((await dbg(page)).completed).not.toContain(7)
  await expect(page.getByTestId('reflection')).toHaveCount(0)
})

test('replay from Graph World never corrupts the narrative state', async ({ page }) => {
  await boot(page)
  await page.keyboard.press('Escape')
  await go(page, 'progress', 6)
  await page.getByTestId('choice-no').click()
  await expect.poll(async () => (await dbg(page)).phase, { timeout: 40_000 }).toBe('reveal')
  await page.getByTestId('back-to-graph').click()
  const before = await dbg(page)
  await page.getByTestId('node-3').evaluate((e) => (e as HTMLElement).click())
  await sceneIs(page, 3, 30_000)
  expect((await dbg(page)).replay).toBe(true)
  // the replay starts from the light the story had at that beat (no accent left over from later beats, no darkness)
  await page.waitForTimeout(2500)
  const r = (await dbg(page)).relational
  expect(r.individual).toBeGreaterThan(0.5)
  await page.getByTestId('back-to-graph').click()
  await expect(page.getByTestId('graph-ui')).toBeVisible()
  const after = await dbg(page)
  expect(after.completed).toEqual(before.completed)
  expect(after.choice).toBe('no')
  expect(after.lightAfter).toEqual(before.lightAfter)
  expect((await events(page)).some((e) => e.type === 'beat-enter' && e.beat === 'connection' && e.replay === true)).toBe(true)
})

test('pause, resume, again and restart keep working in the new flow', async ({ page }) => {
  await enter(page, 4)
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('pause-overlay')).toBeVisible()
  const t0 = (await B(page, 'overthinking')).t
  await page.waitForTimeout(1500)
  expect((await B(page, 'overthinking')).t).toBeCloseTo(t0, 1) // time stands still while paused
  await page.getByTestId('resume').click()
  await expect(page.getByTestId('pause-overlay')).toHaveCount(0)
  const e0 = (await dbg(page)).epoch
  await page.keyboard.press('Escape')
  await page.getByTestId('pause-again').click()
  await expect.poll(async () => (await dbg(page)).epoch, { timeout: 20_000 }).toBeGreaterThan(e0)
  await page.waitForTimeout(2000)
  expect((await B(page, 'overthinking')).acts).toBe(0)
  // restart from the reveal
  await go(page, 'reveal')
  await expect(page.getByTestId('reveal-ui')).toBeVisible()
  await page.getByTestId('reveal-skip').click().catch(() => undefined)
  await page.evaluate(() => (window as unknown as { __IT_GO: { store: { getState(): { restartJourney(): void } } } }).__IT_GO.store.getState().restartJourney())
  await expect(page.getByTestId('graph-ui')).toBeVisible()
  const d = await dbg(page)
  expect(d.completed).toEqual([])
  expect(d.choice).toBeNull()
})
