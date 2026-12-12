import { beforeEach, describe, expect, it } from 'vitest'
import { anxiety, cameraBeat, heartbeat, nearness, nearnessFromDistance, resetRelational, setAnxiety, setNearness, stepRelational } from './relational'

const run = (s: number) => {
  for (let t = 0; t < s; t += 1 / 60) stepRelational(1 / 60)
}
const maxZoom = (s: number) => {
  let m = 1
  for (let t = 0; t < s; t += 1 / 60) {
    stepRelational(1 / 60)
    m = Math.max(m, cameraBeat(false))
  }
  return m
}

describe('heartbeat follows how near the Pet is to another light', () => {
  beforeEach(() => {
    resetRelational()
    setAnxiety(0)
    anxiety.value = 0
    setNearness(0)
    nearness.value = 0
    heartbeat.bpm = 60
    heartbeat.amp = 0.15
  })

  it('maps distance to 0 when far, 1 when touching, and rises monotonically in between', () => {
    expect(nearnessFromDistance(Infinity)).toBe(0)
    expect(nearnessFromDistance(900)).toBe(0)
    expect(nearnessFromDistance(100)).toBe(1)
    let prev = -1
    for (let d = 700; d >= 100; d -= 25) {
      const n = nearnessFromDistance(d)
      expect(n).toBeGreaterThanOrEqual(prev)
      prev = n
    }
  })

  it('beats faster and zooms in and out more as the Pet comes close', () => {
    run(8)
    const farBpm = heartbeat.bpm
    const farZoom = maxZoom(3)
    setNearness(1)
    run(8)
    const nearBpm = heartbeat.bpm
    const nearZoom = maxZoom(3)
    expect(nearBpm).toBeGreaterThan(farBpm + 40)
    expect(nearZoom - 1).toBeGreaterThan(3 * (farZoom - 1))
  })

  it('stays still under reduced motion', () => {
    setNearness(1)
    run(8)
    expect(cameraBeat(true)).toBe(1)
  })
})
