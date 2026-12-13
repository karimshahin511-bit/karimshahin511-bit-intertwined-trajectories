import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { getStage } from '../engine/metrics'
import { figmaToWorld, liveView, worldToScreen } from '../engine/stage'
import { subscribeGesture, subscribeKeys } from '../engine/input'
import { useJourney } from '../state/store'

/**
 * Gesture signifiers. Owner review (2026-12-08): the static touch ring read as a stray line around the Pet and did not say
 * WHICH gesture to make. A GestureCue acts the gesture out, in place, with a fingertip of light:
 *  - tap:  the fingertip presses and lets a ripple go;
 *  - hold: it presses and stays while a ring fills, then lets go;
 *  - drag: it slides the way to drag, a fading tail behind it.
 * A one-word caption ("Tap", "Hold", "Drag") says the same in words, for clarity and for screen readers.
 * Reduced motion: a still pose of the same gesture.
 */
/** flick: a quick throw (letting go); circle: loops traced around the target (holding yourself); taps: tap again and again. */
/** swipe: a quick brush across the target (the drag animation, faster). */
export type Gesture = 'tap' | 'hold' | 'drag' | 'flick' | 'circle' | 'taps' | 'stroke' | 'swipe'

/* ---------------------------------------------------------------- caption: one word, shown by the UI layer */
const captions = new Map<number, Gesture>()
const capSubs = new Set<() => void>()
let capSeq = 0
let capSnapshot: Gesture | null = null
const recompute = () => {
  let last: Gesture | null = null
  for (const g of captions.values()) last = g
  if (last !== capSnapshot) {
    capSnapshot = last
    capSubs.forEach((f) => f())
  }
}
/**
 * Where the caption goes on screen (CSS px): just under the most recent visible cue, so the word sits by the
 * character it is about, not at the bottom of the interface. Written each frame by that cue.
 */
export const captionAt = { x: -1, y: -1 }
const lastCaptionId = () => {
  let last = -1
  for (const k of captions.keys()) last = k
  return last
}
/** The gesture of the most recent visible cue (null: none). */
export function useGestureCaption(): Gesture | null {
  return useSyncExternalStore(
    (f) => {
      capSubs.add(f)
      return () => capSubs.delete(f)
    },
    () => capSnapshot,
    () => null,
  )
}

/** True until the player's first pointer press or key in this scene: the cue shows from the start, not only when idle. */
export function useFirstInputPending(): boolean {
  const [pending, setPending] = useState(true)
  useEffect(() => {
    if (!pending) return
    const done = () => setPending(false)
    const offG = subscribeGesture((e) => e.type === 'down' && done())
    const offK = subscribeKeys((e) => e.type === 'down' && done())
    return () => {
      offG()
      offK()
    }
  }, [pending])
  return pending
}

const VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`
const FRAG = `
precision highp float;
varying vec2 vUv;
uniform float uKind; uniform float uPh; uniform vec2 uDir; uniform float uOp; uniform float uPx; uniform float uStill;
const float TAU = 6.2831853;
float disc(vec2 p, vec2 c, float r){ return 1.0 - smoothstep(r - uPx * 1.5, r + uPx * 1.5, length(p - c)); }
// a wave of light (soft, wide), never a drawn hairline (faculty review 2026-12-10: no outlines)
float ring(vec2 p, vec2 c, float r, float w){ float x = (length(p - c) - r) / (w * 4.0 + 0.012); return exp(-x * x); }
float seg(vec2 p, vec2 a, vec2 b){ vec2 ab = b - a; float h = clamp(dot(p - a, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0); return length(p - a - ab * h); }
float ease(float x){ x = clamp(x, 0.0, 1.0); return x * x * (3.0 - 2.0 * x); }
void main(){
  vec2 p = vUv - 0.5;                 // quad space, -0.5..0.5
  float ph = uPh;
  float a = 0.0;
  float rd = uKind > 1.5 ? 0.05 : 0.06;                    // fingertip radius
  vec2 tip = vec2(0.0);
  float press = 0.0;
  if (uKind > 5.5) {                  // stroke: pressed, the fingertip sweeps gently side to side over the target, a soft trail
    press = uStill > 0.5 ? 1.0 : ease(ph / 0.1) * (1.0 - ease((ph - 0.88) / 0.1));
    float w = uStill > 0.5 ? 0.6 : sin(ph * TAU * 2.0);
    vec2 u = normalize(uDir);
    tip = u * 0.17 * w;
    float dl = seg(p, -u * 0.17, u * 0.17);
    a += exp(-pow(dl / 0.03, 2.0)) * 0.22 * press;
    float behind = length(p - tip);
    a += exp(-pow(behind / 0.11, 2.0)) * 0.18 * press;
  } else if (uKind > 4.5) {           // taps: three quick presses, each letting a small wave go
    for (int i = 0; i < 3; i++) {
      float t0 = 0.08 + 0.2 * float(i);
      float pr = uStill > 0.5 ? (i == 0 ? 0.6 : 0.0) : ease((ph - t0) / 0.05) * (1.0 - ease((ph - t0 - 0.08) / 0.05));
      press = max(press, pr);
      float q = uStill > 0.5 ? 0.4 + 0.2 * float(i) : clamp((ph - t0 - 0.08) / 0.4, 0.0, 1.0);
      if (q > 0.0 && q < 1.0) a += ring(p, tip, rd + q * 0.3, 0.005) * (1.0 - q) * 0.45;
    }
  } else if (uKind < 0.5) {           // tap: press at 0.15-0.3, ripple 0.3-0.9
    press = uStill > 0.5 ? 0.6 : ease((ph - 0.12) / 0.12) * (1.0 - ease((ph - 0.3) / 0.12));
    float q = uStill > 0.5 ? 0.55 : clamp((ph - 0.3) / 0.6, 0.0, 1.0);
    if (q > 0.0 && q < 1.0) a += ring(p, tip, rd + q * 0.36, 0.006) * (1.0 - q) * 0.55;
  } else if (uKind < 1.5) {           // hold: press 0.1-0.2, ring fills 0.2-0.8, release
    press = uStill > 0.5 ? 1.0 : ease((ph - 0.08) / 0.1) * (1.0 - ease((ph - 0.84) / 0.1));
    float f = uStill > 0.5 ? 0.6 : clamp((ph - 0.2) / 0.6, 0.0, 1.0);
    // holding gathers light: a halo that widens and brightens with the hold (no progress arc)
    float halo = exp(-pow(length(p - tip) / (0.07 + 0.2 * f), 2.0));
    a += halo * (0.12 + 0.55 * f) * press;
  } else if (uKind > 3.5) {           // circle: the fingertip draws a loop around the target, a fading arc behind it
    float r = 0.3;
    float t = uStill > 0.5 ? 0.62 : ease(ph / 0.9);
    float A = t * TAU;
    tip = r * vec2(sin(A), cos(A));
    press = uStill > 0.5 ? 1.0 : ease(ph / 0.1) * (1.0 - ease((ph - 0.9) / 0.1));
    float ang = fract(atan(p.x, p.y) / TAU + 1.0);
    float behind = fract(t - ang);
    float tail = exp(-pow((length(p) - r) / 0.02, 2.0)) * step(ang, t) * (1.0 - smoothstep(0.0, 0.7, behind)) * 0.55;
    a += tail * press;
  } else if (uKind > 2.5) {           // flick: a short pull, then a fast throw that leaves a streak and is gone
    vec2 u = normalize(uDir);
    float s = uStill > 0.5 ? 0.8 : ph < 0.35 ? -0.08 * ease(ph / 0.35) : -0.08 + 0.5 * pow(clamp((ph - 0.35) / 0.3, 0.0, 1.0), 2.0);
    press = uStill > 0.5 ? 0.7 : ease(ph / 0.1) * (1.0 - ease((ph - 0.62) / 0.06));
    tip = u * s;
    vec2 from = u * max(-0.08, s - 0.28);
    float dl = seg(p, from, tip);
    float h = clamp(dot(p - from, tip - from) / max(dot(tip - from, tip - from), 1e-5), 0.0, 1.0);
    float fast = smoothstep(0.35, 0.5, ph);
    a += exp(-pow(dl / 0.02, 2.0)) * h * fast * 0.7 * (1.0 - smoothstep(0.62, 0.8, ph));
  } else {                            // drag: press, slide 0.15-0.75 with tail, lift
    float s = uStill > 0.5 ? 0.7 : ease((ph - 0.15) / 0.6);
    press = uStill > 0.5 ? 1.0 : ease(ph / 0.12) * (1.0 - ease((ph - 0.8) / 0.12));
    vec2 d = normalize(uDir) * 0.34;
    vec2 from = -d * 0.5;
    tip = from + d * s;
    float dl = seg(p, from, tip);
    float h = clamp(dot(p - from, tip - from) / max(dot(tip - from, tip - from), 1e-5), 0.0, 1.0);
    a += exp(-pow(dl / 0.022, 2.0)) * (0.1 + 0.55 * h) * press;
    // a chevron ahead of the path, pointing the way
    vec2 u = normalize(uDir); vec2 nrm = vec2(-u.y, u.x);
    vec2 head = from + d * 1.18;
    float chev = min(seg(p, head, head - u * 0.06 + nrm * 0.05), seg(p, head, head - u * 0.06 - nrm * 0.05));
    a += exp(-pow(chev / 0.014, 2.0)) * 0.6;
  }
  float r0 = rd * (1.0 - 0.22 * press);
  float core = disc(p, tip, r0);
  float glow = exp(-pow(length(p - tip) / (r0 * 2.2), 2.0)) * 0.5;
  a += core * (0.55 + 0.45 * press) + glow * (0.4 + 0.6 * press);
  gl_FragColor = vec4(vec3(0.92, 0.95, 1.0), clamp(a, 0.0, 1.0) * uOp);
}`
const QUAD = new THREE.PlaneGeometry(1, 1)
const PERIOD: Record<Gesture, number> = { tap: 1.8, hold: 2.8, drag: 2.0, flick: 1.6, circle: 2.6, taps: 1.9, stroke: 2.4, swipe: 1.2 }
const KIND: Record<Gesture, number> = { tap: 0, hold: 1, drag: 2, flick: 3, circle: 4, taps: 5, stroke: 6, swipe: 2 }

export interface GestureCueProps {
  gesture: Gesture
  /** Centre in Figma px (a getter for a moving target). */
  at: { x: number; y: number } | (() => { x: number; y: number })
  /** Shown or not (fades in / out). */
  on: boolean
  /** Drag direction in Figma px axes (y down); default to the right. */
  dir?: { x: number; y: number }
  /** Glyph box in Figma px. */
  size?: number
  opacity?: number
  renderOrder?: number
}

export function GestureCue({ gesture, at, on, dir = { x: 1, y: 0 }, size = 220, opacity = 0.9, renderOrder = 14 }: GestureCueProps) {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: VERT,
        fragmentShader: FRAG,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        uniforms: { uKind: { value: 0 }, uPh: { value: 0 }, uDir: { value: new THREE.Vector2(1, 0) }, uOp: { value: 0 }, uPx: { value: 0.004 }, uStill: { value: 0 } },
      }),
    [],
  )
  useEffect(() => () => mat.dispose(), [mat])
  // the caption follows the cue's visibility
  const capId = useRef(-1)
  useEffect(() => {
    if (!on) return
    const id = ++capSeq
    capId.current = id
    captions.set(id, gesture)
    recompute()
    return () => {
      captions.delete(id)
      capId.current = -1
      recompute()
    }
  }, [on, gesture])
  const ref = useRef<THREE.Mesh>(null)
  const st = useRef({ t: 0, op: 0 })
  useFrame((_, dt) => {
    const m = ref.current
    if (!m) return
    const j = useJourney.getState()
    const reduced = j.settings.reducedMotion
    const s = st.current
    const d = Math.min(dt, 0.1)
    if (!j.paused) s.t += d
    s.op += ((on ? 1 : 0) - s.op) * (1 - Math.exp(-(on ? 3 : 6) * d))
    const c = typeof at === 'function' ? at() : at
    const w = figmaToWorld(c.x, c.y, getStage())
    m.position.set(w.x, w.y, 0)
    if (capId.current >= 0 && capId.current === lastCaptionId()) {
      // the caption sits just under the cue, in its own place on screen (the camera may have moved)
      const st0 = getStage()
      const p = worldToScreen(w.x, w.y, st0)
      captionAt.x = p.x
      captionAt.y = p.y + size * 0.42 * st0.scale * liveView.zoom
    }
    m.scale.set(size, size, 1)
    m.visible = s.op > 0.01
    const u = mat.uniforms
    u.uKind.value = KIND[gesture]
    u.uPh.value = (s.t % PERIOD[gesture]) / PERIOD[gesture]
    u.uDir.value.set(dir.x, -dir.y) // quad space is y up
    u.uOp.value = s.op * opacity
    u.uPx.value = 1 / size
    u.uStill.value = reduced ? 1 : 0
  })
  return (
    <mesh ref={ref} geometry={QUAD} renderOrder={renderOrder}>
      <primitive object={mat} attach="material" />
    </mesh>
  )
}
