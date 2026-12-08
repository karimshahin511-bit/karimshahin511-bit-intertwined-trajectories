import { describe, expect, it } from 'vitest'
import { SoulFlight } from './flight'

const A = { x: 627, y: 454 }
const B = { x: 811, y: 451 }
const run = (reach = 0, steps = 700) => {
  const f = new SoulFlight({ a: A, b: B })
  for (let i = 0; i < steps; i++) f.update(1 / 60, reach)
  return f
}

describe('SoulFlight', () => {
  it('starts apart and ends at the authored rest pose, locked in phase', () => {
    const f = new SoulFlight({ a: A, b: B })
    expect(f.state.dist).toBeGreaterThan(380)
    const e = run()
    expect(e.state.u).toBe(1)
    expect(Math.hypot(e.state.a.x - A.x, e.state.a.y - A.y)).toBeLessThan(6)
    expect(Math.hypot(e.state.b.x - B.x, e.state.b.y - B.y)).toBeLessThan(6)
    expect(e.state.r).toBeGreaterThan(0.97)
    expect(e.state.phase).toBe('dance')
  })
  it('is deterministic', () => {
    const a = run(), b = run()
    expect(a.state.a).toEqual(b.state.a)
    expect(a.state.r).toBe(b.state.r)
  })
  it('coupling rises as the souls approach', () => {
    const f = new SoulFlight({ a: A, b: B })
    const ks: number[] = []
    for (let i = 0; i < 540; i++) { f.update(1 / 60); if (i % 90 === 0) ks.push(f.state.k) }
    for (let i = 1; i < ks.length; i++) expect(ks[i]).toBeGreaterThanOrEqual(ks[i - 1] - 1e-9)
  })
  it('leaning in speeds the approach', () => {
    const f1 = new SoulFlight({ a: A, b: B }), f2 = new SoulFlight({ a: A, b: B })
    for (let i = 0; i < 200; i++) { f1.update(1 / 60, 0); f2.update(1 / 60, 1) }
    expect(f2.u).toBeGreaterThan(f1.u)
  })
  it('reduced motion cuts to the end pose', () => {
    const f = new SoulFlight({ a: A, b: B })
    f.update(0.016, 0, true)
    expect(f.state.u).toBe(1)
    expect(f.state.dist).toBeCloseTo(Math.hypot(B.x - A.x, B.y - A.y), 0)
  })
})
