/**
 * Affect profiles: bounded temporal behaviours that are applied to an authored path (see types.ts).
 *
 * HONESTY: Roberti, Turati & Actis-Grosso (2024, doi 10.1371/journal.pone.0301896) show that adults and children can
 * recognise fear / happiness / neutral from the kinematics of a SINGLE moving shape (atlas pp 15-20). They do not study
 * emotional LINES, nor these specific numbers. Applying such patterns to authored trajectories, and every constant
 * below, is a DESIGN HYPOTHESIS to be validated with users (separate validation interface, atlas p17), not a result.
 * Units: frame px (1440 x 900) and seconds.
 *
 * Paper figures used:
 *  - Fig 1 (atlas p15): panel a fearful = parabolic jump, shaking, return; panel b happy = wavelike movement growing to
 *    bursts; panel c neutral = translational sequence.
 *  - Fig 2 (atlas p16): speed / acceleration distributions differ per category -> speed, accel and variation are
 *    separate parameters here (do not assume speed alone carries the emotion).
 *  - Fig 4 (atlas p18): fear is recognised faster than happiness -> the positive profile (connection) gets distinctive
 *    RECIPROCAL coordination (phase coupling) rather than relying on wave shape alone.
 */
import type { AffectName, AffectProfile } from './types'

const base = (name: AffectName, p: Partial<AffectProfile>): AffectProfile => ({
  name,
  speed: 90,
  speedVar: 0.1,
  accel: 160,
  hesitate: { rate: 0, dur: 0, decel: 0.4 },
  anticipation: 0,
  osc: { freq: 0, amp: 0, growth: 0 },
  departure: { rate: 0, height: 0, dur: 1, shake: 0 },
  deform: { amp: 0, scale: 200 },
  coupling: 0,
  trail: { reveal: 0.08, intensity: 0.6, decay: 0.3 },
  ...p,
})

/**
 * Semantics of the fields that types.ts leaves open:
 *  - hesitate.decel: seconds of controlled deceleration into a pause (the approach slows before it stops).
 *  - departure.shake: peak amplitude (px) of the brief localized shake (~14 Hz, ~0.7 s) right after a departure returns.
 *  - osc.growth: amplitude gain over the path, amp * (1 + growth * s); with intensity the wave swells into bursts.
 *  - deform.scale: spatial period (px) of the curl-noise that deforms the path normally; deform.amp caps it.
 */
export const PROFILES: Readonly<Record<AffectName, AffectProfile>> = {
  /** Fig 1c: plain translation, steady speed, almost no variation. Baseline for the crowd and the other entity. */
  neutral: base('neutral', { speed: 100, speedVar: 0.05, accel: 220, trail: { reveal: 0.09, intensity: 0.5, decay: 0.3 } }),

  /** Cautious approach: slow, hesitations with anticipation, controlled deceleration; no oscillation (Fig 1c softened). */
  curiosity: base('curiosity', {
    speed: 70,
    speedVar: 0.22,
    accel: 120,
    hesitate: { rate: 0.28, dur: 0.9, decel: 0.7 },
    anticipation: 5,
    osc: { freq: 0.5, amp: 2.5, growth: 0.3 },
    deform: { amp: 6, scale: 220 },
    coupling: 0.25,
    trail: { reveal: 0.06, intensity: 0.55, decay: 0.25 },
  }),

  /** Fig 1b + Fig 4: fluid irregular wave whose amplitude swells into bursts; strong reciprocal phase coupling. */
  connection: base('connection', {
    speed: 105,
    speedVar: 0.18,
    accel: 200,
    osc: { freq: 0.8, amp: 11, growth: 1.1 },
    deform: { amp: 12, scale: 260 },
    coupling: 0.9,
    trail: { reveal: 0.1, intensity: 0.9, decay: 0.15 },
  }),

  /** Fig 1a: parabolic departures from the path, brief localized shaking, disrupted (burst-like) acceleration. */
  fear: base('fear', {
    speed: 95,
    speedVar: 0.45,
    accel: 520,
    hesitate: { rate: 0.18, dur: 0.5, decel: 0.15 },
    anticipation: 8,
    osc: { freq: 2.4, amp: 1.6, growth: 0 },
    departure: { rate: 0.22, height: 38, dur: 1.1, shake: 4 },
    deform: { amp: 9, scale: 120 },
    coupling: 0.15,
    trail: { reveal: 0.09, intensity: 0.7, decay: 0.45 },
  }),

  /** Independent divergence: the entity keeps its own steady course, uncoupled; no reciprocity. */
  rejection: base('rejection', {
    speed: 85,
    speedVar: 0.08,
    accel: 180,
    deform: { amp: 3, scale: 300 },
    coupling: 0,
    trail: { reveal: 0.07, intensity: 0.4, decay: 0.5 },
  }),

  /** Reduced, subdued: slow, damped, tiny motion; decoupled. */
  withdrawal: base('withdrawal', {
    speed: 28,
    speedVar: 0.08,
    accel: 50,
    hesitate: { rate: 0.1, dur: 1.6, decel: 1.2 },
    osc: { freq: 0.25, amp: 1.2, growth: 0 },
    deform: { amp: 2, scale: 320 },
    coupling: 0.02,
    trail: { reveal: 0.03, intensity: 0.25, decay: 0.6 },
  }),

  /** Gradual restoration of stable motion: calm, slowly regaining speed; (blend from withdrawal over time). */
  recovery: base('recovery', {
    speed: 55,
    speedVar: 0.1,
    accel: 90,
    osc: { freq: 0.35, amp: 2, growth: 0.2 },
    deform: { amp: 4, scale: 280 },
    coupling: 0.1,
    trail: { reveal: 0.05, intensity: 0.5, decay: 0.3 },
  }),
}

/** Which paper figure each profile draws on (documentation + dev tooling only; never shown in the experience). */
export const PROFILE_SOURCES: Readonly<Record<AffectName, string>> = {
  neutral: 'Roberti et al. 2024 Fig 1c (translational), atlas p15',
  curiosity: 'Design hypothesis; softened Fig 1c with hesitation (Fig 2 speed/accel as separate parameters, atlas p16)',
  connection: 'Fig 1b (wavelike growing to bursts), atlas p15; Fig 4: positive scenes need distinctive reciprocal actions, atlas p18',
  fear: 'Fig 1a (parabolic jump, shaking, return), atlas p15; Fig 2 disrupted acceleration, atlas p16',
  rejection: 'Design hypothesis: independent divergence and loss of coordination (no paper counterpart)',
  withdrawal: 'Design hypothesis: reduced, subdued kinematics (Fig 2 low speed / acceleration, atlas p16)',
  recovery: 'Design hypothesis: gradual restoration of stable motion; blend withdrawal -> neutral',
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t

/** Blend two profiles (t 0..1) for gradual transitions (e.g. withdrawal -> recovery -> neutral). Name follows the nearer one. */
export function blendProfiles(a: AffectProfile, b: AffectProfile, t: number): AffectProfile {
  const k = Math.min(1, Math.max(0, t))
  return {
    name: k < 0.5 ? a.name : b.name,
    speed: lerp(a.speed, b.speed, k),
    speedVar: lerp(a.speedVar, b.speedVar, k),
    accel: lerp(a.accel, b.accel, k),
    hesitate: { rate: lerp(a.hesitate.rate, b.hesitate.rate, k), dur: lerp(a.hesitate.dur, b.hesitate.dur, k), decel: lerp(a.hesitate.decel, b.hesitate.decel, k) },
    anticipation: lerp(a.anticipation, b.anticipation, k),
    osc: { freq: lerp(a.osc.freq, b.osc.freq, k), amp: lerp(a.osc.amp, b.osc.amp, k), growth: lerp(a.osc.growth, b.osc.growth, k) },
    departure: {
      rate: lerp(a.departure.rate, b.departure.rate, k),
      height: lerp(a.departure.height, b.departure.height, k),
      dur: lerp(a.departure.dur, b.departure.dur, k),
      shake: lerp(a.departure.shake, b.departure.shake, k),
    },
    deform: { amp: lerp(a.deform.amp, b.deform.amp, k), scale: lerp(a.deform.scale, b.deform.scale, k) },
    coupling: lerp(a.coupling, b.coupling, k),
    trail: { reveal: lerp(a.trail.reveal, b.trail.reveal, k), intensity: lerp(a.trail.intensity, b.trail.intensity, k), decay: lerp(a.trail.decay, b.trail.decay, k) },
  }
}

/** Preset by name (copy, safe to mutate). */
export const profileOf = (name: AffectName): AffectProfile => blendProfiles(PROFILES[name], PROFILES[name], 0)

/** Hard displacement bound (px) of a profile off its authored path at full intensity: oscillation + departure + shake + deformation (+ anticipation along the tangent). */
export function maxOffset(p: AffectProfile): number {
  return p.osc.amp * (1 + p.osc.growth) + p.departure.height + p.departure.shake + p.deform.amp + p.anticipation
}
