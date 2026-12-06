/**
 * Easing tokens. Curves come from `data/figma/motion.json` (Figma prototype easings) and the Emil Kowalski
 * standard set for DOM UI. Named so a scene or style can ask for "easeOut" rather than invent a bezier.
 * Figma `E_OUT` / `E_IN_AND_OUT` are the CSS ease-out / ease-in-out presets; GENTLE / QUICK are Figma's spring presets.
 */
import { springFromDuration, type SpringConfig } from './spring'

export type Ease = (t: number) => number

/** CSS-style cubic-bezier(x1, y1, x2, y2) solved by Newton + bisection. y may leave [0, 1] (anticipation / overshoot). */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number): Ease {
  const cx = 3 * x1
  const bx = 3 * (x2 - x1) - cx
  const ax = 1 - cx - bx
  const cy = 3 * y1
  const by = 3 * (y2 - y1) - cy
  const ay = 1 - cy - by
  const sx = (t: number) => ((ax * t + bx) * t + cx) * t
  const sy = (t: number) => ((ay * t + by) * t + cy) * t
  const dsx = (t: number) => (3 * ax * t + 2 * bx) * t + cx
  return (x) => {
    if (x <= 0) return 0
    if (x >= 1) return 1
    let t = x
    for (let i = 0; i < 6; i++) {
      const e = sx(t) - x
      if (Math.abs(e) < 1e-6) return sy(t)
      const d = dsx(t)
      if (Math.abs(d) < 1e-6) break
      t -= e / d
    }
    let lo = 0
    let hi = 1
    t = x
    for (let i = 0; i < 24; i++) {
      const e = sx(t)
      if (Math.abs(e - x) < 1e-6) break
      if (e < x) lo = t
      else hi = t
      t = (lo + hi) / 2
    }
    return sy(t)
  }
}

/** Bezier control points, usable as CSS `cubic-bezier(...)` strings and as JS curves. */
export const BEZIERS = {
  // Emil standard set (UI)
  easeOut: [0.23, 1, 0.32, 1],
  easeInOut: [0.77, 0, 0.175, 1],
  drawer: [0.32, 0.72, 0, 1],
  // Figma CSS presets (motion.json: E_OUT / E_IN_AND_OUT)
  figmaOut: [0, 0, 0.58, 1],
  figmaInOut: [0.42, 0, 0.58, 1],
  // Figma prototype cubic beziers (motion.json easings.cubicBeziers)
  anticipate: [0.45, -0.2, 0.2, 1],
  accelerate: [0.5, 0, 0.75, 0],
  smooth: [0.65, 0, 0.35, 1],
  anticipateSoft: [0.23, -0.15, 0.2, 1],
  easeInOutSoft: [0.37, 0, 0.2, 1],
  settle: [0.25, 1, 0.5, 1],
} as const satisfies Record<string, readonly [number, number, number, number]>

export type EaseName = keyof typeof BEZIERS

export const cssEase = (n: EaseName): string => `cubic-bezier(${BEZIERS[n].join(', ')})`

const cache = new Map<EaseName, Ease>()
/** JS curve for a named bezier (memoised). */
export function ease(name: EaseName): Ease {
  let e = cache.get(name)
  if (!e) {
    const b = BEZIERS[name]
    e = cubicBezier(b[0], b[1], b[2], b[3])
    cache.set(name, e)
  }
  return e
}

export const smoothstep = (t: number): number => {
  const x = Math.min(1, Math.max(0, t))
  return x * x * (3 - 2 * x)
}
export const easeInOutSine = (t: number): number => 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, t)))

/** Figma spring presets (motion.json: GENTLE ~0.8 s, QUICK ~0.3 s) as spring configs. */
export const SPRING_PRESETS: Record<'quick' | 'gentle' | 'snappy' | 'organic' | 'sink', SpringConfig> = {
  quick: springFromDuration(0.3, 0.1),
  gentle: springFromDuration(0.8, 0.15),
  /** No overshoot, fast: UI and retargeting. */
  snappy: springFromDuration(0.22, 0),
  /** Characters: visible, soft overshoot. */
  organic: springFromDuration(0.55, 0.32),
  /** Slow, heavy, no bounce (rejected / withdrawn). */
  sink: springFromDuration(1.1, 0),
}
