/**
 * Organic-motion hooks. Basic implementations; the Motion agent layers richer behaviour here.
 * All hooks return MUTABLE REFS updated inside the R3F frame loop (no React re-renders) and
 * collapse to calm/static values when settings.reducedMotion is on.
 */
import { useEffect, useRef, type MutableRefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import { MathUtils } from 'three'
import { useJourney } from '../state/store'
import { input } from '../engine/input'
import { breathCurve } from './character'

export const useReducedMotion = (): boolean => useJourney((s) => s.settings.reducedMotion)

const isReduced = () => useJourney.getState().settings.reducedMotion

export interface BreathState {
  /** 0..1 inhale amount (eased). */
  amount: number
  /** Multiplicative scale (1 when reduced motion). */
  scale: number
  /** Multiplicative glow/opacity factor (the reduced-motion carrier). */
  glow: number
}

/** Asymmetric 4s in / 6s out breath (Figma motion tokens). Reduced motion: scale fixed, glow loops as opacity. */
export function useBreath(opts: { inS?: number; outS?: number; amplitude?: number; offset?: number } = {}): MutableRefObject<BreathState> {
  const { inS = 4, outS = 6, amplitude = 0.035, offset = 0 } = opts
  const ref = useRef<BreathState>({ amount: 0, scale: 1, glow: 1 })
  const t = useRef(offset)
  useFrame((_, dt) => {
    if (useJourney.getState().paused) return
    t.current = (t.current + dt) % (inS + outS)
    const e = breathCurve(t.current / (inS + outS), inS / (inS + outS))
    const s = ref.current
    s.amount = e
    if (isReduced()) {
      s.scale = 1
      s.glow = 0.85 + 0.15 * e
    } else {
      s.scale = 1 + amplitude * e
      s.glow = 0.9 + 0.1 * e
    }
  })
  return ref
}

export interface GazeState {
  /** -1..1 look direction (x right, y up). */
  x: number
  y: number
}

/**
 * Smoothed gaze toward the pointer (or a custom target in Figma px) relative to `getPos()`.
 * `range` is the distance (Figma px) at which the gaze saturates.
 */
export function useGaze(
  getPos: () => { x: number; y: number },
  opts: { target?: () => { x: number; y: number } | null; range?: number; follow?: number } = {},
): MutableRefObject<GazeState> {
  const ref = useRef<GazeState>({ x: 0, y: 0 })
  const optsRef = useRef(opts)
  optsRef.current = opts
  useFrame((_, dt) => {
    const g = ref.current
    if (isReduced()) {
      g.x = 0
      g.y = 0
      return
    }
    const o = optsRef.current
    const p = getPos()
    const tg = o.target?.() ?? (input.seen ? { x: input.x, y: input.y } : null)
    let tx = 0
    let ty = 0
    if (tg) {
      const range = o.range ?? 500
      tx = MathUtils.clamp((tg.x - p.x) / range, -1, 1)
      ty = MathUtils.clamp(-(tg.y - p.y) / range, -1, 1)
    }
    const k = o.follow ?? 6
    g.x = MathUtils.damp(g.x, tx, k, dt)
    g.y = MathUtils.damp(g.y, ty, k, dt)
  })
  return ref
}

export interface SquashState {
  sx: number
  sy: number
  /** Radians; stretch axis. */
  angle: number
  /** Kick the squash spring (positive = squash flatter, negative = stretch). */
  impulse(strength: number): void
}

/** Squash & stretch from velocity (design px/s) plus a damped impulse spring. */
export function useSquash(getVelocity: () => { x: number; y: number }, opts: { maxStretch?: number } = {}): MutableRefObject<SquashState> {
  const maxStretch = opts.maxStretch ?? 0.18
  const spring = useRef({ v: 0, x: 0 })
  const ref = useRef<SquashState>({
    sx: 1,
    sy: 1,
    angle: 0,
    impulse: (s: number) => {
      spring.current.v += s * 10
    },
  })
  useEffect(() => {
    const r = ref.current
    r.impulse = (s: number) => {
      spring.current.v += s * 10
    }
  }, [])
  useFrame((_, dt) => {
    const r = ref.current
    if (isReduced()) {
      r.sx = 1
      r.sy = 1
      return
    }
    const sp = spring.current
    const k = 180
    const c = 14
    const h = Math.min(dt, 1 / 30)
    sp.v += (-k * sp.x - c * sp.v) * h
    sp.x += sp.v * h
    const v = getVelocity()
    const speed = Math.hypot(v.x, v.y)
    const stretch = Math.min(maxStretch, speed / 5000)
    r.angle = Math.atan2(-v.y, v.x)
    const imp = MathUtils.clamp(sp.x, -0.25, 0.25)
    // stretch along velocity => narrower across; impulse squashes vertically
    r.sx = 1 + stretch - imp * 0.6
    r.sy = 1 - stretch * 0.6 + imp
  })
  return ref
}
