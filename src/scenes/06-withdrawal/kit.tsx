import { useEffect, useMemo, useRef, type MutableRefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { createAuraMaterial } from '../../shaders'
import { getStage } from '../../engine/metrics'
import { figmaToWorld } from '../../engine/stage'
import { useJourney } from '../../state/store'
import { createBody, type Body, type BodyInit, type FieldPair, type PhysicsWorld } from '../../physics'

/**
 * Local helpers for scenes 6-9 (kept inside the scene folders on purpose; suggested for promotion to
 * src/characters or src/engine). All of them are driven by mutable refs so they never re-render per frame.
 */

export const clamp01 = (v: number) => Math.min(1, Math.max(0, v))
export const smooth = (v: number) => {
  const x = clamp01(v)
  return x * x * (3 - 2 * x)
}
/** Frame-rate independent exponential approach. */
export const damp = (cur: number, target: number, rate: number, dt: number) => cur + (target - cur) * (1 - Math.exp(-rate * dt))

/** Seconds spent in the current stage (resets on change, frozen while paused). */
export function useStageClock(stage: string): MutableRefObject<number> {
  const t = useRef(0)
  const last = useRef<string>(stage)
  if (last.current !== stage) {
    last.current = stage
    t.current = 0
  }
  useFrame((_, dt) => {
    if (useJourney.getState().paused) return
    t.current += dt
  })
  return t
}

export interface QuadState {
  x: number
  y: number
  w: number
  h: number
  opacity: number
}

const QUAD = new THREE.PlaneGeometry(1, 1)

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
  useFrame(() => {
    const m = ref.current
    if (!m) return
    const s = state.current
    const w = figmaToWorld(s.x, s.y, getStage())
    m.position.set(w.x, w.y, 0)
    m.scale.set(s.size, s.size, 1)
    mat.uniforms.uRadius.value = s.radius
    mat.uniforms.uOpacity.value = s.opacity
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

/**
 * A physics body that survives React StrictMode's dev-only effect re-run (PhysicsProvider disposes the world on
 * the simulated unmount, which would silently empty `world.bodies`). Re-registers itself on mount.
 */
export function useBody(world: PhysicsWorld, init: BodyInit): Body {
  const body = useMemo(() => createBody(init), [world]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!world.bodies.includes(body)) world.add(body)
    return () => world.remove(body)
  }, [world, body])
  return body
}

/** Same as useBody for a field between two bodies. */
export function useField(world: PhysicsWorld, pair: FieldPair): FieldPair {
  const f = useMemo(() => ({ ...pair }), [world]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!world.fields.includes(f)) world.addField(f)
    return () => {
      world.fields = world.fields.filter((x) => x !== f)
    }
  }, [world, f])
  return f
}
