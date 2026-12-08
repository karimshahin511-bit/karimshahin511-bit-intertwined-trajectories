/**
 * The lived stretches of the trajectories move with the emotion of their scene. Motion vocabulary from Roberti, Turati &
 * Actis-Grosso (2024, PLOS ONE, "emotion encoded in a movement path"): a single moving shape is read as
 *  - happy: a wavelike movement (a travelling wave along the stretch);
 *  - fearful: a parabolic jump away, a brief shaking, then a return (repeating, with rests between);
 *  - neutral: a plain translation (the stretch stays still: the glow moving along it is the only motion).
 * Applying these paths to lines is a design hypothesis (Visual Research Atlas, "affective motion"), not a finding.
 * Pure maths, symbol units (the 450 x 3050 graph space). Reduced motion: no displacement at all.
 */
import type { Pt } from './data'

export type LineAffect = 'happy' | 'fear' | 'neutral'

/** Emotion of each scene's stretch (1 Encounter ... 9 Ending), after the storyboard's motion column. */
export const SCENE_AFFECT: Record<number, LineAffect> = { 1: 'neutral', 2: 'happy', 3: 'happy', 4: 'fear', 5: 'fear', 6: 'neutral', 7: 'happy', 8: 'happy', 9: 'neutral' }

export interface AffectStretch {
  /** Arc-length fractions of the stretch on the line. */
  a: number
  b: number
  affect: LineAffect
  /** 0..1 how much of the motion is on (fades in with the stretch). */
  amount: number
  /** Phase offset so stretches do not move in lockstep. */
  seed: number
}

/** Peak displacements (symbol units; the graph is drawn at 1.5x). */
export const HAPPY_AMP = 4.5
export const FEAR_JUMP = 9
export const FEAR_SHAKE = 2.2
const WAVELENGTH = 70
const HAPPY_SPEED = 2.4 // rad/s
const FEAR_CYCLE = 4.2 // s: jump 0.9 s, shake 0.5 s, then rest

/** Normal displacement of a fearful stretch at time t (exported for tests). */
export function fearOffset(t: number, seed: number): number {
  const c = (((t + seed * FEAR_CYCLE) % FEAR_CYCLE) + FEAR_CYCLE) % FEAR_CYCLE
  if (c < 0.9) {
    const p = c / 0.9
    return FEAR_JUMP * 4 * p * (1 - p) // parabolic excursion and return
  }
  if (c < 1.4) {
    const p = (c - 0.9) / 0.5
    return FEAR_SHAKE * Math.sin(p * Math.PI * 9) * (1 - p) // localized shake, dying out
  }
  return 0
}

/** Cumulative arc length of a polyline, normalised to 0..1 (index -> fraction). */
export function arcFractions(pts: Pt[]): number[] {
  const cum = [0]
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y))
  const total = cum[cum.length - 1] || 1
  return cum.map((c) => c / total)
}

/**
 * Writes `base` displaced along its normals by the stretches' motion into `out` (same length). The displacement tapers to
 * zero at both ends of each stretch (sin envelope), so the line stays continuous and the nodes do not move.
 */
export function displaceLine(base: Pt[], frac: number[], length: number, stretches: AffectStretch[], t: number, reduced: boolean, out: Pt[]): void {
  const n = base.length
  for (let i = 0; i < n; i++) {
    out[i].x = base[i].x
    out[i].y = base[i].y
  }
  if (reduced) return
  for (const s of stretches) {
    if (s.amount <= 0.001 || s.affect === 'neutral' || s.b <= s.a) continue
    const fear = s.affect === 'fear' ? fearOffset(t, s.seed) : 0
    for (let i = 0; i < n; i++) {
      const f = frac[i]
      if (f <= s.a || f >= s.b) continue
      const u = (f - s.a) / (s.b - s.a)
      const env = Math.sin(Math.PI * u)
      let off: number
      if (s.affect === 'happy') off = HAPPY_AMP * env * Math.sin(((f - s.a) * length * Math.PI * 2) / WAVELENGTH - t * HAPPY_SPEED + s.seed * 6.28)
      else off = fear * env * env
      if (off === 0) continue
      const p = base[Math.max(0, i - 1)]
      const q = base[Math.min(n - 1, i + 1)]
      const dx = q.x - p.x
      const dy = q.y - p.y
      const l = Math.hypot(dx, dy) || 1
      out[i].x += (-dy / l) * off * s.amount
      out[i].y += (dx / l) * off * s.amount
    }
  }
}
