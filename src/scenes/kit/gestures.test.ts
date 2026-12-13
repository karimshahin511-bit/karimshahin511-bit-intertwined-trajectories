import { describe, expect, it } from 'vitest'
import { CircleTrace, Flick, FLICK_SPEED } from './gestures'

describe('Flick: letting go is a quick throw', () => {
  it('a fast release is a flick, in the direction of the throw', () => {
    const f = new Flick()
    f.down(100, 100, 0)
    for (let i = 1; i <= 6; i++) f.move(100 + i * 25, 100, i * 16)
    const r = f.up(260, 100, 112)
    expect(r.flick).toBe(true)
    expect(r.speed).toBeGreaterThan(FLICK_SPEED)
    expect(r.vx).toBeGreaterThan(0)
    expect(Math.abs(r.vy)).toBeLessThan(1)
  })
  it('a slow drag is not a flick', () => {
    const f = new Flick()
    f.down(100, 100, 0)
    for (let i = 1; i <= 30; i++) f.move(100 + i * 4, 100, i * 16)
    expect(f.up(224, 100, 496).flick).toBe(false)
  })
  it('a fast drag that stops before letting go is a placement, not a flick', () => {
    const f = new Flick()
    f.down(100, 100, 0)
    for (let i = 1; i <= 6; i++) f.move(100 + i * 30, 100, i * 16)
    expect(f.up(280, 100, 700).flick).toBe(false)
  })
})

describe('CircleTrace: loops drawn around the Pet', () => {
  const loop = (c: CircleTrace, n: number, r = 180, dir = 1, steps = 48) => {
    for (let i = 0; i <= steps * n; i++) {
      const a = (dir * i * Math.PI * 2) / steps
      c.step(720 + Math.cos(a) * r, 450 + Math.sin(a) * r)
    }
  }
  it('two loops count as two turns, either direction', () => {
    const a = new CircleTrace(720, 450)
    loop(a, 2)
    expect(a.turns).toBeCloseTo(2, 1)
    const b = new CircleTrace(720, 450)
    loop(b, 2, 180, -1)
    expect(b.turns).toBeCloseTo(2, 1)
  })
  it('scribbling back and forth does not add up', () => {
    const c = new CircleTrace(720, 450)
    for (let k = 0; k < 20; k++) {
      c.step(720 + 180, 450)
      c.step(720 + 180 * Math.cos(0.4), 450 + 180 * Math.sin(0.4))
    }
    expect(c.turns).toBeLessThan(0.1)
  })
  it('only the ring around the centre counts', () => {
    const near = new CircleTrace(720, 450)
    loop(near, 2, 30)
    expect(near.turns).toBe(0)
    const far = new CircleTrace(720, 450)
    loop(far, 2, 600)
    expect(far.turns).toBe(0)
  })
})

describe('slowness: gentle gestures count fully, rushed ones a little', () => {
  it('weights by speed', async () => {
    const { slowness, CALM_SPEED, RUSH_SPEED } = await import('./gestures')
    expect(slowness(100)).toBe(1)
    expect(slowness(CALM_SPEED)).toBe(1)
    expect(slowness(RUSH_SPEED)).toBeCloseTo(0.25, 6)
    expect(slowness(5000)).toBeCloseTo(0.25, 6)
    expect(slowness((CALM_SPEED + RUSH_SPEED) / 2)).toBeGreaterThan(0.25)
    expect(slowness((CALM_SPEED + RUSH_SPEED) / 2)).toBeLessThan(1)
  })
  it('measures a steady speed', async () => {
    const { SpeedMeter } = await import('./gestures')
    const m = new SpeedMeter()
    for (let i = 0; i <= 60; i++) m.push(i * 10, 0, i * 16) // 10 px per 16 ms = 625 px/s
    expect(m.speed).toBeGreaterThan(560)
    expect(m.speed).toBeLessThan(690)
  })
})
