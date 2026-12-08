import { describe, expect, it } from 'vitest'
import { Crowd, CROWD_N, stepTimeScale } from './crowd'

const run = (c: Crowd, seconds: number, ts: number, petR = 80) => {
  for (let t = 0; t < seconds; t += 1 / 60) c.update(1 / 60, ts, petR)
}

describe('Crowd simulation', () => {
  it('is deterministic for a seed', () => {
    const a = new Crowd(5)
    const b = new Crowd(5)
    a.start()
    b.start()
    run(a, 6, 1)
    run(b, 6, 1)
    expect(a.walkers.map((w) => [w.a, w.l, w.gen])).toEqual(b.walkers.map((w) => [w.a, w.l, w.gen]))
    expect(a.walkers.length).toBe(CROWD_N)
  })

  it('holding slows time: travel scales with the time scale', () => {
    const fast = new Crowd(3)
    const slow = new Crowd(3)
    fast.start()
    slow.start()
    const a0 = fast.walkers.map((w) => w.a)
    run(fast, 0.4, 1)
    run(slow, 0.4, 0.07)
    // walkers near the end of the flow recycle; compare the ones that did not
    const keep = (i: number) => a0[i] < 700
    const df = fast.walkers.reduce((s, w, i) => s + (keep(i) ? w.a - a0[i] : 0), 0)
    const ds = slow.walkers.reduce((s, w, i) => s + (keep(i) ? w.a - a0[i] : 0), 0)
    expect(ds / df).toBeCloseTo(0.07, 1)
  })

  it('walkers recycle while streaming and die off after stop()', () => {
    const c = new Crowd(9)
    c.start()
    run(c, 12, 1)
    expect(c.walkers.some((w) => w.gen > 1)).toBe(true)
    c.stop()
    run(c, 12, 1)
    expect(c.walkers.every((w) => !w.on)).toBe(true)
  })

  it('eases around the Pet: lateral offset never lets a body pass through the Pet radius', () => {
    const c = new Crowd(2)
    c.start()
    const petR = 90
    const p: [number, number] = [0, 0]
    for (let t = 0; t < 14; t += 1 / 60) {
      c.update(1 / 60, 1, petR)
      for (const q of c.walkers) {
        if (!q.on || Math.abs(q.a) > 40) continue
        c.position(q, petR, p)
        const lat = Math.abs(p[0] * -0.785 + p[1] * 0.62)
        expect(lat).toBeGreaterThanOrEqual(Math.min(Math.abs(q.l), petR + q.w * 0.5 + 26) - 1e-6)
      }
    }
  })

  it('time scale spring drops fast and recovers slower, stays within bounds', () => {
    const st = { ts: 1, v: 0 }
    let t = 0
    while (st.ts > 0.1 && t < 2) {
      stepTimeScale(st, 0.07, 1 / 60)
      t += 1 / 60
    }
    const down = t
    t = 0
    while (st.ts < 0.9 && t < 5) {
      stepTimeScale(st, 1, 1 / 60)
      t += 1 / 60
    }
    expect(down).toBeLessThan(1)
    expect(t).toBeGreaterThan(down)
    expect(st.ts).toBeLessThanOrEqual(1)
    expect(st.ts).toBeGreaterThanOrEqual(0.04)
  })
})
