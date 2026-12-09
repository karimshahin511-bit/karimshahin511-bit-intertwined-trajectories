import { describe, expect, it } from 'vitest'
import { stepTimeScale } from '../../motion/crowd'
import { advanceTimeFlow, createTimeFlow, fastOf, stepTimeFlow } from './timeFlow'

describe('time flow', () => {
  it('with default bounds it is exactly the genesis crowd spring (hold slows, release recovers)', () => {
    const a = { ts: 1, v: 0 }
    const b = createTimeFlow()
    const targets = [...Array(90).fill(0.07), ...Array(200).fill(1), ...Array(40).fill(0.07)]
    for (const t of targets) {
      stepTimeScale(a, t, 1 / 60)
      stepTimeFlow(b, t, 1 / 60)
      expect(b.ts).toBe(a.ts)
      expect(b.v).toBe(a.v)
    }
  })
  it('runs ahead when the bound allows it, and stays stable on long frames', () => {
    const f = createTimeFlow(0.3)
    advanceTimeFlow(f, 3.4, 0.9, { max: 3.6 }) // one 0.9 s frame (software GL)
    expect(f.ts).toBeGreaterThan(1)
    expect(f.ts).toBeLessThanOrEqual(3.6)
    for (let i = 0; i < 10; i++) advanceTimeFlow(f, 3.4, 0.5, { max: 3.6 })
    expect(f.ts).toBeCloseTo(3.4, 1)
    expect(fastOf(f.ts)).toBe(1)
    expect(fastOf(0.3)).toBe(0.3)
  })
})
