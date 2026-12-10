import { describe, expect, it } from 'vitest'
import { PhysicsWorld, createBody, createRope, fieldForce, keepApart, springForce, stepRope } from './world'

describe('springForce', () => {
  it('pulls toward target and damps velocity', () => {
    const f = springForce({ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 10, y: 0 }, 5, 1)
    expect(f.x).toBe(50)
    const g = springForce({ x: 10, y: 0 }, { x: 4, y: 0 }, { x: 10, y: 0 }, 5, 2)
    expect(g.x).toBe(-8)
  })
})

describe('fieldForce', () => {
  it('attracts with positive strength, repels with negative', () => {
    const a = fieldForce({ x: 0, y: 0 }, { x: 100, y: 0 }, { strength: 1e6 })
    const r = fieldForce({ x: 0, y: 0 }, { x: 100, y: 0 }, { strength: -1e6 })
    expect(a.x).toBeGreaterThan(0)
    expect(r.x).toBeLessThan(0)
    expect(a.x).toBeCloseTo(-r.x)
  })
  it('falls off ~inverse-square at large distance', () => {
    const near = fieldForce({ x: 0, y: 0 }, { x: 200, y: 0 }, { strength: 1e6, softening: 1 })
    const far = fieldForce({ x: 0, y: 0 }, { x: 400, y: 0 }, { strength: 1e6, softening: 1 })
    expect(near.x / far.x).toBeCloseTo(4, 1)
  })
  it('is finite and clamped at zero distance', () => {
    const f = fieldForce({ x: 0, y: 0 }, { x: 0.001, y: 0 }, { strength: 1e9, softening: 20, maxForce: 100 })
    expect(Number.isFinite(f.x)).toBe(true)
    expect(Math.hypot(f.x, f.y)).toBeLessThanOrEqual(100 + 1e-9)
  })
  it('respects range', () => {
    expect(fieldForce({ x: 0, y: 0 }, { x: 500, y: 0 }, { strength: 1e6, range: 300 }).x).toBe(0)
  })
})

describe('PhysicsWorld', () => {
  it('uses a fixed timestep accumulator (frame-rate independent)', () => {
    const run = (frame: number) => {
      const w = new PhysicsWorld({ fixedDt: 1 / 120 })
      const b = w.add(createBody({ id: 'a', x: 0, y: 0, drag: 0 }))
      b.vel.x = 100
      for (let t = 0; t < 1 - 1e-9; t += frame) w.step(frame)
      return b.pos.x
    }
    expect(run(1 / 60)).toBeCloseTo(run(1 / 30), 0)
    expect(run(1 / 60)).toBeCloseTo(100, 0)
  })

  it('caps substeps per frame', () => {
    const w = new PhysicsWorld({ fixedDt: 1 / 120, maxSubsteps: 4 })
    expect(w.step(0.2)).toBe(4)
  })

  it('spring-damper settles on the target without overshoot blowing up', () => {
    const w = new PhysicsWorld()
    const b = w.add(createBody({ id: 'a', x: 0, y: 0, stiffness: 40, damping: 12.65 }))
    b.target = { x: 200, y: 50 }
    for (let i = 0; i < 600; i++) w.step(1 / 60)
    expect(b.pos.x).toBeCloseTo(200, 1)
    expect(b.pos.y).toBeCloseTo(50, 1)
    expect(Math.hypot(b.vel.x, b.vel.y)).toBeLessThan(0.01)
  })

  it('magnetic attraction pulls two bodies together; repulsion pushes apart', () => {
    const mk = (s: number) => {
      const w = new PhysicsWorld()
      const a = w.add(createBody({ id: 'a', x: 0, y: 0, drag: 1 }))
      const b = w.add(createBody({ id: 'b', x: 300, y: 0, drag: 1 }))
      w.addField({ a, b, strength: s, softening: 40, maxForce: 4000 })
      for (let i = 0; i < 120; i++) w.step(1 / 60)
      return b.pos.x - a.pos.x
    }
    expect(mk(2e7)).toBeLessThan(300)
    expect(mk(-2e7)).toBeGreaterThan(300)
  })

  it('pointer field attracts non-grabbed bodies', () => {
    const w = new PhysicsWorld()
    const b = w.add(createBody({ id: 'a', x: 0, y: 0, drag: 2 }))
    w.pointer = { ...w.pointer, active: true, strength: 5e6, pos: { x: 200, y: 0 } }
    for (let i = 0; i < 60; i++) w.step(1 / 60)
    expect(b.pos.x).toBeGreaterThan(5)
  })

  it('drag moves a body exactly with the pointer and flings on release', () => {
    const w = new PhysicsWorld()
    const b = w.add(createBody({ id: 'a', x: 100, y: 100, drag: 0 }))
    w.grab(b, 100, 100, 0)
    w.dragTo(120, 100, 0.05)
    w.dragTo(160, 100, 0.1)
    expect(b.pos.x).toBe(160)
    expect(w.isDragging).toBe(true)
    const v = w.release(0.1)
    expect(v.x).toBeGreaterThan(400)
    const x0 = b.pos.x
    for (let i = 0; i < 30; i++) w.step(1 / 60)
    expect(b.pos.x).toBeGreaterThan(x0 + 100)
  })

  it('does not fling if the pointer was stationary before release', () => {
    const w = new PhysicsWorld()
    const b = w.add(createBody({ id: 'a', x: 0, y: 0 }))
    w.grab(b, 0, 0, 0)
    w.dragTo(50, 0, 0.05)
    expect(w.release(1.0).x).toBe(0)
  })

  it('bounds reflect bodies', () => {
    const w = new PhysicsWorld()
    w.bounds = { minX: 0, minY: 0, maxX: 100, maxY: 100 }
    const b = w.add(createBody({ id: 'a', x: 90, y: 50, drag: 0 }))
    b.vel.x = 500
    for (let i = 0; i < 30; i++) w.step(1 / 60)
    expect(b.pos.x).toBeLessThanOrEqual(100)
  })
})

describe('rope', () => {
  it('keeps segment lengths near rest and follows the head', () => {
    const rope = createRope(12, { x: 0, y: 0 }, { x: 0, y: 1 }, 10)
    for (let i = 0; i < 120; i++) stepRope(rope, { x: 100 + i, y: 0 }, 1 / 60)
    expect(rope.points[0].x).toBe(219)
    for (let i = 0; i < rope.points.length - 1; i++) {
      const d = Math.hypot(rope.points[i + 1].x - rope.points[i].x, rope.points[i + 1].y - rope.points[i].y)
      expect(d).toBeGreaterThan(7)
      expect(d).toBeLessThan(14)
    }
    expect(rope.points[11].x).toBeGreaterThan(150)
  })
})

describe('personal space: the Pet and its companion never overlap', () => {
  it('a target on top of the other character is never reached; they settle at the rim', () => {
    const w = new PhysicsWorld()
    const pet = w.add(createBody({ id: 'pet', x: 0, y: 0, radius: 60, collide: false }))
    const partner = w.add(createBody({ id: 'partner', x: 300, y: 0, radius: 60, collide: false }))
    pet.target = { x: 300, y: 0 }
    partner.target = { x: 300, y: 0 }
    let closest = Infinity
    for (let i = 0; i < 600; i++) {
      w.step(1 / 60)
      closest = Math.min(closest, Math.hypot(partner.pos.x - pet.pos.x, partner.pos.y - pet.pos.y))
    }
    expect(closest).toBeGreaterThanOrEqual(120 * w.personalSpace.scale - 0.5)
  })

  it('a dragged body stays under the finger: the other one makes room', () => {
    const pet = createBody({ id: 'pet', x: 0, y: 0, radius: 50 })
    const other = createBody({ id: 'other', x: 10, y: 0, radius: 50 })
    keepApart(pet, other, 1, true, false)
    expect(pet.pos).toEqual({ x: 0, y: 0 })
    expect(other.pos.x).toBeCloseTo(100)
  })

  it('other bodies (memories, lights) are not affected', () => {
    const w = new PhysicsWorld()
    const pet = w.add(createBody({ id: 'pet', x: 0, y: 0, radius: 60 }))
    const light = w.add(createBody({ id: 'moment-1', x: 5, y: 0, radius: 60 }))
    w.step(1 / 60)
    expect(Math.hypot(light.pos.x - pet.pos.x, light.pos.y - pet.pos.y)).toBeLessThan(20)
  })
})
