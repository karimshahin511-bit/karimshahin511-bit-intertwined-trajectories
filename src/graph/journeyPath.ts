/**
 * The Graph World as an emotional chart (group sketch, 2026-12-12): time runs left to right, one episode after the
 * other; height is how the episode felt (up toward the light, down into the dark). Two lines:
 *
 * - the Pet (the player) moves with the kinematics of Roberti, Turati & Actis-Grosso (2024, doi
 *   10.1371/journal.pone.0301896, Fig. 1): happiness is a wave-like motion growing to bursts (hops that curl over at
 *   their peak), fear a parabolic jump, then shaking, then a return; neutral a plain translation. Rejection and
 *   withdrawal have no counterpart in the paper: a deep fall with a shaking climb back, and a slow sag (design hypothesis);
 * - the Partner stays steadier: smooth, gentle, no shaking.
 *
 * Group review (2026-12-12): the motions stay small and calm (a little noise only, no loops), so the chart reads at a glance.
 *
 * Wherever the two lines meet (MEETINGS) they form a light together. Pure maths; symbol units, y down (screen-like).
 */
import type { Pt } from './data'

/** Width of one episode, and the height of a valence of 1 (symbol units; the graph is drawn at 1.5x). */
export const EPISODE_W = 190
export const VALENCE_H = 185
/** Samples per episode: the shaking needs at least ~5 per period. */
export const SAMPLES = 96
/** The lead-in before the first node (the trail the Pet is born with). The chart ends on the last node. */
export const LEAD_W = EPISODE_W * 0.7

/** How each node (0 = before the Encounter ... 8 = the Ending) felt, -1 (dark) .. +1 (light). */
export const PET_LEVEL = [-0.3, 0.05, 0.6, 1.1, 0.15, -0.7, -0.25, 0.4, 1.05]
/** The Partner's levels: it meets the Pet at the shared nodes and holds steady while the Pet falls. */
export const PARTNER_LEVEL = [0.45, 0.05, 0.6, 1.1, 0.65, 0.7, 0.2, 0.4, 1.05]
/** Nodes where the two lines meet: a light is formed there. */
export const MEETINGS = PET_LEVEL.map((v, i) => (Math.abs(v - PARTNER_LEVEL[i]) < 1e-9 ? i : -1)).filter((i) => i >= 0)

export type Motion =
  | { kind: 'neutral'; sag?: number }
  | { kind: 'happy'; waves: number; amp: number; curl: number }
  | { kind: 'fear'; jump: number; shake: number }
  | { kind: 'fall'; depth: number; shake: number }

/** The Pet's motion along the stretch of each scene (1..8: node s-1 -> node s). */
export const PET_MOTION: Record<number, Motion> = {
  1: { kind: 'neutral' },
  2: { kind: 'happy', waves: 2, amp: 0.08, curl: 0 },
  3: { kind: 'happy', waves: 2, amp: 0.16, curl: 0 },
  4: { kind: 'fear', jump: 0.26, shake: 0.035 },
  5: { kind: 'fall', depth: 0.85, shake: 0.03 },
  6: { kind: 'neutral', sag: 0.1 },
  7: { kind: 'happy', waves: 2, amp: 0.08, curl: 0 },
  8: { kind: 'happy', waves: 2, amp: 0.16, curl: 0 },
}

const clamp01 = (u: number) => Math.min(1, Math.max(0, u))
const smooth = (u: number) => u * u * (3 - 2 * u)
/** A quick, even tremor, -1..1 (group review: calm, readable, little noise). */
const tremor = (u: number) => Math.sin(2 * Math.PI * 8 * u)

/** Offset of the Pet at u (0..1) along a stretch: dx (symbol units, along time) and dv (valence). Zero at both ends. */
export function petOffset(m: Motion, u: number): { dx: number; dv: number } {
  const x = clamp01(u)
  switch (m.kind) {
    case 'neutral':
      return { dx: 0, dv: -(m.sag ?? 0) * Math.sin(Math.PI * x) }
    case 'happy': {
      // hops that grow along the stretch (wave-like, growing to bursts); with curl they loop over at the top
      const grow = 0.3 + 0.7 * x
      const ph = 2 * Math.PI * m.waves * x
      const dv = m.amp * grow * (1 - Math.cos(ph)) * 0.5
      const dx = -m.curl * m.amp * VALENCE_H * grow * Math.sin(ph) * 0.5
      return { dx, dv }
    }
    case 'fear': {
      // a parabolic jump, then shaking at the top, then the return
      let dv: number
      if (x < 0.35) dv = m.jump * (1 - ((x - 0.35) / 0.35) ** 2)
      else if (x < 0.75) dv = m.jump + m.shake * tremor(x) * Math.sin((Math.PI * (x - 0.35)) / 0.4)
      else dv = m.jump * (1 - smooth((x - 0.75) / 0.25))
      return { dx: 0, dv }
    }
    case 'fall': {
      // a sudden fall into the dark, then a climb back that shakes
      const dip = -m.depth * Math.sin(Math.PI * x ** 0.7) ** 1.4
      const shake = x > 0.5 && x < 0.92 ? m.shake * tremor(x) * Math.sin((Math.PI * (x - 0.5)) / 0.42) : 0
      return { dx: 0, dv: dip + shake }
    }
  }
}

/** The Partner moves calmly from level to level: no hops, no shaking (it is the steady one). */
export function partnerOffset(_scene: number, _u: number): number {
  return 0
}

export interface JourneyLine {
  pts: Pt[]
  /** Sample index of every node (0..8). */
  nodeIdx: number[]
}

const yOf = (v: number) => -VALENCE_H * v

function build(levels: number[], offset: (scene: number, u: number) => { dx: number; dv: number }): JourneyLine {
  const pts: Pt[] = []
  const nodeIdx: number[] = []
  // lead-in: a level approach to the first node
  const lead = Math.round(SAMPLES * 0.5)
  for (let i = 0; i < lead; i++) pts.push({ x: -LEAD_W + (LEAD_W * i) / lead, y: yOf(levels[0]) })
  for (let s = 1; s < levels.length; s++) {
    const x0 = (s - 1) * EPISODE_W
    const a = levels[s - 1]
    const b = levels[s]
    if (s === 1) nodeIdx.push(pts.length)
    for (let i = 0; i < SAMPLES; i++) {
      const u = i / SAMPLES
      const o = offset(s, u)
      pts.push({ x: x0 + EPISODE_W * u + o.dx, y: yOf(a + (b - a) * smooth(u) + o.dv) })
    }
  }
  const last = levels.length - 1
  nodeIdx.push(...Array.from({ length: last }, (_, k) => nodeIdx[0] + SAMPLES * (k + 1)))
  pts.push({ x: last * EPISODE_W, y: yOf(levels[last]) })
  return { pts, nodeIdx }
}

export const PET_JOURNEY = build(PET_LEVEL, (s, u) => petOffset(PET_MOTION[s] ?? { kind: 'neutral' }, u))
export const PARTNER_JOURNEY = build(PARTNER_LEVEL, (s, u) => ({ dx: 0, dv: partnerOffset(s, u) }))

/** Node positions (on the Pet's line). */
export const NODE_POINTS: Pt[] = PET_JOURNEY.nodeIdx.map((i) => ({ ...PET_JOURNEY.pts[i] }))

/** Bounds of everything drawn (symbol units). */
export const JOURNEY_BOUNDS = (() => {
  const all = [...PET_JOURNEY.pts, ...PARTNER_JOURNEY.pts]
  const x0 = Math.min(...all.map((p) => p.x))
  const x1 = Math.max(...all.map((p) => p.x))
  const y0 = Math.min(...all.map((p) => p.y))
  const y1 = Math.max(...all.map((p) => p.y))
  return { x0, x1, y0, y1, w: x1 - x0, h: y1 - y0, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 }
})()

/**
 * Two people, two lines (user review, 2026-12-13): the first person's line ends at the rejection (node 5) and drifts
 * up and away; the new partner's line is a new line, starting on its own after the Withdrawal (node 6). Nothing joins
 * them, so the new connection is never read as the old one coming back. PARTNER_JOURNEY still times the reveal.
 */
const P = PARTNER_JOURNEY
const arc = (pts: Pt[]): number[] => {
  const c = [0]
  for (let i = 1; i < pts.length; i++) c.push(c[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y))
  return c
}
const P_ARC = arc(P.pts)
const P_LEN = P_ARC[P_ARC.length - 1]
const I5 = P.nodeIdx[5]
const I6 = P.nodeIdx[6]
/** How far the first person's line drifts after the rejection, then ends (symbol units). */
const DRIFT = { dx: EPISODE_W * 0.55, dy: -VALENCE_H * 0.55 }
const DRIFT_N = 40
export const OLD_OTHER_PTS: Pt[] = (() => {
  const end = P.pts[I5]
  const tail: Pt[] = []
  for (let k = 1; k <= DRIFT_N; k++) {
    const u = k / DRIFT_N
    // it leaves level at first, then turns away and up, slowing as it goes
    tail.push({ x: end.x + DRIFT.dx * u, y: end.y + DRIFT.dy * u * u })
  }
  return [...P.pts.slice(0, I5 + 1), ...tail]
})()
export const NEW_PARTNER_PTS: Pt[] = P.pts.slice(I6)
const OLD_ARC = arc(OLD_OTHER_PTS)
const OLD_LEN = OLD_ARC[OLD_ARC.length - 1]
const OLD_MAIN = OLD_ARC[I5]
const NEW_LEN = arc(NEW_PARTNER_PTS)[NEW_PARTNER_PTS.length - 1]

/**
 * From the reveal of the whole partner journey (arc fraction of PARTNER_JOURNEY, 0..1) to the reveal of each of the
 * two drawn lines: the old line runs out (with its drift) over the Rejection-to-Withdrawal stretch, the new one is
 * drawn from the Withdrawal onward.
 */
export function partnerSplit(f: number): { old: number; neo: number } {
  const a = Math.min(1, Math.max(0, f)) * P_LEN
  const a5 = P_ARC[I5]
  const a6 = P_ARC[I6]
  const oldArc = a <= a5 ? a : OLD_MAIN + (OLD_LEN - OLD_MAIN) * Math.min(1, (a - a5) / (a6 - a5))
  const neoArc = a <= a6 ? 0 : a - a6
  return { old: oldArc / OLD_LEN, neo: Math.min(1, neoArc / NEW_LEN) }
}

/** Fraction of the old line taken by its drift away (it fades out over it). */
export const OLD_DRIFT_FRACTION = 1 - OLD_MAIN / OLD_LEN
