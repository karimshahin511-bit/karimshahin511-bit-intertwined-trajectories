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

export const CONTRIBUTIONS: Contribution[] = [
  { scene: 2, kind: 'shared-colour', line: 'partner', from: 0, to: 1, color: '#e6c8ff', glow: '#c79bff', width: 1.5, opacity: 0.85 },
  { scene: 2, kind: 'shared-colour', line: 'pet', from: 0, to: 1, color: '#e6c8ff', glow: '#c79bff', width: 1.1, opacity: 0.5 },
  { scene: 3, kind: 'coordination', line: 'pet', from: 1, to: 2, color: '#ffe3f4', glow: '#ffb3de', width: 2.1, opacity: 0.9 },
  { scene: 3, kind: 'coordination', line: 'partner', from: 1, to: 2, color: '#ffe3f4', glow: '#ffb3de', width: 2.1, opacity: 0.9 },
  { scene: 4, kind: 'divergence', line: 'pet', from: 2, to: 3, color: '#ff8da0', glow: '#ff4d5e', width: 1.2, opacity: 0.8 },
  { scene: 5, kind: 'cooling', line: 'pet', from: 3, to: 4, color: '#8aa0b8', glow: '#6a7f99', width: 1.1, opacity: 0.8 },
  { scene: 6, kind: 'recovery', line: 'pet', from: 4, to: 5, color: '#fff2d6', glow: '#ffe2b0', width: 2.2, opacity: 0.95 },
  { scene: 7, kind: 'partner', line: 'pet', from: 5, to: 6, color: '#ffd89b', glow: '#ffb559', width: 1.6, opacity: 0.85 },
  { scene: 7, kind: 'partner', line: 'partner', from: 5, to: 6, color: '#ffd89b', glow: '#ffb559', width: 1.6, opacity: 0.85 },
  { scene: 8, kind: 'partner', line: 'pet', from: 6, to: 7, color: '#ffd89b', glow: '#ffb559', width: 1.9, opacity: 0.9 },
  { scene: 8, kind: 'partner', line: 'partner', from: 6, to: 7, color: '#ffd89b', glow: '#ffb559', width: 1.9, opacity: 0.9 },
  { scene: 9, kind: 'partner', line: 'pet', from: 7, to: 8, color: '#fff2d6', glow: '#ffb559', width: 2.3, opacity: 1 },
  { scene: 9, kind: 'partner', line: 'partner', from: 7, to: 8, color: '#fff2d6', glow: '#ffb559', width: 2.3, opacity: 1 },
]

/** The contributions lit for a set of completed scenes (chronological order of the story). */
export const contributionsFor = (completed: number[]): Contribution[] => CONTRIBUTIONS.filter((c) => completed.includes(c.scene))
