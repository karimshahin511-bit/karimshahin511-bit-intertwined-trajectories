import { describe, expect, it } from 'vitest'
import { FEAR_JUMP, FEAR_JUMP_AT, FEAR_SHAKE_AT, HAPPY_AMP, arcFractions, pathOffset, shapeLine, travelAlong } from './affectLine'

const samples = (n = 400) => Array.from({ length: n + 1 }, (_, i) => i / n)
const line = Array.from({ length: 401 }, (_, i) => ({ x: 0, y: i * 5 })) // straight, 2000 units
const frac = arcFractions(line)
const out = () => line.map((p) => ({ ...p }))

describe('lived stretches drawn as the paths of Roberti et al. 2024 (Fig. 1)', () => {
  it('every path starts and ends on the base trajectory (the nodes never move)', () => {
    for (const a of ['neutral', 'happy', 'fear'] as const) {
      expect(pathOffset(a, 0)).toBeCloseTo(0)
      expect(pathOffset(a, 1)).toBeCloseTo(0)
    }
  })

  it('neutral: a plain translation (no offset)', () => {
    for (const u of samples(40)) expect(pathOffset('neutral', u)).toBe(0)
  })

  it('happy: a wave on both sides of the path, several times', () => {
    const side = samples().map((u) => pathOffset('happy', u))
    let crossings = 0
    for (let i = 1; i < side.length; i++) if (side[i] !== 0 && side[i - 1] !== 0 && Math.sign(side[i]) !== Math.sign(side[i - 1])) crossings++
    expect(crossings).toBeGreaterThanOrEqual(4)
    expect(Math.max(...side)).toBeGreaterThan(HAPPY_AMP * 0.5)
    expect(Math.min(...side)).toBeLessThan(-HAPPY_AMP * 0.5)
  })

  it('fear: a parabolic jump off the path, a shaking, then back on the path', () => {
    const mid = (FEAR_JUMP_AT[0] + FEAR_JUMP_AT[1]) / 2
    expect(pathOffset('fear', mid)).toBeCloseTo(FEAR_JUMP)
    expect(pathOffset('fear', FEAR_JUMP_AT[0] - 0.01)).toBe(0)
    const shake = samples().filter((u) => u > FEAR_SHAKE_AT[0] && u < FEAR_SHAKE_AT[1]).map((u) => pathOffset('fear', u))
    expect(shake.some((v) => v > 1)).toBe(true)
    expect(shake.some((v) => v < -1)).toBe(true)
    expect(pathOffset('fear', 0.85)).toBe(0)
  })

  it('shapeLine draws the path only inside the stretch, the rest of the line untouched', () => {
    const o = out()
    shapeLine(line, frac, [{ a: 0.25, b: 0.75, affect: 'happy' }], o)
    expect(o[50].x).toBe(0) // before
    expect(o[350].x).toBe(0) // after
    expect(Math.max(...o.slice(101, 300).map((p) => Math.abs(p.x)))).toBeGreaterThan(HAPPY_AMP * 0.8)
    const n = out()
    shapeLine(line, frac, [{ a: 0, b: 1, affect: 'neutral' }], n)
    expect(n.every((p, i) => p.x === line[i].x && p.y === line[i].y)).toBe(true)
  })

  it('travel kinematics: from node to node, never backwards; neutral at constant speed', () => {
    for (const a of ['neutral', 'happy', 'fear'] as const) {
      const al = samples().map((u) => travelAlong(a, u))
      expect(al[0]).toBeCloseTo(0)
      expect(al[al.length - 1]).toBeCloseTo(1)
      expect(al.every((v, i) => i === 0 || v >= al[i - 1] - 1e-9)).toBe(true)
    }
    for (const u of samples(20)) expect(travelAlong('neutral', u)).toBeCloseTo(u)
  })
})
