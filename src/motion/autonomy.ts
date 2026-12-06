/**
 * Autonomy: a light behaviour layer. When the player is idle a character wanders gently around its home
 * (curl-noise wander force + a home spring + a soft roam wall), notices the others, and drifts toward or away
 * from them according to the emotional state (Signature.social). Any user input removes its authority within
 * ~70 ms (it never fights the player), and it only ever adds a small VISUAL offset around the body's home, so
 * physics bodies, scene thresholds and step logic are untouched.
 *
 * Deterministic: fixed 1/120 s internal step + seeded noise, so the same seed and the same frames give the same walk.
 */
import { createNoise, type Noise } from './noise'
import { smoothstep } from './easing'
import type { Signature } from './signatures'
import { subscribeGesture, subscribeKeys } from '../engine/input'

/* ---------- user activity ---------- */

const activity = { last: -1e9, watching: false, offG: null as null | (() => void), offK: null as null | (() => void) }
const clock = () => (typeof performance !== 'undefined' ? performance.now() / 1000 : 0)

/** Mark user input right now (tests / programmatic callers). */
export const markUserActive = (t = clock()): void => {
  activity.last = t
}
/** Start listening to pointer + keyboard once (idempotent). Cheap: two bus subscriptions. */
export function watchUserActivity(): void {
  if (activity.watching) return
  activity.watching = true
  activity.offG = subscribeGesture(() => markUserActive())
  activity.offK = subscribeKeys(() => markUserActive())
}
export const stopWatchingUserActivity = (): void => {
  activity.offG?.()
  activity.offK?.()
  activity.watching = false
}
/** Seconds since the last pointer/key input. */
export const userIdleSeconds = (now = clock()): number => Math.max(0, now - activity.last)

/* ---------- agent ---------- */

export interface Neighbour {
  id: number
  /** Vector from this character to the other (Figma px, y down). */
  dx: number
  dy: number
  presence: number
}

export interface AutonomyFrame {
  /** Seconds since the player last touched anything. */
  idle: number
  /** The body is moving under physics or the player (speed px/s). */
  speed: number
  reduced: boolean
  paused: boolean
  sig: Pick<Signature, 'social' | 'wander' | 'roam' | 'hesitancy'>
  /** Home position, for keeping the walk on stage. */
  homeX: number
  homeY: number
  size: number
  neighbours: readonly Neighbour[]
}

export interface AutonomyOptions {
  seed?: number
  /** Idle seconds before the character starts to move on its own. */
  idleDelay?: number
  stage?: { minX: number; minY: number; maxX: number; maxY: number }
  /** Distance within which another character is noticed (px). */
  noticeRange?: number
}

const STEP = 1 / 120

export class AutonomyAgent {
  /** Current authority 0..1 (how much of the offset is applied). */
  authority = 0
  /** Applied offset (Figma px, y down). */
  x = 0
  y = 0
  /** Raw (unscaled) walk state. */
  px = 0
  py = 0
  vx = 0
  vy = 0
  /** Set when a neighbour was just noticed; read and clear with `takeNotice()`. */
  private notice: number | null = null
  private readonly seen = new Map<number, number>()
  private readonly noise: Noise
  private t = 0
  private acc = 0
  private readonly opts: Required<Omit<AutonomyOptions, 'seed'>>
  private readonly seedPhase: number
  private cv = { x: 0, y: 0 }

  constructor(opts: AutonomyOptions = {}) {
    const seed = opts.seed ?? 1
    this.noise = createNoise(seed)
    this.seedPhase = (seed % 997) * 0.37
    this.opts = { idleDelay: opts.idleDelay ?? 1.6, stage: opts.stage ?? { minX: 56, minY: 56, maxX: 1384, maxY: 844 }, noticeRange: opts.noticeRange ?? 380 }
  }

  takeNotice(): number | null {
    const n = this.notice
    this.notice = null
    return n
  }

  update(dt: number, f: AutonomyFrame): { x: number; y: number } {
    dt = Math.min(Math.max(dt, 0), 0.1)
    this.acc += dt
    // authority: slow to take over, near-instant to hand back
    const want = !f.reduced && !f.paused && f.idle > this.opts.idleDelay && f.speed < 45 ? 1 : 0
    const rate = want > this.authority ? 0.9 : 14
    this.authority = want + (this.authority - want) * Math.exp(-rate * dt)
    if (want === 0 && this.authority < 0.002) this.authority = 0
    while (this.acc >= STEP) {
      this.acc -= STEP
      this.t += STEP
      this.substep(f)
    }
    this.x = this.px * this.authority
    this.y = this.py * this.authority
    return this
  }

  private substep(f: AutonomyFrame): void {
    const s = f.sig
    const roam = Math.min(34, s.roam * Math.max(0.6, Math.min(1.5, f.size / 128 > 1 ? Math.sqrt(f.size / 128) : f.size / 128)))
    const live = this.authority > 0.02
    const t = this.t + this.seedPhase
    // 1. social anchor: approach / retreat along the line to the nearest neighbour, on a slow cycle
    let ax = 0
    let ay = 0
    let nearest: Neighbour | null = null
    let nd = Infinity
    for (const n of f.neighbours) {
      if (n.presence < 0.3) continue
      const d = Math.hypot(n.dx, n.dy)
      if (d < nd) {
        nd = d
        nearest = n
      }
    }
    if (nearest && nd > 1) {
      const cycle = this.noise.n2(t * 0.09, 3.1) // slow intention: -1 .. 1
      const amb = s.hesitancy > 0 ? s.hesitancy * 0.9 * cycle : 0
      const gate = smoothstep((cycle + 0.35) / 1.1)
      let intent = (s.social * (0.35 + 0.65 * gate) + amb) * smoothstep((nd - 60) / 120)
      intent = Math.max(-1, Math.min(1, intent))
      ax = (nearest.dx / nd) * roam * intent
      ay = (nearest.dy / nd) * roam * intent
      // notice: first time it comes into range (and every ~9 s afterwards)
      if (live && nd < this.opts.noticeRange && (this.seen.get(nearest.id) ?? -1e9) < this.t - 9) {
        this.seen.set(nearest.id, this.t)
        if (this.notice == null) this.notice = nearest.id
      }
    }
    // keep the anchor on stage
    const st = this.opts.stage
    ax = Math.max(st.minX - f.homeX, Math.min(st.maxX - f.homeX, ax))
    ay = Math.max(st.minY - f.homeY, Math.min(st.maxY - f.homeY, ay))
    // 2. wander force, gated into stop / start when hesitant
    this.noise.curl2(this.px * 0.02 + 5, this.py * 0.02 + 9, t * 0.11, this.cv)
    const gate = s.hesitancy > 0 ? 1 - s.hesitancy + s.hesitancy * smoothstep((this.noise.n2(t * 0.22, 41) + 0.25) / 0.7) : 1
    const wf = 70 * s.wander * gate * (live ? 1 : 0)
    let fx = this.cv.x * wf
    let fy = this.cv.y * wf
    // 3. home spring (to the social anchor) + soft roam wall
    const k = 9
    const c = 2 * Math.sqrt(k) * 0.85
    fx += (ax - this.px) * k - this.vx * c
    fy += (ay - this.py) * k - this.vy * c
    const r = Math.hypot(this.px, this.py)
    if (r > roam) {
      const over = (r - roam) * 60
      fx -= (this.px / r) * over
      fy -= (this.py / r) * over
    }
    this.vx += fx * STEP
    this.vy += fy * STEP
    this.px += this.vx * STEP
    this.py += this.vy * STEP
    // never leave the stage
    const ex = f.homeX + this.px
    const ey = f.homeY + this.py
    if (ex < st.minX) this.px += st.minX - ex
    else if (ex > st.maxX) this.px -= ex - st.maxX
    if (ey < st.minY) this.py += st.minY - ey
    else if (ey > st.maxY) this.py -= ey - st.maxY
  }

  /** Speed of the walk (px/s), for squash / lean. */
  get speed(): number {
    return Math.hypot(this.vx, this.vy) * this.authority
  }
}
