import * as THREE from 'three'
import { heartbeat, relational } from '../relational'
import { hexToRgb, srgbToLinear } from './math'

/**
 * THE shared optical uniform block. Every character material, aura and the environment light field spread
 * `opticsUniforms` into their own `uniforms` (the same IUniform objects, so one write feeds them all) and include
 * OPTICS_UNIFORMS_GLSL. `updateOpticsUniforms` copies `relational` + `heartbeat` once per frame (idempotent per stamp).
 *
 *   uRel        = (individual, shared, accent, intensity)
 *   uRel2       = (absorb, otherPresence, coherence, heartbeat.pulse)
 *   uOwnLin     = Pet's own colour, LINEAR (the canvas itself is raw sRGB; mixing happens in linear inside the shaders)
 *   uAccentLin  = the other's colour, LINEAR
 *   uOptics     = (refract strength, envDim 0..1, reduced 0/1, quality 1 high / 0 low)
 *   uBackdrop*  = the current background texture (published by the LightField) for glass refraction
 */
export interface OpticsUniforms {
  uRel: THREE.IUniform<THREE.Vector4>
  uRel2: THREE.IUniform<THREE.Vector4>
  uOwnLin: THREE.IUniform<THREE.Vector3>
  uAccentLin: THREE.IUniform<THREE.Vector3>
  uOptics: THREE.IUniform<THREE.Vector4>
  uBackdrop: THREE.IUniform<THREE.Texture>
  uBackdropOn: THREE.IUniform<number>
  uBackdropView: THREE.IUniform<THREE.Vector2>
}

const blank = new THREE.DataTexture(new Uint8Array([10, 10, 12, 255]), 1, 1)
blank.needsUpdate = true

export const opticsUniforms: OpticsUniforms = {
  uRel: { value: new THREE.Vector4(1, 0, 0, 0.2) },
  uRel2: { value: new THREE.Vector4(0, 0, 0, 0) },
  uOwnLin: { value: new THREE.Vector3() },
  uAccentLin: { value: new THREE.Vector3() },
  uOptics: { value: new THREE.Vector4(0.22, 0, 0, 1) },
  uBackdrop: { value: blank },
  uBackdropOn: { value: 0 },
  uBackdropView: { value: new THREE.Vector2(1440, 900) },
}

/** Non-uniform optical knobs (written by the engine/scenes, read when updating). */
export const opticsState = {
  /** Environment dim 0..1 from FadeToDark (the Pet's own faint gradient is untouched: it is driven by `individual`). */
  envDim: 0,
  /** Reduced motion: no refraction offset animation, no lensing; transitions crossfade. */
  reduced: false,
  /** 'low' (PerformanceMonitor fallback / dpr 1): refraction off, cheaper halos. */
  low: false,
  /** Glass refraction of the background (0 disables). */
  refract: 0.22,
}

let lastStamp = Number.NaN
let ownHex = ''
let accHex = ''

/** Copy the live relational state + heartbeat into the block. Call from any consumer's useFrame with a per-frame stamp (e.g. the R3F clock). */
export function updateOpticsUniforms(stamp: number): void {
  if (stamp === lastStamp) return
  lastStamp = stamp
  forceUpdateOpticsUniforms()
}

export function forceUpdateOpticsUniforms(): void {
  const u = opticsUniforms
  const r = relational
  u.uRel.value.set(r.individual, r.shared, r.accent, r.intensity)
  u.uRel2.value.set(r.absorb, r.otherPresence, r.coherence, heartbeat.pulse)
  if (r.ownColor !== ownHex) {
    ownHex = r.ownColor
    const c = hexToRgb(ownHex)
    u.uOwnLin.value.set(srgbToLinear(c[0]), srgbToLinear(c[1]), srgbToLinear(c[2]))
  }
  if (r.accentColor !== accHex) {
    accHex = r.accentColor
    const c = hexToRgb(accHex)
    u.uAccentLin.value.set(srgbToLinear(c[0]), srgbToLinear(c[1]), srgbToLinear(c[2]))
  }
  const refract = opticsState.low || opticsState.reduced || u.uBackdropOn.value < 0.5 ? 0 : opticsState.refract
  u.uOptics.value.set(refract, opticsState.envDim, opticsState.reduced ? 1 : 0, opticsState.low ? 0 : 1)
}

/** Publish the background the glass refracts (LightField does this). Pass null to clear. */
export function setOpticsBackdrop(tex: THREE.Texture | null, viewW?: number, viewH?: number): void {
  opticsUniforms.uBackdrop.value = tex ?? blank
  opticsUniforms.uBackdropOn.value = tex ? 1 : 0
  if (viewW && viewH) opticsUniforms.uBackdropView.value.set(viewW, viewH)
}

/** Reset knobs (tests, scene exit). */
export function resetOptics(): void {
  opticsState.envDim = 0
  opticsState.reduced = false
  opticsState.low = false
  opticsState.refract = 0.22
  lastStamp = Number.NaN
  ownHex = ''
  accHex = ''
  setOpticsBackdrop(null)
}
