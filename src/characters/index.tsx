import { useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { CharacterSprite, type CharacterSpriteProps } from './CharacterSprite'
import { ART_SCALE, OTHER_ART_PER_HEIGHT, PARTNER_STATES, PET_STATES, otherLook, type OtherState, type OtherVariant, type PartnerState, type PetState } from './states'
import { getStage } from '../engine/metrics'
import { figmaToWorld } from '../engine/stage'
import { useSvgTexture } from './useSvgTexture'
import { useRef } from 'react'
import { useJourney } from '../state/store'
import { createAuraMaterial } from '../shaders'
import { breathNear, damp } from '../motion'
import { useEffect } from 'react'

export * from './states'
export * from './drag'
export { CharacterSprite, type CharacterHandle, type CharacterSpriteProps } from './CharacterSprite'

type Common = Omit<CharacterSpriteProps, 'look' | 'art'>

/** The Pet. 8 states, cross-faded; physics-driven via `body` or placed with x/y. */
export function Pet({ state = 'neutral', ...rest }: Common & { state?: PetState }) {
  return <CharacterSprite look={PET_STATES[state]} kind="pet" stateKey={state} fallbackOrb {...rest} />
}

/** The amber Partner blob. 4 states. */
export function Partner({ state = 'default', ...rest }: Common & { state?: PartnerState }) {
  return <CharacterSprite look={PARTNER_STATES[state]} kind="partner" stateKey={state} {...rest} />
}

/** The violet Other figure (Scene 1 / 5). `size` is the Figma frame HEIGHT. */
export function OtherFigure({
  variant = 'other-rejects-pet',
  state = 'present',
  size,
  ...rest
}: Common & { variant?: OtherVariant; state?: OtherState }) {
  const h = size * OTHER_ART_PER_HEIGHT
  return <CharacterSprite look={otherLook(variant, state)} kind="other" stateKey={state} size={size} art={[164 * h, 196 * h]} {...rest} />
}

/** Static sprite helper for decorative SVG art (ring, chevron, ...). */
function useSpriteMat(url: string, scale = 2) {
  const tex = useSvgTexture(url, scale)
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, depthTest: false, toneMapped: false }), [])
  useEffect(() => {
    if (tex) {
      mat.map = tex
      mat.needsUpdate = true
    }
  }, [tex, mat])
  useEffect(() => () => mat.dispose(), [mat])
  return { mat, ready: !!tex }
}

const QUAD = new THREE.PlaneGeometry(1, 1)

export interface TouchRingProps {
  x: number
  y: number
  /** Ring diameter in Figma px (Figma: 163.8 around the 128 Pet). */
  size?: number
  opacity?: number
  /** Pulse the ring outward (hint). */
  pulse?: boolean
  faded?: boolean
  renderOrder?: number
}

/** Touch ring affordance (components/touch-ring-*.svg) with an optional breathing pulse. */
export function TouchRing({ x, y, size = 163.8, opacity = 0.6, pulse = true, faded = false, renderOrder = 12 }: TouchRingProps) {
  const { mat, ready } = useSpriteMat(`/assets/components/touch-ring-${faded ? 'faded' : 'visible'}.svg`, 3)
  const ref = useRef<THREE.Mesh>(null)
  useFrame(({ clock }) => {
    const m = ref.current
    if (!m) return
    const reduced = useJourney.getState().settings.reducedMotion
    const w = figmaToWorld(x, y, getStage())
    const ph = (clock.elapsedTime % 2.4) / 2.4
    const s = pulse && !reduced ? 1 + ph * 0.14 : 1
    m.position.set(w.x, w.y, 0)
    m.scale.set(size * s, size * s, 1)
    mat.opacity = ready ? opacity * (pulse && !reduced ? 1 - ph * 0.6 : 1) : 0
  })
  return (
    <mesh ref={ref} geometry={QUAD} renderOrder={renderOrder}>
      <primitive object={mat} attach="material" />
    </mesh>
  )
}

export interface HintChevronProps {
  x: number
  y: number
  size?: number
  /** Radians; 0 points right (Figma art), PI/2 points down. */
  rotation?: number
  visible?: boolean
  renderOrder?: number
}

/** Hint chevron (components/hint-chevron-*.svg) with a gentle nudge along its direction. */
export function HintChevron({ x, y, size = 48, rotation = 0, visible = true, renderOrder = 12 }: HintChevronProps) {
  const { mat, ready } = useSpriteMat(`/assets/components/hint-chevron-${visible ? 'visible' : 'faded'}.svg`, 3)
  const ref = useRef<THREE.Mesh>(null)
  useFrame(({ clock }) => {
    const m = ref.current
    if (!m) return
    const reduced = useJourney.getState().settings.reducedMotion
    const nudge = reduced ? 0 : Math.sin(clock.elapsedTime * 2.6) * 6
    const w = figmaToWorld(x, y, getStage())
    m.position.set(w.x + Math.cos(rotation) * nudge, w.y - Math.sin(rotation) * nudge, 0)
    m.rotation.z = -rotation
    m.scale.set(size, size, 1)
    mat.opacity = ready ? 1 : 0
  })
  return (
    <mesh ref={ref} geometry={QUAD} renderOrder={renderOrder}>
      <primitive object={mat} attach="material" />
    </mesh>
  )
}

/** White outline that marks the Pet as "you" next to the amber Partner (T12). */
export function SelfMarker({ x, y, size = 128, opacity = 0.9, renderOrder = 9 }: { x: number; y: number; size?: number; opacity?: number; renderOrder?: number }) {
  const tex = useSvgTexture('/assets/characters/pet-self-marker.png', 1, true)
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, depthTest: false, toneMapped: false }), [])
  useEffect(() => {
    if (tex) {
      mat.map = tex
      mat.needsUpdate = true
    }
  }, [tex, mat])
  useEffect(() => () => mat.dispose(), [mat])
  const ref = useRef<THREE.Mesh>(null)
  useFrame(() => {
    const m = ref.current
    if (!m) return
    const w = figmaToWorld(x, y, getStage())
    m.position.set(w.x, w.y, 0)
    m.scale.set(size * ART_SCALE, size * ART_SCALE, 1)
    mat.opacity = tex ? opacity : 0
  })
  return (
    <mesh ref={ref} geometry={QUAD} renderOrder={renderOrder}>
      <primitive object={mat} attach="material" />
    </mesh>
  )
}

export interface AuraProps {
  x: number
  y: number
  /** Quad size in Figma px (Figma landing: 320). */
  size?: number
  /** Ring radius as a fraction of the quad (0.34 = aura-breath-in at 200px art). */
  radius?: number
  color?: string
  opacity?: number
  fill?: number
  ring?: number
  /** Breathe radius between `radius` and `radiusOut` using the 4s/6s loop. */
  breathe?: boolean
  radiusOut?: number
  renderOrder?: number
}

/** Halo / aura using AuraMaterial (radial fill + hairline ring). */
export function Aura({ x, y, size = 320, radius = 0.34, radiusOut = 0.46, color = '#a9c7e8', opacity = 1, fill = 0.35, ring = 0.5, breathe = true, renderOrder = 5 }: AuraProps) {
  const mat = useMemo(() => createAuraMaterial(color), [color])
  useEffect(() => () => mat.dispose(), [mat])
  const ref = useRef<THREE.Mesh>(null)
  const t = useRef(0)
  const owner = useRef(0)
  useFrame((_, dt) => {
    const m = ref.current
    if (!m) return
    const reduced = useJourney.getState().settings.reducedMotion
    t.current = (t.current + dt) % 10
    const a = t.current < 4 ? t.current / 4 : 1 - (t.current - 4) / 6
    let e = a * a * (3 - 2 * a)
    // breathe with the character this aura belongs to (follows its phase with a soft lag), else the 4s/6s loop
    const ob = breathNear(x, y, 180)
    if (ob != null) {
      owner.current = damp(owner.current, ob, 9, dt)
      e = owner.current
    }
    const w = figmaToWorld(x, y, getStage())
    m.position.set(w.x, w.y, 0)
    m.scale.set(size, size, 1)
    mat.uniforms.uRadius.value = breathe && !reduced ? radius + (radiusOut - radius) * e : radius
    mat.uniforms.uOpacity.value = opacity * (breathe && reduced ? 0.8 + 0.2 * e : 1)
    mat.uniforms.uFill.value = fill
    mat.uniforms.uRingAlpha.value = ring
  })
  return (
    <mesh ref={ref} geometry={QUAD} renderOrder={renderOrder}>
      <primitive object={mat} attach="material" />
    </mesh>
  )
}

export { SvgSprite, type SvgSpriteProps } from './SvgSprite'
export { RopeTrail, type RopeTrailProps } from './Trail'
