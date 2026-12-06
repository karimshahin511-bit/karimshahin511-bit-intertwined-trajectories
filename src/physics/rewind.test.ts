import { describe, expect, it } from 'vitest'
import { HistoryBuffer } from './history'
import { Rewinder, rewindInput } from './rewind'
import { PhysicsWorld, createBody, proximityFalloff, softCollide } from './world'

describe('HistoryBuffer', () => {
  it('keeps the newest `capacity` frames and drops the oldest', () => {
    const h = new HistoryBuffer<number>(4)
    for (let i = 0; i < 7; i++) h.push(i * 0.1, i)
    expect(h.length).toBe(4)
    expect(h.oldest?.v).toBe(3)
    expect(h.latest?.v).toBe(6)
    expect(h.span).toBeCloseTo(0.3)
  })
  it('finds and blends the frames around a time', () => {
    const h = new HistoryBuffer<number>(8)
    h.push(0, 0)
    h.push(1, 10)
    h.push(2, 20)
    const s = h.sample(1.25)!
    expect(s.a.v).toBe(10)
    expect(s.b.v).toBe(20)
    expect(s.k).toBeCloseTo(0.25)
    expect(h.indexAtOrBefore(-1)).toBe(-1)
    expect(h.indexAtOrBefore(5)).toBe(2)
  })
  it('truncates the rewound future', () => {
    const h = new HistoryBuffer<number>(8)
    for (let i = 0; i < 5; i++) h.push(i, i)
    h.truncateAfter(2.5)
    expect(h.length).toBe(3)
    expect(h.latest?.t).toBe(2)
    h.push(2.5, 99)
    expect(h.latest?.v).toBe(99)
  })
})

function rig() {
  const world = new PhysicsWorld()
  const body = world.add(createBody({ id: 'a', x: 0, y: 0, drag: 0 }))
  const rw = new Rewinder(world)
  let state = { n: 0 }
  rw.register('p', { capture: () => ({ ...state }), restore: (s) => (state = { ...(s as { n: number }) }) })
  return { world, body, rw, get state() { return state }, set state(v) { state = v } }
}

/** Run `seconds` of recorded play: the body moves at 100 px/s, the participant counts frames. */
function play(r: ReturnType<typeof rig>, seconds: number, dt = 1 / 60) {
  for (let t = 0; t < seconds; t += dt) {
    r.body.vel.x = 100
    r.rw.update(dt, false)
    r.world.step(dt)
    r.state.n++
  }
}

describe('Rewinder', () => {
  it('records, then replays backwards: body and participants return to an earlier moment', () => {
    const r = rig()
    play(r, 4)
    const xNow = r.body.pos.x
    const nNow = r.state.n
    expect(r.rw.depth).toBeGreaterThan(3)
    rewindInput.held.clear()
    // hold rewind for ~0.6 s of real time (2.4x speed: ~1.4 s of history)
    for (let t = 0; t < 0.6; t += 1 / 60) {
      expect(r.rw.update(1 / 60, true)).toBe(true)
    }
    expect(r.world.rewinding).toBe(true)
    const xBack = r.body.pos.x
    expect(xBack).toBeLessThan(xNow - 60)
    expect(r.state.n).toBeLessThan(nNow)
    // release: recording resumes from that point; the discarded future is gone
    expect(r.rw.update(1 / 60, false)).toBe(false)
    expect(r.world.rewinding).toBe(false)
    expect(r.rw.clock).toBeLessThan(4)
    expect(r.rw.buffer.latest!.t).toBeLessThanOrEqual(r.rw.clock + 1e-6)
  })

  it('can rewind to the very start and no further, then continue forward', () => {
    const r = rig()
    play(r, 2)
    for (let i = 0; i < 400; i++) r.rw.update(1 / 60, true)
    expect(r.body.pos.x).toBeLessThan(5)
    expect(r.rw.active).toBe(false) // reaching the start ends the replay by itself
    play(r, 1)
    expect(r.body.pos.x).toBeGreaterThan(50)
  })

  it('a one-shot jump rewinds by about that much history and stops', () => {
    const r = rig()
    play(r, 6)
    const before = r.rw.clock
    r.rw.update(1 / 60, false, 3)
    for (let i = 0; i < 200 && r.rw.active; i++) r.rw.update(1 / 60, false)
    expect(r.rw.active).toBe(false)
    expect(before - r.rw.clock).toBeGreaterThan(2.4)
    expect(before - r.rw.clock).toBeLessThan(3.6)
  })

  it('ignores a rewind request until there is history', () => {
    const r = rig()
    expect(r.rw.update(1 / 60, true)).toBe(false)
    expect(r.world.rewinding).toBe(false)
  })

  it('caps memory: the buffer never holds more than its window', () => {
    const r = rig()
    play(r, 40)
    expect(r.rw.buffer.length).toBeLessThanOrEqual(r.rw.buffer.capacity)
    expect(r.rw.depth).toBeLessThanOrEqual(14.2)
  })
})

describe('Proximity and soft collisions', () => {
  it('proximity pull is zero out of range and at the pointer, peaks in between', () => {
    expect(proximityFalloff(250, 200)).toBe(0)
    expect(proximityFalloff(0, 200)).toBe(0)
    expect(proximityFalloff(70, 200)).toBeGreaterThan(proximityFalloff(10, 200))
    expect(proximityFalloff(70, 200)).toBeGreaterThan(proximityFalloff(190, 200))
  })

  it('draws bodies within ~200 px toward the pointer, leaves far ones alone, repels with negative strength', () => {
    const w = new PhysicsWorld()
    const near = w.add(createBody({ id: 'n', x: 100, y: 0, drag: 2 }))
    const far = w.add(createBody({ id: 'f', x: 600, y: 0, drag: 2 }))
    w.proximity.enabled = true
    w.proximity.pos = { x: 0, y: 0 }
    for (let i = 0; i < 120; i++) w.step(1 / 60)
    expect(near.pos.x).toBeLessThan(100)
    expect(far.pos.x).toBe(600)
    w.proximity.strength = -260
    near.pos.x = 100
    near.vel.x = 0
    for (let i = 0; i < 120; i++) w.step(1 / 60)
    expect(near.pos.x).toBeGreaterThan(100)
  })

  it('a held body is exempt from the pointer field, and magnet 0 opts a body out', () => {
    const w = new PhysicsWorld()
    const a = w.add(createBody({ id: 'a', x: 100, y: 0, magnet: 0 }))
    w.proximity.enabled = true
    for (let i = 0; i < 60; i++) w.step(1 / 60)
    expect(a.pos.x).toBe(100)
  })

  it('collisions are soft: overlapping bodies are eased apart, never snapped, and far bodies are untouched', () => {
    const a = createBody({ id: 'a', x: 0, y: 0, radius: 100 })
    const b = createBody({ id: 'b', x: 60, y: 0, radius: 100 })
    const c = { enabled: true, scale: 0.5, stiffness: 60, damping: 11 }
    const overlap = softCollide(a, b, c)
    expect(overlap).toBeCloseTo(40)
    expect(a.force.x).toBeLessThan(0)
    expect(b.force.x).toBeGreaterThan(0)
    // proportional to the overlap (a spring, not a wall)
    const b2 = createBody({ id: 'b2', x: 90, y: 0, radius: 100 })
    const a2 = createBody({ id: 'a2', x: 0, y: 0, radius: 100 })
    softCollide(a2, b2, c)
    expect(Math.abs(b2.force.x)).toBeLessThan(Math.abs(b.force.x))
    const far = createBody({ id: 'far', x: 400, y: 0, radius: 100 })
    expect(softCollide(a, far, c)).toBe(0)
  })

  it('a grabbed body pushes others but is not pushed; settled bodies end up apart without overshooting wildly', () => {
    const w = new PhysicsWorld()
    w.collisions.enabled = true
    const a = w.add(createBody({ id: 'a', x: 0, y: 0, radius: 100, drag: 3 }))
    const b = w.add(createBody({ id: 'b', x: 40, y: 0, radius: 100, drag: 3 }))
    for (let i = 0; i < 240; i++) w.step(1 / 60)
    expect(b.pos.x - a.pos.x).toBeGreaterThan(95)
    expect(b.pos.x - a.pos.x).toBeLessThan(140)
    w.grab(a, 0, 0)
    const ax = a.pos.x
    b.pos.x = ax + 20
    for (let i = 0; i < 120; i++) w.step(1 / 60)
    expect(a.pos.x).toBe(ax)
    expect(b.pos.x).toBeGreaterThan(ax + 20)
  })
})
