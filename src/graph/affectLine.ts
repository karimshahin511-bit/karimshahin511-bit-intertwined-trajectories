/**
 * How the Pet TRAVELS the stretch it has just lived, when the trajectory grows on Graph World after a scene. Motion
 * vocabulary from Roberti, Turati & Actis-Grosso (2024, PLOS ONE, "emotion encoded in a movement path", Figs. 1-2): a
 * SINGLE MOVING SHAPE is read as
 *  - fearful: a parabolic jump away from its path, a brief shaking, then a return (higher, more abrupt accelerations);
 *  - happy: a wavelike movement (smooth oscillation around the path, moderate speed);
 *  - neutral: a plain translation (constant speed along the path, no deviation).
 * The drawn lines themselves never move: they stay the original Figma trajectories. Only the travelling Pet carries the
 * emotion, as in the study (a path, not a line). Applying it to the Pet's travel is a design hypothesis (Visual Research
 * Atlas, "affective motion"), not a finding. Pure maths; offsets in symbol units (the graph is drawn at 1.5x).
 */

export type LineAffect = 'happy' | 'fear' | 'neutral'

/** Emotion of each scene's stretch (1 Encounter ... 9 Ending), after the storyboard's motion column. */
export const SCENE_AFFECT: Record<number, LineAffect> = { 1: 'neutral', 2: 'happy', 3: 'happy', 4: 'fear', 5: 'fear', 6: 'neutral', 7: 'happy', 8: 'happy', 9: 'neutral' }

/** Peak sideways offsets of the travelling Pet (symbol units). */
export const HAPPY_AMP = 9
export const HAPPY_WAVES = 3
export const FEAR_JUMP = 24
export const FEAR_SHAKE = 3.5
/** Fear timeline within the travel (0..1): the jump, then the shake, then the return to the path. */
export const FEAR_JUMP_AT: [number, number] = [0.22, 0.52]
export const FEAR_SHAKE_AT: [number, number] = [0.52, 0.7]

const clamp01 = (u: number) => Math.min(1, Math.max(0, u))
const smooth = (u: number) => u * u * (3 - 2 * u)

export interface TravelPose {
  /** 0..1 how far along the stretch (drives the drawn line end). */
  along: number
  /** Sideways offset from the path (symbol units, along the path's normal). */
  side: number
}

/**
 * The Pet's pose at travel time u (0..1) for an affect. Reduced motion: a plain eased translation, no offset.
 *  - neutral: constant velocity (linear `along`), no offset;
 *  - happy: eased `along`, a sine wave around the path that starts and ends on it;
 *  - fear: a quick start that stalls while the Pet jumps off the path (parabola), shakes, then rushes on to the node.
 */
export function travelPose(affect: LineAffect, u: number, reduced = false): TravelPose {
  const x = clamp01(u)
  if (reduced) return { along: smooth(x), side: 0 }
  if (affect === 'neutral') return { along: x, side: 0 }
  if (affect === 'happy') {
    return { along: smooth(x), side: HAPPY_AMP * Math.sin(Math.PI * x) * Math.sin(2 * Math.PI * HAPPY_WAVES * x) }
  }
  // fear: along progresses fast, then nearly stops during jump + shake, then rushes to the end
  const [j0, j1] = FEAR_JUMP_AT
  const [s0, s1] = FEAR_SHAKE_AT
  let along: number
  if (x < j0) along = 0.4 * smooth(x / j0)
  else if (x < s1) along = 0.4 + 0.08 * ((x - j0) / (s1 - j0))
  else along = 0.48 + 0.52 * smooth((x - s1) / (1 - s1))
  let side = 0
  if (x >= j0 && x < j1) {
    const p = (x - j0) / (j1 - j0)
    side = FEAR_JUMP * 4 * p * (1 - p) // parabolic excursion and return
  } else if (x >= s0 && x < s1) {
    const p = (x - s0) / (s1 - s0)
    side = FEAR_SHAKE * Math.sin(p * Math.PI * 8) * (1 - p) // localized shake, dying out
  }
  return { along, side }
}
