/**
 * The crowd of "everyone else" (GlowLab capsules), as a pure, seeded simulation: bodies stream along one diagonal past the
 * Pet; the global time scale `ts` (hold to slow time) scales their speed, and they ease aside around the Pet's radius.
 * Units are the prototype's canvas px (the renderer maps them into our frame). Deterministic for a seed.
 */
import { createRng, type Rng } from './rng'

export const CROWD_N = 32
/** Flow direction and its perpendicular (canvas px, y down). */
export const FLOW = { dx: 0.62, dy: 0.785, px: -0.785, py: 0.62 }

export interface Walker {
  /** Distance along the flow from the Pet (negative = upstream) and lateral offset. */
  a: number
  l: number
  v: number
  s: number
  w: number
  len: number
  ph: number
  on: boolean
  gen: number
}

export class Crowd {
  readonly walkers: Walker[] = []
  spawnOn = false
  private rng: Rng
  constructor(seed = 11) {
    this.rng = createRng(seed)
    for (let i = 0; i < CROWD_N; i++) this.walkers.push({ a: -99999, l: 0, v: 0, s: 1, w: 0, len: 0, ph: 0, on: false, gen: 0 })
  }

  private spawn(q: Walker, first: boolean): void {
    const r = this.rng
    // new arrivals enter just outside the picture; the first generation is already spread across the whole flow (never an empty stage)
    q.a = first ? -1400 + r.next() * 2700 : -1300 - r.next() * 500
    q.l = (r.next() * 2 - 1) * 720
    q.v = 760 + r.next() * 420
    q.s = 0.75 + r.next() * 0.55
    q.w = 60 * q.s
    q.len = 200 * q.s
    q.ph = r.next() * Math.PI * 2
    q.on = true
    q.gen++
  }

  /** Start streaming: every walker is placed upstream, staggered. */
  start(): void {
    this.spawnOn = true
    this.walkers.forEach((q) => this.spawn(q, true))
  }
  stop(): void {
    this.spawnOn = false
  }

  /** Lateral push (canvas px) that clears the Pet of radius `petR` while a walker passes. */
  push(q: Walker, petR: number): number {
    const clr = petR + q.w * 0.5 + 26
    return Math.max(0, clr - Math.abs(q.l)) * Math.exp(-Math.pow(q.a / (q.len * 0.75 + petR), 2))
  }

  /** Advance by dt seconds at time scale ts. Returns the strongest "someone brushed past" amount (0..1) this step. */
  update(dt: number, ts: number, petR: number): number {
    let brush = 0
    for (const q of this.walkers) {
      if (!q.on) continue
      q.a += q.v * dt * ts
      const p = this.push(q, petR)
      if (p > 4 && Math.abs(q.a) < q.len * 0.5 + petR) brush = Math.max(brush, Math.min(1, p / 60))
      if (q.a > 1250) {
        if (this.spawnOn) this.spawn(q, false)
        else q.on = false
      }
    }
    return brush
  }

  /** Position (canvas px, centre of the Pet = origin, y down) after the lateral push. */
  position(q: Walker, petR: number, out: [number, number] = [0, 0]): [number, number] {
    const push = this.push(q, petR)
    const l = q.l + (q.l < 0 ? -push : push)
    out[0] = FLOW.dx * q.a + FLOW.px * l
    out[1] = FLOW.dy * q.a + FLOW.py * l
    return out
  }

  /** The walker nearest the Pet along the flow (for gaze) and its lateral side. */
  nearestAlong(): Walker | null {
    let best: Walker | null = null
    let bd = Infinity
    for (const q of this.walkers) {
      if (!q.on) continue
      const d = Math.abs(q.a)
      if (d < bd) {
        bd = d
        best = q
      }
    }
    return best
  }
}

/** Time-scale spring (GlowLab): quick to slow (K 60), gentler back to 1 (K 22), critically damped. */
export function stepTimeScale(state: { ts: number; v: number }, target: number, dt: number): void {
  const K = target < state.ts ? 60 : 22
  const D = 2 * Math.sqrt(K)
  state.v += (K * (target - state.ts) - D * state.v) * dt
  state.ts = Math.max(0.04, Math.min(1, state.ts + state.v * dt))
}
