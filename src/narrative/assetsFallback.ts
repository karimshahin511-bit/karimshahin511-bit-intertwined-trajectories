/**
 * TEMPORARY asset resolver. `src/narrative/assets.ts` (asset specialist) will replace this mapping; until then every
 * PetComponent / BeatId resolves to an EXISTING file in public/assets. Nothing is invented: where the storyboard asks for an
 * original component that has no file yet, the nearest existing character state is used and listed in MISSING.
 */
import type { PetState } from '../characters/states'
import type { BeatId, PetComponent } from './storyboard'

/** PetComponent -> existing character state (public/assets/characters/pet-<state>.svg). `custom-contour` is drawn by code. */
export const PET_COMPONENT_STATE: Record<Exclude<PetComponent, 'custom-contour'>, PetState> = {
  neutral: 'neutral',
  shy: 'curious',
  happy: 'connected',
  spiky: 'agitated',
  'sad-triangle': 'rejected',
  hexagon: 'withdrawn',
}

export const petUrl = (c: PetComponent): string | null => (c === 'custom-contour' ? null : `/assets/characters/pet-${PET_COMPONENT_STATE[c]}.svg`)

/** BeatId -> existing background poster (public/assets/backgrounds). The animated videos are the asset specialist's. */
const POSTER: Partial<Record<BeatId, string>> = {
  crowd: 'scene-1-encounter',
  curiosity: 'scene-2-curiosity',
  following: 'scene-2-curiosity',
  connection: 'scene-3-connection',
  blackhole: 'scene-3-connection',
  overthinking: 'scene-4-uncertainty',
  rejection: 'scene-5-rejection',
  darkness: 'scene-5-rejection',
  withdrawal: 'scene-6-withdrawal',
  'partner-meeting': 'scene-7-real-meeting',
  'partner-moments': 'scene-8-shared-moments',
  'ending-positive': 'scene-9-ending',
}
export const backgroundUrl = (b: BeatId): string | null => (POSTER[b] ? `/assets/backgrounds/${POSTER[b]}-video-poster.png` : null)

/** Slots the storyboard needs that have no original file yet (reported, never faked). */
export const MISSING = [
  'Shy / Happy / Spiky / Sad-triangle / Hexagon Pet components as separate originals (nearest existing pet-* states are used)',
  'Animated backgrounds (poster stills only)',
  'Black hole spiral, Darkness and peaceful-ending backgrounds',
  'Original Figma trajectory vector for the Following beat (the authored graph partner line is used)',
]
