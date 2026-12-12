/**
 * The lived stretches of the trajectories, drawn as an emotional journey: each episode is one arc that rises toward the
 * light or falls into the dark (SCENE_VALENCE), coloured by the light of its scene (GraphWorld). From Roberti, Turati &
 * Actis-Grosso (2024, PLOS ONE, Fig. 1/2) the painful arcs keep the shaking of the fear path, and the Pet travels each
 * stretch with the study's kinematics (fear with abrupt accelerations, happy smooth, neutral at constant speed). The
 * original Figma trajectory is the base the arcs are drawn on, so every node stays where it is. The arcs do not move over
 * time. Pure maths; offsets in symbol units (the graph is drawn at 1.5x).
 */
import type { Pt } from './data'

export type LineAffect = 'happy' | 'fear' | 'neutral'

/** Emotion of each scene's stretch (1 Encounter ... 9 Ending), after the storyboard's motion column: the Pet's travel kinematics. */
export const SCENE_AFFECT: Record<number, LineAffect> = { 1: 'neutral', 2: 'happy', 3: 'happy', 4: 'fear', 5: 'fear', 6: 'neutral', 7: 'happy', 8: 'happy', 9: 'neutral' }

/**
 * Group review (2026-12-12): the journey reads as an emotional chart. Every episode is ONE arc between its two nodes: the
 * happy ones rise toward the light side (+x, to the right on screen), the painful ones fall into the dark side (-x); the
 * height is how strongly it was felt. The anxious arcs keep the shaking of the fear path (Roberti et al., Fig. 1a) at their
 * lowest point. Symbol units (the graph is drawn at 1.5x); zero at both ends, so the nodes never move.
 */
export const SCENE_VALENCE: Record<number, number> = { 1: 0.35, 2: 0.7, 3: 1, 4: -0.65, 5: -1, 6: -0.55, 7: 0.6, 8: 0.95, 9: 0.5 }
export const ARC_AMP = 92
export const FEAR_SHAKE = 7
export const FEAR_SHAKES = 5
/** Where the shaking sits within a painful arc (0..1). */
export const FEAR_SHAKE_AT: [number, number] = [0.35, 0.7]

const clamp01 = (u: number) => Math.min(1, Math.max(0, u))
const smooth = (u: number) => u * u * (3 - 2 * u)

/** Horizontal offset (symbol units, + = toward the light) of scene s's arc at position u (0..1) along its stretch. */
export function arcOffset(scene: number, u: number): number {
  const x = clamp01(u)
  const v = SCENE_VALENCE[scene] ?? 0
  let off = ARC_AMP * v * Math.sin(Math.PI * x) ** 1.2
  if (v <= -0.6) {
    // the anxious episodes (Uncertainty, Rejection) shake; Withdrawal's quiet sadness does not
    const [s0, s1] = FEAR_SHAKE_AT
    if (x > s0 && x < s1) {
      const p = (x - s0) / (s1 - s0)
      off += FEAR_SHAKE * Math.sin(p * Math.PI * 2 * FEAR_SHAKES) * Math.sin(Math.PI * p)
    }
  }
  return off
}

export interface Stretch {
  /** Arc-length fractions of the stretch on its line. */
  a: number
  b: number
  /** The scene lived along it (its valence decides the arc). */
  scene: number
}

/** Cumulative arc length of a polyline, normalised to 0..1 (index -> fraction). */
export function arcFractions(pts: Pt[]): number[] {
  const cum = [0]
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y))
  const total = cum[cum.length - 1] || 1
  return cum.map((c) => c / total)
}

/** Writes `base` with every lived stretch bent into its episode's arc into `out`. */
export function shapeLine(base: Pt[], frac: number[], stretches: Stretch[], out: Pt[]): void {
  const n = base.length
  for (let i = 0; i < n; i++) {
    out[i].x = base[i].x
    out[i].y = base[i].y
  }
  for (const s of stretches) {
    if (s.b <= s.a) continue
    for (let i = 0; i < n; i++) {
      const f = frac[i]
      if (f <= s.a || f >= s.b) continue
      out[i].x += arcOffset(s.scene, (f - s.a) / (s.b - s.a))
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
