/**
 * Time flow (GlowLab): the time scale of the world around the Pet, as a critically damped spring toward a target.
 *
 * The genesis crowd uses it one way: a hold slows time (target ~0.07) while the Pet discovers the other, and the capsules of
 * light resolve into glass figures. The Rejection scene uses it the other way (unanswered convergence): time runs ahead
 * (target > 1) while the Pet stays where it is, waiting. Same spring, same constants; only the target and the bounds differ.
 *
 * `ts` is a multiplier on the speed of everything that is "the world" (crowd walkers, ambient drift). The crowd shader's
 * `uFast` only understands 0..1 (0 = slowed glass figures, 1 = streaks): pass `fastOf(ts)`.
 */
export interface TimeFlow {
  ts: number
  v: number
}

export interface TimeFlowOpts {
  /** Lower bound (default 0.04, the GlowLab floor). */
  min?: number
  /** Upper bound (default 1: real time; > 1 lets the world run ahead). */
  max?: number
  /** Spring stiffness toward a slower target (default 60: time catches quickly). */
  kSlow?: number
  /** Spring stiffness toward a faster target (default 22: time picks up more gently). */
  kFast?: number
}

export const createTimeFlow = (ts = 1): TimeFlow => ({ ts, v: 0 })

/** One explicit step (keep dt small: callers with large frame gaps use `advanceTimeFlow`). */
export function stepTimeFlow(state: TimeFlow, target: number, dt: number, o: TimeFlowOpts = {}): void {
  const K = target < state.ts ? (o.kSlow ?? 60) : (o.kFast ?? 22)
  const D = 2 * Math.sqrt(K)
  state.v += (K * (target - state.ts) - D * state.v) * dt
  state.ts = Math.max(o.min ?? 0.04, Math.min(o.max ?? 1, state.ts + state.v * dt))
}

/** Frame-rate safe: splits a (possibly long, wall-clock) frame into <= 1/120 s substeps. */
export function advanceTimeFlow(state: TimeFlow, target: number, dt: number, o: TimeFlowOpts = {}): void {
  const n = Math.max(1, Math.ceil(dt * 120))
  const h = dt / n
  for (let i = 0; i < n; i++) stepTimeFlow(state, target, h, o)
}

/** The crowd shader's "fast" factor (0..1) for a time scale. */
export const fastOf = (ts: number): number => Math.min(1, Math.max(0, ts))
