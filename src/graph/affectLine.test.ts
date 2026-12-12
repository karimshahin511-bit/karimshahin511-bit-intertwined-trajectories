import { describe, expect, it } from 'vitest'
import { ARC_AMP, FEAR_SHAKE_AT, SCENE_VALENCE, arcFractions, arcOffset, shapeLine, travelAlong } from './affectLine'

const samples = (n = 400) => Array.from({ length: n + 1 }, (_, i) => i / n)
const line = Array.from({ length: 401 }, (_, i) => ({ x: 0, y: i * 5 })) // straight, 2000 units
const frac = arcFractions(line)
const out = () => line.map((p) => ({ ...p }))

describe('the lived stretches drawn as an emotional journey: one arc per episode', () => {
  it('every arc starts and ends on the base trajectory (the nodes never move)', () => {
    for (let s = 1; s <= 9; s++) {
      expect(arcOffset(s, 0)).toBeCloseTo(0)
      expect(arcOffset(s, 1)).toBeCloseTo(0)
    }
  })

  it('happy episodes rise toward the light, painful ones fall into the dark, the height following how strongly they were felt', () => {
    for (let s = 1; s <= 9; s++) {
      const peak = arcOffset(s, 0.5)
      expect(Math.sign(peak)).toBe(Math.sign(SCENE_VALENCE[s]))
      expect(Math.abs(peak)).toBeGreaterThan(ARC_AMP * Math.abs(SCENE_VALENCE[s]) * 0.8)
    }
    // the story goes up and down: Connection high, Rejection low, Shared moments high again
    expect(arcOffset(3, 0.5)).toBeGreaterThan(arcOffset(2, 0.5))
    expect(arcOffset(5, 0.5)).toBeLessThan(arcOffset(4, 0.5))
    expect(arcOffset(8, 0.5)).toBeGreaterThan(0)
  })

  it('a happy arc is one smooth swell (no wave); a painful one shakes at its lowest point', () => {
    const happy = samples().map((u) => arcOffset(3, u))
    let turns = 0
    for (let i = 2; i < happy.length; i++) if (Math.sign(happy[i] - happy[i - 1]) !== Math.sign(happy[i - 1] - happy[i - 2])) turns++
    expect(turns).toBe(1)
    const shaky = samples().filter((u) => u > FEAR_SHAKE_AT[0] && u < FEAR_SHAKE_AT[1])
    const d = shaky.map((u) => arcOffset(5, u) - ARC_AMP * SCENE_VALENCE[5] * Math.sin(Math.PI * u) ** 1.2)
    expect(d.some((v) => v > 1)).toBe(true)
    expect(d.some((v) => v < -1)).toBe(true)
  })

  it('shapeLine bends only inside the stretch, the rest of the line untouched', () => {
    const o = out()
    shapeLine(line, frac, [{ a: 0.25, b: 0.75, scene: 3 }], o)
    expect(o[50].x).toBe(0) // before
    expect(o[350].x).toBe(0) // after
    expect(o[200].x).toBeGreaterThan(ARC_AMP * 0.9)
    const d = out()
    shapeLine(line, frac, [{ a: 0.25, b: 0.75, scene: 5 }], d)
    expect(Math.min(...d.map((p) => p.x))).toBeLessThan(-ARC_AMP * 0.9)
    expect(d.every((p, i) => p.y === line[i].y)).toBe(true)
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
