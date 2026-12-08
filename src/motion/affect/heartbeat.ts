/**
 * Heartbeat -> body coupling helpers for consumers (character, light). The camera zoom pulsation stays in Host and is the
 * ONLY zoom; nothing here zooms the camera. Everything is small and bounded; reduced motion returns identity.
 */
export const HEARTBEAT_BODY = {
  /** Max area-preserving squash from one beat (fraction). */
  squash: 0.035,
  /** Max uniform scale from one beat (fraction). */
  scale: 0.012,
  /** Max light gain from one beat (fraction). */
  light: 0.18,
}

export interface HeartbeatDeform {
  /** Area-preserving squash: sx * sy === 1. */
  sx: number
  sy: number
  /** Small uniform scale. */
  uni: number
  /** Light modulation factor (multiply emissive / aura strength). */
  light: number
}

const smooth = (x: number) => {
  const t = Math.min(1, Math.max(0, x))
  return t * t * (3 - 2 * t)
}

/** 0..1: the body only visibly pulses when relational.intensity is high (ramps in over 0.4..0.8). */
export const heartbeatGate = (intensity: number): number => smooth((intensity - 0.4) / 0.4)

/** Turn `heartbeat.pulse` (0..1) into body deformation + a light factor. Reduced motion: identity. */
export function heartbeatDeform(pulse: number, intensity: number, reduced: boolean, out: HeartbeatDeform = { sx: 1, sy: 1, uni: 1, light: 1 }): HeartbeatDeform {
  const g = reduced ? 0 : heartbeatGate(intensity) * Math.min(1, Math.max(0, pulse))
  const k = 1 + HEARTBEAT_BODY.squash * g
  out.sx = k
  out.sy = 1 / k
  out.uni = 1 + HEARTBEAT_BODY.scale * g
  out.light = 1 + HEARTBEAT_BODY.light * g
  return out
}
