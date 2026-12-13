/**
 * Gestures beyond tap / hold / drag (faculty review 2026-12-10: give gestures narrative meaning). Pure, frame-rate free,
 * driven by pointer samples (Figma px, ms), so they are unit tested and work the same on a slow device.
 *
 *  - Flick: a quick throw. Releasing while still moving fast means LETTING GO (a dragged memory comes back; a flicked one
 *    does not).
 *  - CircleTrace: drawing slow loops around a centre means HOLDING YOURSELF (comfort, warmth gathered by your own hand).
 */

/** Release velocity from the last ~90 ms of movement. A flick is a release at FLICK_SPEED px/s or more. */
export const FLICK_SPEED = 1100
const FLICK_WINDOW_MS = 90

export class Flick {
  private s: { x: number; y: number; t: number }[] = []
  down(x: number, y: number, t: number): void {
    this.s = [{ x, y, t }]
  }
  move(x: number, y: number, t: number): void {
    this.s.push({ x, y, t })
    while (this.s.length > 2 && t - this.s[0].t > FLICK_WINDOW_MS) this.s.shift()
  }
  /** Velocity at release (px/s) and whether it is a flick. A pause before letting go is NOT a flick. */
  up(x: number, y: number, t: number): { vx: number; vy: number; speed: number; flick: boolean } {
    this.move(x, y, t)
    const a = this.s[0]
    const b = this.s[this.s.length - 1]
    const dt = Math.max(1, b.t - a.t) / 1000
    // the window must be recent: held still for a while then released is a placement
    const fresh = this.s.length >= 2 && t - a.t <= FLICK_WINDOW_MS * 2.5
    const vx = fresh ? (b.x - a.x) / dt : 0
    const vy = fresh ? (b.y - a.y) / dt : 0
    const speed = Math.hypot(vx, vy)
    return { vx, vy, speed, flick: speed >= FLICK_SPEED }
  }
}

/**
 * Loops traced around a centre. Only movement in a ring (rMin..rMax from the centre) counts; the signed angle is
 * accumulated, so back-and-forth scribbles cancel out and only real loops add up. `turns` is the absolute progress.
 */
export class CircleTrace {
  turns = 0
  private last: number | null = null
  private dir = 0
  cx: number
  cy: number
  rMin: number
  rMax: number
  constructor(cx: number, cy: number, rMin = 70, rMax = 340) {
    this.cx = cx
    this.cy = cy
    this.rMin = rMin
    this.rMax = rMax
  }
  reset(): void {
    this.last = null
  }
  /** Feed a pointer position; returns the fraction of a turn added by this step (>= 0). */
  step(x: number, y: number): number {
    const dx = x - this.cx
    const dy = y - this.cy
    const r = Math.hypot(dx, dy)
    if (r < this.rMin || r > this.rMax) {
      this.last = null
      return 0
    }
    const a = Math.atan2(dy, dx)
    if (this.last == null) {
      this.last = a
      return 0
    }
    let d = a - this.last
    if (d > Math.PI) d -= Math.PI * 2
    if (d < -Math.PI) d += Math.PI * 2
    this.last = a
    // a change of direction starts a new loop: scribbling back and forth does not count as circling
    const sgn = Math.sign(d)
    if (sgn !== 0 && this.dir !== 0 && sgn !== this.dir) {
      this.dir = sgn
      return 0
    }
    if (sgn !== 0) this.dir = sgn
    const add = Math.abs(d) / (Math.PI * 2)
    this.turns += add
    return add
  }
}

/**
 * Speed matters (research notes, 2026-12-13): slow, smooth movement reads as calm and tender, fast and jerky movement as
 * agitation (Pollick et al. 2001; Gao et al. 2012: stroke speed tracks arousal). Slow strokes at caress speed are the
 * most pleasant (Löken et al. 2009). `slowness` turns a pointer speed (Figma px/s) into a weight: 1 at a gentle pace,
 * falling smoothly to `floor` when rushed, so a hurried gesture still counts a little and never feels broken.
 */
export const CALM_SPEED = 650
export const RUSH_SPEED = 1700
export function slowness(speed: number, floor = 0.25): number {
  const x = Math.min(1, Math.max(0, (speed - CALM_SPEED) / (RUSH_SPEED - CALM_SPEED)))
  return 1 - (1 - floor) * x * x * (3 - 2 * x)
}

/** Pointer speed from successive samples (Figma px/s), smoothed so a single jittery sample does not decide. */
export class SpeedMeter {
  private x = 0
  private y = 0
  private t = -1
  speed = 0
  reset(): void {
    this.t = -1
    this.speed = 0
  }
  push(x: number, y: number, t: number): number {
    if (this.t >= 0) {
      const dt = Math.max(1, t - this.t) / 1000
      const v = Math.hypot(x - this.x, y - this.y) / dt
      this.speed += (v - this.speed) * Math.min(1, dt * 8)
    }
    this.x = x
    this.y = y
    this.t = t
    return this.speed
  }
}
