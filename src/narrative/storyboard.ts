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
  | 'convergence' // unanswered convergence: the shared point of convergence is recalled, the Pet's signal goes unanswered, the world runs ahead, the lights fade
  | 'rejection' // final approach; other withdraws; accent fades; shattered background; sad triangle Pet
  | 'jealousy' // jealousy (faculty review 2026-12-10: not "comparison" / "ghosting"): as the environment collapses, the other is glimpsed in a corner, coordinated with someone else, and the Pet's light flares, then sinks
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
  /**
   * Composition in 1440x900 Figma px (centres). INTEGRATE(figma): filled from src/data/figma/storyboard.json when it lands;
   * scenes read it through `compose()` (narrative/compose.ts) and fall back to their own authored positions when absent.
   */
  compose?: { pet?: { x: number; y: number; size: number }; other?: { x: number; y: number; size: number } }
}

/** Filled in by the Narrative & Interaction Engineer and the Figma & Asset Specialist (see docs/scene-asset-manifest.md). */
export const STORYBOARD: Beat[] = [
  { id: 'prologue', sketch: 'p1.0', host: { kind: 'genesis', steps: ['0d', 'shape', 'zoom'] }, pet: 'custom-contour', background: null, paths: ['graph.petLine'], motion: 'neutral', interaction: 'drag', transition: 'optical-dissolve', light: { individual: 1, intensity: 0.2 }, graph: null },
  { id: 'crowd', sketch: 'p1.1', host: { kind: 'genesis', steps: ['crowd'] }, pet: 'custom-contour', background: null, paths: [], motion: 'neutral', interaction: 'hold', signifier: 'Hold', transition: 'tap-zoom-into-light', light: { individual: 1, intensity: 0.25, accent: 0 }, graph: 'node-1' },
  { id: 'curiosity', sketch: 'p1.2', host: { kind: 'scene', id: 2 }, pet: 'shy', background: 'scene-2-curiosity', paths: ['graph.petLine'], motion: 'curiosity', interaction: 'drag', transition: 'catch-up', light: { accent: 0.35, intensity: 0.45, otherPresence: 1, coherence: 0.1 }, graph: 'node-2' },
  { id: 'following', sketch: 'p1.3', host: { kind: 'scene', id: 2 }, pet: 'shy', background: 'scene-2-curiosity', paths: ['graph.partnerLine'], motion: 'curiosity', interaction: 'auto', transition: 'catch-up', light: { accent: 0.5, shared: 0.15, intensity: 0.6, coherence: 0.35 }, graph: 'node-2' },
  { id: 'connection', sketch: 'p1.4', host: { kind: 'scene', id: 3 }, pet: 'happy', background: 'scene-3-connection', paths: ['graph.petLine', 'graph.partnerLine'], motion: 'connection', interaction: 'hold', transition: 'lensing', light: { shared: 0.85, accent: 0.6, intensity: 0.8, coherence: 0.95, individual: 1 }, graph: 'node-3' },
  { id: 'blackhole', sketch: 'p1.5', host: { kind: 'scene', id: 3 }, pet: 'happy', background: 'scene-3-connection', paths: [], motion: 'fear', interaction: 'auto', transition: 'lensing', light: { absorb: 1, shared: 0.35, coherence: 0.05, otherPresence: 0, intensity: 0.6 }, graph: 'node-3' },
  { id: 'overthinking', sketch: 'p1.6', host: { kind: 'scene', id: 4 }, pet: 'spiky', background: 'scene-4-uncertainty', paths: [], motion: 'fear', interaction: 'drag', transition: 'fracture', light: { absorb: 0, shared: 0.25, accent: 0.45, individual: 0.9, intensity: 0.9, coherence: 0, otherPresence: 0 }, graph: 'node-4' },
  // Unanswered convergence opens scene 5: the shared light is recalled (shared > 0) between the Pet and the other, the accent
  // is still there; inside the beat the point of convergence fades (shared -> 0) while the world around runs ahead. absorb stays 0.
  { id: 'convergence', sketch: 'revision-12.2026 (before p2.1)', host: { kind: 'scene', id: 5 }, pet: 'spiky', background: 'scene-5-rejection', paths: [], motion: 'fear', interaction: 'drag', transition: 'optical-dissolve', light: { absorb: 0, shared: 0.4, accent: 0.45, otherPresence: 0.8, coherence: 0, intensity: 0.75, individual: 0.85 }, graph: 'node-5' },
  { id: 'rejection', sketch: 'p2.1', host: { kind: 'scene', id: 5 }, pet: 'sad-triangle', background: 'scene-5-rejection', paths: [], motion: 'rejection', interaction: 'drag', transition: 'optical-dissolve', light: { shared: 0, accent: 0, otherPresence: 0, intensity: 0.4, individual: 0.7 }, graph: 'node-5' },
  // Social comparison: non-interactive; the environment keeps collapsing, the Pet's own light dims on the way into Darkness.
  { id: 'jealousy', sketch: 'revision-12.2026 (after p2.1)', host: { kind: 'scene', id: 5 }, pet: 'sad-triangle', background: 'scene-5-rejection', paths: [], motion: 'rejection', interaction: 'auto', transition: 'fade-to-dark', light: { shared: 0, accent: 0, otherPresence: 0, intensity: 0.3, individual: 0.4 }, graph: 'node-5' },
  { id: 'darkness', sketch: 'p2.3', host: { kind: 'scene', id: 5 }, pet: 'sad-triangle', background: null, paths: [], motion: 'rejection', interaction: 'hold', signifier: 'Hold', transition: 'hold-bloom', light: { individual: 0.05, intensity: 0.08, accent: 0, shared: 0 }, graph: 'node-5' },
  { id: 'withdrawal', sketch: 'p2.4-p3.1', host: { kind: 'scene', id: 6 }, pet: 'hexagon', background: 'scene-6-withdrawal', paths: [], motion: 'recovery', interaction: 'hold', transition: 'graph-reveal', light: { individual: 0.05, intensity: 0.2 }, graph: 'node-6' },
  { id: 'reflection', sketch: 'p3.2', host: { kind: 'graph' }, pet: 'custom-contour', background: null, paths: ['graph.petLine', 'graph.partnerLine'], motion: 'neutral', interaction: 'choice', transition: 'cut', light: { individual: 1, intensity: 0.25, accent: 0, shared: 0, absorb: 0 }, graph: 'graph' },
  { id: 'partner-meeting', sketch: 'p3.2-yes', host: { kind: 'scene', id: 7 }, pet: 'neutral', background: 'scene-7-real-meeting', paths: [], motion: 'curiosity', interaction: 'auto', transition: 'optical-dissolve', light: { shared: 0.25, accent: 0.3, accentColor: '#ffb559', coherence: 0.3, otherPresence: 1, intensity: 0.4 }, graph: 'node-7', branch: 'yes' },
  { id: 'partner-moments', sketch: 'p3.2-yes', host: { kind: 'scene', id: 8 }, pet: 'happy', background: 'scene-8-shared-moments', paths: [], motion: 'connection', interaction: 'tap', transition: 'optical-dissolve', light: { shared: 0.6, coherence: 0.8, intensity: 0.65 }, graph: 'node-8', branch: 'yes' },
  { id: 'ending-positive', sketch: 'p3.2-yes', host: { kind: 'scene', id: 9 }, pet: 'happy', background: 'scene-9-ending', paths: [], motion: 'connection', interaction: 'auto', transition: 'graph-reveal', light: { shared: 0.9, coherence: 1, intensity: 0.5 }, graph: 'node-9', branch: 'yes' },
  { id: 'ending-peaceful', sketch: 'p3.2-no', host: { kind: 'reveal' }, pet: 'custom-contour', background: null, paths: ['graph.petLine'], motion: 'recovery', interaction: 'auto', transition: 'graph-reveal', light: { individual: 1, shared: 0, accent: 0, absorb: 0, otherPresence: 0, coherence: 0, intensity: 0.2 }, graph: 'reveal', branch: 'no' },
]

export const BEAT_ORDER: BeatId[] = STORYBOARD.map((b) => b.id)
export const beatById = (id: BeatId): Beat => STORYBOARD.find((b) => b.id === id) as Beat
/** Beats played by a scene module (scene id 1..9); the crowd beat lives in the genesis world and answers to node 1. */
export const beatsOfScene = (scene: number): BeatId[] => (scene === 1 ? ['crowd'] : STORYBOARD.filter((b) => b.host.kind === 'scene' && b.host.id === scene).map((b) => b.id))
/** The beat a scene opens with. */
export const firstBeatOfScene = (scene: number): BeatId => beatsOfScene(scene)[0]
