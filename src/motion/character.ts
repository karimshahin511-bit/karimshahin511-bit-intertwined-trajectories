/**
 * CharacterMotion: composes every organic layer for one character into a per-frame pose.
 * Pure (no three, no React): feed it dt + the world, read the output. Deterministic for a given seed and frame sequence,
 * frame-rate independent (springs are closed form, everything else is dt-integrated), and honours reduced motion + pause.
 *
 * Layers: asymmetric breath (+ phase sync) -> noise idle drift / hop / jitter -> gaze with saccades + head lean ->
 * blink (singles + doubles) -> squash & stretch from velocity (volume preserving) + impact settle -> state-change
 * anticipation and release -> autonomy offset.
 */
import { AutonomyAgent, userIdleSeconds, type Neighbour } from './autonomy'
import { easeInOutSine, smoothstep } from './easing'
import { createNoise, type Noise } from './noise'
import { DragLag } from './secondary'
import { createRng, type Rng } from './rng'
import { nearestOther, stageEntries, type CharacterKind, type StageEntry } from './registry'
import { signatureFor, type Signature } from './signatures'
import { damp, Spring, Spring2, springFromHz, type SpringConfig } from './spring'
import { connectionOf, couplingStrength, stepPhases, type PhaseSet } from './sync'
import type { ProximitySource } from './contour'

export interface MotionFlags {
  breath: boolean
  gaze: boolean
  blink: boolean
  squash: boolean
  autonomy: boolean
}

export interface MotionFrame {
  dt: number
  /** Sprite home position (Figma px, y down) and velocity (px/s). */
  x: number
  y: number
  vx: number
  vy: number
  size: number
  /** 0..1 visibility (alpha). */
  presence: number
  reduced: boolean
  paused: boolean
  pointer: { x: number; y: number; seen: boolean; down: boolean }
  /** Seconds since the last user input. */
  idle: number
  forcedGaze: { x: number; y: number } | null
  stateKey: string
  flags: MotionFlags
  /** Optional breath multiplier from look.breath (1 default). */
  breathMul?: number
  /** Extra Kuramoto coupling (rad/s) pushed by a scene (the soul flight's approach). */
  syncBoost?: number
  /** Overrides the emotional eye squint (0 shut .. 1 neutral .. 1.15 wide); null = from the state. */
  squint?: number | null
}

export interface MotionOut {
  /** Offset in Figma px, y down. */
  ox: number
  oy: number
  /** Root rotation (radians, y-up convention: positive = counter-clockwise). */
  rot: number
  /** Uniform scale (breath + pose). */
  uni: number
  /** Axis-aligned vertical squash scales. */
  vsx: number
  vsy: number
  /** Oriented velocity stretch: scale `along` the `angle`, `perp` across. along * perp = 1. */
  along: number
  perp: number
  angle: number
  /** Glow / alpha multiplier. */
  glow: number
  /** Eye look, -1..1 (x right, y up). */
  gx: number
  gy: number
  /** Eyelid closure 0 (open) .. 1 (shut), including droop. */
  lid: number
  /** 0..1 breath amount and cycle phase. */
  breath: number
  phase: number
  /** Eye emotion: eye height factor (1 neutral, < 1 squint / sad, > 1 wide) and the glow-pulse / eye-sway phases (cycles). */
  squint: number
  pulse: number
  eyePhase: number
  /** Follow-through lean: shear of the body along x per unit height (springs past the gaze direction and settles). */
  shear: number
  /** Kuramoto coupling currently acting on this body (rad/s) and the neighbour's phase offset (cycles, -.5..5). */
  coupling: number
  /** Proximity micro-deformation sources (bulge toward / dent away from nearby bodies and the pointer). */
  prox: ProximitySource[]
}

export const newOut = (): MotionOut => ({ ox: 0, oy: 0, rot: 0, uni: 1, vsx: 1, vsy: 1, along: 1, perp: 1, angle: 0, glow: 1, gx: 0, gy: 0, lid: 0, breath: 0, phase: 0, squint: 1, pulse: 0, eyePhase: 0, shear: 0, coupling: 0, prox: [] })

/* ---------- breath ---------- */

/** Asymmetric breath curve over phase 0..1 (inhale first, `inFrac` of the cycle). Smooth at both turning points. */
export function breathCurve(phase: number, inFrac: number): number {
  const p = phase - Math.floor(phase)
  if (p < inFrac) return easeInOutSine(Math.pow(p / inFrac, 0.85))
  return 1 - easeInOutSine(Math.pow((p - inFrac) / (1 - inFrac), 1.2))
}

/* ---------- blink ---------- */

const CLOSE_S = 0.075
const HOLD_S = 0.025
const OPEN_S = 0.14
const DOUBLE_GAP_S = 0.12

/** Natural blinking: skewed random intervals, occasional double blinks, fast close / slower open. */
export class BlinkController {
  closure = 0
  private state: 'wait' | 'blink' | 'gap' = 'wait'
  private next: number
  private t = 0
  private gap = 0
  private double = false
  private rng: Rng
  constructor(rng: Rng, interval: [number, number] = [2.8, 6]) {
    this.rng = rng
    this.next = this.pick(interval)
  }
  private pick([a, b]: [number, number]): number {
    return a + (b - a) * this.rng.skewed()
  }
  /** Force a blink now (ignored mid-blink). */
  trigger(): void {
    if (this.state === 'wait') this.next = 0
  }
  update(dt: number, interval: [number, number], speed: number, doubleChance: number, enabled: boolean): number {
    if (this.state === 'wait') {
      if (enabled) this.next -= dt
      if (this.next <= 0 && enabled) {
        this.state = 'blink'
        this.t = 0
        this.double = this.rng.chance(doubleChance)
      }
    }
    if (this.state === 'gap') {
      this.gap -= dt
      if (this.gap <= 0) {
        this.state = 'blink'
        this.t = 0
      }
    }
    if (this.state === 'blink') {
      this.t += dt * speed
      const t = this.t
      this.closure = t < CLOSE_S ? smoothstep(t / CLOSE_S) : t < CLOSE_S + HOLD_S ? 1 : 1 - smoothstep((t - CLOSE_S - HOLD_S) / OPEN_S)
      if (t >= CLOSE_S + HOLD_S + OPEN_S) {
        this.closure = 0
        if (this.double) {
          this.double = false
          this.state = 'gap'
          this.gap = DOUBLE_GAP_S
        } else {
          this.state = 'wait'
          this.next = this.pick(interval)
        }
      }
    } else this.closure = 0
    return this.closure
  }
}

/* ---------- character ---------- */

type GazeMode = 'rest' | 'pointer' | 'partner' | 'random' | 'down' | 'forced'

const SACCADE: SpringConfig = springFromHz(7, 0.85)
const GAZE_RANGE = 500

export class CharacterMotion {
  readonly out: MotionOut = newOut()
  readonly agent: AutonomyAgent
  readonly blinkC: BlinkController
  private readonly rng: Rng
  private readonly noise: Noise
  private readonly seedF: number
  private t = 0
  private sig: Signature
  private key = ''
  private init = false
  // breath
  private phase: number
  private cycleScale = 1
  // smoothed signature numbers
  private amp = { breath: 0.035, glow: 0.1, idle: 2.2, jitter: 0, hop: 0, hesit: 0 }
  // pose springs
  private readonly sink = new Spring(0, springFromHz(1.4, 1))
  private readonly compress = new Spring(0, springFromHz(1.6, 1))
  private readonly scaleS = new Spring(1, springFromHz(1.8, 0.9))
  private readonly leanS = new Spring(0, springFromHz(1.8, 0.7))
  // transition (anticipation / release)
  private wind = 0
  private windFor: Signature | null = null
  private readonly crush = new Spring(0, springFromHz(3.4, 0.3))
  private readonly lift = new Spring(0, springFromHz(3, 0.32))
  private readonly tiltK = new Spring(0, springFromHz(2.8, 0.3))
  private shiver = 0
  // squash/stretch
  private vf = { x: 0, y: 0 }
  private stretch = 0
  private peak = 0
  private peakAngle = 0
  private lastAngle = 0
  private readonly impact = new Spring(0, springFromHz(3.4, 0.22))
  private readonly vq = new Spring(0, springFromHz(3, 0.28))
  private hopT = 0
  // rotation follow-through
  private readonly rotS = new Spring(0, springFromHz(2.6, 0.45))
  private readonly lag = new DragLag(12)
  private readonly lagOut = { x: 0, y: 0 }
  // gaze
  private gMode: GazeMode = 'rest'
  private gNext = 0.6
  private gTx = 0
  private gTy = 0
  private readonly gaze = new Spring2(0, 0, SACCADE)
  private readonly leanDir = new Spring(0, springFromHz(1.5, 1))
  private noticeId: number | null = null
  private noticeUntil = 0
  // eye emotion, lean, sigh (GlowLab: squint / lean / sigh springs)
  private readonly squintS = new Spring(1, springFromHz(1.9, 0.6))
  private readonly shearS = new Spring(0, springFromHz(1, 0.52))
  private sighV = 0
  private readonly ph: PhaseSet
  private readonly proxOut: ProximitySource[] = [
    { dx: 0, dy: 0, strength: 0, sign: 1 },
    { dx: 0, dy: 0, strength: 0, sign: 1 },
    { dx: 0, dy: 0, strength: 0, sign: 1 },
    { dx: 0, dy: 0, strength: 0, sign: 1 },
  ]
  // registry
  self: StageEntry | null = null

  readonly kind: CharacterKind
  constructor(kind: CharacterKind, seed = 1, stateKey = '') {
    this.kind = kind
    this.rng = createRng(seed * 2654435761)
    this.noise = createNoise(seed)
    this.seedF = (seed % 211) * 1.37
    this.sig = signatureFor(kind, stateKey)
    this.key = stateKey
    this.phase = this.rng.next()
    this.ph = { breath: this.phase, pulse: this.rng.next(), eye: this.rng.next() }
    this.agent = new AutonomyAgent({ seed: seed + 17 })
    this.blinkC = new BlinkController(this.rng, [2.8, 6])
    this.syncAmps(1e6)
  }

  /** Vertical squash kick (positive = squash flatter, then rebound). */
  impulse(strength: number): void {
    this.vq.impulse(strength * 6)
  }
  blink(): void {
    this.blinkC.trigger()
  }
  /** A sigh: the body sinks and widens, then settles (GlowLab "Really lonely..."). */
  sigh(strength = 1): void {
    this.sighV = Math.max(this.sighV, strength)
  }
  /** Current Kuramoto phases (cycles). */
  get phases(): Readonly<PhaseSet> {
    return this.ph
  }

  private syncAmps(dt: number): void {
    const s = this.sig
    const a = this.amp
    const r = dt > 1e5 ? 1e6 : 3
    a.breath = damp(a.breath, s.breathScale, r, Math.min(dt, 1e6))
    a.glow = damp(a.glow, s.glowSwing, r, Math.min(dt, 1e6))
    a.idle = damp(a.idle, s.idleAmp, r, Math.min(dt, 1e6))
    a.jitter = damp(a.jitter, s.jitter, r * 2, Math.min(dt, 1e6))
    a.hop = damp(a.hop, s.hop, r * 1.5, Math.min(dt, 1e6))
    a.hesit = damp(a.hesit, s.hesitancy, r, Math.min(dt, 1e6))
  }

  /** The state changed: wind up (anticipation), then release with organic overshoot. */
  private onStateChange(next: Signature): void {
    this.wind = next.windUp
    this.windFor = next
    const S = 1
    // anticipation: a small counter-move (crouch before a pop, a rise before a sink)
    const dir = next.release === 'sink' ? -1 : 1
    this.crush.cfg = springFromHz(5.5, 0.9)
    this.crush.to(next.windSquash * dir)
    this.lift.cfg = springFromHz(5.5, 0.9)
    this.lift.to(next.windSquash * 40 * dir * S)
  }

  private release(next: Signature): void {
    this.crush.cfg = next.release === 'sink' ? springFromHz(1.3, 1) : springFromHz(3.6, 0.3)
    this.lift.cfg = next.release === 'sink' ? springFromHz(1.3, 1) : springFromHz(3.2, 0.32)
    this.crush.to(0)
    this.lift.to(0)
    switch (next.release) {
      case 'pop':
        this.crush.impulse(-3.2)
        this.lift.impulse(-170)
        break
      case 'lean':
        this.tiltK.impulse(-2.4)
        this.lift.impulse(-45)
        break
      case 'shiver':
        this.shiver = 1
        this.crush.impulse(-1)
        break
      case 'sink':
        this.crush.impulse(0.55)
        this.lift.impulse(40)
        break
      default:
        this.crush.impulse(-0.9)
    }
  }

  update(f: MotionFrame): MotionOut {
    const out = this.out
    const dt = f.paused ? 0 : Math.min(f.dt, 0.1)
    const reduced = f.reduced
    const S = f.size / 128
    this.t += dt

    // ----- state change
    if (f.stateKey !== this.key || !this.init) {
      const next = signatureFor(this.kind, f.stateKey)
      const had = this.init && this.key !== ''
      this.sig = next
      this.key = f.stateKey
      if (had && !reduced && f.presence > 0.2) this.onStateChange(next)
      if (!this.init) this.syncAmps(1e6)
      this.init = true
    }
    const sig = this.sig
    if (dt > 0) this.syncAmps(dt)
    if (this.wind > 0) {
      this.wind -= dt
      if (this.wind <= 0 && this.windFor) {
        this.release(this.windFor)
        this.windFor = null
      }
    }

    // ----- registry presence / neighbours
    const me = this.self
    if (me) {
      me.x = f.x
      me.y = f.y
      me.size = f.size
      me.presence = f.presence
      me.stateKey = f.stateKey
    }
    const neighbours: Neighbour[] = []
    let partnerEntry: StageEntry | null = null
    if (me) {
      for (const e of stageEntries()) {
        if (e === me || e.presence < 0.3) continue
        neighbours.push({ id: e.id, dx: e.x - f.x, dy: e.y - f.y, presence: e.presence })
      }
      partnerEntry = nearestOther(me, this.kind === 'pet' ? ['partner', 'other'] : ['pet'])
    }

    // ----- breath + pulse + eye sway: Kuramoto coupling to the nearest relevant body (rises with proximity and connection)
    const inFrac = sig.breathIn / (sig.breathIn + sig.breathOut)
    let kCoupling = 0
    if (dt > 0) {
      const period = (sig.breathIn + sig.breathOut) * this.cycleScale
      let nb: PhaseSet | null = null
      if (partnerEntry && partnerEntry.presence > 0.3) {
        const dist = Math.hypot(partnerEntry.x - f.x, partnerEntry.y - f.y)
        const conn = (connectionOf(this.key) + connectionOf(partnerEntry.stateKey)) / 2
        const willing = sig.sync > 0 || this.kind === 'pet' || (partnerEntry.stateKey === 'connected' || partnerEntry.stateKey === 'pulse')
        kCoupling = (willing ? couplingStrength(dist, f.size, conn) : 0) + (f.syncBoost ?? 0)
        nb = { breath: partnerEntry.phase, pulse: partnerEntry.pulse, eye: partnerEntry.eye }
      }
      const prev = this.ph.breath
      stepPhases(this.ph, 1 / period, nb, kCoupling, dt)
      if (this.ph.breath < prev) this.cycleScale = 1 + (this.rng.next() - 0.5) * 0.14
      this.phase = this.ph.breath
    }
    out.coupling = kCoupling
    out.pulse = this.ph.pulse
    out.eyePhase = this.ph.eye
    const amount = breathCurve(this.phase, inFrac)
    out.breath = amount
    out.phase = this.phase
    const bAmp = f.flags.breath ? this.amp.breath * (f.breathMul ?? 1) : 0
    out.glow = f.flags.breath ? 1 - (reduced ? Math.max(0.15, this.amp.glow) : this.amp.glow) * (1 - amount) : 1
    // the glow pulse rides its own (couplable) oscillator: two bodies that sync visibly shimmer together
    if (f.flags.breath && !reduced) out.glow *= 1 + 0.035 * Math.sin(this.ph.pulse * Math.PI * 2) * Math.min(1, 0.4 + this.amp.glow * 4)
    if (me) {
      me.breath = amount
      me.phase = this.phase
      me.pulse = this.ph.pulse
      me.eye = this.ph.eye
    }

    // ----- pose springs (static signature pose)
    this.sink.to(reduced ? 0 : sig.sink)
    this.compress.to(sig.compress * (reduced ? 0.6 : 1))
    this.scaleS.to(sig.scale)
    this.leanS.to(reduced ? 0 : sig.lean)
    if (dt > 0) {
      this.sink.step(dt)
      this.compress.step(dt)
      this.scaleS.step(dt)
      this.leanS.step(dt)
      this.crush.step(dt)
      this.lift.step(dt)
      this.tiltK.step(dt)
      this.vq.step(dt)
      this.impact.step(dt)
      this.shiver *= Math.exp(-4.5 * dt)
    }

    if (reduced) {
      // keep the state legible (opacity glow + static pose), drop all translation and dynamic scale
      out.ox = out.oy = 0
      out.rot = 0
      out.uni = this.scaleS.x
      out.vsx = 1 + this.compress.x * 0.3
      out.vsy = 1 - this.compress.x
      out.along = out.perp = 1
      out.gx = out.gy = 0
      out.lid = 0
      out.shear = 0
      out.prox = []
      this.squintS.x = this.squintS.target = f.squint ?? this.squintFromSignature(sig)
      this.squintS.v = 0
      out.squint = this.squintS.x
      this.agent.update(dt, { idle: 0, speed: 0, reduced: true, paused: f.paused, sig, homeX: f.x, homeY: f.y, size: f.size, neighbours })
      return out
    }

    // ----- idle drift (noise, never a bare sine), hesitancy gates it into start / stop bursts
    const t = this.t
    const sp = sig.idleSpeed
    let idleGate = 1
    if (this.amp.hesit > 0.02) idleGate = 1 - this.amp.hesit + this.amp.hesit * smoothstep((this.noise.n2(t * 0.23 + this.seedF, 71) + 0.2) / 0.7)
    let ox = this.noise.fbm2(t * sp + this.seedF, 0.5) * this.amp.idle * 1.6 * S * idleGate
    let oy = this.noise.fbm2(t * sp * 0.9 + 13.1, this.seedF + 7) * this.amp.idle * 1.2 * S * idleGate
    let rot = this.noise.n2(t * sp * 1.3 + 3.3, this.seedF) * sig.idleTilt
    // breath lifts the body a hair on the inhale
    oy -= amount * bAmp * 40 * S * 0.35

    // ----- hop (excited): crouch, launch, hang, land, squash
    let hopQ = 0
    if (this.amp.hop > 0.05) {
      this.hopT += dt / (sig.hopPeriod * (1 + 0.1 * this.noise.n2(t * 0.4, 9)))
      const u = this.hopT - Math.floor(this.hopT)
      const h = 4 * u * (1 - u)
      oy -= this.amp.hop * S * h
      const g = Math.min(u, 1 - u)
      hopQ = 0.12 * smoothstep(1 - g / 0.14) * Math.min(1, this.amp.hop / 6) - 0.05 * h * h * Math.min(1, this.amp.hop / 6)
    }

    // ----- jitter / shiver (agitated; also the release burst)
    const jit = this.amp.jitter + this.shiver * 3
    if (jit > 0.02) {
      const burst = 0.6 + 0.4 * this.noise.n2(t * 0.8, 5)
      ox += this.noise.n2(t * 13, 3.7) * jit * burst * S
      oy += this.noise.n2(t * 13, 91.1) * jit * burst * S * 0.8
      rot += this.noise.n2(t * 11, 17.3) * (sig.jitterTilt + this.shiver * 0.03) * burst
    }

    // ----- gaze (saccades + pursuit) and head lean
    const pointerDx = f.pointer.x - f.x
    const pointerDy = f.pointer.y - f.y
    const pd = Math.hypot(pointerDx, pointerDy)
    const pointerNear = f.pointer.seen && pd < sig.pointerRange
    let lean = 0
    if (f.flags.gaze) {
      this.updateGaze(dt, f, sig, pointerNear, pointerDx, pointerDy, partnerEntry, me)
      lean = this.gaze.x.x
    } else {
      this.gaze.snap(0, 0)
    }
    out.gx = this.gaze.x.x
    out.gy = this.gaze.y.x
    this.leanDir.to(this.leanBias(f, partnerEntry, pointerNear, pointerDx))
    if (dt > 0) this.leanDir.step(dt)
    // head turn follows the eyes; the signature lean tips the body toward (or, for rejected, away from) the target
    ox += lean * 1.6 * S + this.leanDir.x * this.leanS.x * 60 * S
    rot += -this.leanDir.x * this.leanS.x - lean * 0.018 + this.tiltK.x * 0.05

    // ----- blink
    const lidDroop = sig.droop
    const closure = f.flags.blink ? this.blinkC.update(dt, this.blinkRange(), sig.blinkSpeed, sig.doubleBlink, true) : 0
    out.lid = Math.min(1, lidDroop + closure * (1 - lidDroop))

    // ----- eye emotion (squint), follow-through lean (shear) and the sigh
    this.squintS.to(f.squint ?? this.squintFromSignature(sig))
    this.shearS.to(f.flags.gaze ? this.gaze.x.x : 0)
    if (dt > 0) {
      this.squintS.step(dt)
      this.shearS.step(dt)
      this.sighV *= Math.pow(0.25, dt)
    }
    out.squint = Math.max(0.05, this.squintS.x)
    out.shear = Math.max(-0.4, Math.min(0.4, this.shearS.x)) * 0.16

    // ----- proximity: which bodies / the pointer the outline should bulge toward (or dent away from)
    {
      const reach = f.size * 3.2
      const near = neighbours.slice().sort((a, b) => Math.hypot(a.dx, a.dy) - Math.hypot(b.dx, b.dy)).slice(0, 3)
      const sign: 1 | -1 = sig.social >= 0 ? 1 : -1
      let k = 0
      for (const nb of near) {
        const d = Math.hypot(nb.dx, nb.dy)
        const st = smoothstep(1 - d / reach) * nb.presence
        if (st < 0.01) continue
        const o = this.proxOut[k++]
        o.dx = nb.dx
        o.dy = -nb.dy
        o.strength = st
        o.sign = sign
      }
      if (f.pointer.seen && !f.paused) {
        const pr = 260 * S
        const st = smoothstep(1 - pd / pr)
        if (st > 0.01) {
          const o = this.proxOut[k++]
          o.dx = pointerDx
          o.dy = -pointerDy
          o.strength = st * (f.pointer.down ? 1 : 0.6)
          o.sign = f.pointer.down ? -1 : sign
        }
      }
      out.prox = this.proxOut.slice(0, k)
    }

    // ----- autonomy (adds a small bounded offset when the player is idle)
    const bodySpeed = Math.hypot(f.vx, f.vy)
    if (f.flags.autonomy) {
      this.agent.update(dt, { idle: f.idle, speed: bodySpeed, reduced, paused: f.paused, sig, homeX: f.x, homeY: f.y, size: f.size, neighbours })
      ox += this.agent.x
      oy += this.agent.y
      const n = this.agent.takeNotice()
      if (n != null && f.flags.gaze) {
        this.noticeId = n
        this.noticeUntil = this.t + 1.1
        this.gNext = 0
        // a small perk-up: noticing is a tiny anticipation + pop
        this.crush.impulse(-1.1)
        this.lift.impulse(-55)
        if (this.rng.chance(0.4)) this.blinkC.trigger()
      }
    }

    // ----- velocity squash & stretch, volume preserving
    let along = 1
    let angle = this.lastAngle
    if (f.flags.squash && dt > 0) {
      const k = 1 - Math.exp(-22 * dt)
      this.vf.x += (f.vx - this.vf.x) * k
      this.vf.y += (f.vy - this.vf.y) * k
      const speed = Math.hypot(this.vf.x, this.vf.y)
      if (speed > 40) {
        angle = Math.atan2(-this.vf.y, this.vf.x)
        this.lastAngle = angle
      }
      const target = 0.2 * Math.tanh(speed / 2200)
      this.stretch = damp(this.stretch, target, 16, dt)
      // impact: a fast move that stops short lands with a squash along the old direction, rebounding with overshoot
      if (speed > this.peak) {
        this.peak = speed
        this.peakAngle = Math.atan2(-this.vf.y, this.vf.x)
      } else this.peak *= Math.exp(-6 * dt)
      if (this.peak > 380 && speed < this.peak * 0.4) {
        const q = Math.min(0.3, this.peak / 2600)
        this.impact.impulse(q * 34)
        angle = this.peakAngle
        this.lastAngle = angle
        this.peak = 0
      }
      along = (1 + this.stretch) * (1 - Math.max(-0.3, Math.min(0.3, this.impact.x)))
    } else if (!f.flags.squash) {
      along = 1
    }
    const impactAngleBlend = Math.abs(this.impact.x) > 0.004 ? this.peakAngle : angle
    out.along = along
    out.perp = 1 / along
    out.angle = Math.abs(this.impact.x) > 0.004 && this.stretch < 0.02 ? impactAngleBlend : angle

    // ----- vertical squash stack: kicks (impulse), anticipation / release, hop, static compression
    const Q = Math.max(-0.3, Math.min(0.3, (f.flags.squash ? this.vq.x : 0) + this.crush.x + hopQ + this.compress.x))
    out.vsy = (1 - Q) * (1 - 0.06 * this.sighV)
    out.vsx = (1 / (1 - Q)) * (1 + 0.05 * this.sighV)

    // ----- drag lag: the body trails a little behind fast moves (not while the pointer holds it) and swings back
    if (dt > 0) this.lag.step(f.x, f.y, dt, f.pointer.down ? 0 : 1, this.lagOut)
    ox += this.lagOut.x
    oy += this.lagOut.y
    oy += this.lift.x * S + this.sink.x * S
    // follow-through: rotation lags the translation it came from, overshoots and settles
    this.rotS.to(rot + Math.max(-0.12, Math.min(0.12, -this.lagOut.x * 0.01)))
    if (dt > 0) this.rotS.step(dt)

    out.ox = ox
    out.oy = oy
    out.rot = this.rotS.x
    out.uni = this.scaleS.x * (1 + (f.flags.breath ? amount * bAmp : 0))
    if (me) {
      me.rx = f.x + ox
      me.ry = f.y + oy
    }
    return out
  }

  /** Resting eye height factor for a state: sad / sleepy states narrow the eyes, excited ones open them. */
  private squintFromSignature(sig: Signature): number {
    return 1 - sig.droop * 1.6 + (sig.release === 'pop' ? 0.08 : 0) - (sig.jitter > 1 ? 0.12 : 0)
  }

  private blinkRange(): [number, number] {
    return this.blinkInterval
  }
  /** Blink interval from the character's look, set by the sprite each frame. */
  blinkInterval: [number, number] = [2.8, 6]

  private leanBias(f: MotionFrame, partner: StageEntry | null, pointerNear: boolean, pdx: number): number {
    if (this.gMode === 'pointer' && pointerNear) return Math.sign(pdx)
    if (partner) return Math.sign(partner.x - f.x)
    return 0
  }

  private updateGaze(dt: number, f: MotionFrame, sig: Signature, pointerNear: boolean, pdx: number, pdy: number, partner: StageEntry | null, me: StageEntry | null): void {
    this.gNext -= dt
    const forced = f.forcedGaze
    const noticing = this.noticeId != null && this.t < this.noticeUntil
    if (this.noticeId != null && !noticing) this.noticeId = null
    if (forced) this.gMode = 'forced'
    else if (this.gNext <= 0 || (noticing && this.gMode !== 'partner')) {
      const [a, b] = sig.fixation
      this.gNext = a + (b - a) * this.rng.skewed()
      const r = this.rng.next()
      if (noticing) {
        this.gMode = 'partner'
        this.gNext = Math.max(0.5, this.noticeUntil - this.t)
      } else if (pointerNear && r < 0.78) this.gMode = 'pointer'
      else if (partner && this.rng.next() < sig.glancePartner) this.gMode = 'partner'
      else if (this.rng.next() < sig.glanceDown) this.gMode = 'down'
      else if (this.rng.next() < sig.glanceRandom) this.gMode = 'random'
      else this.gMode = 'rest'
      if (this.gMode === 'random') {
        const th = this.rng.range(0, Math.PI * 2)
        this.gTx = Math.cos(th) * 0.85
        this.gTy = Math.sin(th) * 0.55
      } else if (this.gMode === 'down') {
        this.gTx = this.rng.range(-0.25, 0.25)
        this.gTy = -0.8
      } else {
        this.gTx = this.rng.range(-0.12, 0.12)
        this.gTy = this.rng.range(-0.08, 0.08)
      }
    }
    let tx = this.gTx
    let ty = this.gTy
    let pursuit = false
    switch (this.gMode) {
      case 'forced':
        if (forced) {
          tx = clamp1((forced.x - f.x) / GAZE_RANGE)
          ty = clamp1(-(forced.y - f.y) / GAZE_RANGE)
        }
        pursuit = true
        break
      case 'pointer':
        if (!pointerNear) {
          this.gNext = 0
          break
        }
        tx = clamp1(pdx / GAZE_RANGE)
        ty = clamp1(-pdy / GAZE_RANGE)
        pursuit = true
        break
      case 'partner': {
        const tgt = noticing && me ? [...stageEntries()].find((e) => e.id === this.noticeId) ?? partner : partner
        if (tgt) {
          tx = clamp1((tgt.x - f.x) / GAZE_RANGE)
          ty = clamp1(-(tgt.y - f.y) / GAZE_RANGE)
        }
        pursuit = true
        break
      }
    }
    // saccade: a fast, nearly critical spring that fires on a target jump; smooth pursuit for moving targets
    const err = Math.hypot(tx - this.gaze.x.x, ty - this.gaze.y.x)
    if (pursuit && err < 0.3 && this.gMode === 'pointer') this.gaze.cfg = springFromHz(Math.max(0.6, sig.pursuit * 0.3), 0.95)
    else this.gaze.cfg = SACCADE
    // micro-saccades keep a held gaze alive
    tx += this.noise.n2(this.t * 2.7, 55) * 0.03
    ty += this.noise.n2(this.t * 2.4, 66) * 0.03
    this.gaze.to(tx, ty)
    if (dt > 0) this.gaze.step(dt)
  }
}

const clamp1 = (v: number): number => Math.max(-1, Math.min(1, v))

/** Convenience used by tests and the sprite: idle seconds since the last user input. */
export const idleSeconds = userIdleSeconds
