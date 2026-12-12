import { expect, test } from '@playwright/test'
import { unlockTo } from './roadmap'

type Dbg = { phase: string; genesisStep: string; sceneId: number | null; completed: number[]; paused: boolean }
const dbg = (page: import('@playwright/test').Page) => page.evaluate(() => (window as unknown as { __IT_DEBUG: Dbg }).__IT_DEBUG)

test('landing -> genesis -> skip intro -> graph -> scene 2 -> back to graph', async ({ page }) => {
  const errors: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))

  await page.goto('/?test')
  await expect(page.getByTestId('canvas')).toBeVisible()
  await expect(page.locator('canvas')).toHaveCount(1)
  await expect(page.getByTestId('begin')).toBeVisible()
  expect((await dbg(page)).phase).toBe('landing')

  // The header carries only Graph and a quiet About the group credit (owner request, 2026-12)
  await expect(page.getByText(/About the group/i)).toHaveCount(1)
  await expect(page.getByText(/^Process$/)).toHaveCount(0)
  await expect(page.getByText(/^Experience$/)).toHaveCount(0)

  await page.getByTestId('begin').click()
  await expect(page.getByTestId('genesis-ui')).toBeVisible()
  expect((await dbg(page)).phase).toBe('genesis')
  expect((await dbg(page)).genesisStep).toBe('0d')

  await page.getByTestId('skip-intro').click()
  await expect(page.getByTestId('graph-ui')).toBeVisible()
  expect((await dbg(page)).phase).toBe('graph')

  // Graph World is a roadmap: node 1 replays the prologue's crowd, so the first scene of its own is node 2 (opened here)
  await unlockTo(page, 2)
  // the graph now continues into the next scene by itself once the new stretch is drawn (faculty review 2026-12-10);
  // any input on it means the player wants to look around and stops that. Do so, then open the node by clicking it.
  await page.keyboard.press('Shift')
  const node = page.getByTestId('node-2')
  await expect(node).toBeVisible()
  await expect(node).toHaveAttribute('data-state', 'available')
  const box = await node.boundingBox()
  expect(box!.width).toBeGreaterThanOrEqual(44)
  expect(box!.height).toBeGreaterThanOrEqual(44)
  await node.click()

  await expect(page.getByTestId('scene-ui')).toBeVisible()
  await expect(page.getByTestId('narrative')).toContainText('Something draws you closer.', { timeout: 30_000 })
  expect(await dbg(page)).toMatchObject({ phase: 'scene', sceneId: 2 })

  // pause overlay: Esc opens, Esc... Resume closes
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('pause-overlay')).toBeVisible()
  await page.getByTestId('resume').click()
  await expect(page.getByTestId('pause-overlay')).toHaveCount(0)

  await page.getByTestId('back-to-graph').click()
  await expect(page.getByTestId('graph-ui')).toBeVisible()
  expect((await dbg(page)).phase).toBe('graph')

  expect(errors, errors.join('\n')).toEqual([])
})

test('genesis plays through by touch and drag, then reaches the graph', async ({ page }) => {
  await page.goto('/?test')
  await page.getByTestId('begin').click()
  // the old wake / thread steps are no longer on the default path: jump to them explicitly
  await page.waitForFunction(() => (window as unknown as { __IT_GO?: unknown }).__IT_GO)
  await page.evaluate(() => (window as unknown as { __IT_GO: { genesis: (id: string) => void } }).__IT_GO.genesis('0a'))
  // touch to wake (retry until the world has mounted its gesture handlers)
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
  await page.mouse.move(720, 450)
  await page.mouse.down()
  await page.mouse.move(720, 560, { steps: 8 })
  await page.mouse.up()
  // 0d: the GlowLab flight; Skip intro still reaches the graph from any genesis step
  await expect.poll(async () => (await dbg(page)).genesisStep, { timeout: 15_000 }).toBe('0d')
  await page.keyboard.press('Escape')
  await expect.poll(async () => (await dbg(page)).phase, { timeout: 30_000 }).toBe('graph')
})

test('keyboard: graph arrow navigation, N continues, G returns, reduce motion setting', async ({ page }) => {
  await page.goto('/?test')
  await page.getByTestId('begin').click()
  await page.keyboard.press('Escape') // skip intro
  await expect(page.getByTestId('graph-ui')).toBeVisible()
  await unlockTo(page, 2)
  await page.getByTestId('node-1').focus()
  await page.keyboard.press('ArrowDown')
  await expect(page.getByTestId('node-2')).toBeFocused()
  await page.keyboard.press('Enter')
  expect((await dbg(page)).sceneId).toBe(2)
  // N ends the scene: Graph World first (the trajectory grows to the next node), N again enters the next scene
  await page.keyboard.press('n')
  await expect.poll(async () => (await dbg(page)).phase).toBe('graph')
  expect((await dbg(page)).completed).toContain(2)
  await page.keyboard.press('n')
  await expect.poll(async () => (await dbg(page)).sceneId).toBe(3)
  await page.keyboard.press('g')
  expect((await dbg(page)).phase).toBe('graph')
  await page.getByTestId('graph-settings').click()
  await page.getByTestId('setting-reducedMotion').click()
  await expect(page.getByTestId('ui')).toHaveAttribute('data-reduced', 'true')
})

test('mobile viewport renders without overflow', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
  const page = await ctx.newPage()
  await page.goto('/?test')
  await expect(page.getByTestId('begin')).toBeVisible()
  const sw = await page.evaluate(() => document.documentElement.scrollWidth)
  expect(sw).toBeLessThanOrEqual(390)
  await ctx.close()
})
