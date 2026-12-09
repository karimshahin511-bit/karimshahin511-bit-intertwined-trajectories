/**
 * SOCIAL COMPARISON (post-rejection beat, non-interactive). While the protagonist's environment collapses, the original
 * Other is glimpsed in a peripheral corner, moving in coordination with another entity, their luminous fields interacting.
 * It is the Pet's subjective perception of exclusion, not a statement that the Other is happier with someone else.
 *
 * Owned by the optical & motion work; mounted and driven by the Rejection scene (the narrative work).
 * Contract (Figma px, 1440 x 900 frame):
 *  - `progress()` 0..1: 0 = not shown; it rises over the beat (appear, coordinate, recede) and returns to 0 when it ends;
 *  - `corner`: where the pair is glimpsed (default: top-right periphery);
 *  - `petAt()`: the protagonist's position, so gaze / light can lead the eye from the Pet to the corner and back.
 * Renders nothing when progress is 0. Reduced motion: the pair crossfades in place, no travelling motion.
 */
export interface SocialComparisonProps {
  progress: () => number
  corner?: { x: number; y: number }
  petAt?: () => { x: number; y: number }
}

export function SocialComparison(_props: SocialComparisonProps) {
  return null
}
