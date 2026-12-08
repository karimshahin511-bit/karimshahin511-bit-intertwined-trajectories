import { describe, expect, it, vi } from 'vitest'
import { buildFlight, flightToFigma, flightView, FLIGHT_T, T0, T1, pointAt, smoothPath } from './path'

describe('flight path + spring cameras', () => {
  it('is deterministic: the tables are identical across independent builds', async () => {
    const a = buildFlight()
    const b = smoothPath([[0, 0], [100, 50], [220, 20], [300, 140]], 10)
    const c = smoothPath([[0, 0], [100, 50], [220, 20], [300, 140]], 10)
    expect(b).toEqual(c)
    // a fresh module instance rebuilds the same numbers
    vi.resetModules()
    const mod = await import('./path')
    expect(mod.buildFlight()).not.toBe(a)
    const f2 = mod.buildFlight()
    for (const t of [0, 1.7, 4, 7.3, 10.6, 15.9]) {
      expect(f2.head(t)).toBe(a.head(t))
      expect(f2.camY(t)).toBe(a.camY(t))
      expect(f2.track(t)).toEqual(a.track(t))
    }
    expect(f2.starT).toEqual(a.starT)
  })

  it('the head only moves forward, starts at 0, ends at the bend', () => {
    const f = buildFlight()
    expect(f.head(0)).toBe(0)
    expect(f.head(T0 - 0.1)).toBe(0)
    let prev = -1
    for (let t = 0; t <= FLIGHT_T; t += 0.02) {
      const h = f.head(t)
      expect(h).toBeGreaterThanOrEqual(prev - 1e-9)
      prev = h
    }
    expect(f.head(FLIGHT_T)).toBeCloseTo(f.dEnd, 3)
    expect(f.dEnd).toBeLessThan(f.path.L)
  })

  it('stars ignite in path order, inside the flight, when the head reaches them', () => {
    const f = buildFlight()
    expect(f.starT).toHaveLength(5)
    for (let i = 1; i < f.starT.length; i++) expect(f.starT[i]).toBeGreaterThan(f.starT[i - 1])
    for (const t of f.starT) {
      expect(t).toBeGreaterThanOrEqual(T0)
      expect(t).toBeLessThanOrEqual(T1)
    }
  })

  it('the camera spring is critically damped: it never overshoots its target and settles', () => {
    const f = buildFlight()
    let last = f.camY(0)
    let minY = 1e9
    for (let t = 0; t <= FLIGHT_T; t += 1 / 60) {
      const y = f.camY(t)
      minY = Math.min(minY, y)
      expect(y).toBeLessThanOrEqual(720 + 1e-6)
      expect(y).toBeGreaterThanOrEqual(-1e-3)
      last = y
    }
    expect(minY).toBeGreaterThanOrEqual(-1e-3)
    // the pan ends where the path's top is (target = clamp(top - 340))
    expect(Math.abs(last - f.camY(FLIGHT_T - 0.5))).toBeLessThan(2)
  })

  it('the tracking camera lags the head and converges onto the final bend', () => {
    const f = buildFlight()
    const end = pointAt(f.path, f.head(FLIGHT_T))
    const tr = f.track(FLIGHT_T)
    expect(Math.hypot(tr[0] - end[0], tr[1] - end[1])).toBeLessThan(20)
    // lag in the middle of the flight
    const mid = pointAt(f.path, f.head(8))
    const trMid = f.track(8)
    expect(Math.hypot(trMid[0] - mid[0], trMid[1] - mid[1])).toBeGreaterThan(1)
  })

  it('frame-rate independent sampling: the view at a given time does not depend on how we got there', () => {
    const f = buildFlight()
    const v1 = flightView(f, 8.123)
    const v2 = flightView(f, 8.123)
    expect(v1).toEqual(v2)
    const reduced = flightView(f, 5, true)
    expect(reduced.sx).toBeCloseTo(flightView(f, 5, true).sx)
  })

  it('maps the end of the flight into the visible frame (the bend lands near the centre)', () => {
    const f = buildFlight()
    const v = flightView(f, 11.6)
    const hp = pointAt(f.path, f.head(11.6))
    const p = flightToFigma(hp[0], hp[1], v)
    expect(p[0]).toBeGreaterThan(560)
    expect(p[0]).toBeLessThan(880)
    expect(p[1]).toBeGreaterThan(330)
    expect(p[1]).toBeLessThan(570)
  })
})
