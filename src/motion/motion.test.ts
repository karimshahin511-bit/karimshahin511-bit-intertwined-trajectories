import { describe, expect, it, beforeEach } from 'vitest'
import { Spring, springFromDuration, springFromHz, stepSpring, dampingRatio } from './spring'
import { createNoise } from './noise'
import { cubicBezier, ease, BEZIERS } from './easing'
import { createRng } from './rng'
import { AutonomyAgent, markUserActive, userIdleSeconds, type AutonomyFrame } from './autonomy'
import { BlinkController, CharacterMotion, breathCurve, newOut, type MotionFrame } from './character'
import { PET_SIGNATURES } from './signatures'
import { registerCharacter, resetRegistry, breathNear } from './registry'
import { FollowThrough, DragLag } from './secondary'

const run = (cfg: ReturnType<typeof springFromHz>, dt: number, T: number, x0 = 1, v0 = 0) => {
  const s = { x: x0, v: v0 }
  for (let t = 0; t < T - 1e-9; t += dt) stepSpring(s, 0, cfg, dt)
  return s
}

describe('springs', () => {
  it('is frame-rate independent (closed form): 30 / 60 / 144 fps agree', () => {
    for (const z of [0.3, 1, 2.2]) {
      const cfg = springFromHz(2, z)
      const a = run(cfg, 1 / 30, 1.0)
      const b = run(cfg, 1 / 60, 1.0)
      const c = run(cfg, 1 / 144, 1.0)
      expect(Math.abs(a.x - b.x)).toBeLessThan(1e-6)
      expect(Math.abs(c.x - b.x)).toBeLessThan(1e-6)
      expect(Math.abs(a.v - c.v)).toBeLessThan(1e-5)
    }
  })
  it('matches the ODE (fine-step semi-implicit integration)', () => {
    const cfg = { stiffness: 120, damping: 7, mass: 1.3 }
    const s = { x: 1, v: 0.5 }
    stepSpring(s, 0, cfg, 0.4)
    let x = 1
    let v = 0.5
    const h = 1e-5
    for (let t = 0; t < 0.4; t += h) {
      v += ((-cfg.stiffness * x - cfg.damping * v) / cfg.mass) * h
      x += v * h
    }
    expect(s.x).toBeCloseTo(x, 3)
    expect(s.v).toBeCloseTo(v, 2)
  })
  it('critical damping does not overshoot, underdamped does', () => {
    const crit = new Spring(0, springFromDuration(0.4, 0))
    crit.to(1)
    let max = 0
    for (let i = 0; i < 120; i++) max = Math.max(max, crit.step(1 / 60))
    expect(max).toBeLessThanOrEqual(1 + 1e-6)
    const bouncy = new Spring(0, springFromDuration(0.5, 0.35))
    bouncy.to(1)
    max = 0
    for (let i = 0; i < 120; i++) max = Math.max(max, bouncy.step(1 / 60))
    expect(max).toBeGreaterThan(1.02)
    expect(dampingRatio(springFromDuration(0.4, 0))).toBeCloseTo(1, 6)
  })
  it('retargeting preserves velocity (interruptible, no jump)', () => {
    const s = new Spring(0, springFromHz(2, 0.8))
    s.to(1)
    for (let i = 0; i < 10; i++) s.step(1 / 60)
    const x = s.x
    const v = s.v
    s.to(-1)
    expect(s.x).toBe(x)
    expect(s.v).toBe(v)
    s.step(1 / 60)
    expect(Math.abs(s.x - x)).toBeLessThan(0.1)
  })
  it('impulse adds velocity and settles', () => {
    const s = new Spring(0, springFromHz(3, 0.4))
    s.impulse(5)
    for (let i = 0; i < 600; i++) s.step(1 / 60)
    expect(s.settled).toBe(true)
  })
  it('is stable for huge dt', () => {
    const s = { x: 1, v: 100 }
    stepSpring(s, 0, springFromHz(5, 0.2), 10)
    expect(Number.isFinite(s.x)).toBe(true)
    expect(Math.abs(s.x)).toBeLessThan(1)
  })
})

describe('noise', () => {
  it('is deterministic per seed and differs across seeds', () => {
    const a = createNoise(7)
    const b = createNoise(7)
    const c = createNoise(8)
    let diff = 0
    for (let i = 0; i < 50; i++) {
      expect(a.n2(i * 0.3, 1.7)).toBe(b.n2(i * 0.3, 1.7))
      expect(a.n3(i * 0.3, 1.7, 0.2)).toBe(b.n3(i * 0.3, 1.7, 0.2))
      diff += Math.abs(a.n2(i * 0.3, 1.7) - c.n2(i * 0.3, 1.7))
    }
    expect(diff).toBeGreaterThan(1)
  })
  it('is bounded, smooth and not periodic', () => {
    const n = createNoise(3)
    let max = 0
    let step = 0
    let prev = n.n2(0, 0.5)
    const samples: number[] = []
    for (let i = 1; i < 4000; i++) {
      const v = n.n2(i * 0.01, 0.5)
      samples.push(v)
      max = Math.max(max, Math.abs(v))
      step = Math.max(step, Math.abs(v - prev))
      prev = v
    }
    expect(max).toBeLessThanOrEqual(1.05)
    expect(step).toBeLessThan(0.08)
    // not a sine: no two far-apart windows repeat
    const w = (o: number) => samples.slice(o, o + 50).join()
    expect(w(100)).not.toBe(w(2100))
  })
  it('curl noise is (nearly) divergence free', () => {
    const n = createNoise(5)
    const e = 0.02
    const f = (x: number, y: number) => n.curl2(x, y, 0.3)
    let div = 0
    for (let i = 0; i < 20; i++) {
      const x = i * 0.37
      const y = i * 0.21
      const d = (f(x + e, y).x - f(x - e, y).x) / (2 * e) + (f(x, y + e).y - f(x, y - e).y) / (2 * e)
      div = Math.max(div, Math.abs(d))
    }
    expect(div).toBeLessThan(0.6)
  })
})

describe('easing tokens', () => {
  it('bezier endpoints and monotonic ease-out', () => {
    for (const k of Object.keys(BEZIERS) as (keyof typeof BEZIERS)[]) {
      expect(ease(k)(0)).toBe(0)
      expect(ease(k)(1)).toBe(1)
    }
    const eo = ease('easeOut')
    expect(eo(0.1)).toBeGreaterThan(0.3)
    let prev = 0
    for (let i = 1; i <= 20; i++) {
      const v = eo(i / 20)
      expect(v).toBeGreaterThanOrEqual(prev)
      prev = v
    }
  })
  it('anticipation curves dip below 0', () => {
    expect(ease('anticipate')(0.15)).toBeLessThan(0)
    expect(cubicBezier(0.25, 0.1, 0.25, 1)(0.5)).toBeCloseTo(0.8, 1)
  })
})

describe('breath', () => {
  it('is asymmetric (4 s in / 6 s out) and smooth at the turning points', () => {
    const inFrac = 0.4
    expect(breathCurve(0, inFrac)).toBeCloseTo(0, 6)
    expect(breathCurve(inFrac, inFrac)).toBeCloseTo(1, 6)
    expect(breathCurve(0.999999, inFrac)).toBeCloseTo(0, 3)
    // inhale rises faster than exhale falls over the same phase distance from the start
    const rise = breathCurve(0.2, inFrac)
    const fall = 1 - breathCurve(inFrac + 0.2, inFrac)
    expect(rise).toBeGreaterThan(0.4)
    expect(fall).toBeLessThan(rise)
    expect(Math.abs(breathCurve(inFrac + 1e-4, inFrac) - 1)).toBeLessThan(1e-3)
  })
})

describe('blink', () => {
  it('blinks at natural, varied intervals with occasional doubles, deterministically', () => {
    const times = (seed: number) => {
      const b = new BlinkController(createRng(seed), [2.8, 6])
      const starts: number[] = []
      let was = 0
      let t = 0
      for (let i = 0; i < 60 * 300; i++) {
        t += 1 / 60
        const c = b.update(1 / 60, [2.8, 6], 1, 0.2, true)
        if (c > 0.5 && was <= 0.5) starts.push(t)
        was = c
      }
      return starts
    }
    const a = times(4)
    expect(a).toEqual(times(4))
    expect(a.length).toBeGreaterThan(40)
    const gaps = a.slice(1).map((v, i) => v - a[i])
    expect(gaps.filter((g) => g < 0.6).length).toBeGreaterThan(2) // double blinks
    const long = gaps.filter((g) => g > 1.5)
    expect(long.length).toBeGreaterThan(20)
    expect(new Set(long.map((g) => g.toFixed(1))).size).toBeGreaterThan(10) // varied
  })
})

const frame = (over: Partial<MotionFrame> = {}): MotionFrame => ({
  dt: 1 / 60, x: 600, y: 450, vx: 0, vy: 0, size: 128, presence: 1, reduced: false, paused: false,
  pointer: { x: 900, y: 450, seen: true, down: false }, idle: 0, forcedGaze: null, stateKey: 'neutral',
  flags: { breath: true, gaze: true, blink: true, squash: true, autonomy: true }, ...over,
})

describe('character motion', () => {
  beforeEach(() => resetRegistry())
  const simulate = (seed: number, n: number, mk: (i: number) => Partial<MotionFrame>) => {
    const m = new CharacterMotion('pet', seed, 'neutral')
    const rows: number[][] = []
    for (let i = 0; i < n; i++) {
      const o = m.update(frame(mk(i)))
      rows.push([o.ox, o.oy, o.rot, o.uni, o.vsx, o.vsy, o.along, o.gx, o.gy, o.lid, o.glow])
    }
    return rows
  }
  it('is deterministic for a seed', () => {
    expect(simulate(9, 600, () => ({ idle: 5 }))).toEqual(simulate(9, 600, () => ({ idle: 5 })))
  })
  it('squash and stretch preserve volume', () => {
    const m = new CharacterMotion('pet', 2, 'neutral')
    let worst = 0
    for (let i = 0; i < 120; i++) {
      const o = m.update(frame({ vx: 1800, x: 600 + i * 30 }))
      worst = Math.max(worst, Math.abs(o.along * o.perp - 1), Math.abs(o.vsx * o.vsy - 1))
    }
    expect(worst).toBeLessThan(1e-9)
    const o = m.update(frame({ vx: 1800 }))
    expect(o.along).toBeGreaterThan(1.05)
  })
  it('impact: a fast move that stops lands with a squash then rebounds past rest', () => {
    const m = new CharacterMotion('pet', 3, 'neutral')
    for (let i = 0; i < 40; i++) m.update(frame({ vx: 2000, vy: 0 }))
    let minAlong = 9
    let maxAlong = 0
    for (let i = 0; i < 120; i++) {
      const o = m.update(frame({ vx: 0, vy: 0 }))
      minAlong = Math.min(minAlong, o.along)
      if (i > 12) maxAlong = Math.max(maxAlong, o.along)
    }
    expect(minAlong).toBeLessThan(0.93)
    expect(maxAlong).toBeGreaterThan(1.005)
  })
  it('reduced motion: no translation, no stretch, no eye motion, glow keeps carrying state', () => {
    const m = new CharacterMotion('pet', 4, 'excited')
    let minGlow = 2
    for (let i = 0; i < 600; i++) {
      const o = m.update(frame({ reduced: true, stateKey: 'excited', vx: 900, idle: 9 }))
      expect(o.ox).toBe(0)
      expect(o.oy).toBe(0)
      expect(o.rot).toBe(0)
      expect(o.uni).toBeCloseTo(1, 2)
      expect(o.along).toBe(1)
      expect(o.gx).toBe(0)
      minGlow = Math.min(minGlow, o.glow)
    }
    expect(minGlow).toBeLessThan(0.95)
  })
  it('paused freezes motion', () => {
    const m = new CharacterMotion('pet', 5, 'curious')
    for (let i = 0; i < 100; i++) m.update(frame())
    const a = { ...m.update(frame({ paused: true })) }
    for (let i = 0; i < 100; i++) m.update(frame({ paused: true }))
    expect(m.update(frame({ paused: true }))).toEqual(a)
  })
  it('every pet state has a distinct motion signature', () => {
    const sigs = Object.entries(PET_SIGNATURES)
    expect(sigs.length).toBe(8)
    const key = (s: (typeof sigs)[0][1]) => JSON.stringify([s.breathIn, s.breathOut, s.hop, s.jitter, s.sink, s.compress, s.hesitancy, s.fixation])
    expect(new Set(sigs.map(([, s]) => key(s))).size).toBe(8)
    const energy = (st: string) => {
      const m = new CharacterMotion('pet', 6, st)
      let e = 0
      let prevY = 0
      for (let i = 0; i < 600; i++) {
        const o = m.update(frame({ stateKey: st }))
        e += Math.abs(o.oy - prevY)
        prevY = o.oy
      }
      return e
    }
    expect(energy('excited')).toBeGreaterThan(energy('neutral') * 2)
    expect(energy('agitated')).toBeGreaterThan(energy('withdrawn') * 3)
    const rej = new CharacterMotion('pet', 7, 'rejected')
    for (let i = 0; i < 300; i++) rej.update(frame({ stateKey: 'rejected' }))
    expect(rej.update(frame({ stateKey: 'rejected' })).oy).toBeGreaterThan(3) // sinks
  })
  it('state change anticipates (counter-move) before releasing', () => {
    const m = new CharacterMotion('pet', 8, 'neutral')
    for (let i = 0; i < 200; i++) m.update(frame({ idle: 0, flags: { breath: false, gaze: false, blink: false, squash: true, autonomy: false } }))
    const base = m.update(frame({ stateKey: 'excited' })).vsy
    let minVsy = base
    let maxVsy = base
    for (let i = 0; i < 90; i++) {
      const o = m.update(frame({ stateKey: 'excited' }))
      minVsy = Math.min(minVsy, o.vsy)
      maxVsy = Math.max(maxVsy, o.vsy)
    }
    expect(minVsy).toBeLessThan(base - 0.02) // crouch
    expect(maxVsy).toBeGreaterThan(base + 0.02) // stretch overshoot
  })
  it('gaze: looks at the pointer when near, at the partner otherwise, with a fast saccade', () => {
    const pet = registerCharacter('pet')
    const partner = registerCharacter('partner')
    partner.x = 300
    partner.y = 450
    partner.presence = 1
    const m = new CharacterMotion('pet', 10, 'neutral')
    m.self = pet
    // pointer near on the right: eyes go right
    let o = newOut()
    for (let i = 0; i < 90; i++) o = m.update(frame({ pointer: { x: 760, y: 450, seen: true, down: false } }))
    expect(o.gx).toBeGreaterThan(0.05)
    // forced gaze at the left: saccade lands within ~150 ms
    let hit = -1
    for (let i = 0; i < 30; i++) {
      o = m.update(frame({ forcedGaze: { x: 100, y: 450 } }))
      if (hit < 0 && o.gx < -0.7) hit = i
    }
    expect(hit).toBeGreaterThan(-1)
    expect(hit / 60).toBeLessThan(0.2)
  })
  it('connected breath locks to the partner', () => {
    const pet = registerCharacter('pet')
    const partner = registerCharacter('partner')
    partner.x = 800
    partner.y = 450
    partner.presence = 1
    partner.stateKey = 'default'
    const m = new CharacterMotion('pet', 11, 'connected')
    m.self = pet
    const pm = new CharacterMotion('partner', 12, 'default')
    pm.self = partner
    pet.presence = 1
    let err = 0
    for (let i = 0; i < 60 * 80; i++) {
      pm.update(frame({ x: 800, stateKey: 'default' }))
      m.update(frame({ stateKey: 'connected' }))
      if (i > 60 * 50) {
        let d = Math.abs(pet.phase - partner.phase)
        d = Math.min(d, 1 - d)
        err = Math.max(err, d)
      }
    }
    expect(err).toBeLessThan(0.08)
  })
  it('aura lookup finds the breath of the nearby owner', () => {
    const e = registerCharacter('pet')
    e.rx = 100
    e.ry = 100
    e.presence = 1
    e.breath = 0.7
    expect(breathNear(110, 95)).toBeCloseTo(0.7)
    expect(breathNear(900, 900)).toBeNull()
  })
})

describe('secondary motion', () => {
  it('follow-through overshoots when the driver stops', () => {
    const f = new FollowThrough(0, 0.12, 0.4)
    let max = 0
    for (let i = 0; i < 240; i++) max = Math.max(max, f.step(1, 1 / 60))
    expect(max).toBeGreaterThan(1.02)
    expect(f.s.x).toBeCloseTo(1, 2)
  })
  it('drag lag trails motion and returns to zero', () => {
    const l = new DragLag(14)
    const o = { x: 0, y: 0 }
    let peak = 0
    for (let i = 0; i < 30; i++) {
      l.step(i * 20, 0, 1 / 60, 1, o)
      peak = Math.max(peak, Math.abs(o.x))
    }
    expect(peak).toBeGreaterThan(2)
    expect(peak).toBeLessThanOrEqual(14.0001)
    for (let i = 0; i < 300; i++) l.step(600, 0, 1 / 60, 1, o)
    expect(Math.abs(o.x)).toBeLessThan(0.05)
  })
})

describe('autonomy', () => {
  const frameA = (over: Partial<AutonomyFrame> = {}): AutonomyFrame => ({
    idle: 10, speed: 0, reduced: false, paused: false, sig: { social: 0.6, wander: 0.7, roam: 28, hesitancy: 0 },
    homeX: 700, homeY: 450, size: 128, neighbours: [{ id: 2, dx: 400, dy: 0, presence: 1 }], ...over,
  })
  const walk = (seed: number, dts: number[], mk: (i: number) => Partial<AutonomyFrame> = () => ({})) => {
    const a = new AutonomyAgent({ seed })
    return dts.map((dt, i) => {
      a.update(dt, frameA(mk(i)))
      return [a.x, a.y, a.authority]
    })
  }
  it('is deterministic: same seed + same frames => identical walk', () => {
    const dts = Array.from({ length: 900 }, (_, i) => (i % 3 ? 1 / 60 : 1 / 50))
    expect(walk(3, dts)).toEqual(walk(3, dts))
    expect(walk(3, dts)).not.toEqual(walk(4, dts))
  })
  it('is frame-rate independent (fixed internal step): 30 vs 60 fps end close', () => {
    const a = walk(5, Array(60 * 12).fill(1 / 60)).at(-1)!
    const b = walk(5, Array(30 * 12).fill(1 / 30)).at(-1)!
    expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeLessThan(2.5)
  })
  it('wanders only while idle, stays inside its roam radius and on stage', () => {
    const rows = walk(6, Array(60 * 60).fill(1 / 60))
    const maxR = Math.max(...rows.map((r) => Math.hypot(r[0], r[1])))
    expect(maxR).toBeGreaterThan(4)
    expect(maxR).toBeLessThan(28 * 1.5)
    expect(rows.at(-1)![2]).toBeCloseTo(1, 2)
    const idle0 = walk(6, Array(60 * 10).fill(1 / 60), () => ({ idle: 0 }))
    expect(Math.max(...idle0.map((r) => Math.hypot(r[0], r[1])))).toBe(0)
  })
  it('yields immediately to user input (no fighting): authority collapses within ~0.15 s', () => {
    const a = new AutonomyAgent({ seed: 7 })
    for (let i = 0; i < 60 * 20; i++) a.update(1 / 60, frameA())
    expect(Math.hypot(a.x, a.y)).toBeGreaterThan(2)
    for (let i = 0; i < 9; i++) a.update(1 / 60, frameA({ idle: 0 }))
    expect(a.authority).toBeLessThan(0.25)
    expect(Math.hypot(a.x, a.y)).toBeLessThan(0.25 * 28)
    for (let i = 0; i < 30; i++) a.update(1 / 60, frameA({ idle: 0 }))
    expect(Math.hypot(a.x, a.y)).toBeLessThan(0.05)
  })
  it('does nothing under reduced motion, pause, or while physics moves the body', () => {
    for (const o of [{ reduced: true }, { paused: true }, { speed: 400 }]) {
      const rows = walk(8, Array(600).fill(1 / 60), () => o)
      expect(Math.max(...rows.map((r) => Math.hypot(r[0], r[1])))).toBe(0)
    }
  })
  it('approaches a friendly neighbour and retreats from one when withdrawn', () => {
    const mean = (social: number) => {
      const a = new AutonomyAgent({ seed: 9 })
      let sx = 0
      let n = 0
      for (let i = 0; i < 60 * 90; i++) {
        a.update(1 / 60, frameA({ sig: { social, wander: 0.2, roam: 30, hesitancy: 0 } }))
        if (i > 600) {
          sx += a.x
          n++
        }
      }
      return sx / n
    }
    expect(mean(0.85)).toBeGreaterThan(3)
    expect(mean(-0.7)).toBeLessThan(-2)
  })
  it('notices a neighbour once it comes into range', () => {
    const a = new AutonomyAgent({ seed: 10 })
    for (let i = 0; i < 200; i++) a.update(1 / 60, frameA({ neighbours: [{ id: 5, dx: 900, dy: 0, presence: 1 }] }))
    expect(a.takeNotice()).toBeNull()
    for (let i = 0; i < 10; i++) a.update(1 / 60, frameA({ neighbours: [{ id: 5, dx: 300, dy: 0, presence: 1 }] }))
    expect(a.takeNotice()).toBe(5)
  })
  it('user activity tracker reports idle time', () => {
    markUserActive(performance.now() / 1000 - 3)
    expect(userIdleSeconds()).toBeGreaterThan(2.9)
    markUserActive()
    expect(userIdleSeconds()).toBeLessThan(0.1)
  })
})
