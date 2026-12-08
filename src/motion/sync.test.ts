import { describe, expect, it } from 'vitest'
import { connectionOf, couplingStrength, kuramotoStep, lockThreshold, orderParameter, phaseDiff, stepPhases, wrap01, type PhaseSet } from './sync'

const run = (phases: number[], omega: number[], K: number, seconds: number, dt = 1 / 60) => {
  for (let t = 0; t < seconds; t += dt) kuramotoStep(phases, omega, () => K, dt)
  return orderParameter(phases)
}

describe('Kuramoto sync', () => {
  it('two detuned oscillators lock above the critical coupling (r -> 1) and drift without it', () => {
    const omega = [0.1, 0.13] // 0.03 Hz detuning
    const kc = lockThreshold(0.03)
    expect(run([0, 0.5], omega, kc * 4, 60)).toBeGreaterThan(0.99)
    // r averaged over the run stays low with K = 0 (phases drift through every relation)
    const p = [0, 0.5]
    let sum = 0
    let n = 0
    for (let t = 0; t < 120; t += 1 / 60) {
      kuramotoStep(p, omega, () => 0, 1 / 60)
      sum += orderParameter(p)
      n++
    }
    expect(sum / n).toBeLessThan(0.8)
    expect(p[0] - p[1]).not.toBeNaN()
  })

  it('the locked phase offset is small and stable', () => {
    const p = [0.1, 0.62]
    run(p, [0.1, 0.12], 0.5, 90)
    const d1 = Math.abs(phaseDiff(p[0], p[1]))
    run(p, [0.1, 0.12], 0.5, 5)
    const d2 = Math.abs(phaseDiff(p[0], p[1]))
    expect(d1).toBeLessThan(0.08)
    expect(Math.abs(d1 - d2)).toBeLessThan(0.01)
  })

  it('a population of 8 converges with enough coupling (order parameter rises monotonically in the mean)', () => {
    const omega = Array.from({ length: 8 }, (_, i) => 0.1 + 0.004 * i)
    const phases = Array.from({ length: 8 }, (_, i) => (i * 0.137) % 1)
    const r0 = orderParameter(phases)
    const r1 = run(phases.slice(), omega, 0.8 / 8 * 4, 40)
    expect(r1).toBeGreaterThan(r0)
    expect(r1).toBeGreaterThan(0.95)
  })

  it('is frame-rate independent (30 fps vs 144 fps end up within a hair)', () => {
    const a = [0, 0.4]
    const b = [0, 0.4]
    for (let t = 0; t < 20; t += 1 / 30) kuramotoStep(a, [0.1, 0.12], () => 0.6, 1 / 30)
    for (let t = 0; t < 20; t += 1 / 144) kuramotoStep(b, [0.1, 0.12], () => 0.6, 1 / 144)
    expect(Math.abs(phaseDiff(a[0], b[0]))).toBeLessThan(0.02)
  })

  it('stepPhases: two bodies at different breath rates synchronise when close and connected, not when far or rejected', () => {
    const simulate = (dist: number, state: string) => {
      const a: PhaseSet = { breath: 0, pulse: 0.2, eye: 0.7 }
      const b: PhaseSet = { breath: 0.5, pulse: 0.9, eye: 0.1 }
      const k = couplingStrength(dist, 128, connectionOf(state))
      let late = 0
      let cnt = 0
      for (let t = 0; t < 60; t += 1 / 60) {
        stepPhases(a, 0.1, b, k, 1 / 60)
        stepPhases(b, 0.12, a, k, 1 / 60)
        if (t > 40) {
          late += orderParameter([a.breath, b.breath])
          cnt++
        }
      }
      return late / cnt
    }
    expect(simulate(180, 'connected')).toBeGreaterThan(0.98)
    expect(simulate(900, 'connected')).toBeLessThan(0.9)
    expect(simulate(180, 'rejected')).toBeLessThan(simulate(180, 'connected'))
  })

  it('coupling rises with proximity and connection, is zero out of reach', () => {
    expect(couplingStrength(100, 128, 1)).toBeGreaterThan(couplingStrength(300, 128, 1))
    expect(couplingStrength(200, 128, 1)).toBeGreaterThan(couplingStrength(200, 128, 0.2))
    expect(couplingStrength(2000, 128, 1)).toBe(0)
  })

  it('phase helpers', () => {
    expect(wrap01(-0.25)).toBeCloseTo(0.75)
    expect(phaseDiff(0.95, 0.05)).toBeCloseTo(0.1)
    expect(phaseDiff(0.05, 0.95)).toBeCloseTo(-0.1)
  })
})
