/**
 * Data-driven composition and component choice. Scenes ask the storyboard (not their own constants) which Pet component a
 * beat uses and where things stand; the Figma storyboard mapping (src/data/figma/storyboard.json) only has to fill
 * `Beat.compose` / `Beat.pet` for the final alignment. INTEGRATE(figma): merge storyboard.json into STORYBOARD here.
 * The storyboard's lines and gradients are schematic (behaviour, not visuals) and are never drawn as decoration.
 */
import type { PetState } from '../characters/states'
import { PET_COMPONENT_STATE } from './assetsFallback'
import { beatById, type BeatId } from './storyboard'

/** The Pet state (existing character file) a beat shows; `custom-contour` beats keep their own drawing (null). */
export function petStateOf(id: BeatId): PetState | null {
  const c = beatById(id).pet
  return c === 'custom-contour' ? null : PET_COMPONENT_STATE[c]
}

export interface Placed {
  x: number
  y: number
  size: number
}
/** Authored position for a beat, or the caller's fallback. */
export function compose(id: BeatId, who: 'pet' | 'other', fallback: Placed): Placed {
  return beatById(id).compose?.[who] ?? fallback
}
