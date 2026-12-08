import { describe, expect, it } from 'vitest'
import { beerLambert, fresnelSchlick, hexToRgb, inverseSquareSoft, lensThickness, lightReceived, linearToSrgb, mixLinear, refractOffset, scatterHalo, snellAngle, srgbToLinear, toneCurve } from './math'

describe('fresnelSchlick', () => {
  it('is f0 at normal incidence and 1 at grazing', () => {
    expect(fresnelSchlick(1, 0.04)).toBeCloseTo(0.04, 6)
    expect(fresnelSchlick(0, 0.04)).toBeCloseTo(1, 6)
  })
  it('increases monotonically toward grazing', () => {
    let prev = -1
    for (let c = 1; c >= 0; c -= 0.1) {
      const f = fresnelSchlick(c)
      expect(f).toBeGreaterThanOrEqual(prev)
      prev = f
    }
  })
})

describe('snell / refraction', () => {
  it('bends toward the normal entering a denser medium', () => {
    const ti = 0.8
    expect(snellAngle(ti, 1, 1.5)).toBeLessThan(ti)
    expect(snellAngle(ti, 1, 1.5)).toBeCloseTo(Math.asin(Math.sin(ti) / 1.5), 9)
  })
  it('reports total internal reflection', () => {
    expect(snellAngle(1.4, 1.5, 1)).toBeNaN()
  })
  it('has no lateral offset at normal incidence, grows with thickness and angle, and stays bounded', () => {
    expect(refractOffset(1, 5)).toBeCloseTo(0, 9)
    expect(refractOffset(0.7, 2)).toBeGreaterThan(refractOffset(0.9, 2))
    expect(refractOffset(0.7, 4)).toBeCloseTo(2 * refractOffset(0.7, 2), 9)
    expect(refractOffset(0.001, 3)).toBeLessThanOrEqual(6)
  })
})

describe('beerLambert', () => {
  it('is 1 with no thickness and decays exponentially', () => {
    expect(beerLambert(0.7, 0)).toBe(1)
    expect(beerLambert(1, 1)).toBeCloseTo(Math.exp(-1), 9)
    expect(beerLambert(0.5, 2)).toBeCloseTo(beerLambert(1, 1), 9)
    expect(beerLambert(0.7, -3)).toBe(1)
  })
  it('lens thickness is 0 at the rim and 1 at the deepest point', () => {
    expect(lensThickness(0)).toBe(0)
    expect(lensThickness(1)).toBe(1)
    expect(lensThickness(0.5)).toBeGreaterThan(0.5)
  })
})

describe('proximity', () => {
  it('softens inverse-square at close range', () => {
    expect(inverseSquareSoft(0)).toBe(1)
    expect(inverseSquareSoft(120)).toBeCloseTo(0.5, 9)
    expect(inverseSquareSoft(1200)).toBeLessThan(0.02)
  })
  it('lightReceived is bounded, monotonic and zero beyond reach', () => {
    expect(lightReceived(0)).toBeLessThanOrEqual(1)
    expect(lightReceived(100)).toBeGreaterThan(lightReceived(300))
    expect(lightReceived(600)).toBe(0)
    expect(lightReceived(100, 0)).toBe(0)
  })
  it('scatter halo decays outward', () => {
    expect(scatterHalo(0)).toBeCloseTo(1.1, 9)
    expect(scatterHalo(1)).toBeLessThan(scatterHalo(0.2))
  })
})

describe('colour', () => {
  it('sRGB <-> linear round-trips', () => {
    for (const v of [0, 0.02, 0.2, 0.5, 0.9, 1]) expect(linearToSrgb(srgbToLinear(v))).toBeCloseTo(v, 6)
  })
  it('mixing in linear light is brighter than mixing raw sRGB values', () => {
    const m = mixLinear([1, 0, 0], [0, 0, 1], 0.5)
    expect(m[0]).toBeGreaterThan(0.5)
    expect(mixLinear(hexToRgb('#112233'), hexToRgb('#445566'), 0)[0]).toBeCloseTo(0x11 / 255, 5)
  })
  it('tone curve is identity below the knee, monotonic, bounded by 1', () => {
    expect(toneCurve(0.5)).toBe(0.5)
    expect(toneCurve(0.8)).toBeCloseTo(0.8, 9)
    expect(toneCurve(100)).toBeLessThan(1.0000001)
    expect(toneCurve(1.2)).toBeGreaterThan(toneCurve(1.0))
  })
})
