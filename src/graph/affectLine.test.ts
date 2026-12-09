import { describe, expect, it } from 'vitest'
import { FEAR_JUMP, FEAR_JUMP_AT, FEAR_SHAKE_AT, HAPPY_AMP, travelPose } from './affectLine'

const samples = (n = 400) => Array.from({ length: n + 1 }, (_, i) => i / n)

describe('travelling the lived stretch (Roberti et al. 2024 motion vocabulary)', () => {
  it('every affect starts on the previous node and ends exactly on the next one, on the path', () => {
    for (const a of ['neutral', 'happy', 'fear'] as const) {
      expect(travelPose(a, 0).along).toBeCloseTo(0)
      expect(travelPose(a, 0).side).toBeCloseTo(0)
      expect(travelPose(a, 1).along).toBeCloseTo(1)
      expect(travelPose(a, 1).side).toBeCloseTo(0)
      // it never goes backwards along the path
      const al = samples().map((u) => travelPose(a, u).along)
      expect(al.every((v, i) => i === 0 || v >= al[i - 1] - 1e-9)).toBe(true)
    }
  })

  it('neutral: a translation at constant speed, never off the path', () => {
    for (const u of samples(20)) {
      expect(travelPose('neutral', u).along).toBeCloseTo(u)
      expect(travelPose('neutral', u).side).toBe(0)
    }
  })

  it('happy: a wave around the path (both sides, several times)', () => {
    const side = samples().map((u) => travelPose('happy', u).side)
    let crossings = 0
    for (let i = 1; i < side.length; i++) if (Math.sign(side[i]) !== Math.sign(side[i - 1]) && side[i] !== 0) crossings++
    expect(crossings).toBeGreaterThanOrEqual(4)
    expect(Math.max(...side)).toBeGreaterThan(HAPPY_AMP * 0.5)
    expect(Math.min(...side)).toBeLessThan(-HAPPY_AMP * 0.5)
  })

  it('fear: a parabolic jump off the path, a shake, then the return; it stalls while it jumps', () => {
    const mid = (FEAR_JUMP_AT[0] + FEAR_JUMP_AT[1]) / 2
    expect(travelPose('fear', mid).side).toBeCloseTo(FEAR_JUMP) // apex of the parabola
    const shaking = samples().filter((u) => u > FEAR_SHAKE_AT[0] && u < FEAR_SHAKE_AT[1]).map((u) => travelPose('fear', u).side)
    expect(shaking.some((v) => v < 0)).toBe(true)
    expect(travelPose('fear', 0.85).side).toBe(0) // back on the path
    const stall = travelPose('fear', FEAR_SHAKE_AT[1]).along - travelPose('fear', FEAR_JUMP_AT[0]).along
    expect(stall).toBeLessThan(0.1)
  })

  it('reduced motion: an eased translation, no sideways motion', () => {
    for (const a of ['happy', 'fear'] as const) for (const u of samples(20)) expect(travelPose(a, u, true).side).toBe(0)
  })
})
