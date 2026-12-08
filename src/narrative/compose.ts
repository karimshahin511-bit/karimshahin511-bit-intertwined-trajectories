/**
 * Data-driven composition and component choice. Scenes ask the storyboard (not their own constants) which Pet component a
 * beat uses and where things stand; the Figma storyboard mapping (src/data/figma/storyboard.json) only has to fill
 * `Beat.compose` / `Beat.pet` for the final alignment. INTEGRATE(figma): merge storyboard.json into STORYBOARD here.
 * The storyboard's lines and gradients are schematic (behaviour, not visuals) and are never drawn as decoration.
 */
import type { PetState } from '../characters/states'
import frames from '../data/figma/storyboard.json'
import { beatById, type BeatId, type PetComponent } from './storyboard'

/** PetComponent -> the character state whose original file (see narrative/assets.ts `petComponent`) draws it. */
const PET_COMPONENT_STATE: Record<Exclude<PetComponent, 'custom-contour'>, PetState> = {
  neutral: 'neutral',
  shy: 'curious',
  happy: 'connected',
  spiky: 'agitated',
  'sad-triangle': 'rejected',
  hexagon: 'withdrawn',
}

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

interface Frame1440 {
  x: number
  y: number
  size: number
}
interface StoryFrame {
  n: number
  beat: string
  pet?: { frame1440?: Frame1440 } | null
  other?: { frame1440?: Frame1440 } | null
  others?: Array<{ frame1440?: Frame1440 }> | null
}

/** First storyboard frame (src/data/figma/storyboard.json, 1440x900 centres) of a beat where `who` is placed, or null. */
export function storyboardPlacement(id: BeatId, who: 'pet' | 'other'): Placed | null {
  for (const f of frames as unknown as StoryFrame[]) {
    if (f.beat !== id) continue
    const p = who === 'pet' ? f.pet?.frame1440 : (f.other?.frame1440 ?? f.others?.[0]?.frame1440)
    if (p) return { x: p.x, y: p.y, size: p.size }
  }
  return null
}
