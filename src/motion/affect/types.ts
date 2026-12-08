/**
 * CONTRACT: affective trajectories. Authored spatial geometry (the original Figma path, never replaced) is separated
 * from procedural temporal behaviour (an AffectProfile). Movement samples the authored path by ARC LENGTH; the profile
 * shapes velocity, hesitation, oscillation and bounded local deformation around it.
 * Design hypothesis after Roberti, Turati & Actis-Grosso (2024, doi 10.1371/journal.pone.0301896): the paper studies
 * moving shapes, not emotional lines; these profiles are to be validated with users.
 */

/** A path in Figma frame px (1440x900 space), as authored. */
export interface AuthoredPath {
  id: string
  /** SVG path data (M/C/L/Q/Z...) exactly as exported from Figma. */
  d: string
  /** Optional transform offset into the 1440x900 frame. */
  offset?: { x: number; y: number }
  /** Figma source (node id / file) for traceability. */
  source: string
}

export type AffectName = 'neutral' | 'curiosity' | 'connection' | 'fear' | 'rejection' | 'withdrawal' | 'recovery'

export interface AffectProfile {
  name: AffectName
  /** Mean speed along the path (frame px / s) and its bounded variation (0..1). */
  speed: number
  speedVar: number
  /** Peak |acceleration| scale (frame px / s^2); fear has disrupted bursts. */
  accel: number
  /** Hesitation: probability per second of a pause, its mean duration (s) and the deceleration into it. */
  hesitate: { rate: number; dur: number; decel: number }
  /** Anticipation: small backward travel before a forward burst (frame px). */
  anticipation: number
  /** Normal oscillation about the path (frequency Hz, amplitude px); amplitude may grow along the path (wave -> burst). */
  osc: { freq: number; amp: number; growth: number }
  /** Parabolic departures from the path (fear): rate per s, height px, duration s, followed by shaking. */
  departure: { rate: number; height: number; dur: number; shake: number }
  /** Max local deformation of the path itself (px) and its spatial frequency. */
  deform: { amp: number; scale: number }
  /** Behavioural phase coupling to the other entity (0 independent .. 1 locked). */
  coupling: number
  /** Trail: progressive line reveal speed (fraction / s), intensity 0..1 and decay (1/s). */
  trail: { reveal: number; intensity: number; decay: number }
}

/** One sample of a moving entity on its authored path. */
export interface AffectSample {
  /** Frame px. */
  x: number
  y: number
  /** Unit tangent. */
  tx: number
  ty: number
  /** Arc-length position 0..1 and current speed (px/s). */
  s: number
  speed: number
  /** Signed curvature (1/px) at s. */
  curvature: number
  /** 0..1 how much the entity is currently hesitating (for eyes / light). */
  hesitation: number
}
