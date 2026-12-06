/**
 * Damped springs with a closed-form step: exact for any dt (frame-rate independent, unconditionally stable),
 * interruptible (retargeting keeps position AND velocity) and velocity-preserving (`impulse`, `snap`).
 *
 *   m x'' = -k (x - target) - c x'        wn = sqrt(k/m),  zeta = c / (2 sqrt(k m))
 *   zeta < 1 underdamped (organic overshoot) | zeta = 1 critically damped | zeta > 1 overdamped
 */

export interface SpringConfig {
  stiffness: number
  damping: number
  mass?: number
}

/** Critical damping coefficient for k, m. */
export const criticalDamping = (k: number, m = 1): number => 2 * Math.sqrt(k * m)

/** Damping ratio of a config. */
export const dampingRatio = (c: SpringConfig): number => c.damping / criticalDamping(c.stiffness, c.mass ?? 1)

/**
 * Apple-style parametrisation: perceptual `duration` (s, time to ~settle) and `bounce` (0 = critically damped,
 * 0.1..0.3 = subtle overshoot, <0 = overdamped). mass = 1.
 */
export function springFromDuration(duration: number, bounce = 0): SpringConfig {
  const wn = (2 * Math.PI) / Math.max(0.05, duration)
  const k = wn * wn
  const zeta = bounce >= 0 ? 1 - bounce : 1 / (1 + bounce)
  return { stiffness: k, damping: 2 * zeta * wn, mass: 1 }
}

/** Config from natural frequency (Hz) and damping ratio. */
export function springFromHz(hz: number, zeta: number, mass = 1): SpringConfig {
  const wn = 2 * Math.PI * hz
  return { stiffness: wn * wn * mass, damping: 2 * zeta * wn * mass, mass }
}

export interface SpringState {
  x: number
  v: number
}

/** Advance one oscillator toward `target` by `dt`. Closed form for all three damping regimes. Mutates `s`. */
export function stepSpring(s: SpringState, target: number, cfg: SpringConfig, dt: number): void {
  if (dt <= 0) return
  const m = cfg.mass ?? 1
  const wn = Math.sqrt(cfg.stiffness / m)
  const zeta = cfg.damping / (2 * Math.sqrt(cfg.stiffness * m))
  const d = s.x - target
  const v = s.v
  let nd: number
  let nv: number
  if (zeta < 1 - 1e-4) {
    const wd = wn * Math.sqrt(1 - zeta * zeta)
    const e = Math.exp(-zeta * wn * dt)
    const cs = Math.cos(wd * dt)
    const sn = Math.sin(wd * dt)
    const b = (v + zeta * wn * d) / wd
    nd = e * (d * cs + b * sn)
    nv = e * (v * cs - (d * wd + (zeta * wn * (v + zeta * wn * d)) / wd) * sn)
  } else if (zeta <= 1 + 1e-4) {
    const e = Math.exp(-wn * dt)
    const b = v + wn * d
    nd = e * (d + b * dt)
    nv = e * (v - b * wn * dt)
  } else {
    const s2 = Math.sqrt(zeta * zeta - 1)
    const r1 = -wn * (zeta - s2)
    const r2 = -wn * (zeta + s2)
    const c2 = (v - r1 * d) / (r2 - r1)
    const c1 = d - c2
    const e1 = Math.exp(r1 * dt)
    const e2 = Math.exp(r2 * dt)
    nd = c1 * e1 + c2 * e2
    nv = c1 * r1 * e1 + c2 * r2 * e2
  }
  s.x = target + nd
  s.v = nv
}

/** A 1-D spring with a retargetable goal. */
export class Spring {
  x: number
  v = 0
  target: number
  cfg: SpringConfig
  constructor(x = 0, cfg: SpringConfig = springFromDuration(0.4, 0)) {
    this.x = x
    this.target = x
    this.cfg = cfg
  }
  /** Retarget without touching position/velocity (interruptible, velocity-preserving). */
  to(target: number): this {
    this.target = target
    return this
  }
  /** Add instantaneous velocity (a kick). */
  impulse(dv: number): this {
    this.v += dv
    return this
  }
  /** Jump to a value, zero velocity. */
  snap(x: number): this {
    this.x = x
    this.target = x
    this.v = 0
    return this
  }
  step(dt: number): number {
    // chunk very long frames so a tab stall never makes a huge (but exact) hop
    stepSpring(this, this.target, this.cfg, Math.min(dt, 0.25))
    return this.x
  }
  get settled(): boolean {
    return Math.abs(this.x - this.target) < 1e-3 && Math.abs(this.v) < 1e-2
  }
}

/** Two independent springs sharing one config (positions, offsets). */
export class Spring2 {
  readonly x: Spring
  readonly y: Spring
  constructor(x = 0, y = 0, cfg?: SpringConfig) {
    this.x = new Spring(x, cfg)
    this.y = new Spring(y, cfg)
  }
  set cfg(c: SpringConfig) {
    this.x.cfg = c
    this.y.cfg = c
  }
  to(x: number, y: number): this {
    this.x.to(x)
    this.y.to(y)
    return this
  }
  impulse(dx: number, dy: number): this {
    this.x.impulse(dx)
    this.y.impulse(dy)
    return this
  }
  snap(x: number, y: number): this {
    this.x.snap(x)
    this.y.snap(y)
    return this
  }
  step(dt: number): this {
    this.x.step(dt)
    this.y.step(dt)
    return this
  }
}

/** Exponential smoothing that is frame-rate independent (rate in 1/s). */
export const damp = (cur: number, target: number, rate: number, dt: number): number => target + (cur - target) * Math.exp(-rate * dt)
