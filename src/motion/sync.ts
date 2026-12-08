/**
 * Phase synchronisation (Kuramoto). Every character carries a few oscillators (breath, glow pulse, eye sway); two bodies
 * that are close and connected pull each other's phases together:
 *
 *   d(theta_i)/dt = omega_i + sum_j K_ij sin(theta_j - theta_i)
 *
 * K rises with proximity and with the connection state (so a rejected / withdrawn Pet barely couples, a connected one
 * locks within a few breaths) and the soul flight's approach drives it up explicitly. Pure maths, no three / React.
 * Phases are in cycles (0..1) at the API, radians inside the integrator.
 */

const TAU = Math.PI * 2

/** Wrap to [0, 1). */
export const wrap01 = (p: number): number => p - Math.floor(p)

/** Shortest signed phase difference b - a in cycles, in [-0.5, 0.5). */
export const phaseDiff = (a: number, b: number): number => wrap01(b - a + 0.5) - 0.5

/** Kuramoto order parameter r in [0, 1] of phases in cycles (1 = perfectly in phase). */
export function orderParameter(phases: ReadonlyArray<number>): number {
  if (!phases.length) return 0
  let c = 0
  let s = 0
  for (const p of phases) {
    c += Math.cos(p * TAU)
    s += Math.sin(p * TAU)
  }
  return Math.hypot(c, s) / phases.length
}

/**
 * One explicit-Euler-substepped Kuramoto step for n oscillators. `omega` in Hz, `k(i, j)` in rad/s. Mutates `phases`
 * (cycles). Substeps keep it stable for any frame time.
 */
export function kuramotoStep(phases: number[], omega: ReadonlyArray<number>, k: (i: number, j: number) => number, dt: number): void {
  if (dt <= 0) return
  const n = phases.length
  const sub = Math.max(1, Math.ceil(dt / (1 / 120)))
  const h = dt / sub
  const th = phases.map((p) => p * TAU)
  const d = new Array<number>(n).fill(0)
  for (let s = 0; s < sub; s++) {
    for (let i = 0; i < n; i++) {
      let acc = omega[i] * TAU
      for (let j = 0; j < n; j++) if (j !== i) acc += k(i, j) * Math.sin(th[j] - th[i])
      d[i] = acc
    }
    for (let i = 0; i < n; i++) th[i] += d[i] * h
  }
  for (let i = 0; i < n; i++) phases[i] = wrap01(th[i] / TAU)
}

/** Critical coupling for two oscillators with detuning dOmega (Hz): they lock when 2K > |dOmega| * 2 pi. */
export const lockThreshold = (dOmegaHz: number): number => (Math.abs(dOmegaHz) * TAU) / 2

const smooth01 = (x: number) => {
  const t = Math.min(1, Math.max(0, x))
  return t * t * (3 - 2 * t)
}

/**
 * Coupling strength (rad/s) between two bodies.
 * - `dist`: centre distance (Figma px), `reach`: distance at which coupling vanishes (default 3.2 body sizes),
 * - `connection` 0..1: the relationship state (rejected / withdrawn ~ 0, curious ~ .4, connected ~ 1),
 * - `kMax`: rad/s at full proximity and connection.
 */
export function couplingStrength(dist: number, size: number, connection: number, kMax = 1.6, reach = size * 3.2): number {
  const prox = smooth01(1 - dist / Math.max(1, reach))
  return kMax * prox * (0.12 + 0.88 * Math.min(1, Math.max(0, connection)))
}

/** The oscillator set one character carries. All phases in cycles. */
export interface PhaseSet {
  breath: number
  pulse: number
  eye: number
}

/** Natural frequencies (Hz) of the secondary oscillators; breath comes from the state's signature. */
export const PULSE_HZ = 0.82
export const EYE_HZ = 0.27

/** Connection amount from a state key (0..1). */
export function connectionOf(stateKey: string): number {
  switch (stateKey) {
    case 'connected':
    case 'pulse':
      return 1
    case 'excited':
      return 0.8
    case 'curious':
    case 'glance':
      return 0.5
    case 'default':
    case 'uncertain':
      return 0.3
    case 'present':
      return 0.15
    default:
      return 0.05 // rejected, withdrawn, agitated, quiet, turning-away
  }
}

/**
 * Advance one body's oscillators toward a neighbour's (one-sided Kuramoto; the neighbour does the same on its own
 * update, so the pair sees the symmetric coupling). `kScale` lets scenes (the soul flight) push the coupling harder.
 */
export function stepPhases(me: PhaseSet, omegaBreath: number, other: PhaseSet | null, k: number, dt: number): void {
  if (dt <= 0) return
  const kb = other ? k : 0
  const w = [omegaBreath, PULSE_HZ, EYE_HZ]
  const keys = ['breath', 'pulse', 'eye'] as const
  keys.forEach((key, i) => {
    let dp = w[i] * dt
    if (other && kb > 0) dp += (kb * Math.sin((other[key] - me[key]) * TAU) * dt) / TAU
    me[key] = wrap01(me[key] + dp)
  })
}
