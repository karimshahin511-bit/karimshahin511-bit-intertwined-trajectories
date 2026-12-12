/**
 * What each completed beat adds to the Graph World lines (the roadmap of the story). Each entry colours the stretch of an
 * authored line between two graph nodes: the accent of the other, the shared light, the cooling of an unanswered doubt, the
 * warmth of a recovered light, the amber of the partner branch. The lines themselves (original Figma geometry) never change;
 * these are overlays of light along them, revealed as the beats are completed, so returning to the graph shows what was lived.
 * Pure data (unit-tested); GraphWorld renders it.
 */
export type ContributionKind = 'shared-colour' | 'coordination' | 'divergence' | 'cooling' | 'recovery' | 'partner'

export interface Contribution {
  /** Scene whose completion adds it. */
  scene: number
  kind: ContributionKind
  /** Which authored line it lights. */
  line: 'pet' | 'partner'
  /** Graph node indices (0-based) the stretch runs between. */
  from: number
  to: number
  color: string
  glow: string
  /** Width relative to the base line, and strength 0..1. */
  width: number
  opacity: number
}

/**
 * Group review (2026-12-12): every episode is one arc of the graph, lit in the light of its own scene (the colour read from
 * the scene's backdrop, see sceneLight.ts, saturated so that every episode reads as its own colour on the dark). The stretch of scene s runs from node s-1 to node s, on both lines (fainter on the companion's).
 */
export const SCENE_LIGHT: Record<number, { color: string; glow: string }> = {
  1: { color: '#bcd6ff', glow: '#8fb4ff' },
  2: { color: '#ffc46b', glow: '#ff9f2e' },
  3: { color: '#6ff0c8', glow: '#2fd9a6' },
  4: { color: '#9a8cff', glow: '#6b5cff' },
  5: { color: '#7f9ee0', glow: '#4d6fc4' },
  6: { color: '#b48cff', glow: '#8a55ff' },
  7: { color: '#ffb48a', glow: '#ff8a52' },
  8: { color: '#ffd86b', glow: '#ffb52e' },
}
const KIND: Record<number, ContributionKind> = { 1: 'shared-colour', 2: 'shared-colour', 3: 'coordination', 4: 'divergence', 5: 'cooling', 6: 'recovery', 7: 'partner', 8: 'partner' }

export const CONTRIBUTIONS: Contribution[] = Object.entries(SCENE_LIGHT).flatMap(([k, l]) => {
  const scene = Number(k)
  const base = { scene, kind: KIND[scene], from: scene - 1, to: scene, color: l.color, glow: l.glow }
  return [
    { ...base, line: 'pet' as const, width: 1.9, opacity: 0.95 },
    { ...base, line: 'partner' as const, width: 1.4, opacity: 0.6 },
  ]
})

/** The contributions lit for a set of completed scenes (chronological order of the story). */
export const contributionsFor = (completed: number[]): Contribution[] => CONTRIBUTIONS.filter((c) => completed.includes(c.scene))
