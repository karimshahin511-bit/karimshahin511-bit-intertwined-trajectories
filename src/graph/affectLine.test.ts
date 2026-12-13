import { describe, expect, it } from 'vitest'
import { travelAlong } from './affectLine'
import {
  EPISODE_W, MEETINGS, NODE_POINTS, PARTNER_JOURNEY, PARTNER_LEVEL, PET_JOURNEY, PET_LEVEL, PET_MOTION, VALENCE_H, partnerOffset, petOffset,
} from './journeyPath'

const samples = (n = 400) => Array.from({ length: n + 1 }, (_, i) => i / n)
/** Number of direction changes of a sequence (a measure of how much a line moves). */
const turns = (v: number[]) => {
  let t = 0
  for (let i = 2; i < v.length; i++) if (Math.sign(v[i] - v[i - 1]) * Math.sign(v[i - 1] - v[i - 2]) < 0) t++
  return t
}
const stretch = (line: typeof PET_JOURNEY, s: number) => line.pts.slice(line.nodeIdx[s - 1], line.nodeIdx[s] + 1)

describe('the Graph World as an emotional chart (group sketch): time to the right, feeling up and down', () => {
  it('time runs left to right: node after node, one episode apart', () => {
    for (let i = 1; i < NODE_POINTS.length; i++) expect(NODE_POINTS[i].x - NODE_POINTS[i - 1].x).toBeCloseTo(EPISODE_W)
  })

  it('height is the feeling: Connection high, the Rejection the lowest point, Shared moments high again', () => {
    const lowest = Math.max(...PET_JOURNEY.pts.map((p) => p.y)) // y is down
    const rejection = stretch(PET_JOURNEY, 5)
    expect(Math.max(...rejection.map((p) => p.y))).toBe(lowest)
    expect(NODE_POINTS[3].y).toBeLessThan(NODE_POINTS[2].y) // Connection above Curiosity
    expect(NODE_POINTS[8].y).toBeLessThan(NODE_POINTS[6].y) // Shared moments above Withdrawal
    expect(lowest).toBeGreaterThan(VALENCE_H * 0.9)
  })

  it('every stretch starts and ends on its nodes (the motions are zero at both ends)', () => {
    for (let s = 1; s <= 8; s++) {
      for (const u of [0, 1]) {
        const o = petOffset(PET_MOTION[s], u)
        expect(o.dx).toBeCloseTo(0)
        expect(o.dv).toBeCloseTo(0)
        expect(partnerOffset(s, u)).toBeCloseTo(0)
      }
    }
  })

  it('the Pet moves after Actis-Grosso: happiness hops and grows, fear jumps then shakes, neutral is a plain translation', () => {
    const dv = (s: number) => samples().map((u) => petOffset(PET_MOTION[s], u).dv)
    // happy: wave-like, the last hop higher than the first (growing to bursts), always above the base
    const happy = dv(3)
    expect(turns(happy)).toBeGreaterThanOrEqual(3)
    expect(Math.max(...happy.slice(300))).toBeGreaterThan(Math.max(...happy.slice(0, 100)) * 1.5)
    expect(Math.min(...happy)).toBeGreaterThanOrEqual(-1e-9)
    // calm (group review): the line never goes back in time, and the motions stay small beside the swing of the story
    const xs = PET_JOURNEY.pts.map((p) => p.x)
    expect(xs.every((x, i) => i === 0 || x >= xs[i - 1])).toBe(true)
    for (let s = 1; s <= 8; s++) expect(Math.max(...dv(s).map((v) => (PET_MOTION[s].kind === 'fall' ? 0 : Math.abs(v))))).toBeLessThan(0.3)
    // fear: a jump up first, shaking (many quick turns) in the middle, back down at the end
    const fear = dv(4)
    expect(fear[140]).toBeGreaterThan(0.2)
    expect(turns(fear.slice(140, 300))).toBeGreaterThanOrEqual(6)
    // neutral: no turns at all
    expect(turns(dv(1))).toBe(0)
  })

  it('the Partner is steadier: far fewer turns and a smaller swing than the Pet', () => {
    const t = (line: typeof PET_JOURNEY) => turns(line.pts.map((p) => p.y))
    expect(t(PARTNER_JOURNEY)).toBeLessThan(t(PET_JOURNEY) / 2.5)
    for (let s = 1; s <= 8; s++) expect(Math.max(...samples(50).map((u) => Math.abs(partnerOffset(s, u))))).toBe(0)
  })

  it('they meet (and form a light) at the Encounter, through Curiosity and Connection, and again with the new connection', () => {
    expect(MEETINGS).toEqual([1, 2, 3, 7, 8])
    for (const i of MEETINGS) {
      const a = PET_JOURNEY.pts[PET_JOURNEY.nodeIdx[i]]
      const b = PARTNER_JOURNEY.pts[PARTNER_JOURNEY.nodeIdx[i]]
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(1e-6)
    }
    // during the rejection the Partner holds while the Pet falls
    expect(PARTNER_LEVEL[5] - PET_LEVEL[5]).toBeGreaterThan(1)
  })

  it('travel kinematics: from node to node, never backwards; neutral at constant speed', () => {
    for (const a of ['neutral', 'happy', 'fear'] as const) {
      const al = samples().map((u) => travelAlong(a, u))
      expect(al[0]).toBeCloseTo(0)
      expect(al[al.length - 1]).toBeCloseTo(1)
      expect(al.every((v, i) => i === 0 || v >= al[i - 1] - 1e-9)).toBe(true)
    }
    for (const u of samples(20)) expect(travelAlong('neutral', u)).toBeCloseTo(u)
  })
})

describe('two people, two lines', () => {
  it('the first line ends at the rejection and drifts away; the new partner line starts on its own after Withdrawal', async () => {
    const { partnerSplit, OLD_OTHER_PTS, NEW_PARTNER_PTS } = await import('./journeyPath')
    const { nodeFraction } = await import('./data')
    expect(partnerSplit(0)).toEqual({ old: 0, neo: 0 })
    expect(partnerSplit(nodeFraction('partner', 6)).old).toBeCloseTo(1, 5)
    expect(partnerSplit(nodeFraction('partner', 6)).neo).toBe(0)
    expect(partnerSplit(1).old).toBeCloseTo(1, 6)
    expect(partnerSplit(1).neo).toBeCloseTo(1, 6)
    // the two lines do not touch: the new one starts well away from where the old one ends
    const end = OLD_OTHER_PTS[OLD_OTHER_PTS.length - 1]
    const start = NEW_PARTNER_PTS[0]
    expect(Math.hypot(end.x - start.x, end.y - start.y)).toBeGreaterThan(60)
  })
})
