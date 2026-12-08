import type { Page } from '@playwright/test'

type Go = {
  progress: (n: number) => void
  scene: (id: number) => void
  store: { getState: () => { choose: (c: 'yes' | 'no') => void } }
}

/**
 * Graph World is a roadmap: a node opens only once the scene before it is lived, scene 1 is the crowd beat of the
 * prologue (no scene of its own) and the partner scenes 7-9 open only after "Yes" to "Open to a new connection?".
 * Marks what comes before `id` as lived (and answers Yes for 7-9) so the node of `id` is available.
 */
export async function unlockTo(page: Page, id: number) {
  await page.waitForFunction(() => (window as unknown as { __IT_GO?: unknown }).__IT_GO)
  await page.evaluate((target) => {
    const go = (window as unknown as { __IT_GO: Go }).__IT_GO
    go.progress(Math.min(target - 1, 6))
    if (target >= 7) {
      go.store.getState().choose('yes')
      go.progress(target - 1)
    }
  }, id)
}

/** Unlocks `id` and enters it the way the roadmap does (same store action as its node and Continue). */
export async function enterUnlocked(page: Page, id: number) {
  await unlockTo(page, id)
  await page.evaluate((target) => (window as unknown as { __IT_GO: Go }).__IT_GO.scene(target), id)
}

/** True once the narrative log has entered `beat` (the hand-over between beats inside one scene). */
export const beatEntered = (page: Page, beat: string) =>
  page.evaluate((b) => ((window as unknown as { __IT_EVENTS?: Array<{ type: string; beat?: string }> }).__IT_EVENTS ?? []).some((e) => e.type === 'beat-enter' && e.beat === b), beat)
