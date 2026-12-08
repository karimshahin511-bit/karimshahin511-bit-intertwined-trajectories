/**
 * CONTRACT: the storyboard, as data. One entry per narrative beat, in order, linking the handwritten sketch to its
 * Figma geometry, character component, background, motion profile, interaction, transition and Graph World segment.
 * Compositions and asset ids are looked up through this table, so the digital storyboard being rebuilt in Figma can be
 * dropped in later by editing data only (no architecture change). Fields marked TODO-FIGMA await that storyboard.
 */
import type { AffectName } from '../motion/affect/types'
import type { RelationalState } from '../engine/relational'

export type BeatId =
  | 'prologue' // GlowLab flight, planets, birth of the Pet, elastic customisation
  | 'crowd' // hold slows the crowd; one entity has a distinctive luminous field; tap it
  | 'curiosity' // Shy Pet approaches with hesitation; accent colour appears around its aura
  | 'following' // Pet follows the other's irregular Figma trajectory ~5-6 s until they catch up
  | 'connection' // Happy Pet; coordinated motion, synchronised pulses, infinity background
  | 'blackhole' // black hole emerges in the infinity, absorbs shared light, desync
  | 'overthinking' // Uncertainty background; spiky Pet; user tries to reorganise disturbances
  | 'rejection' // final approach; other withdraws; accent fades; shattered background; sad triangle Pet
  | 'darkness' // light fades; faint internal gradient; discoverable hold target
  | 'withdrawal' // hold: hexagon Withdrawal Pet + background; continued hold restores own light
  | 'reflection' // Graph World reveals the trajectories; "Open to a new connection?" Yes / No
  | 'partner-meeting' // YES branch: existing Real Meeting scene
  | 'partner-moments' // YES branch: existing Shared Moments scene
  | 'ending-positive' // YES branch: existing Ending scene
  | 'ending-peaceful' // NO branch: peaceful ending with the Pet's recovered individual light

export type Interaction = 'tap' | 'hold' | 'drag' | 'auto' | 'choice'
export type PetComponent = 'neutral' | 'shy' | 'happy' | 'spiky' | 'sad-triangle' | 'hexagon' | 'custom-contour'

export interface Beat {
  id: BeatId
  /** Handwritten storyboard reference: page.panel (Notes_261208, 3 pages). */
  sketch: string
  /** Existing implementation unit reused for this beat (genesis step ids or scene id 1..9). */
  host: { kind: 'genesis'; steps: string[] } | { kind: 'scene'; id: number } | { kind: 'graph' } | { kind: 'reveal' }
  /** Pet character component (original Figma component); file under public/assets/characters. */
  pet: PetComponent
  /** Original animated background id (public/assets/backgrounds/...), or null. */
  background: string | null
  /** Original Figma trajectory vector ids used here (src/data/figma/trajectories). */
  paths: string[]
  motion: AffectName
  interaction: Interaction
  /** Short contextual signifier text, only if motion / light cannot teach it (<= 5 words). */
  signifier?: string
  /** How this beat hands over to the next one. */
  transition: 'optical-dissolve' | 'tap-zoom-into-light' | 'catch-up' | 'lensing' | 'fracture' | 'fade-to-dark' | 'hold-bloom' | 'graph-reveal' | 'cut'
  /** Relational targets on entry (the narrative may animate further inside the beat). */
  light: Partial<RelationalState>
  /** Graph World segment this beat contributes to (graph.json node / edge id). */
  graph: string | null
  /** Only on the YES branch / NO branch. */
  branch?: 'yes' | 'no'
}

/** Filled in by the Narrative & Interaction Engineer and the Figma & Asset Specialist (see docs/scene-asset-manifest.md). */
export const STORYBOARD: Beat[] = []
