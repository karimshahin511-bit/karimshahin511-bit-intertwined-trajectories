import { describe, expect, it } from 'vitest'
import { FEAR_JUMP, arcFractions, displaceLine, fearOffset, type AffectStretch } from './affectLine'

const line = Array.from({ length: 101 }, (_, i) => ({ x: 0, y: i * 10 })) // straight, 1000 units
const frac = arcFractions(line)
const out = () => line.map((p) => ({ ...p }))

describe('affect line motion (Roberti et al. 2024 vocabulary)', () => {
  it('fear: a parabolic jump that returns, then a dying shake, then rest', () => {
    expect(fearOffset(0, 0)).toBeCloseTo(0)
    expect(fearOffset(0.45, 0)).toBeCloseTo(FEAR_JUMP) // apex of the parabola
    expect(fearOffset(0.9, 0)).toBeCloseTo(0, 5)
    expect(Math.abs(fearOffset(1.0, 0))).toBeGreaterThan(0) // shaking
    expect(fearOffset(3, 0)).toBe(0) // at rest
  })

  it('happy: a travelling wave inside the stretch only, zero at its ends', () => {
    const s: AffectStretch[] = [{ a: 0.2, b: 0.6, affect: 'happy', amount: 1, seed: 0 }]
    const o = out()
    displaceLine(line, frac, 1000, s, 1.3, false, o)
    expect(o[10].x).toBe(0) // before the stretch
    expect(o[80].x).toBe(0) // after it
    expect(Math.abs(o[20].x)).toBeLessThan(1e-9)
    expect(Math.max(...o.slice(21, 60).map((p) => Math.abs(p.x)))).toBeGreaterThan(1)
    const o2 = out()
    displaceLine(line, frac, 1000, s, 2.3, false, o2)
    expect(o2[40].x).not.toBeCloseTo(o[40].x) // it travels
  })

  it('neutral and reduced motion leave the line where it is', () => {
    const o = out()
    displaceLine(line, frac, 1000, [{ a: 0, b: 1, affect: 'neutral', amount: 1, seed: 0 }], 1, false, o)
    expect(o.every((p, i) => p.x === line[i].x && p.y === line[i].y)).toBe(true)
    const r = out()
    displaceLine(line, frac, 1000, [{ a: 0, b: 1, affect: 'happy', amount: 1, seed: 0 }], 1, true, r)
    expect(r.every((p, i) => p.x === line[i].x)).toBe(true)
  })
})
