import { beforeEach, describe, expect, it } from 'vitest'
import { heartbeat, resetRelational, snapRelational } from '../relational'
import { opticsState, opticsUniforms, resetOptics, setOpticsBackdrop, updateOpticsUniforms } from './uniforms'
import { srgbToLinear } from './math'
import * as THREE from 'three'

describe('optics uniform block', () => {
  beforeEach(() => {
    resetRelational()
    resetOptics()
  })

  it('mirrors relational + heartbeat in one update', () => {
    snapRelational({ individual: 0.05, shared: 0.6, accent: 0.4, intensity: 0.7, absorb: 0.3, otherPresence: 0.9, coherence: 0.5, accentColor: '#ff0000' })
    heartbeat.pulse = 0.33
    updateOpticsUniforms(1)
    expect(opticsUniforms.uRel.value.toArray()).toEqual([expect.closeTo(0.05, 6), expect.closeTo(0.6, 6), expect.closeTo(0.4, 6), expect.closeTo(0.7, 6)])
    expect(opticsUniforms.uRel2.value.toArray()).toEqual([expect.closeTo(0.3, 6), expect.closeTo(0.9, 6), expect.closeTo(0.5, 6), expect.closeTo(0.33, 6)])
    expect(opticsUniforms.uAccentLin.value.x).toBeCloseTo(1, 6)
    expect(opticsUniforms.uAccentLin.value.y).toBe(0)
  })

  it('decodes colours to linear light', () => {
    snapRelational({ ownColor: '#808080' })
    updateOpticsUniforms(2)
    expect(opticsUniforms.uOwnLin.value.x).toBeCloseTo(srgbToLinear(128 / 255), 6)
  })

  it('is idempotent for the same stamp and updates on a new one', () => {
    snapRelational({ shared: 0.2 })
    updateOpticsUniforms(10)
    snapRelational({ shared: 0.9 })
    updateOpticsUniforms(10)
    expect(opticsUniforms.uRel.value.y).toBeCloseTo(0.2, 6)
    updateOpticsUniforms(11)
    expect(opticsUniforms.uRel.value.y).toBeCloseTo(0.9, 6)
  })

  it('disables refraction when low, reduced or without a backdrop', () => {
    updateOpticsUniforms(1)
    expect(opticsUniforms.uOptics.value.x).toBe(0)
    setOpticsBackdrop(new THREE.Texture())
    updateOpticsUniforms(2)
    expect(opticsUniforms.uOptics.value.x).toBeGreaterThan(0)
    opticsState.low = true
    updateOpticsUniforms(3)
    expect(opticsUniforms.uOptics.value.x).toBe(0)
    expect(opticsUniforms.uOptics.value.w).toBe(0)
    opticsState.low = false
    opticsState.reduced = true
    updateOpticsUniforms(4)
    expect(opticsUniforms.uOptics.value.x).toBe(0)
    expect(opticsUniforms.uOptics.value.z).toBe(1)
  })

  it('defaults leave the Pet at its original look (individual 1, no accent)', () => {
    updateOpticsUniforms(5)
    expect(opticsUniforms.uRel.value.x).toBe(1)
    expect(opticsUniforms.uRel.value.z).toBe(0)
  })
})
