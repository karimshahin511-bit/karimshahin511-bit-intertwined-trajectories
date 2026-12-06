/** Shared registry the OpticalField reads: characters publish a light each frame. */
export interface FieldLight {
  /** World units. */
  x: number
  y: number
  /** 0..1 strength. */
  s: number
  color: string
}
export const fieldLights = new Map<symbol, FieldLight>()

/** Scene-wide reactive knobs (scenes may write; the field eases toward them). */
export const fieldState = {
  energy: 0,
  emotion: 0.4,
  dim: 0,
}
export function resetFieldState(): void {
  fieldState.energy = 0
  fieldState.emotion = 0.4
  fieldState.dim = 0
}
