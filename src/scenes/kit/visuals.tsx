/** Small additive / flat quads and auras driven by refs or getters (no per-frame React renders). */
import { useEffect, useMemo, useRef, type MutableRefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { createAuraMaterial } from '../../shaders'
import { getStage } from '../../engine/metrics'
import { figmaToWorld } from '../../engine/stage'
import { breathNear, damp } from '../../motion'
import { useJourney } from '../../state/store'

const QUAD = new THREE.PlaneGeometry(1, 1)

/**
 * Breathing multipliers for an aura at (x, y): follows the breath of the nearby character with a soft lag, so the
 * halo swells and settles with its owner. Radius +-2.5 % (scale only when motion is allowed), opacity +-5 % (the reduced-motion carrier).
 * Returns 1 / 1 when no character is near.
 */
const PULSE = { r: 1, o: 1 }
function ownerPulse(st: { b: number }, x: number, y: number, dt: number) {
  const ob = breathNear(x, y, 180)
  if (ob == null) {
    PULSE.r = 1
    PULSE.o = 1
    return PULSE
  }
  st.b = damp(st.b, ob, 9, dt)
  const reduced = useJourney.getState().settings.reducedMotion
  PULSE.r = reduced ? 1 : 1 + 0.05 * (st.b - 0.5)
  PULSE.o = 0.95 + 0.1 * st.b
  return PULSE
}

export interface LiveAuraState {
  x: number
  y: number
  /** Quad size in Figma px. */
  size: number
  opacity: number
  /** Ring radius as a fraction of the quad. */
  radius?: number
  fill?: number
  ring?: number
  /** With `mixTo`: how far the colour has moved from `color` toward `mixTo` (0..1). */
  mix?: number
}

/**
 * Aura (radial fill + hairline ring) whose placement is read from `get()` every frame. With `mixTo` one quad shifts its
 * hue between two colours (cheaper than two overlapping auras crossfading).
 */
export function LiveAura({ get, color = '#a9c7e8', mixTo, renderOrder = 5 }: { get: () => LiveAuraState; color?: string; mixTo?: string; renderOrder?: number }) {
  const mat = useMemo(() => createAuraMaterial(color), [color])
  const hues = useMemo(() => (mixTo ? { a: new THREE.Color(color), b: new THREE.Color(mixTo) } : null), [color, mixTo])
  const geo = useMemo(() => new THREE.PlaneGeometry(1, 1), [])
  useEffect(
    () => () => {
      mat.dispose()
      geo.dispose()
    },
    [mat, geo],
  )
  const ref = useRef<THREE.Mesh>(null)
  const cur = useRef({ x: 0, y: 0, size: 1, o: 0, r: 0.34, f: 0.3, ring: 0.3, mix: 0, init: false })
  const own = useRef({ b: 0.5 })
  useFrame((_, dt) => {
    const m = ref.current
    if (!m) return
    const t = get()
    const c = cur.current
    const k = c.init ? 1 - Math.exp(-6 * dt) : 1
    c.init = true
    c.x += (t.x - c.x) * k
    c.y += (t.y - c.y) * k
    c.size += (t.size - c.size) * k
    c.o += (t.opacity - c.o) * k
    c.r += ((t.radius ?? 0.34) - c.r) * k
    c.f += ((t.fill ?? 0.35) - c.f) * k
    c.ring += ((t.ring ?? 0.4) - c.ring) * k
    c.mix += ((t.mix ?? 0) - c.mix) * k
    if (hues) (mat.uniforms.uColor.value as THREE.Color).copy(hues.a).lerp(hues.b, c.mix)
    const w = figmaToWorld(c.x, c.y, getStage())
    m.position.set(w.x, w.y, 0)
    m.scale.set(c.size, c.size, 1)
    const pulse = ownerPulse(own.current, c.x, c.y, dt)
    mat.uniforms.uRadius.value = c.r * pulse.r
    mat.uniforms.uOpacity.value = c.o * pulse.o
    mat.uniforms.uFill.value = c.f
    mat.uniforms.uRingAlpha.value = c.ring
    m.visible = c.o > 0.003
  })
  return (
    <mesh ref={ref} geometry={geo} renderOrder={renderOrder} frustumCulled={false}>
      <primitive object={mat} attach="material" />
    </mesh>
  )
}


export interface QuadState {
  x: number
  y: number
  w: number
  h: number
  opacity: number
}


/** Soft radial light dot (canvas radial gradient), additive. Figma "60x60 #fff2d6 blur14", "18px radial" beads. */
export function GlowDot({ state, color = '#fff2d6', hard = 0.22, renderOrder = 7 }: { state: MutableRefObject<QuadState>; color?: string; hard?: number; renderOrder?: number }) {
  const mat = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = c.height = 128
    const g = c.getContext('2d')!
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64)
    const col = new THREE.Color(color)
    const rgb = `${Math.round(col.r * 255)},${Math.round(col.g * 255)},${Math.round(col.b * 255)}`
    grad.addColorStop(0, 'rgba(255,255,255,1)')
    grad.addColorStop(hard, `rgba(${rgb},0.9)`)
    grad.addColorStop(0.6, `rgba(${rgb},0.22)`)
    grad.addColorStop(1, `rgba(${rgb},0)`)
    g.fillStyle = grad
    g.fillRect(0, 0, 128, 128)
    const tex = new THREE.CanvasTexture(c)
    return new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false, toneMapped: false, blending: THREE.AdditiveBlending, opacity: 0 })
  }, [color, hard])
  useEffect(
    () => () => {
      mat.map?.dispose()
      mat.dispose()
    },
    [mat],
  )
  const ref = useRef<THREE.Mesh>(null)
  useFrame(() => {
    const m = ref.current
    if (!m) return
    const s = state.current
    const w = figmaToWorld(s.x, s.y, getStage())
    m.position.set(w.x, w.y, 0)
    m.scale.set(s.w, s.h, 1)
    mat.opacity = s.opacity
    m.visible = s.opacity > 0.004
  })
  return (
    <mesh ref={ref} geometry={QUAD} renderOrder={renderOrder} visible={false}>
      <primitive object={mat} attach="material" />
    </mesh>
  )
}

/** Flat rectangle (hairlines, playhead). */
export function Rect({ state, color = '#ffffff', renderOrder = 6 }: { state: MutableRefObject<QuadState>; color?: string; renderOrder?: number }) {
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, depthTest: false, toneMapped: false, opacity: 0 }), [color])
  useEffect(() => () => mat.dispose(), [mat])
  const ref = useRef<THREE.Mesh>(null)
  useFrame(() => {
    const m = ref.current
    if (!m) return
    const s = state.current
    const w = figmaToWorld(s.x, s.y, getStage())
    m.position.set(w.x, w.y, 0)
    m.scale.set(s.w, s.h, 1)
    mat.opacity = s.opacity
    m.visible = s.opacity > 0.004
  })
  return (
    <mesh ref={ref} geometry={QUAD} renderOrder={renderOrder} visible={false}>
      <primitive object={mat} attach="material" />
    </mesh>
  )
}

export interface AuraState {
  x: number
  y: number
  size: number
  radius: number
  opacity: number
  fill?: number
  ring?: number
}

/** Aura driven by a ref (breathing, growing with hold progress) instead of props. */
export function RefAura({ state, color = '#a9c7e8', renderOrder = 5 }: { state: MutableRefObject<AuraState>; color?: string; renderOrder?: number }) {
  const mat = useMemo(() => createAuraMaterial(color), [color])
  useEffect(() => () => mat.dispose(), [mat])
  const ref = useRef<THREE.Mesh>(null)
  const own = useRef({ b: 0.5 })
  useFrame((_, dt) => {
    const m = ref.current
    if (!m) return
    const s = state.current
    const w = figmaToWorld(s.x, s.y, getStage())
    m.position.set(w.x, w.y, 0)
    m.scale.set(s.size, s.size, 1)
    const pulse = ownerPulse(own.current, s.x, s.y, dt)
    mat.uniforms.uRadius.value = s.radius * pulse.r
    mat.uniforms.uOpacity.value = s.opacity * pulse.o
    mat.uniforms.uFill.value = s.fill ?? 0.35
    mat.uniforms.uRingAlpha.value = s.ring ?? 0.5
    m.visible = s.opacity > 0.004
  })
  return (
    <mesh ref={ref} geometry={QUAD} renderOrder={renderOrder} visible={false}>
      <primitive object={mat} attach="material" />
    </mesh>
  )
}

