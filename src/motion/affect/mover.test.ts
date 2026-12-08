import { describe, expect, it } from 'vitest'
import { AffectMover, TrackingCamera, createEntityMover, type AffectFrame } from './mover'
import { buildArcPath } from './path'
import { PROFILES, maxOffset } from './profiles'
import { heartbeatDeform } from './heartbeat'
import type { AffectName } from './types'

const D = 'M100 600 C300 100 500 900 700 450 S1100 100 1300 500'
const DT = 1 / 60

function run(m: AffectMover, secs: number, ctx = {}, each?: (f: AffectFrame) => void) {
  for (let i = 0; i < secs / DT; i++) {
    const f = m.advance(DT, { intensity: 0.7, ...ctx })
    each?.(f)
  }
}

describe('AffectMover', () => {
  it('is deterministic by seed', () => {
    const rec = (seed: number) => {
      const m = new AffectMover({ path: D, profile: 'fear', seed })
      const out: number[] = []
      run(m, 12, {}, (f) => out.push(f.x, f.y, f.speed))
      return out
    }
    expect(rec(3)).toEqual(rec(3))
    expect(rec(3)).not.toEqual(rec(4))
  })

  it.each(Object.keys(PROFILES) as AffectName[])('%s stays bounded: speed, accel, distance from the path', (name) => {
    const path = buildArcPath(D)
    const m = new AffectMover({ path, profile: name, seed: 11 })
    let prev = 0
    let maxDev = 0
    run(m, 90, { intensity: 1 }, (f) => {
      expect(f.speed).toBeLessThanOrEqual(m.speedCap() + 1e-6)
      expect(Math.abs(f.speed - prev) / DT).toBeLessThanOrEqual(m.accelCap() + 1e-4)
      prev = f.speed
      const q = path.sample(path.closestS(f.x, f.y))
      maxDev = Math.max(maxDev, Math.hypot(q.x - f.x, q.y - f.y))
    })
    expect(maxDev).toBeLessThanOrEqual(maxOffset(PROFILES[name]) + 0.5)
  })

  it('starts and ends exactly on the authored endpoints', () => {
    const path = buildArcPath(D)
    const m = new AffectMover({ path, profile: 'connection', seed: 2 })
    expect(m.frame.x).toBeCloseTo(100, 3)
    let f = m.frame
    run(m, 200, {}, (x) => (f = x))
    expect(f.finished).toBe(true)
    expect(Math.hypot(f.x - 1300, f.y - 500)).toBeLessThan(0.5)
  })

  it('fear departs from the path and shakes; neutral never does', () => {
    const fear = new AffectMover({ path: D, profile: 'fear', seed: 5 })
    const neutral = new AffectMover({ path: D, profile: 'neutral', seed: 5 })
    let dep = 0
    let sh = 0
    run(fear, 60, { intensity: 1 }, (f) => {
      dep = Math.max(dep, f.departing)
      sh = Math.max(sh, Math.abs(f.shake))
    })
    expect(dep).toBeGreaterThan(0.9)
    expect(sh).toBeGreaterThan(0.5)
    let off = 0
    run(neutral, 60, {}, (f) => (off = Math.max(off, Math.abs(f.offN) + Math.abs(f.offT))))
    expect(off).toBe(0)
  })

  it('curiosity hesitates (pauses) with a backward anticipation', () => {
    const m = new AffectMover({ path: D, profile: 'curiosity', seed: 9 })
    let h = 0
    let ant = 0
    run(m, 80, { intensity: 0.8 }, (f) => {
      h = Math.max(h, f.hesitation)
      ant = Math.min(ant, f.offT)
    })
    expect(h).toBeGreaterThan(0.95)
    expect(ant).toBeLessThan(-1)
  })

  it('reduced motion: steady speed, no offsets, no hesitation', () => {
    for (const name of ['fear', 'connection', 'curiosity'] as AffectName[]) {
      const m = new AffectMover({ path: D, profile: name, seed: 1 })
      const sp: number[] = []
      run(m, 20, { reduced: true, intensity: 1 }, (f) => {
        expect(f.offN).toBe(0)
        expect(f.offT).toBe(0)
        expect(f.hesitation).toBe(0)
        expect(f.departing).toBe(0)
        if (f.s > 0.1 && f.s < 0.6) sp.push(f.speed)
      })
      const mean = sp.reduce((a, b) => a + b, 0) / sp.length
      expect(Math.max(...sp) - Math.min(...sp)).toBeLessThan(mean * 0.01)
    }
  })

  it('coherence rises with coupling', () => {
    const coh = (coupling: number) => {
      const a = new AffectMover({ path: D, profile: 'connection', seed: 1, startS: 0.3 })
      const b = new AffectMover({ path: D, profile: { ...PROFILES.connection, osc: { ...PROFILES.connection.osc, freq: 1.3 } }, seed: 2, startS: 0.31 })
      let c = 0
      for (let i = 0; i < 20 / DT; i++) {
        const fa = a.advance(DT, { other: b, coupling, intensity: 0.7 })
        b.advance(DT, { other: a, coupling, intensity: 0.7 })
        c = fa.coherence
      }
      return c
    }
    const lo = coh(0)
    const hi = coh(1)
    expect(hi).toBeGreaterThan(0.85)
    expect(lo).toBeLessThan(hi - 0.2)
  })

  it('follower catches up within 4-8 s at default settings, and stays bounded', () => {
    const path = buildArcPath(D)
    const leader = new AffectMover({ path, profile: 'neutral', seed: 1, startS: 0.15 })
    const f = new AffectMover({ path, profile: 'curiosity', seed: 2 })
    f.follow(leader, { lag: 320 })
    expect(f.caughtUp).toBe(false)
    let t = 0
    while (!f.caughtUp && t < 20) {
      leader.advance(DT, { intensity: 0.5 })
      f.advance(DT, { intensity: 0.5 })
      t += DT
      expect(f.speed).toBeLessThanOrEqual(f.speedCap() + 1e-6)
    }
    expect(t).toBeGreaterThan(4)
    expect(t).toBeLessThan(8)
  })

  it('cues: slow zone slows, divergence stays within px, anchor places the path start', () => {
    const slow = new AffectMover({ path: D, profile: 'neutral', seed: 1, cues: [{ kind: 'slow', s0: 0.3, s1: 0.6, factor: 0.3 }] })
    let sMin = Infinity
    run(slow, 40, {}, (f) => {
      if (f.s > 0.4 && f.s < 0.5) sMin = Math.min(sMin, f.speed)
    })
    expect(sMin).toBeLessThan(slow.speedCap() * 0.5)
    const div = new AffectMover({ path: D, profile: 'rejection', seed: 1, cues: [{ kind: 'diverge', s0: 0.5, px: 80 }] })
    let dev = 0
    const path = buildArcPath(D)
    run(div, 120, {}, (f) => {
      const q = path.sample(path.closestS(f.x, f.y))
      dev = Math.max(dev, Math.hypot(q.x - f.x, q.y - f.y))
    })
    expect(dev).toBeGreaterThan(40)
    expect(dev).toBeLessThanOrEqual(div.maxOffset() + 0.5)
    const e = createEntityMover(D, 'neutral', { anchor: { x: 300, y: 200, size: 90 } })
    expect(e.frame.x).toBeCloseTo(300, 3)
    expect(e.size).toBe(90)
  })

  it('tracking camera pans bounded, never zooms, and is zero when reduced', () => {
    const cam = new TrackingCamera()
    const m = new AffectMover({ path: D, profile: 'neutral' })
    let mx = 0
    run(m, 30, {}, (f) => {
      const p = cam.step(DT, f)
      mx = Math.max(mx, Math.hypot(p.x, p.y))
    })
    expect(mx).toBeGreaterThan(5)
    expect(mx).toBeLessThanOrEqual(110 + 1e-6)
    expect(cam.step(DT, m.frame, true)).toEqual({ x: 0, y: 0 })
  })
})

describe('heartbeat deformation', () => {
  it('is area preserving, small, gated by intensity, identity when reduced', () => {
    const d = heartbeatDeform(1, 1, false)
    expect(d.sx * d.sy).toBeCloseTo(1, 9)
    expect(d.sx).toBeLessThanOrEqual(1.036)
    expect(d.light).toBeLessThanOrEqual(1.18 + 1e-9)
    expect(heartbeatDeform(1, 0.2, false).sx).toBe(1)
    expect(heartbeatDeform(1, 1, true)).toEqual({ sx: 1, sy: 1, uni: 1, light: 1 })
  })
})
