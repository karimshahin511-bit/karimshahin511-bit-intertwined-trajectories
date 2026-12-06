/** Secondary motion: follow-through, overlap and drag lag built from springs. */
import { Spring, Spring2, springFromHz, type SpringConfig } from './spring'

/**
 * Follow-through: a value that trails its driver through an underdamped spring, so it overshoots when the
 * driver stops (a tail / tip / antenna catching up). `lag` ~ how late it is (s), `bounce` 0..0.6.
 */
export class FollowThrough {
  readonly s: Spring
  constructor(x = 0, lag = 0.12, bounce = 0.3) {
    this.s = new Spring(x, FollowThrough.cfg(lag, bounce))
  }
  static cfg(lag: number, bounce: number): SpringConfig {
    // natural period ~ 4 * lag so the lag reads as `lag` seconds of delay
    return springFromHz(1 / Math.max(0.03, lag * 4), 1 - Math.min(0.9, bounce))
  }
  step(driver: number, dt: number): number {
    this.s.to(driver)
    return this.s.step(dt)
  }
}

/**
 * Overlapping action: the child of a chain starts late and finishes late. Each link follows the previous
 * link's output, so a pose change ripples down the chain (body -> head -> eyes -> tip).
 */
export class OverlapChain {
  readonly links: Spring[]
  constructor(n: number, lag = 0.08, bounce = 0.25, x = 0) {
    this.links = Array.from({ length: n }, (_, i) => new Spring(x, FollowThrough.cfg(lag * (1 + i * 0.6), bounce)))
  }
  /** Drive the head of the chain; returns every link's value (index 0 follows the driver). */
  step(driver: number, dt: number, out: number[] = []): number[] {
    let prev = driver
    for (let i = 0; i < this.links.length; i++) {
      const l = this.links[i]
      l.to(prev)
      out[i] = l.step(dt)
      prev = out[i]
    }
    return out
  }
}

/**
 * Drag lag: the rendered position trails the true position by an offset opposite to motion, bounded by
 * `max`, and swings back with a little overshoot. Output is an OFFSET to add to the true position.
 */
export class DragLag {
  private readonly p = new Spring2(0, 0, springFromHz(2.2, 0.55))
  private init = false
  private max: number
  constructor(max = 14) {
    this.max = max
  }
  step(x: number, y: number, dt: number, weight = 1, out = { x: 0, y: 0 }) {
    if (!this.init) {
      this.p.snap(x, y)
      this.init = true
    }
    this.p.to(x, y)
    this.p.step(dt)
    let lx = this.p.x.x - x
    let ly = this.p.y.x - y
    const m = Math.hypot(lx, ly)
    if (m > this.max) {
      lx = (lx / m) * this.max
      ly = (ly / m) * this.max
    }
    out.x = lx * weight
    out.y = ly * weight
    return out
  }
}
