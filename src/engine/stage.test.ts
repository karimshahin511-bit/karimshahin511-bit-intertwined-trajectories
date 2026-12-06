import { describe, expect, it } from 'vitest'
import { computeStage, figmaToWorld, normToWorld, screenToFigma, worldToFigma, worldToScreen } from './stage'

describe('stage mapping', () => {
  it('desktop 1440x900 is 1:1', () => {
    const m = computeStage(1440, 900)
    expect(m.scale).toBe(1)
    expect(m.compress).toBe(1)
    expect(m.visW).toBe(1440)
    expect(m.visH).toBe(900)
  })

  it('frame centre maps to world origin and top-left to (-720, 450)', () => {
    const m = computeStage(1440, 900)
    expect(figmaToWorld(720, 450, m)).toEqual({ x: 0, y: 0 })
    expect(figmaToWorld(0, 0, m)).toEqual({ x: -720, y: 450 })
    expect(normToWorld(1, 1, m)).toEqual({ x: 720, y: -450 })
  })

  it('ultrawide fits height and reveals extra width', () => {
    const m = computeStage(2560, 1080)
    expect(m.scale).toBeCloseTo(1.2)
    expect(m.visH).toBeCloseTo(900)
    expect(m.visW).toBeGreaterThan(1440)
  })

  it('squarish fits width', () => {
    const m = computeStage(1000, 900)
    expect(m.scale).toBeCloseTo(1000 / 1440)
    expect(m.visW).toBeCloseTo(1440)
  })

  it('mobile 390x844 uses a compressed central column', () => {
    const m = computeStage(390, 844)
    expect(m.portrait).toBe(true)
    expect(m.compress).toBe(0.5)
    // Scene 1 Other figure at x=1288 (centre) must stay inside the visible column
    const w = figmaToWorld(1288, 314, m)
    expect(Math.abs(w.x)).toBeLessThan(m.visW / 2)
    // vertical centre preserved
    expect(figmaToWorld(720, 450, m).y).toBe(0)
  })

  it('round-trips figma <-> world <-> screen', () => {
    for (const [w, h] of [[1440, 900], [390, 844], [1920, 1080]] as const) {
      const m = computeStage(w, h)
      const wp = figmaToWorld(336, 263, m)
      const f = worldToFigma(wp.x, wp.y, m)
      expect(f.x).toBeCloseTo(336)
      expect(f.y).toBeCloseTo(263)
      const s = worldToScreen(wp.x, wp.y, m)
      const f2 = screenToFigma(s.x, s.y, m)
      expect(f2.x).toBeCloseTo(336)
      expect(f2.y).toBeCloseTo(263)
    }
  })
})
