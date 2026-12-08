import { kuramotoStep, orderParameter, phaseDiff, wrap01 } from './sync'

/**
 * SoulFlight: two trajectories that begin apart, run in parallel, approach and finally fall into phase.
 * (GlowLab's soul-flight choreography.) Pure and deterministic: positions are closed forms of an internal progress
 * variable plus Kuramoto-coupled phases that drive the lateral weave, so the weave visibly locks as the souls close in.
 * World units are Figma px, y down.
 */
export type FlightPhase = 'solo' | 'parallel' | 'approach' | 'dance'

export interface SoulFlightOpts {
  /** where the pair ends (the resting pose of the scene it hands over to) */
  a: { x: number; y: number }
  b: { x: number; y: number }
  from?: number
  /** seconds of authored flight at normal speed */
  duration?: number
  /** px of lateral weave at full detuning */
  weave?: number
}

export interface SoulFlightState {
  a: { x: number; y: number }
  b: { x: number; y: number }
  dist: number
  phase: FlightPhase
  /** progress 0..1 */
  u: number
  /** Kuramoto order parameter of the two weave phases: 0 = unrelated, 1 = locked */
  r: number
  /** coupling strength currently applied */
  k: number
  /** signed phase offset of b relative to a, in turns */
  dphi: number
}

const ease = (x: number) => {
  const v = Math.min(1, Math.max(0, x))
  return v * v * (3 - 2 * v)
}
const lerp = (a: number, b: number, t: number) => a + (b - a) * t

export class SoulFlight {
  readonly phases = [0, 0.37]
  /** natural frequencies (Hz): deliberately detuned so locking has to be earned */
  readonly omega = [0.5, 0.62]
  u = 0
  private elapsed = 0
  readonly state: SoulFlightState
  readonly trailA: { x: number; y: number }[] = []
  readonly trailB: { x: number; y: number }[] = []
  private readonly o: Required<SoulFlightOpts>

  constructor(o: SoulFlightOpts) {
    this.o = { from: 430, duration: 9, weave: 46, ...o }
    this.state = { a: { ...o.a }, b: { ...o.b }, dist: 0, phase: 'solo', u: 0, r: 0, k: 0, dphi: 0 }
    this.place()
  }

  /** `reach` 0..1: the player leans in (pointer held / Enter). It quickens the approach, never the weave. */
  update(dt: number, reach = 0, reduced = false): SoulFlightState {
    if (reduced) {
      this.u = 1
      this.phases[0] = this.phases[1] = 0
      this.place()
      return this.state
    }
    const h = Math.min(dt, 0.25)
    this.elapsed += h
    this.u = Math.min(1, this.u + (h / this.o.duration) * (1 + 1.8 * Math.min(1, Math.max(0, reach))))
    // coupling rises as the souls come close (and a little more once they are in the approach)
    const sep = this.sep(this.u)
    const near = 1 - Math.min(1, Math.max(0, (sep - this.o.b.x + this.o.a.x) / (this.o.from - (this.o.b.x - this.o.a.x))))
    const k = 0.12 + 2.6 * near * near
    kuramotoStep(this.phases, this.omega, () => k, h)
    this.state.k = k
    this.place()
    return this.state
  }

  /** horizontal separation of the two souls at progress u */
  private sep(u: number): number {
    const end = this.o.b.x - this.o.a.x
    // hold apart, run in parallel (slow drift in), then close
    const open = ease((u - 0.35) / 0.55)
    return lerp(this.o.from, end, open)
  }

  private place(): void {
    const u = this.u
    const { a, b, weave } = this.o
    const sep = this.sep(u)
    const climb = ease(u / 0.95)
    const cx = (a.x + b.x) / 2
    const cy0 = (a.y + b.y) / 2
    const cy = lerp(cy0 + 330, cy0, climb)
    const r = orderParameter(this.phases)
    const dphi = phaseDiff(this.phases[0], this.phases[1])
    // the weave quietens as the pair locks, so the final pose is exactly the authored rest pose
    const amp = weave * (1 - ease((u - 0.55) / 0.45)) * (1 - 0.35 * r)
    const wa = Math.sin(this.phases[0] * Math.PI * 2)
    const wb = Math.sin(this.phases[1] * Math.PI * 2)
    const S = this.state
    S.a.x = cx - sep / 2 + amp * 0.5 * wa
    S.b.x = cx + sep / 2 + amp * 0.5 * wb
    S.a.y = cy + amp * Math.cos(this.phases[0] * Math.PI * 2) * 0.6 + (a.y - cy0)
    S.b.y = cy + amp * Math.cos(this.phases[1] * Math.PI * 2) * 0.6 + (b.y - cy0)
    S.dist = Math.hypot(S.b.x - S.a.x, S.b.y - S.a.y)
    S.u = u
    S.r = r
    S.dphi = dphi
    S.phase = u < 0.2 ? 'solo' : u < 0.45 ? 'parallel' : u < 0.97 ? 'approach' : 'dance'
    this.trailA.push({ x: S.a.x, y: S.a.y })
    this.trailB.push({ x: S.b.x, y: S.b.y })
    if (this.trailA.length > 54) {
      this.trailA.shift()
      this.trailB.shift()
    }
  }
}

export { wrap01 }
