/**
 * AffectMover: an entity that travels an AUTHORED path (arc-length sampled, never replaced) with the temporal and local
 * behaviour of an AffectProfile. Deterministic (seeded rng + simplex noise) and strictly bounded:
 *  - path speed never exceeds `speedCap()`, its rate of change never exceeds `accelCap()`;
 *  - the rendered point never leaves the authored path by more than `maxOffset()` (normal offsets are clamped, the
 *    tangential anticipation is capped), and it starts / ends exactly on the authored endpoints (offsets taper to 0).
 * Behaviour layers: speed variation + accel-limited speed controller, hesitation (controlled deceleration -> pause with
 * a small backward anticipation -> release), normal-direction oscillation (amplitude grows along the path and with
 * intensity -> happy bursts), fear departures (parabolic excursion, then a brief localized shake), bounded curl-noise
 * deformation of the path along its normal, and relative behavioural phase coupling to another mover (Kuramoto,
 * sync.ts). Applying these to trajectories is a design hypothesis (see profiles.ts).
 *
 * Reduced motion: no oscillation, no departures, no deformation, no hesitation, no anticipation; steady speed.
 * Pure maths: no three / React. Call `advance(dt, ctx)` once per frame.
 */
import { createNoise, type Noise } from '../noise'
import { createRng, type Rng } from '../rng'
import { couplingStrength, kuramotoStep } from '../sync'
import { relational } from '../../engine/relational'
import { ArcPath, buildArcPath, type PathSample } from './path'
import { maxOffset, profileOf, blendProfiles } from './profiles'
import type { AffectName, AffectProfile, AffectSample, AuthoredPath } from './types'

const TAU = Math.PI * 2
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x))
const clamp01 = (x: number) => clamp(x, 0, 1)
const smooth = (x: number) => {
  const t = clamp01(x)
  return t * t * (3 - 2 * t)
}

/** A mover's extended sample: the contract's AffectSample plus the behavioural outputs the narrative / renderers use. */
export interface AffectFrame extends AffectSample {
  /** Behavioural oscillation phase (cycles 0..1; not an electromagnetic phase). */
  phase: number
  /** 0..1 phase locking with the coupled mover (|low-passed unit phase difference|); 0 when uncoupled. */
  coherence: number
  /** 0..1 how far into a fear departure (parabola) the mover is. */
  departing: number
  /** Current shake amplitude (px, signed) during the localized shake after a departure. */
  shake: number
  /** Total offset from the authored path along the normal (px, signed) and along the tangent (px; anticipation). */
  offN: number
  offT: number
  /** Follow mode: remaining arc-length gap to the leader (px; 0 when not following) and whether it is caught up. */
  gap: number
  caughtUp: boolean
  /** True once a non-looping mover has reached the end of its path. */
  finished: boolean
}

/** Minimal view of another mover for phase coupling (an AffectMover satisfies it). */
export interface PhaseSource {
  phase: number
  /** Natural frequency (Hz); default 0.8. */
  omega?: number
  x?: number
  y?: number
}

export interface MoverContext {
  /** 0..1 emotional intensity; defaults to the live `relational.intensity`. */
  intensity?: number
  /** Reduced motion (steady speed, no oscillation / departures / deformation). */
  reduced?: boolean
  /** The other entity to couple behavioural phase with (omit for none). */
  other?: PhaseSource | null
  /** 0..1 extra gain on the profile's coupling (the narrative ramps this to build / break coordination). Default 1. */
  coupling?: number
  /** Freeze time (the host's `paused`). */
  paused?: boolean
}

/**
 * Declarative storyboard cues along an authored path (s = arc-length fraction). They translate a schematic storyboard
 * line into movement: the entity slows near X, hesitates at X, diverges from the path, circles. Never drawn.
 */
export type MotionCue =
  | { kind: 'slow'; s0: number; s1: number; factor: number }
  | { kind: 'hesitate'; s: number; dur?: number }
  | { kind: 'diverge'; s0: number; s1?: number; px: number; side?: 1 | -1 }
  | { kind: 'circle'; s0: number; s1: number; radius: number; hz?: number }

/** Composition anchor from storyboard data (Figma frame px, 1440x900): the path start is placed at (x, y); size = body size. */
export interface Anchor {
  x: number
  y: number
  size?: number
}

export interface MoverOptions {
  path: ArcPath | AuthoredPath | string
  /** Place the path start at this anchor (translates the authored geometry; shape untouched) and set the body size. */
  anchor?: Anchor
  /** Storyboard cues (slow zones, hesitation points, divergence, circling). */
  cues?: MotionCue[]
  profile?: AffectName | AffectProfile
  seed?: number
  /** Starting arc-length fraction. */
  startS?: number
  /** Wrap around a closed path instead of stopping at the end. */
  loop?: boolean
  /** Body size (Figma px) used for the proximity reach of the coupling. Default 120. */
  size?: number
}

export interface FollowOptions {
  /** Snap the follower this many px (arc length) behind the leader now. Omit to keep the current gap. */
  lag?: number
  /** Caught up when the gap is below this (px). Default 24. */
  threshold?: number
  /** Target time (s) to close the gap to the threshold at default settings. Default 4.6 (measured ~5-6 s end to end). */
  seconds?: number
  /** Max closing speed relative to the leader (px/s). Default 150. */
  maxClose?: number
}

const SHAKE_T = 0.7
const SHAKE_HZ = 14
const COUPLING_KMAX = 3
const COHERENCE_TAU = 4

export class AffectMover {
  readonly path: ArcPath
  readonly loop: boolean
  readonly cues: MotionCue[]
  readonly size: number
  private prof: AffectProfile
  private from: AffectProfile | null = null
  private blend = 1
  private blendDur = 0
  private readonly rng: Rng
  private readonly noise: Noise
  private defNoise: Noise
  readonly seed: number

  private travel = 0
  private v = 0
  private t = 0
  private th: number
  private readonly detune: number
  private ant = 0
  private lastCoh = 0
  private zc = 0
  private zs = 0

  private hes = { ph: 0, t: 0, dur: 0, dec: 0, h: 0, cool: 1.5 }
  private dep = { ph: 0, t: 0, side: 1, cool: 2, shake: 0 }

  private leader: AffectMover | null = null
  private fo: Required<Omit<FollowOptions, 'lag'>> & { k: number } = { threshold: 24, seconds: 4.6, maxClose: 150, k: 0.5 }
  private caught = false

  private readonly smp: PathSample = { x: 0, y: 0, tx: 1, ty: 0, curvature: 0 }
  private readonly out: AffectFrame = {
    x: 0, y: 0, tx: 1, ty: 0, s: 0, speed: 0, curvature: 0, hesitation: 0,
    phase: 0, coherence: 0, departing: 0, shake: 0, offN: 0, offT: 0, gap: 0, caughtUp: false, finished: false,
  }

  constructor(o: MoverOptions) {
    let path = o.path instanceof ArcPath ? o.path : buildArcPath(o.path)
    if (o.anchor) {
      const a = path.sampleLength(0)
      path = new ArcPath(path.segs, { x: o.anchor.x - a.x, y: o.anchor.y - a.y })
    }
    this.path = path
    this.cues = o.cues ?? []
    this.loop = !!o.loop && this.path.closed
    this.size = o.anchor?.size ?? o.size ?? 120
    this.seed = o.seed ?? 1
    this.rng = createRng(this.seed)
    this.noise = createNoise(this.seed)
    this.defNoise = createNoise(this.seed ^ 0x51ed)
    this.prof = typeof o.profile === 'object' ? { ...o.profile } : profileOf(o.profile ?? 'neutral')
    this.th = this.rng.next()
    this.detune = this.rng.range(-0.12, 0.12)
    this.travel = clamp01(o.startS ?? 0) * this.path.length
    this.compose(0, 0.5, false)
  }

  /* -------------------------------------------------------------- public state */

  get profile(): AffectProfile {
    return this.prof
  }
  /** Behavioural phase (cycles). */
  get phase(): number {
    return this.th
  }
  /** Natural frequency (Hz) including this mover's seeded detuning. */
  get omega(): number {
    return Math.max(0.05, this.prof.osc.freq || 0.4) * (1 + this.detune)
  }
  get x(): number {
    return this.out.x
  }
  get y(): number {
    return this.out.y
  }
  /** Arc-length position (px, unwrapped travel). */
  get distance(): number {
    return this.travel
  }
  get speed(): number {
    return this.v
  }
  get frame(): Readonly<AffectFrame> {
    return this.out
  }

  /** Hard bounds the tests (and consumers) can rely on. */
  speedCap(): number {
    const p = this.prof
    return p.speed * (1 + p.speedVar) * 1.15 + (this.leader ? this.fo.maxClose : 0)
  }
  accelCap(): number {
    return this.prof.accel * (this.leader ? 1.5 : 1)
  }
  /** Max displacement from the authored path (px), over the current and any profile being blended from. */
  maxOffset(): number {
    return Math.max(maxOffset(this.prof), this.from ? maxOffset(this.from) : 0) + this.cueExtra()
  }
  private cueExtra(): number {
    let e = 0
    for (const c of this.cues) e += c.kind === 'diverge' ? Math.abs(c.px) : c.kind === 'circle' ? 2 * c.radius : 0
    return e
  }

  /* -------------------------------------------------------------- control */

  /** Switch profile; with `seconds` > 0 the parameters blend smoothly (gradual restoration, no jumps). */
  setProfile(p: AffectName | AffectProfile, seconds = 0): void {
    const next = typeof p === 'object' ? { ...p } : profileOf(p)
    if (seconds > 0) {
      this.from = this.prof
      this.blend = 0
      this.blendDur = seconds
    } else {
      this.from = null
      this.blend = 1
    }
    this.target = next
    if (seconds <= 0) this.prof = next
  }
  private target: AffectProfile | null = null

  /** Jump to an arc-length fraction (keeps speed 0 and cancels hesitation / departures). */
  seek(s: number): void {
    this.travel = clamp01(s) * this.path.length
    this.v = 0
    this.hes.ph = 0
    this.hes.h = 0
    this.dep.ph = 0
    this.ant = 0
    this.compose(0, 0.5, false)
  }

  /**
   * "Following" mode: run the leader's authored path with a catch-up controller. Advance the leader BEFORE the follower
   * each frame. The follower matches the leader's speed plus a closing speed proportional to the gap (exponential, capped
   * by `maxClose`), so it reports `caughtUp` after about 5-6 s from the default 320 px lag. The follower keeps its own
   * profile's oscillation / deformation; its pauses are suppressed so the catch-up stays readable.
   */
  follow(leader: AffectMover, o: FollowOptions = {}): void {
    this.leader = leader
    if (o.lag !== undefined) this.travel = Math.max(0, leader.travel - o.lag)
    const threshold = o.threshold ?? 24
    const seconds = o.seconds ?? 4.6
    const gap0 = Math.max(0, leader.travel - this.travel)
    this.fo = { threshold, seconds, maxClose: o.maxClose ?? 150, k: Math.log(Math.max(1.5, gap0 / threshold)) / Math.max(0.5, seconds) }
    this.defNoise = leader.defNoise // share the path deformation so both bodies deform the same authored line
    this.caught = gap0 <= threshold
    this.hes.ph = 0
    this.hes.h = 0
  }
  unfollow(): void {
    this.leader = null
    this.caught = false
  }
  get following(): boolean {
    return this.leader !== null
  }
  get caughtUp(): boolean {
    return this.caught
  }

  /* -------------------------------------------------------------- stepping */

  /** Advance by dt (s, clamped to 0.1) and return the sample (the returned object is reused: copy what you keep). */
  advance(dtIn: number, ctx: MoverContext = {}): AffectFrame {
    const dt = clamp(dtIn, 0, 0.1)
    const reduced = !!ctx.reduced
    const I = clamp01(ctx.intensity ?? relational.intensity)
    if (dt > 0 && !ctx.paused) {
      this.t += dt
      this.stepBlend(dt)
      this.stepBehaviour(dt, I, reduced)
      this.stepSpeed(dt, I, reduced)
      this.stepPhase(dt, ctx)
    }
    return this.compose(I, ctx.coupling ?? 1, reduced)
  }

  private stepBlend(dt: number): void {
    if (this.blend >= 1 || !this.from || !this.target) return
    this.blend = Math.min(1, this.blend + dt / this.blendDur)
    this.prof = this.blend >= 1 ? this.target : blendProfiles(this.from, this.target, smooth(this.blend))
    if (this.blend >= 1) {
      this.from = null
      this.target = null
    }
  }

  private stepBehaviour(dt: number, I: number, reduced: boolean): void {
    const p = this.prof
    const h = this.hes
    const d = this.dep
    if (reduced) {
      h.ph = 0
      h.h = 0
      d.ph = 0
      this.ant = 0
      return
    }
    const ia = 0.35 + 0.65 * I
    const remaining = this.loop ? Infinity : this.path.length - this.travel
    const canStart = remaining > 60 && !this.leader
    // ---- hesitation: controlled deceleration -> pause (small backward anticipation near its end) -> release
    h.cool -= dt
    if (h.ph === 0) {
      if (canStart && d.ph === 0 && h.cool <= 0 && p.hesitate.rate > 0 && this.rng.next() < 1 - Math.exp(-p.hesitate.rate * ia * dt)) {
        h.ph = 1
        h.t = 0
        h.dec = Math.max(0.1, p.hesitate.decel) * this.rng.range(0.8, 1.2)
        h.dur = Math.max(0.1, p.hesitate.dur) * (0.6 + 0.8 * this.rng.skewed())
      }
    } else if (h.ph === 1) {
      h.t += dt
      h.h = smooth(h.t / h.dec)
      if (h.t >= h.dec) {
        h.ph = 2
        h.t = 0
      }
    } else if (h.ph === 2) {
      h.t += dt
      h.h = 1
      if (h.t >= h.dur) {
        h.ph = 3
        h.t = 0
      }
    } else {
      h.t += dt
      h.h = 1 - smooth(h.t / 0.6)
      if (h.t >= 0.6) {
        h.ph = 0
        h.h = 0
        h.cool = 1 + this.rng.next() * 1.5
      }
    }
    const antT = h.ph === 2 && h.t > h.dur * 0.65 ? -p.anticipation * ia : 0
    this.ant += (antT - this.ant) * (1 - Math.exp(-8 * dt))
    // ---- fear departures
    d.cool -= dt
    if (d.ph === 0) {
      if (canStart && h.ph === 0 && d.cool <= 0 && p.departure.rate > 0 && this.rng.next() < 1 - Math.exp(-p.departure.rate * ia * dt)) {
        d.ph = 1
        d.t = 0
        d.side = this.rng.chance(0.5) ? 1 : -1
      }
    } else if (d.ph === 1) {
      d.t += dt
      if (d.t >= Math.max(0.2, p.departure.dur)) {
        d.ph = 2
        d.t = 0
        d.side = this.rng.chance(0.5) ? 1 : -1
      }
    } else {
      d.t += dt
      if (d.t >= SHAKE_T) {
        d.ph = 0
        d.cool = 2 + this.rng.next() * 2
      }
    }
  }

  private stepSpeed(dt: number, I: number, reduced: boolean): void {
    const p = this.prof
    const L = this.path.length
    const aCap = this.accelCap()
    let vT: number
    if (this.leader) {
      const lead = this.leader
      const gap = lead.travel - this.travel
      const close = clamp(this.fo.k * gap, -this.fo.maxClose, this.fo.maxClose)
      vT = Math.max(0, lead.v + close)
      const thr = this.fo.threshold
      if (gap <= thr) this.caught = true
      else if (gap > thr * 1.8) this.caught = false
    } else if (reduced) {
      vT = p.speed
    } else {
      const f = Math.min(2, 0.25 + (0.12 * p.accel) / Math.max(1, p.speed))
      const g = 0.85 + 0.3 * I
      vT = p.speed * g * (1 + p.speedVar * this.noise.n2(this.t * f, 7.3)) * (1 - 0.97 * this.hes.h)
      if (this.dep.ph === 1) vT *= 1.2
    }
    if (!this.leader) vT *= this.slowFactor(L > 0 ? this.travel / L : 0)
    vT = clamp(vT, 0, this.speedCap())
    if (!this.loop) {
      const rem = L - this.travel
      vT = rem <= 0 ? 0 : Math.min(vT, Math.sqrt(2 * aCap * 0.7 * rem) + 4)
    }
    this.v += clamp(vT - this.v, -aCap * dt, aCap * dt)
    const prevTravel = this.travel
    this.travel += this.v * dt
    if (!reduced && !this.leader) this.cueHesitation(prevTravel, this.travel)
    if (!this.loop && this.travel >= L) this.travel = L
  }

  private slowFactor(s: number): number {
    let f = 1
    for (const c of this.cues) {
      if (c.kind !== 'slow' || s < c.s0 || s > c.s1) continue
      const u = (s - c.s0) / Math.max(1e-6, c.s1 - c.s0)
      f *= 1 - (1 - c.factor) * smooth(u / 0.25) * smooth((1 - u) / 0.25)
    }
    return f
  }

  private cueHesitation(a: number, b: number): void {
    const L = this.path.length
    for (const c of this.cues) {
      if (c.kind !== 'hesitate') continue
      const at = c.s * L
      if (a < at && b >= at && this.hes.ph === 0) {
        this.hes.ph = 1
        this.hes.t = 0
        this.hes.dec = Math.max(0.1, this.prof.hesitate.decel || 0.5)
        this.hes.dur = c.dur ?? Math.max(0.6, this.prof.hesitate.dur)
      }
    }
  }

  private stepPhase(dt: number, ctx: MoverContext): void {
    const o = ctx.other
    const w = this.omega
    if (!o) {
      this.th = (this.th + w * dt) % 1
      this.zc *= Math.exp(-dt / COHERENCE_TAU)
      this.zs *= Math.exp(-dt / COHERENCE_TAU)
      return
    }
    const dist = o.x !== undefined && o.y !== undefined ? Math.hypot(o.x - this.out.x, o.y - this.out.y) : 0
    const K = couplingStrength(dist, this.size, clamp01(this.prof.coupling * (ctx.coupling ?? 1)), COUPLING_KMAX)
    const ph = [this.th, o.phase]
    kuramotoStep(ph, [w, o.omega ?? 0.8], (i) => (i === 0 ? K : 0), dt)
    this.th = ph[0]
    // phase locking: low-passed unit vector of the phase difference; |z| ~ 1 locked, ~ 0 drifting
    const a = TAU * (o.phase - this.th)
    const k = 1 - Math.exp(-dt / COHERENCE_TAU)
    this.zc += (Math.cos(a) - this.zc) * k
    this.zs += (Math.sin(a) - this.zs) * k
    this.lastCoh = Math.hypot(this.zc, this.zs)
  }

  private compose(I: number, couple: number, reduced: boolean): AffectFrame {
    void couple
    const p = this.prof
    const L = this.path.length
    const dist = this.loop && L > 0 ? ((this.travel % L) + L) % L : Math.min(this.travel, L)
    const s = L > 0 ? dist / L : 0
    const q = this.path.sampleLength(dist, this.smp)
    const nx = -q.ty
    const ny = q.tx
    let offN = 0
    let offT = 0
    let shake = 0
    let departing = 0
    if (!reduced) {
      const ia = 0.35 + 0.65 * I
      const env = this.loop ? 1 : Math.min(smooth(dist / 30), smooth((L - dist) / 30))
      // normal oscillation (amplitude grows along the path and with intensity -> wave to bursts)
      if (p.osc.amp > 0) offN += p.osc.amp * (1 + p.osc.growth * s) * ia * Math.sin(TAU * this.th) * env
      // fear: parabolic departure then a brief localized shake
      const d = this.dep
      if (d.ph === 1) {
        const u = clamp01(d.t / Math.max(0.2, p.departure.dur))
        departing = 4 * u * (1 - u)
        offN += d.side * p.departure.height * (0.6 + 0.4 * I) * departing * env
      } else if (d.ph === 2) {
        const e = 1 - d.t / SHAKE_T
        shake = d.side * p.departure.shake * e * e * Math.sin(TAU * SHAKE_HZ * d.t)
        offN += shake * env
      }
      // bounded local deformation of the path itself: curl noise sampled at the AUTHORED point, projected on the normal
      if (p.deform.amp > 0) {
        const c = this.defNoise.curl2(q.x / p.deform.scale, q.y / p.deform.scale, this.t * 0.12)
        offN += p.deform.amp * Math.tanh(c.x * nx + c.y * ny) * (0.3 + 0.7 * I) * env
      }
      const capN = p.osc.amp * (1 + p.osc.growth) + p.departure.height + p.departure.shake + p.deform.amp
      offN = clamp(offN, -capN, capN)
      offT = clamp(this.ant * env, -p.anticipation, p.anticipation)
    }
    let cx = 0
    let cy = 0
    for (const c of this.cues) {
      if (c.kind === 'diverge') {
        const w = smooth((s - c.s0) / Math.max(1e-6, (c.s1 ?? 1) - c.s0))
        cx += nx * (c.side ?? 1) * c.px * w
        cy += ny * (c.side ?? 1) * c.px * w
      } else if (c.kind === 'circle' && !reduced && s >= c.s0 && s <= c.s1) {
        const u = (s - c.s0) / Math.max(1e-6, c.s1 - c.s0)
        const b = smooth(u / 0.2) * smooth((1 - u) / 0.2)
        const a = TAU * (c.hz ?? 0.5) * this.t
        cx += c.radius * b * (Math.cos(a) - 1)
        cy += c.radius * b * Math.sin(a)
      }
    }
    const o = this.out
    o.x = q.x + nx * offN + q.tx * offT + cx
    o.y = q.y + ny * offN + q.ty * offT + cy
    o.tx = q.tx
    o.ty = q.ty
    o.s = s
    o.speed = this.v
    o.curvature = q.curvature
    o.hesitation = this.hes.h
    o.phase = this.th
    o.coherence = this.lastCoh
    o.departing = departing
    o.shake = shake
    o.offN = offN
    o.offT = offT
    o.gap = this.leader ? Math.max(0, this.leader.travel - this.travel) : 0
    o.caughtUp = this.caught
    o.finished = !this.loop && L - this.travel <= 1e-6 && this.v < 0.5
    return o
  }
}

/* ------------------------------------------------------------------ camera tracking (GlowLab TRK) */

/** GlowLab's TRK spring: critically damped, natural frequency 4.2 rad/s (reference/glowlab-prototype.html). */
export const TRK_OMEGA = 4.2

export interface TrackingOptions {
  /** Spring natural frequency (rad/s). Default TRK_OMEGA. */
  omega?: number
  /** Look-ahead (s of travel along the tangent) added to the target. Default 0.25. */
  lead?: number
  /** Max camera pan away from the frame centre (px) so the tracking stays subtle. Default 110. */
  maxPan?: number
  /** Frame centre (Figma px). Default 720, 450. */
  centre?: { x: number; y: number }
}

/**
 * Camera tracking helper: a critically damped spring follows a mover (GlowLab TRK style) and yields a bounded pan
 * (translate the scene by `-pan`). It NEVER zooms and is independent of the heartbeat: camera zoom pulsation belongs to
 * `heartbeat` in Host; this only pans. Reduced motion: no pan.
 */
export class TrackingCamera {
  private readonly sx: { x: number; v: number } = { x: 0, v: 0 }
  private readonly sy: { x: number; v: number } = { x: 0, v: 0 }
  private readonly cfg: { stiffness: number; damping: number }
  private init = false
  /** Output: pan to subtract from scene positions (px), bounded by maxPan. */
  readonly pan = { x: 0, y: 0 }
  private readonly o: Required<Omit<TrackingOptions, 'omega'>>

  constructor(opts: TrackingOptions = {}) {
    const w = opts.omega ?? TRK_OMEGA
    this.cfg = { stiffness: w * w, damping: 2 * w }
    this.o = { lead: opts.lead ?? 0.25, maxPan: opts.maxPan ?? 110, centre: opts.centre ?? { x: 720, y: 450 } }
  }

  /** Follow a mover frame; returns the (reused) pan. */
  step(dt: number, f: Pick<AffectSample, 'x' | 'y' | 'tx' | 'ty' | 'speed'>, reduced = false): { x: number; y: number } {
    if (reduced) {
      this.pan.x = 0
      this.pan.y = 0
      this.init = false
      return this.pan
    }
    const tx = f.x + f.tx * f.speed * this.o.lead
    const ty = f.y + f.ty * f.speed * this.o.lead
    if (!this.init) {
      this.sx.x = tx
      this.sy.x = ty
      this.sx.v = 0
      this.sy.v = 0
      this.init = true
    }
    const h = clamp(dt, 0, 0.1)
    stepCritical(this.sx, tx, this.cfg, h)
    stepCritical(this.sy, ty, this.cfg, h)
    const px = this.sx.x - this.o.centre.x
    const py = this.sy.x - this.o.centre.y
    const m = Math.hypot(px, py)
    const k = m > this.o.maxPan ? this.o.maxPan / m : 1
    this.pan.x = px * k
    this.pan.y = py * k
    return this.pan
  }
}

/** Semi-implicit sub-stepped spring (stable for any dt <= 0.1). */
function stepCritical(s: { x: number; v: number }, target: number, cfg: { stiffness: number; damping: number }, dt: number): void {
  const n = Math.max(1, Math.ceil(dt / (1 / 240)))
  const h = dt / n
  for (let i = 0; i < n; i++) {
    s.v += (cfg.stiffness * (target - s.x) - cfg.damping * s.v) * h
    s.x += s.v * h
  }
}

/** One-liner: drive an entity along an original authored path with a profile, anchored and cued from storyboard data. */
export function createEntityMover(path: AuthoredPath | string | ArcPath, profile: AffectName | AffectProfile, opts: Omit<MoverOptions, 'path' | 'profile'> = {}): AffectMover {
  return new AffectMover({ ...opts, path, profile })
}
