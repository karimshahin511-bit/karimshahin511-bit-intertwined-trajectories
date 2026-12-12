/**
 * How the Pet travels each stretch of the Graph World when it is drawn after a scene. The SHAPE of every stretch is the
 * emotional chart of journeyPath.ts; here only the timing: from Roberti, Turati & Actis-Grosso (2024, PLOS ONE, Fig. 2)
 * fear moves with abrupt accelerations, happiness smoothly, neutral at a constant speed.
 */
export type LineAffect = 'happy' | 'fear' | 'neutral'

/** Emotion of each scene's stretch (1 Encounter ... 9 Ending), after the storyboard's motion column. */
export const SCENE_AFFECT: Record<number, LineAffect> = { 1: 'neutral', 2: 'happy', 3: 'happy', 4: 'fear', 5: 'fear', 6: 'neutral', 7: 'happy', 8: 'happy', 9: 'neutral' }

const clamp01 = (u: number) => Math.min(1, Math.max(0, u))
const smooth = (u: number) => u * u * (3 - 2 * u)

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
