import { describe, expect, it } from 'vitest'
import { createRng } from '../../motion/rng'
import { MAX_VISIBLE, MemoryField } from './memories'

const AREA = { pet: { x: 720, y: 450 }, bounds: { x0: 130, x1: 1310, y0: 110, y1: 790 }, rMin: 230, rMax: 400 }
const run = (f: MemoryField, s: number, reduced = false) => {
  for (let t = 0; t < s; t += 1 / 30) f.update(1 / 30, reduced)
}

describe('overthinking memories', () => {
  it('accumulate, never more than MAX_VISIBLE at once, and keep clear of the Pet', () => {
    const f = new MemoryField(createRng(77), AREA)
    expect(f.visible).toBe(0)
    let peak = 0
    for (let t = 0; t < 30; t += 1 / 30) {
      f.update(1 / 30, false)
      peak = Math.max(peak, f.visible)
      for (const m of f.list) if (m.vis > 0.05) expect(Math.hypot(m.x - 720, m.y - 450)).toBeGreaterThanOrEqual(AREA.rMin - 1)
    }
    expect(peak).toBeGreaterThanOrEqual(3)
    expect(peak).toBeLessThanOrEqual(MAX_VISIBLE)
  })

  it('brightness changes slowly: no more than ~3 reversals per second (no flashing)', () => {
    const f = new MemoryField(createRng(5), AREA)
    const dt = 1 / 60
    const prev = f.list.map(() => ({ v: 0, dir: 0, flips: [] as number[] }))
    for (let t = 0; t < 20; t += dt) {
      f.update(dt, false)
      f.list.forEach((m, i) => {
        const p = prev[i]
        const d = Math.sign(Math.round((m.vis - p.v) * 1e4))
        if (d !== 0 && d !== p.dir) {
          p.flips.push(t)
          p.dir = d
        }
        p.v = m.vis
      })
    }
    for (const p of prev) for (let k = 3; k < p.flips.length; k++) expect(p.flips[k] - p.flips[k - 3]).toBeGreaterThan(1)
  })

  it('a dispelled fragment fades away and most come back, so they can never all be removed', () => {
    const f = new MemoryField(createRng(77), AREA)
    run(f, 8)
    for (let round = 0; round < 3; round++) for (const k of f.touchable()) expect(f.dispel(k, 1, 0)).toBe(true)
    expect(f.dispelled).toBeGreaterThan(0)
    run(f, 1.5)
    for (const m of f.list) if (m.phase === 'away') expect(m.vis).toBe(0)
    run(f, 9)
    expect(f.returned).toBeGreaterThan(0)
    expect(f.visible).toBeGreaterThan(0)
  })

  it('reduced motion: fragments stay where they appear (crossfade only)', () => {
    const f = new MemoryField(createRng(9), AREA)
    run(f, 3, true)
    const m = f.list.find((q) => q.phase === 'hold' || q.phase === 'in')!
    const at = { x: m.x, y: m.y }
    run(f, 0.5, true)
    expect(m.x).toBe(at.x)
    expect(m.y).toBe(at.y)
  })
  it('keeps the fragments off the narrative copy (no bright core behind the text)', () => {
    // the desktop copy column (bottom left), as the scene reads it from the DOM
    const copy = { x0: 100, x1: 660, y0: 580, y1: 615 }
    const f = new MemoryField(createRng(77), { ...AREA, avoid: () => copy })
    for (let t = 0; t < 40; t += 1 / 30) {
      f.update(1 / 30, false)
      for (const m of f.list) {
        if (m.vis <= 0.05 || m.phase === 'dispel') continue
        const dx = Math.max(copy.x0 - m.x, 0, m.x - copy.x1)
        const dy = Math.max(copy.y0 - m.y, 0, m.y - copy.y1)
        expect(Math.max(dx, dy)).toBeGreaterThanOrEqual(94)
      }
    }
  })
  it('portrait stages: the clear radius around the Pet holds as seen (x drawn at `compress`)', () => {
    const c = 0.5
    const f = new MemoryField(createRng(77), { ...AREA, compress: () => c })
    for (let t = 0; t < 30; t += 1 / 30) {
      f.update(1 / 30, false)
      for (const m of f.list) if (m.vis > 0.05 && m.phase !== 'dispel') expect(Math.hypot((m.x - 720) * c, m.y - 450)).toBeGreaterThanOrEqual(AREA.rMin - 1)
    }
  })

  it('a flicked memory is let go for good: it never returns', () => {
    const f = new MemoryField(createRng(77), AREA)
    run(f, 8)
    const k = f.touchable()[0]
    expect(k).toBeDefined()
    // two flicks in a row: by the "two of three return" rule the first would have come back
    expect(f.dispel(k, 1, 0, true)).toBe(true)
    expect(f.list[k].returning).toBe(false)
    const j = f.touchable()[0]
    if (j != null) {
      f.dispel(j, 0, 1, true)
      expect(f.list[j].returning).toBe(false)
    }
  })
})
