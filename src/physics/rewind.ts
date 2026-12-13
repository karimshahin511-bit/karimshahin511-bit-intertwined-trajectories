/**
 * Reversible exploration: a scene's recent physics + step history lives in a ring buffer and can be replayed
 * backwards, then resumed from any point (the rewound future is discarded). Pure TS, driven from PhysicsProvider.
 */
import { create } from 'zustand'
import { HistoryBuffer } from './history'
import type { Body, PhysicsWorld, Vec2 } from './world'

export interface BodyState {
  pos: Vec2
  vel: Vec2
  target: Vec2 | null
  stiffness: number
  damping: number
}

export interface RewindParticipant {
  /** Plain-data snapshot of the participant's state. */
  capture(): unknown
  /** Put the participant back into a captured state (called when the playhead crosses a frame). */
  restore(state: unknown): void
}

interface RewindFrame {
  bodies: Array<{ body: Body; s: BodyState }>
  parts: Array<[string, unknown]>
}

/** Mutable input the UI and key/touch handlers write; the Rewinder reads it each frame. */
export const rewindInput = {
  /** Sources currently holding rewind (key, button, touch). */
  held: new Set<string>(),
  /** Seconds of one-shot jump-back requested (button tap); consumed by the Rewinder. */
  jump: 0,
  /** Two fingers held rewind, unless a scene uses two fingers itself (Connection's pinch); the pill and Z still rewind. */
  twoFinger: true,
}

/** What the DOM shows (low frequency). */
export const useRewind = create<{ depth: number; active: boolean; set(depth: number, active: boolean): void }>()((set) => ({
  depth: 0,
  active: false,
  set: (depth, active) => set((s) => (s.depth === depth && s.active === active ? s : { depth, active })),
}))

export const REWIND_HZ = 20
export const REWIND_SECONDS = 14
/** Playback speed of a held rewind relative to real time. */
export const REWIND_RATE = 2.4
/** Minimum history (s) before rewinding is offered. */
export const REWIND_MIN_DEPTH = 1.2

const cloneV = (v: Vec2): Vec2 => ({ x: v.x, y: v.y })

export function captureBody(b: Body): BodyState {
  return { pos: cloneV(b.pos), vel: cloneV(b.vel), target: b.target ? cloneV(b.target) : null, stiffness: b.stiffness, damping: b.damping }
}

export function restoreBody(b: Body, a: BodyState, bState: BodyState = a, k = 0): void {
  b.pos.x = a.pos.x + (bState.pos.x - a.pos.x) * k
  b.pos.y = a.pos.y + (bState.pos.y - a.pos.y) * k
  b.vel.x = a.vel.x + (bState.vel.x - a.vel.x) * k
  b.vel.y = a.vel.y + (bState.vel.y - a.vel.y) * k
  b.target = a.target ? cloneV(a.target) : null
  b.stiffness = a.stiffness
  b.damping = a.damping
}

export class Rewinder {
  readonly buffer: HistoryBuffer<RewindFrame>
  readonly participants = new Map<string, RewindParticipant>()
  /** Recorded timeline time (s). Only advances while recording. */
  clock = 0
  active = false
  /** Playhead while rewinding (s on the recorded timeline). */
  playhead = 0
  private since = 0
  private activeFor = 0
  private jumpLeft = 0
  private lastIndex = -1
  private lastDepth = -1

  readonly world: PhysicsWorld
  readonly hz: number

  constructor(world: PhysicsWorld, hz = REWIND_HZ, seconds = REWIND_SECONDS) {
    this.world = world
    this.hz = hz
    this.buffer = new HistoryBuffer<RewindFrame>(Math.ceil(hz * seconds) + 2)
  }

  register(key: string, p: RewindParticipant): () => void {
    this.participants.set(key, p)
    return () => {
      if (this.participants.get(key) === p) this.participants.delete(key)
    }
  }

  /** Seconds of history available to rewind through. */
  get depth(): number {
    return this.buffer.length < 2 ? 0 : this.clock - (this.buffer.oldest?.t ?? this.clock)
  }

  private snapshot(): RewindFrame {
    const parts: Array<[string, unknown]> = []
    this.participants.forEach((p, k) => parts.push([k, p.capture()]))
    return { bodies: this.world.bodies.map((body) => ({ body, s: captureBody(body) })), parts }
  }

  /** Record a frame now (also called once at start so the very first moment can be returned to). */
  capture(): void {
    this.buffer.push(this.clock, this.snapshot())
  }

  /**
   * Advance by one rendered frame. `wantHold` = a hold source is down. Returns true while the world must stay frozen
   * (the caller must not step physics or step machines).
   */
  update(dt: number, wantHold: boolean, jump = 0): boolean {
    if (jump > 0 && this.depth > 0.3) this.jumpLeft = Math.min(this.depth, this.jumpLeft + jump)
    if (!this.active) {
      if ((wantHold || this.jumpLeft > 0) && this.depth > 0.3) this.begin()
      else {
        this.jumpLeft = 0
        this.record(dt)
        return false
      }
    }
    // active: replay backwards
    this.activeFor += dt
    const ramp = Math.min(1, this.activeFor / 0.22)
    const step = dt * REWIND_RATE * (0.35 + 0.65 * ramp)
    this.playhead = Math.max(this.buffer.oldest?.t ?? 0, this.playhead - step)
    if (this.jumpLeft > 0) this.jumpLeft = Math.max(0, this.jumpLeft - step)
    this.apply(this.playhead)
    const atStart = this.playhead <= (this.buffer.oldest?.t ?? 0) + 1e-6
    if ((!wantHold && this.jumpLeft <= 0) || atStart) this.end()
    return this.active
  }

  private begin(): void {
    this.active = true
    this.world.rewinding = true
    this.playhead = this.clock
    this.activeFor = 0
    this.lastIndex = -1
    // a grabbed body is let go: the replay owns the world
    if (this.world.held) this.world.release()
    this.capture()
  }

  private apply(t: number): void {
    const s = this.buffer.sample(t)
    if (!s) return
    for (const { body, s: a } of s.a.v.bodies) {
      if (!this.world.bodies.includes(body)) continue
      const bf = s.b.v.bodies.find((x) => x.body === body)
      restoreBody(body, a, bf ? bf.s : a, bf ? s.k : 0)
    }
    if (s.index !== this.lastIndex) {
      this.lastIndex = s.index
      for (const [k, st] of s.a.v.parts) this.participants.get(k)?.restore(st)
    }
  }

  /** Stop rewinding: the future after the playhead is dropped and recording resumes from here. */
  end(): void {
    if (!this.active) return
    this.active = false
    this.world.rewinding = false
    this.jumpLeft = 0
    this.buffer.truncateAfter(this.playhead)
    this.clock = this.playhead
    this.since = 0
  }

  private record(dt: number): void {
    this.clock += dt
    this.since += dt
    if (this.since >= 1 / this.hz || this.buffer.length === 0) {
      this.since = 0
      this.capture()
    }
  }

  /** Publish depth/active to the DOM store (cheap: only on change, depth rounded to 0.5 s). */
  publish(): void {
    const d = Math.floor(this.depth * 2) / 2
    if (d === this.lastDepth && useRewind.getState().active === this.active) return
    this.lastDepth = d
    useRewind.getState().set(d, this.active)
  }

  dispose(): void {
    this.buffer.clear()
    this.participants.clear()
    this.world.rewinding = false
    useRewind.getState().set(0, false)
  }
}
