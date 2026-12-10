import { describe, expect, it } from 'vitest'
import { affectionLight } from './affection'

describe('Connection: affection is told by light intensity', () => {
  it('a steady hold raises both lights together, equally, and aligns their colours', () => {
    const apart = affectionLight({ bond: 0.3, tension: 0.1, braid: 0 })
    const held = affectionLight({ bond: 0.9, tension: 0.2, braid: 2 })
    expect(held.pet).toBeGreaterThan(apart.pet)
    expect(held.other).toBeGreaterThan(apart.other)
    expect(held.pet).toBeCloseTo(held.other, 6)
    expect(held.align).toBeGreaterThan(apart.align)
    expect(held.align).toBeGreaterThan(0.8)
  })
  it('pulling too hard: the Pet outshines the Other and the colours stop meeting', () => {
    const calm = affectionLight({ bond: 0.9, tension: 0.2, braid: 2 })
    const hard = affectionLight({ bond: 0.9, tension: 0.95, braid: 2 })
    expect(hard.pet).toBeGreaterThan(calm.pet)
    expect(hard.other).toBeLessThan(calm.other * 0.5)
    expect(hard.align).toBe(0)
  })
  it('merging too much dims both lights', () => {
    const calm = affectionLight({ bond: 0.9, tension: 0.2, braid: 2 })
    const merged = affectionLight({ bond: 0.9, tension: 0.2, braid: 20 })
    expect(merged.pet).toBeLessThan(calm.pet * 0.5)
    expect(merged.other).toBeLessThan(calm.other * 0.5)
    expect(merged.align).toBe(0)
  })
  it('stays bounded', () => {
    for (const bond of [0, 0.5, 1]) for (const tension of [0, 0.7, 1]) for (const braid of [0, 6, 20]) {
      const l = affectionLight({ bond, tension, braid })
      for (const v of [l.pet, l.other]) {
        expect(v).toBeGreaterThan(0.05)
        expect(v).toBeLessThan(2)
      }
      expect(l.align).toBeGreaterThanOrEqual(0)
      expect(l.align).toBeLessThanOrEqual(1)
    }
  })
})
