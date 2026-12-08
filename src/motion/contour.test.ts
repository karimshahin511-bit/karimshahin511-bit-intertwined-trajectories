import { describe, expect, it } from 'vitest'
import { Contour, CONTOUR_LIMITS, maxTurning, polyArea, polyCentroid, perimeter, proximityDeform, selfIntersects, type ProximitySource } from './contour'
import { createRng } from './rng'

const rnd = (seed: number) => createRng(seed)

function randomPulls(c: Contour, seed: number, count: number, reach = 1.2): void {
  const r = rnd(seed)
  for (let k = 0; k < count; k++) {
    c.grab(Math.floor(r.next() * c.n))
    const steps = 1 + Math.floor(r.next() * 6)
    for (let s = 0; s < steps; s++) c.drag((r.next() - 0.5) * reach, (r.next() - 0.5) * reach)
    c.release()
  }
}

describe('Contour constraints', () => {
  for (const n of [48, 56, 64]) {
    it(`n = ${n}: starts as a legal circle`, () => {
      const c = new Contour({ n })
      expect(c.check(c.rest).ok).toBe(true)
      expect(c.isDefault()).toBe(true)
      expect(c.rest.length).toBe(n * 2)
    })

    it(`n = ${n}: area stays within +-3 % of rest after 150 random pulls (every intermediate state)`, () => {
      const c = new Contour({ n })
      const r = rnd(7 + n)
      let worst = 0
      for (let k = 0; k < 150; k++) {
        c.grab(Math.floor(r.next() * n))
        for (let s = 0; s < 4; s++) {
          c.drag((r.next() - 0.5) * 1.4, (r.next() - 0.5) * 1.4)
          worst = Math.max(worst, Math.abs(polyArea(c.rest, n) / c.area0 - 1))
        }
        c.release()
      }
      expect(worst).toBeLessThanOrEqual(0.03)
    })

    it(`n = ${n}: no self-intersections (rest or drawn) after random pulls`, () => {
      const c = new Contour({ n })
      for (let seed = 1; seed <= 12; seed++) {
        randomPulls(c, seed * 31 + n, 14, 1.6)
        expect(selfIntersects(c.rest, n)).toBe(false)
        for (let f = 0; f < 30; f++) {
          c.step(1 / 60)
          expect(selfIntersects(c.disp, n)).toBe(false)
        }
      }
    })
  }

  it('every legal state respects the stretch, bend, radius and solidity limits', () => {
    const c = new Contour()
    const r = rnd(99)
    for (let k = 0; k < 120; k++) {
      c.grab(Math.floor(r.next() * c.n))
      c.drag((r.next() - 0.5) * 1.5, (r.next() - 0.5) * 1.5)
      c.release()
      const ck = c.check(c.rest)
      expect(ck.ok).toBe(true)
      expect(ck.stretch).toBeGreaterThanOrEqual(CONTOUR_LIMITS.minStretch)
      expect(ck.stretch).toBeLessThanOrEqual(CONTOUR_LIMITS.maxStretch)
      expect(maxTurning(c.rest, c.n)).toBeLessThanOrEqual(CONTOUR_LIMITS.maxTurn * 1.05)
      expect(ck.rMax).toBeLessThanOrEqual(CONTOUR_LIMITS.rMax * 1.03)
      expect(ck.rMin).toBeGreaterThanOrEqual(CONTOUR_LIMITS.rMin * 0.97)
      expect(ck.solidity).toBeGreaterThanOrEqual(CONTOUR_LIMITS.minSolidity)
    }
  })

  it('a huge pull is clipped, not obeyed: the stretch limit holds', () => {
    const c = new Contour()
    c.grab(0)
    c.drag(40, 0)
    c.release()
    const st = perimeter(c.rest, c.n) / c.perim0
    expect(st).toBeLessThanOrEqual(CONTOUR_LIMITS.maxStretch)
    expect(c.check(c.rest).ok).toBe(true)
    // it did deform: not the circle any more
    expect(c.isDefault()).toBe(false)
    // and it is usable: a real, recognisable bulge, bounded by the radius envelope
    const ck = c.check(c.rest)
    expect(ck.rMax).toBeGreaterThan(1.25)
    expect(ck.rMax).toBeLessThanOrEqual(CONTOUR_LIMITS.rMax * 1.03)
  })

  it('eyes always stay inside the outline', () => {
    const c = new Contour()
    // try to push the outline through the face from the top
    c.grab(c.anchorVertex(2))
    for (let i = 0; i < 40; i++) c.drag(0, -0.1)
    c.release()
    const ck = c.check(c.rest)
    expect(ck.ok).toBe(true)
  })

  it('recenter puts the centroid at the origin without changing the shape', () => {
    const c = new Contour()
    randomPulls(c, 5, 6)
    const area = polyArea(c.rest, c.n)
    const [cx, cy] = c.recenter()
    expect(Number.isFinite(cx + cy)).toBe(true)
    const [nx, ny] = polyCentroid(c.rest, c.n)
    expect(Math.hypot(nx, ny)).toBeLessThan(1e-9)
    expect(polyArea(c.rest, c.n)).toBeCloseTo(area, 9)
  })

  it('the drawn contour springs back to the rest shape (elastic, settles)', () => {
    const c = new Contour()
    c.wobble(6)
    let peak = 0
    for (let i = 0; i < 20; i++) {
      c.step(1 / 60)
      let d = 0
      for (let k = 0; k < c.n * 2; k++) d = Math.max(d, Math.abs(c.disp[k] - c.rest[k]))
      peak = Math.max(peak, d)
    }
    expect(peak).toBeGreaterThan(0.01)
    for (let i = 0; i < 240; i++) c.step(1 / 60)
    let d = 0
    for (let k = 0; k < c.n * 2; k++) d = Math.max(d, Math.abs(c.disp[k] - c.rest[k]))
    expect(d).toBeLessThan(1e-3)
  })

  it('reduced motion snaps to the rest shape with no overshoot', () => {
    const c = new Contour()
    c.wobble(6)
    c.step(1 / 60, true)
    expect(Array.from(c.disp)).toEqual(Array.from(c.rest))
  })

  it('keyboard nudges move an anchor and stay legal; the same nudges reproduce the same shape', () => {
    const a = new Contour()
    const b = new Contour()
    for (const c of [a, b]) {
      for (let i = 0; i < 6; i++) c.nudge(0, 0.1, 0)
      for (let i = 0; i < 4; i++) c.nudge(3, -0.08, 0.05)
    }
    expect(a.check(a.rest).ok).toBe(true)
    expect(a.isDefault()).toBe(false)
    expect(a.toArray()).toEqual(b.toArray())
  })

  it('stored shapes round-trip; broken data falls back to the round Pet', () => {
    const a = new Contour()
    randomPulls(a, 3, 5)
    const saved = a.toArray()
    const b = new Contour()
    expect(b.load(saved)).toBe(true)
    expect(b.check(b.rest).ok).toBe(true)
    const worst = Math.max(...saved.map((v, i) => Math.abs(v - b.rest[i])))
    expect(worst).toBeLessThan(1e-3)
    const c = new Contour()
    expect(c.load([1, 2, 3])).toBe(false)
    expect(c.isDefault()).toBe(true)
    // a self-crossing bow-tie is rejected
    const bow = saved.slice()
    for (let i = 0; i < 10; i++) {
      const t = bow[2 * i]
      bow[2 * i] = bow[2 * (i + 20)]
      bow[2 * (i + 20)] = t
    }
    expect(new Contour().load(bow)).toBe(false)
  })

  it('is deterministic: same pulls, same shape', () => {
    const a = new Contour()
    const b = new Contour()
    randomPulls(a, 123, 20)
    randomPulls(b, 123, 20)
    expect(a.toArray()).toEqual(b.toArray())
  })
})

describe('proximityDeform', () => {
  it('bulges toward a source, preserves area exactly, and caps the amplitude', () => {
    const c = new Contour()
    const out = new Float64Array(c.n * 2)
    const src: ProximitySource[] = [{ dx: 1, dy: 0, strength: 1, sign: 1 }]
    proximityDeform(c.rest, out, c.n, c.area0, src)
    expect(polyArea(out, c.n)).toBeCloseTo(c.area0, 6)
    // vertex 0 faces +x: pushed out relative to the opposite vertex
    const right = Math.hypot(out[0], out[1])
    const left = Math.hypot(out[2 * (c.n / 2)], out[2 * (c.n / 2) + 1])
    expect(right).toBeGreaterThan(left)
    let dev = 0
    for (let i = 0; i < c.n; i++) dev = Math.max(dev, Math.abs(Math.hypot(out[2 * i], out[2 * i + 1]) - 1))
    expect(dev).toBeLessThan(0.1)
    expect(selfIntersects(out, c.n)).toBe(false)
  })

  it('a dent (sign -1) pulls the facing side in', () => {
    const c = new Contour()
    const out = new Float64Array(c.n * 2)
    proximityDeform(c.rest, out, c.n, c.area0, [{ dx: 1, dy: 0, strength: 1, sign: -1 }])
    expect(Math.hypot(out[0], out[1])).toBeLessThan(Math.hypot(out[c.n], out[c.n + 1]))
  })
})
