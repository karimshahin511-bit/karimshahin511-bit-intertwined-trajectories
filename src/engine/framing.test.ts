import { describe, expect, it } from 'vitest'
import { FRAME_ZOOM, framingTarget } from './framing'
import { computeStage, screenToFigma, worldToScreen, figmaToWorld } from './stage'

const m = computeStage(1440, 900)

describe('emotional framing', () => {
  it('stays wide when the Pet is alone or far from the other light', () => {
    expect(framingTarget(null, null, 0, m)).toEqual({ zoom: 1, x: 0, y: 0 })
    const far = framingTarget({ x: 200, y: 450 }, { x: 1300, y: 450 }, 0, m)
    expect(far.zoom).toBeCloseTo(1, 5)
  })

  it('tightens on the pair and centres between them as they come close', () => {
    const near = framingTarget({ x: 900, y: 300 }, { x: 1100, y: 300 }, 0, m)
    expect(near.zoom).toBeCloseTo(1 + FRAME_ZOOM, 2)
    const mid = figmaToWorld(1000, 300, m)
    expect(Math.sign(near.x)).toBe(Math.sign(mid.x))
    expect(Math.sign(near.y)).toBe(Math.sign(mid.y))
  })

  it('never shows beyond what the wide shot showed', () => {
    const t = framingTarget({ x: 1430, y: 10 }, { x: 1440, y: 0 }, 1, m)
    expect(Math.abs(t.x)).toBeLessThanOrEqual((m.visW / 2) * (1 - 1 / t.zoom) + 1e-9)
    expect(Math.abs(t.y)).toBeLessThanOrEqual((m.visH / 2) * (1 - 1 / t.zoom) + 1e-9)
  })

  it('can be switched off by a scene', () => {
    expect(framingTarget({ x: 900, y: 300 }, { x: 1000, y: 300 }, 1, m, 0)).toEqual({ zoom: 1, x: 0, y: 0 })
  })

  it('input lands where things are drawn under a zoomed, panned camera', () => {
    const v = { zoom: 1.2, x: 120, y: -60 }
    const w = figmaToWorld(800, 300, m)
    const s = worldToScreen(w.x, w.y, m, v)
    const f = screenToFigma(s.x, s.y, m, v)
    expect(f.x).toBeCloseTo(800, 6)
    expect(f.y).toBeCloseTo(300, 6)
  })
})

describe('directed shots', () => {
  it('a close-up centres on the Pet and lets it fill the screen, within the wide view', async () => {
    const { framingTarget, SHOT_MAX_ZOOM } = await import('./framing')
    const t = framingTarget({ x: 720, y: 450 }, null, 0, m, 1, { zoom: 2.3, focus: 'pet' })
    expect(t).toEqual({ zoom: 2.3, x: 0, y: 0 })
    const big = framingTarget({ x: 720, y: 450 }, null, 0, m, 1, { zoom: 9, focus: 'pet' })
    expect(big.zoom).toBe(SHOT_MAX_ZOOM)
    const edge = framingTarget({ x: 1400, y: 60 }, null, 0, m, 1, { zoom: 2, focus: 'pet' })
    expect(Math.abs(edge.x)).toBeLessThanOrEqual((m.visW / 2) * (1 - 1 / 2) + 1e-9)
  })
  it('a pair shot centres between the two', async () => {
    const { framingTarget } = await import('./framing')
    const t = framingTarget({ x: 620, y: 450 }, { x: 820, y: 450 }, 0, m, 1, { zoom: 1.8, focus: 'pair' })
    expect(t.x).toBeCloseTo(0, 6)
    expect(t.zoom).toBe(1.8)
  })
})
