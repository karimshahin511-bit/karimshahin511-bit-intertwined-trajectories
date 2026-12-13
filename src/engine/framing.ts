/**
 * Emotional framing (group review 2026-12-13): the camera is an actor. When two lights come close the shot tightens on
 * them and centres between them, so the feeling between the two is the subject; when the Pet is alone the shot stays wide.
 * Proxemics read on screen: a close-up is intimacy, a wide shot is distance. Anxiety leans in a little more.
 *
 * Pure: the engine host feeds it the pair and the stage, then eases the camera toward the target.
 */
import { figmaToWorld, type StageMetrics } from './stage'
import { nearnessFromDistance } from './relational'

/** Extra zoom at full nearness, and the share of the way the camera travels toward the pair. */
export const FRAME_ZOOM = 0.22
export const FRAME_PAN = 0.65
/** Scenes may soften or switch off the framing (0..1), e.g. where the whole frame must stay in view. */
export const framing = { strength: 1 }

type Pt = { x: number; y: number }

export function framingTarget(pet: Pt | null, other: Pt | null, anxiety: number, m: StageMetrics, strength = framing.strength): { zoom: number; x: number; y: number } {
  if (!pet || strength <= 0) return { zoom: 1, x: 0, y: 0 }
  const n = other ? nearnessFromDistance(Math.hypot(other.x - pet.x, other.y - pet.y)) : 0
  const zoom = 1 + strength * (FRAME_ZOOM * n + 0.05 * Math.min(1, Math.max(0, anxiety)))
  // the centre of attention: between the two when they are close, the Pet when alone
  const fx = other ? pet.x + (other.x - pet.x) * 0.5 : pet.x
  const fy = other ? pet.y + (other.y - pet.y) * 0.5 : pet.y
  const w = figmaToWorld(fx, fy, m)
  const pan = FRAME_PAN * strength * Math.max(n, (zoom - 1) / FRAME_ZOOM)
  // never reveal anything the wide shot did not show
  const mx = (m.visW / 2) * (1 - 1 / zoom)
  const my = (m.visH / 2) * (1 - 1 / zoom)
  const clamp = (v: number, a: number) => Math.min(a, Math.max(-a, v))
  return { zoom, x: clamp(w.x * pan, mx), y: clamp(w.y * pan, my) }
}
