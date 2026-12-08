import { useEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { EffectComposer } from '@react-three/postprocessing'
import * as THREE from 'three'
import { OpticalTransitionEffect } from './OpticalTransitionEffect'
import { opticsState } from './uniforms'
import { relational } from '../relational'
import { getStage } from '../metrics'
import { figmaToWorld } from '../stage'
import { useJourney } from '../../state/store'

/* ------------------------------------------------------------------ shared state + progress helpers */

/** A progress source: a plain number (re-render driven) or a mutable ref the narrative writes every frame. */
export type Progress = number | { current: number }
const read = (p: Progress): number => Math.min(1, Math.max(0, typeof p === 'number' ? p : p.current))

/** Figma px point. */
export interface FigmaPoint {
  x: number
  y: number
}

/** What the single post pass reads (written by the transition components below; never by the narrative directly). */
export const transitionState = {
  zoom: { p: 0, u: 0.5, v: 0.5 },
  hole: { p: 0, u: 0.5, v: 0.5 },
  frac: { p: 0, u: 0.5, v: 0.5, keep: 0.1 },
}

/** Figma px -> screen uv (0..1, y up). */
export function figmaToUv(pt: FigmaPoint): { u: number; v: number } {
  const st = getStage()
  const w = figmaToWorld(pt.x, pt.y, st)
  return { u: 0.5 + w.x / st.visW, v: 0.5 + w.y / st.visH }
}

const easeInOut = (t: number) => t * t * (3 - 2 * t)

/**
 * Drive a progress ref 0 -> 1 over `ms` (wall clock, rAF). Reduced motion keeps the duration but the shaders only crossfade.
 * Returns a cancel function. Typical use: `runProgress(ref, 1600, { onMid: swapBackground })`.
 */
export function runProgress(ref: { current: number }, ms: number, o: { ease?: (t: number) => number; onMid?: () => void; onDone?: () => void } = {}): () => void {
  const ease = o.ease ?? easeInOut
  const t0 = performance.now()
  let raf = 0
  let mid = false
  const tick = () => {
    const t = Math.min(1, (performance.now() - t0) / Math.max(1, ms))
    ref.current = ease(t)
    if (!mid && t >= 0.5) {
      mid = true
      o.onMid?.()
    }
    if (t < 1) raf = requestAnimationFrame(tick)
    else o.onDone?.()
  }
  raf = requestAnimationFrame(tick)
  return () => cancelAnimationFrame(raf)
}

/** Timing of the fracture (storyboard frames 41-46): cracks propagate in 400 ms, 40 ms stagger, no flash. Total run `FRACTURE_MS`. */
export const FRACTURE_MS = 1600
export const FRACTURE_TIMING = { crackMs: 400, staggerMs: 40 }

/* ------------------------------------------------------------------ the post pass */

/**
 * Mount ONCE inside Host's <EffectComposer> (before Bloom). Reads `transitionState`; idle cost is one texture read.
 */
export function OpticsPass() {
  const effect = useRef<OpticalTransitionEffect | null>(null)
  if (!effect.current) effect.current = new OpticalTransitionEffect()
  const gl = useThree((s) => s.gl)
  useEffect(() => () => effect.current?.dispose(), [])
  useFrame(({ clock, size }) => {
    const e = effect.current
    if (!e) return
    const t = transitionState
    e.set('uZoom', t.zoom.p)
    e.set('uHole', t.hole.p)
    e.set('uFrac', t.frac.p)
    e.vec('uCz').set(t.zoom.u, t.zoom.v)
    e.vec('uCh').set(t.hole.u, t.hole.v)
    e.vec('uCf').set(t.frac.u, t.frac.v)
    e.set('uKeep', t.frac.keep)
    e.set('uAspect', size.width / Math.max(1, size.height))
    e.set('uTime', clock.elapsedTime)
    e.set('uReduced', useJourney.getState().settings.reducedMotion ? 1 : 0)
    e.set('uQuality', gl.getPixelRatio() <= 1.01 ? 0 : 1)
  })
  return <primitive object={effect.current} />
}

/** Convenience: an EffectComposer that only holds the optical pass (for tests / standalone use). Host normally owns the composer. */
export function OpticsComposer() {
  return (
    <EffectComposer multisampling={0} enableNormalPass={false}>
      <OpticsPass />
    </EffectComposer>
  )
}

/* ------------------------------------------------------------------ transition components */

export interface TransitionProps {
  /** 0..1 (number or ref). */
  progress: Progress
  /** Centre in Figma px (default: frame centre). */
  centre?: FigmaPoint
}

const C0: FigmaPoint = { x: 720, y: 450 }

function useWrite(key: 'zoom' | 'hole' | 'frac', progress: Progress, centre: FigmaPoint, extra?: () => void) {
  const prog = useRef(progress)
  prog.current = progress
  const c = useRef(centre)
  c.current = centre
  useFrame(() => {
    const s = transitionState[key]
    s.p = read(prog.current)
    const uv = figmaToUv(c.current)
    s.u = uv.u
    s.v = uv.v
    extra?.()
  })
  useEffect(
    () => () => {
      transitionState[key].p = 0
    },
    [key],
  )
}

/**
 * (a) Optical dissolve / tap-zoom-into-light / focus pull. progress 0 -> 1: a blur resolves while the view zooms into the
 * point of light and eases back out; swap the background around progress 0.5 (it is hidden by the light). Reduced motion:
 * a plain dip to a quiet veil (no zoom, no blur).
 */
export function TapZoomIntoLight({ progress, centre = C0 }: TransitionProps) {
  useWrite('zoom', progress, centre)
  return null
}

/**
 * (b) Black-hole lensing (artistic, lensing-inspired): the frame bends around the centre in a clockwise spiral (20 deg/s),
 * the shared light is absorbed toward grey and dark, a horizon forms. Default progress is `relational.absorb`.
 */
export function BlackHoleLensing({ progress, centre = C0 }: Partial<TransitionProps>) {
  useWrite('hole', progress ?? { get current() { return relational.absorb } }, centre)
  return null
}

/**
 * (c) Fracture into the Shattered background: cracks from the frame edge, shards lift and refract, then fall away, leaving
 * the point of light (keepRadius, in screen heights, around `centre` stays whole: the Pet). Swap the background ~0.45.
 */
export function FractureTransition({ progress, centre = C0, keepRadius = 0.11 }: TransitionProps & { keepRadius?: number }) {
  useWrite('frac', progress, centre, () => {
    transitionState.frac.keep = keepRadius
  })
  return null
}

/**
 * (d) Fade to dark. The environment fades (LightField / auras dim through the shared uniform block) while the Pet keeps its
 * faint inner gradient: that gradient is the Pet's own `individual` light (drive it with setRelational({ individual: 0.05 })),
 * so the two are independent by construction. `floor` leaves a trace of the environment (default 0.04).
 */
export function FadeToDark({ progress, floor = 0.04 }: { progress: Progress; floor?: number }) {
  const prog = useRef(progress)
  prog.current = progress
  useFrame(() => {
    const p = read(prog.current)
    opticsState.envDim = Math.min(1 - floor, p * p * (3 - 2 * p))
  })
  useEffect(
    () => () => {
      opticsState.envDim = 0
    },
    [],
  )
  return null
}

/* ------------------------------------------------------------------ small light effects (storyboard frames 33-40, 47-55) */

const vert = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`
const QUAD = new THREE.PlaneGeometry(1, 1)

function additiveMat(frag: string, uniforms: Record<string, THREE.IUniform>) {
  return new THREE.ShaderMaterial({
    vertexShader: vert,
    fragmentShader: frag,
    uniforms,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    toneMapped: false,
    blending: THREE.AdditiveBlending,
  })
}

/**
 * Frames 37-40: the accent leaves the Pet. A soft comet of the other's colour flows from the Pet toward the other entity as
 * `progress` goes 0 -> 1 (pair it with setRelational({ accent: 0 })). Not a drawn line: a travelling glow with a short tail.
 */
export function AccentSwoosh({ progress, from, to, color = '#c79bff', renderOrder = 8 }: { progress: Progress; from: FigmaPoint; to: FigmaPoint; color?: string; renderOrder?: number }) {
  const mat = useRef<THREE.ShaderMaterial>(null)
  const mesh = useRef<THREE.Mesh>(null)
  const m = useRef(
    additiveMat(
      /* glsl */ `precision highp float; varying vec2 vUv; uniform vec3 uColor; uniform float uA; uniform float uHead; uniform float uLen;
      void main(){ vec2 p = vUv - 0.5; float t = p.x + 0.5; float tail = smoothstep(uHead - uLen, uHead, t) * (1.0 - smoothstep(uHead, uHead + 0.02, t));
      float w = exp(-pow(p.y / (0.05 + 0.1 * (1.0 - tail)), 2.0)); gl_FragColor = vec4(uColor, tail * w * uA * 0.95); }`,
      { uColor: { value: new THREE.Color(color) }, uA: { value: 0 }, uHead: { value: 0 }, uLen: { value: 0.35 } },
    ),
  )
  mat.current = m.current
  useEffect(() => () => m.current.dispose(), [])
  useFrame(() => {
    const p = read(progress)
    const st = getStage()
    const a = figmaToWorld(from.x, from.y, st)
    const b = figmaToWorld(to.x, to.y, st)
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1
    if (mesh.current) {
      mesh.current.position.set((a.x + b.x) / 2, (a.y + b.y) / 2, 0)
      mesh.current.rotation.z = Math.atan2(b.y - a.y, b.x - a.x)
      mesh.current.scale.set(len, Math.min(200, len * 0.6), 1)
      mesh.current.visible = p > 0.002 && p < 0.999
    }
    const u = m.current.uniforms
    u.uHead.value = 0.1 + 0.9 * p
    u.uA.value = Math.sin(Math.PI * Math.min(1, p)) // fades in and out, never pops
  })
  return (
    <mesh ref={mesh} geometry={QUAD} renderOrder={renderOrder} visible={false}>
      <primitive object={m.current} attach="material" />
    </mesh>
  )
}

/**
 * Frames 33-36: Overthinking disturbances. Soft violet bokeh discs drift around `centre`; a red/orange spiky glow shimmers among
 * them at most 1 Hz (reduced motion: static, no shimmer). `amount` 0..1 scales the count / strength.
 */
export function LightDisturbance({ amount, centre = C0, radius = 380, renderOrder = 7 }: { amount: Progress; centre?: FigmaPoint; radius?: number; renderOrder?: number }) {
  const mesh = useRef<THREE.Mesh>(null)
  const m = useRef(
    additiveMat(
      /* glsl */ `precision highp float; varying vec2 vUv; uniform float uA; uniform float uT; uniform float uShimmer;
      float h(float n){ return fract(sin(n * 91.3458) * 47453.5453); }
      void main(){ vec2 p = (vUv - 0.5) * 2.0; vec3 c = vec3(0.0);
        for (int i = 0; i < 9; i++) { float f = float(i); float a = h(f) * 6.283 + uT * (0.03 + 0.04 * h(f + 3.0)) * (h(f + 7.0) > 0.5 ? 1.0 : -1.0);
          vec2 o = vec2(cos(a), sin(a)) * (0.3 + 0.55 * h(f + 1.0)); float r = 0.07 + 0.09 * h(f + 2.0);
          float d = length(p - o); float disc = smoothstep(r, r * 0.55, d) * 0.5 + smoothstep(r * 1.1, r * 0.9, d) * 0.15;
          c += vec3(0.50, 0.36, 0.95) * disc * 0.22 * smoothstep(f + 1.0, f, uA * 9.0); }
        // the red / orange spiky glow: a soft star whose spikes breathe slowly (<= 1 Hz)
        vec2 so = vec2(0.18, -0.12); vec2 q = p - so; float an = atan(q.y, q.x); float rr = length(q);
        float spikes = 0.55 + 0.45 * pow(abs(cos(an * 3.0 + uT * 0.6 * uShimmer)), 6.0);
        float sh = 0.85 + 0.15 * sin(uT * 6.283 * uShimmer);
        c += vec3(1.0, 0.38, 0.16) * exp(-rr * rr / (0.012 * spikes + 0.004)) * sh * 0.5 * smoothstep(0.0, 0.4, uA);
        c *= 1.0 - smoothstep(0.85, 1.0, length(p));
        gl_FragColor = vec4(c * uA, 1.0); }`,
      { uA: { value: 0 }, uT: { value: 0 }, uShimmer: { value: 1 } },
    ),
  )
  useEffect(() => () => m.current.dispose(), [])
  useFrame(({ clock }) => {
    const a = read(amount)
    const reduced = useJourney.getState().settings.reducedMotion
    const st = getStage()
    const w = figmaToWorld(centre.x, centre.y, st)
    if (mesh.current) {
      mesh.current.position.set(w.x, w.y, 0)
      mesh.current.scale.set(radius * 2, radius * 2, 1)
      mesh.current.visible = a > 0.003
    }
    const u = m.current.uniforms
    u.uA.value = a
    u.uT.value = reduced ? 0 : clock.elapsedTime
    u.uShimmer.value = reduced ? 0 : 1
  })
  return (
    <mesh ref={mesh} geometry={QUAD} renderOrder={renderOrder} visible={false}>
      <primitive object={m.current} attach="material" />
    </mesh>
  )
}

/**
 * Frames 47-52: the outer organic ring that forms around the recovered light, slowly (progress should run over several
 * seconds: recovery is deliberately slower than rejection). The ring wobbles with noise; the colour is the Pet's own.
 */
export function OrganicRing({ progress, centre = C0, radius = 210, color, renderOrder = 6 }: { progress: Progress; centre?: FigmaPoint; radius?: number; color?: string; renderOrder?: number }) {
  const mesh = useRef<THREE.Mesh>(null)
  const m = useRef(
    additiveMat(
      /* glsl */ `precision highp float; varying vec2 vUv; uniform vec3 uColor; uniform float uA; uniform float uT; uniform float uR;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1)), f.x), f.y); }
      void main(){ vec2 p = (vUv - 0.5) * 2.0; float r = length(p); float a = atan(p.y, p.x);
        float wob = (n(vec2(cos(a), sin(a)) * 1.6 + uT * 0.05) - 0.5) * 0.09;
        float d = abs(r - (uR + wob)); float ring = exp(-pow(d / 0.012, 2.0)) * 0.6 + exp(-pow(d / 0.05, 2.0)) * 0.18;
        // the ring is drawn around the circle as it forms (a gap closes)
        float sweep = smoothstep(uA * 6.5 - 0.3, uA * 6.5, a + 3.1416);
        gl_FragColor = vec4(uColor * ring * (1.0 - sweep) * smoothstep(0.0, 0.2, uA), 1.0); }`,
      { uColor: { value: new THREE.Color(color ?? '#bdcccc') }, uA: { value: 0 }, uT: { value: 0 }, uR: { value: 0.8 } },
    ),
  )
  useEffect(() => () => m.current.dispose(), [])
  useFrame(({ clock }) => {
    const p = read(progress)
    const st = getStage()
    const w = figmaToWorld(centre.x, centre.y, st)
    if (mesh.current) {
      mesh.current.position.set(w.x, w.y, 0)
      mesh.current.scale.set(radius * 2.5, radius * 2.5, 1)
      mesh.current.visible = p > 0.003
    }
    const u = m.current.uniforms
    u.uA.value = useJourney.getState().settings.reducedMotion ? (p > 0.5 ? 1 : p * 2) : p
    u.uT.value = useJourney.getState().settings.reducedMotion ? 0 : clock.elapsedTime
    u.uR.value = 0.8
    if (!color) u.uColor.value.set(relational.ownColor)
  })
  return (
    <mesh ref={mesh} geometry={QUAD} renderOrder={renderOrder} visible={false}>
      <primitive object={m.current} attach="material" />
    </mesh>
  )
}

/**
 * Frames 53-55: light gathers upward and a ray descends onto `target` (the reflection that leads to the choice).
 * progress 0 -> 1: first the glow rises, then the soft ray descends and settles. No flashing; the ray is a gentle vertical gradient.
 */
export function DescendingRay({ progress, target = C0, color = '#dfe8ff', renderOrder = 6 }: { progress: Progress; target?: FigmaPoint; color?: string; renderOrder?: number }) {
  const mesh = useRef<THREE.Mesh>(null)
  const m = useRef(
    additiveMat(
      /* glsl */ `precision highp float; varying vec2 vUv; uniform vec3 uColor; uniform float uGather; uniform float uRay;
      void main(){ vec2 p = vUv; float x = (p.x - 0.5) * 2.0;
        float gather = exp(-pow((p.y - 0.88) / 0.1, 2.0)) * exp(-x * x * 2.2) * uGather * 0.8;
        float head = mix(0.9, 0.12, uRay);
        float ray = exp(-x * x * mix(40.0, 14.0, p.y)) * smoothstep(head - 0.02, head + 0.2, p.y) * (1.0 - smoothstep(0.9, 1.0, p.y)) * uRay * 0.8;
        float end = exp(-pow((p.y - 0.1) / 0.09, 2.0)) * exp(-x * x * 5.0) * uRay * 0.35;
        gl_FragColor = vec4(uColor * (gather + ray + end), 1.0); }`,
      { uColor: { value: new THREE.Color(color) }, uGather: { value: 0 }, uRay: { value: 0 } },
    ),
  )
  useEffect(() => () => m.current.dispose(), [])
  const smooth = (a: number, b: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)
  }
  useFrame(() => {
    const p = read(progress)
    const st = getStage()
    const w = figmaToWorld(target.x, target.y, st)
    const H = st.visH
    if (mesh.current) {
      mesh.current.position.set(w.x, w.y + H / 2 - 40, 0)
      mesh.current.scale.set(420, H, 1)
      mesh.current.visible = p > 0.003
    }
    const u = m.current.uniforms
    u.uGather.value = smooth(0, 0.45, p)
    u.uRay.value = smooth(0.35, 1, p)
  })
  return (
    <mesh ref={mesh} geometry={QUAD} renderOrder={renderOrder} visible={false}>
      <primitive object={m.current} attach="material" />
    </mesh>
  )
}
