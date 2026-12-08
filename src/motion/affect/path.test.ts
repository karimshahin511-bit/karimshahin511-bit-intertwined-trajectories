import { describe, expect, it } from 'vitest'
import { arcPathThrough, buildArcPath, parsePathData } from './path'

describe('affect path', () => {
  it('measures a line and polyline exactly', () => {
    expect(buildArcPath('M0 0 L30 40').length).toBeCloseTo(50, 3)
    expect(buildArcPath('M0 0 H10 V10 h-10 z').length).toBeCloseTo(40, 3)
  })

  it('arc length of a circle (cubics and A commands) is within 0.5 px', () => {
    const k = 0.5522847498 * 100
    const c = buildArcPath(`M100 0 C100 ${k} ${k} 100 0 100 S-100 ${k} -100 0 S-${k} -100 0 -100 S100 -${k} 100 0`)
    expect(Math.abs(c.length - 2 * Math.PI * 100)).toBeLessThan(0.5)
    const a = buildArcPath('M100 0 A100 100 0 1 1 -100 0 A100 100 0 1 1 100 0')
    expect(Math.abs(a.length - 2 * Math.PI * 100)).toBeLessThan(0.5)
    expect(a.closed).toBe(true)
  })

  it('arc length of a quadratic matches brute-force integration', () => {
    const p = buildArcPath('M0 0 Q50 0 100 100')
    let len = 0
    let px = 0
    let py = 0
    for (let i = 1; i <= 200000; i++) {
      const t = i / 200000
      const x = 2 * (1 - t) * t * 50 + t * t * 100
      const y = t * t * 100
      len += Math.hypot(x - px, y - py)
      px = x
      py = y
    }
    expect(Math.abs(p.length - len)).toBeLessThan(0.05)
  })

  it('samples uniformly by arc length with tangent and curvature', () => {
    const p = buildArcPath('M100 0 A100 100 0 0 1 0 100')
    const m = p.sample(0.5)
    expect(Math.hypot(m.x, m.y)).toBeCloseTo(100, 0)
    expect(Math.abs(m.curvature)).toBeCloseTo(0.01, 3)
    expect(Math.hypot(m.tx, m.ty)).toBeCloseTo(1, 6)
    const a = p.sample(0.25)
    const b = p.sample(0.5)
    const c = p.sample(0.75)
    expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeCloseTo(Math.hypot(c.x - b.x, c.y - b.y), 1)
  })

  it('handles relative commands, S and T, and offsets', () => {
    expect(parsePathData('m10 10 l10 0 c0 5 5 10 10 10 s10 0 10 -10 q5 5 10 0 t10 0').length).toBe(5)
    const p = buildArcPath({ id: 'a', d: 'M0 0 L10 0', offset: { x: 5, y: 7 }, source: 't' })
    expect(p.sample(0)).toMatchObject({ x: 5, y: 7 })
  })

  it('reveal returns a growing prefix ending exactly at the sampled point', () => {
    const p = buildArcPath('M0 0 C50 100 150 -100 200 0')
    expect(p.reveal(0)).toEqual([])
    const r = p.reveal(0.4)
    const e = p.sample(0.4)
    expect(r[r.length - 2]).toBeCloseTo(e.x, 6)
    expect(r.length).toBeLessThan(p.reveal(0.8).length)
  })

  it('Catmull-Rom passes exactly through authored points', () => {
    const pts: Array<[number, number]> = [[0, 0], [100, 60], [180, -40], [300, 20]]
    const p = arcPathThrough(pts)
    for (const q of pts) {
      const m = p.sample(p.closestS(q[0], q[1]))
      expect(Math.hypot(m.x - q[0], m.y - q[1])).toBeLessThan(0.05)
    }
  })
})
