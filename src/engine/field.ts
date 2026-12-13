/** Shared registry the OpticalField reads: characters publish a light each frame. */
import { getStage } from './metrics'
import { figmaToWorld } from './stage'

export interface FieldLight {
  /** World units. */
  x: number
  y: number
  /** 0..1 strength. */
  s: number
  color: string
}
export const fieldLights = new Map<symbol, FieldLight>()

/** Emotional register of the field. Each has its own optics (tint, lens, swirl, chromatic split, glow). */
export type FieldMood = 'neutral' | 'curious' | 'connected' | 'wary' | 'tense' | 'calm' | 'withdrawn' | 'warm'

/** Scene-wide reactive knobs (scenes may write; the field eases toward them). */
export const fieldState: {
  energy: number
  emotion: number
  dim: number
  /**
   * 0..1 night: the dim parts of the backdrop sink toward black while its bright lights stay (group review 2026-12-12:
   * a dark stage so the eye goes to the lights and the characters).
   */
  shadow: number
  /** 0..1 how strained the moment is (swirl / shimmer / chromatic split in the optical field). */
  tension: number
  mood: FieldMood
  /** Gain of the automatic light-sculpting while the pointer drags (0 = none). Scene 1 raises it. */
  sculpt: number
} = {
  energy: 0,
  emotion: 0.4,
  dim: 0,
  shadow: 0,
  tension: 0,
  mood: 'neutral',
  sculpt: 0.35,
}
export function resetFieldState(): void {
  fieldState.energy = 0
  fieldState.emotion = 0.4
  fieldState.dim = 0
  fieldState.shadow = 0
  fieldState.tension = 0
  fieldState.mood = 'neutral'
  fieldState.sculpt = 0.35
  ripples.length = 0
  dents.length = 0
}

/* ------------------------------------------------------------------ ripples */

export interface Ripple {
  /** World units. */
  x: number
  y: number
  /** Seconds since birth. */
  age: number
  strength: number
}
export const MAX_RIPPLES = 4
export const RIPPLE_LIFE = 1.15
export const ripples: Ripple[] = []

/**
 * Haptic-like micro-reaction: a ring of light + lens ripple spreading from a point (Figma px).
 * Call it on any input; it renders the next frame (well inside the Doherty threshold).
 */
export function fieldRipple(x: number, y: number, strength = 0.6): void {
  const w = figmaToWorld(x, y, getStage())
  if (ripples.length >= MAX_RIPPLES) ripples.shift()
  ripples.push({ x: w.x, y: w.y, age: 0, strength })
}

/* ------------------------------------------------------------------ dents (sculpting) */

export interface Dent {
  /** World units. */
  x: number
  y: number
  /** World px/s the light was pushed with. */
  vx: number
  vy: number
  /** 0..1, decays. */
  amp: number
}
export const MAX_DENTS = 8
export const dents: Dent[] = []

/**
 * Push the light: a soft displacement of the background around (x, y) (Figma px) along (vx, vy) (px/s).
 * Continuous strokes merge into the nearest live dent, so dragging sculpts one coherent bend instead of flooding.
 */
export function fieldPush(x: number, y: number, vx: number, vy: number, amp = 1): void {
  const w = figmaToWorld(x, y, getStage())
  const sp = Math.hypot(vx, vy)
  if (sp < 1) return
  const k = Math.min(1, sp / 1400)
  let best: Dent | null = null
  let bd = 150
  for (const d of dents) {
    const dd = Math.hypot(d.x - w.x, d.y - w.y)
    if (dd < bd) {
      bd = dd
      best = d
    }
  }
  const a = Math.min(1, amp * (0.25 + k))
  if (best) {
    best.x += (w.x - best.x) * 0.5
    best.y += (w.y - best.y) * 0.5
    best.vx += (vx - best.vx) * 0.4
    best.vy += (-vy - best.vy) * 0.4 // world y is up
    best.amp = Math.min(1, Math.max(best.amp, a))
    return
  }
  if (dents.length >= MAX_DENTS) {
    let oldest = 0
    for (let i = 1; i < dents.length; i++) if (dents[i].amp < dents[oldest].amp) oldest = i
    dents.splice(oldest, 1)
  }
  dents.push({ x: w.x, y: w.y, vx, vy: -vy, amp: a })
}

/** Total live bend (0..~MAX): lets scenes read how much the player has sculpted the light. */
export function dentEnergy(): number {
  let e = 0
  for (const d of dents) e += d.amp
  return e
}

/**
 * Magnetic snap of the pointer light: the Graph World eases it toward the node the pointer is drawn to
 * (Figma px; k = 0 leaves the pointer alone, 1 = fully on the target).
 */
export const pointerSnap = { x: 0, y: 0, k: 0 }

/** How much the scene backdrop dissolves into a soft, low-detail wash (0 = the full picture, 1 = simplest). */
export const backdropLook = { simple: 1 }
