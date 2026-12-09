/**
 * The lived stretches of the trajectories take the SHAPE of the motion paths of Roberti, Turati & Actis-Grosso (2024, PLOS
 * ONE, "emotion encoded in a movement path", Fig. 1): a single moving shape is read as
 *  - fearful: a parabolic jump away from the path, a shaking, then a return (panel a);
 *  - happy: a wavelike movement (panel b);
 *  - neutral: a plain translation (panel c).
 * After each scene, the stretch the Pet has just lived is drawn with its scene's path (it stays drawn that way: the lines do
 * not wave or move over time), and the Pet travels exactly along it with the matching kinematics (Fig. 2: fear with more
 * abrupt accelerations, happy smooth, neutral at constant speed). The original Figma trajectory is the base the shapes are
 * drawn on, so every node stays where it is. Applying the study's paths to the graph is a design hypothesis (Visual Research
 * Atlas, "affective motion"), not a finding. Pure maths; offsets in symbol units (the graph is drawn at 1.5x).
 */
import type { Pt } from './data'

export type LineAffect = 'happy' | 'fear' | 'neutral'

/** Emotion of each scene's stretch (1 Encounter ... 9 Ending), after the storyboard's motion column. */
export const SCENE_AFFECT: Record<number, LineAffect> = { 1: 'neutral', 2: 'happy', 3: 'happy', 4: 'fear', 5: 'fear', 6: 'neutral', 7: 'happy', 8: 'happy', 9: 'neutral' }

/** Sideways extents of the paths (symbol units). */
export const HAPPY_AMP = 16
export const HAPPY_WAVES = 3
export const FEAR_JUMP = 56
export const FEAR_SHAKE = 9
export const FEAR_SHAKES = 5
/** Fear path within the stretch (0..1): the jump, then the shaking, then back on the path. */
export const FEAR_JUMP_AT: [number, number] = [0.1, 0.42]
export const FEAR_SHAKE_AT: [number, number] = [0.42, 0.7]

const clamp01 = (u: number) => Math.min(1, Math.max(0, u))
const smooth = (u: number) => u * u * (3 - 2 * u)

/** Sideways offset of the path at position u (0..1) along a stretch. Zero at both ends: the nodes never move. */
export function pathOffset(affect: LineAffect, u: number): number {
  const x = clamp01(u)
  if (affect === 'happy') return HAPPY_AMP * Math.sin(Math.PI * x) * Math.sin(2 * Math.PI * HAPPY_WAVES * x)
  if (affect === 'fear') {
    const [j0, j1] = FEAR_JUMP_AT
    const [s0, s1] = FEAR_SHAKE_AT
    if (x >= j0 && x < j1) {
      const p = (x - j0) / (j1 - j0)
      return FEAR_JUMP * 4 * p * (1 - p) // parabolic jump and return
    }
    if (x >= s0 && x < s1) {
      const p = (x - s0) / (s1 - s0)
      return FEAR_SHAKE * Math.sin(p * Math.PI * 2 * FEAR_SHAKES) * Math.sin(Math.PI * p) // the shaking, then still
    }
  }
  return 0
}

export interface Stretch {
  /** Arc-length fractions of the stretch on its line. */
  a: number
  b: number
  affect: LineAffect
}

/** Cumulative arc length of a polyline, normalised to 0..1 (index -> fraction). */
export function arcFractions(pts: Pt[]): number[] {
  const cum = [0]
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y))
  const total = cum[cum.length - 1] || 1
  return cum.map((c) => c / total)
}

/** Writes `base` with every stretch drawn in its affect's path (offsets along the base's normals) into `out`. */
export function shapeLine(base: Pt[], frac: number[], stretches: Stretch[], out: Pt[]): void {
  const n = base.length
  for (let i = 0; i < n; i++) {
    out[i].x = base[i].x
    out[i].y = base[i].y
  }
  for (const s of stretches) {
    if (s.affect === 'neutral' || s.b <= s.a) continue
    for (let i = 0; i < n; i++) {
      const f = frac[i]
      if (f <= s.a || f >= s.b) continue
      const off = pathOffset(s.affect, (f - s.a) / (s.b - s.a))
      if (off === 0) continue
      const p = base[Math.max(0, i - 1)]
      const q = base[Math.min(n - 1, i + 1)]
      const dx = q.x - p.x
      const dy = q.y - p.y
      const l = Math.hypot(dx, dy) || 1
      out[i].x += (-dy / l) * off
      out[i].y += (dx / l) * off
    }
  }
}

/** How far along the stretch the travelling Pet is at travel time u (0..1): the kinematics of each path. */
export function travelAlong(affect: LineAffect, u: number, reduced = false): number {
  const x = clamp01(u)
  if (reduced) return smooth(x)
  if (affect === 'neutral') return x // constant velocity
  if (affect === 'happy') return smooth(x) // smooth, even
  // fear: an abrupt start, slower over the jump and the shaking, then a rush to the node
  if (x < 0.15) return 0.12 * smooth(x / 0.15)
  if (x < 0.75) return 0.12 + 0.6 * ((x - 0.15) / 0.6)
  return 0.72 + 0.28 * smooth((x - 0.75) / 0.25)
}
