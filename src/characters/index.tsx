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

/** The rose Partner flower (a different shape and colour from the Pet and the first person). 4 states. */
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

export interface HoldProgressProps {
  /** Centre in Figma px, read every frame (the hold target can move). */
  at: () => { x: number; y: number }
  /** Hold progress 0..1, read every frame. */
  progress: () => number
  /** Ring diameter in Figma px. */
  size?: number
  color?: string
  /** Overall visibility 0..1 (fades the track in once the hold target is discovered). */
  visible?: () => number
  /** Vertical squash (1 = circle), for a ring laid on an elliptical orbit. */
  aspect?: number
  renderOrder?: number
}

const HOLD_VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`
const HOLD_FRAG = `
precision highp float;
varying vec2 vUv;
uniform float uP; uniform float uVis; uniform float uDone; uniform vec3 uCol; uniform float uPx;
void main(){
  vec2 p = vUv - 0.5;
  float r = length(p);
  // the band sits well inside the quad so its glow never reaches the quad's edge (no square cut-off)
  float ring = 0.34;
  float w = max(uPx * 1.6, 0.004);
  float band = 1.0 - smoothstep(w, w + uPx * 1.5, abs(r - ring));
  // angle from 12 o'clock, clockwise, 0..1
  float a = fract(atan(p.x, p.y) / 6.2831853 + 1.0);
  float edge = uPx * 1.5 / (6.2831853 * ring);
  float fill = 1.0 - smoothstep(uP - edge, uP + edge, a);
  fill *= step(0.0005, uP);
  float glow = exp(-pow((r - ring) / (w * 7.0), 2.0)) * fill * 0.3;
  float head = exp(-pow(length(p - ring * vec2(sin(uP * 6.2831853), cos(uP * 6.2831853))) / (w * 3.0), 2.0)) * step(0.0005, uP) * (1.0 - uDone);
  // no drawn track (faculty review 2026-12-10): only the light that the hold has gathered, as a soft glowing band
  float soft = exp(-pow((r - ring) / (w * 4.0), 2.0));
  float track = 0.0;
  float lit = soft * fill;
  float bloom = uDone * exp(-pow((r - ring) / (w * 7.0), 2.0)) * 0.35;
  float alpha = (track + lit * 0.6 + glow + head * 0.6 + bloom) * uVis * (1.0 - smoothstep(0.42, 0.5, r));
  gl_FragColor = vec4(mix(vec3(1.0), uCol, 0.35) * (0.9 + 0.3 * lit), clamp(alpha, 0.0, 1.0));
}`

/**
 * Hold progress: a thin circular track around the hold target (the storyboard's circle around the Pet, frames 47-52)
 * that fills clockwise from 12 o'clock while the player holds, with a bright head at the leading edge and a soft bloom
 * when it completes. Continuous, immediate feedback for every hold; it keeps what was filled when released.
 */
export function HoldProgress({ at, progress, size = 240, color = '#dbe6ff', visible, aspect = 1, renderOrder = 12 }: HoldProgressProps) {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: HOLD_VERT,
        fragmentShader: HOLD_FRAG,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        uniforms: { uP: { value: 0 }, uVis: { value: 0 }, uDone: { value: 0 }, uCol: { value: new THREE.Color(color) }, uPx: { value: 0.004 } },
      }),
    [], // eslint-disable-line react-hooks/exhaustive-deps
  )
  useEffect(() => () => mat.dispose(), [mat])
  const ref = useRef<THREE.Mesh>(null)
  const sm = useRef({ p: 0, vis: 0, done: 0 })
  useFrame((_, dt) => {
    const m = ref.current
    if (!m) return
    const reduced = useJourney.getState().settings.reducedMotion
    const c = at()
    const w = figmaToWorld(c.x, c.y, getStage())
    m.position.set(w.x, w.y, 0)
    // the band is drawn at 0.34 of the quad (was 0.46): scale up so the ring keeps its diameter
    m.scale.set(size * (0.46 / 0.34), size * aspect * (0.46 / 0.34), 1)
    const target = Math.max(0, Math.min(1, progress()))
    const s = sm.current
    const d = Math.min(dt, 0.1)
    s.p = reduced ? target : damp(s.p, target, 14, d) // follows the hold closely, never jumps
    s.vis = damp(s.vis, visible ? visible() : 1, 6, d)
    s.done = damp(s.done, target >= 1 ? 1 : 0, 5, d)
    const u = mat.uniforms
    u.uP.value = s.p
    u.uVis.value = s.vis
    u.uDone.value = s.done
    u.uPx.value = 1 / (size * (0.46 / 0.34))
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

/** White outline that marks the Pet as "you" next to the rose Partner (T12). */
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
export { GestureCue, useFirstInputPending, useGestureCaption, type Gesture, type GestureCueProps } from './GestureCue'
