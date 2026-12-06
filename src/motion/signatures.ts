/**
 * Motion signatures: how each character state MOVES. Pure data, consumed by CharacterMotion.
 * Lengths are Figma px at a 128 px sprite (scaled by size/128). Times are seconds.
 */
export interface Signature {
  /** Breath cycle seconds (Figma tokens: 4 in / 6 out). Rate multiplier applied to both. */
  breathIn: number
  breathOut: number
  /** Scale amplitude of the breath (fraction), multiplied by look.breath outside. */
  breathScale: number
  /** Glow/opacity swing across the breath (fraction). */
  glowSwing: number
  /** Idle drift amplitude (px) and speed (noise units / s). */
  idleAmp: number
  idleSpeed: number
  /** Tilt wobble (rad). */
  idleTilt: number
  /** High-frequency jitter amplitude (px) and rotation (rad); agitated. */
  jitter: number
  jitterTilt: number
  /** Excited bounce: hop height (px) and period (s); 0 height = none. */
  hop: number
  hopPeriod: number
  /** Static pose: sink (px, +down), vertical compression (0..1), uniform scale, forward lean toward target (rad). */
  sink: number
  compress: number
  scale: number
  lean: number
  /** 0..1 hesitancy: drift gated into start / stop bursts. */
  hesitancy: number
  /** Gaze: fixation seconds [min, max], probability a glance goes to the partner/other, to a random side, away/down. */
  fixation: [number, number]
  glancePartner: number
  glanceRandom: number
  glanceDown: number
  /** Gaze pursuit stiffness (1/s): how eagerly eyes chase the pointer. */
  pursuit: number
  /** How far the pointer must be (Figma px) to count as near. */
  pointerRange: number
  /** Blink: baseline eyelid droop (0..0.2) and speed multiplier (<1 slow, sleepy). */
  droop: number
  blinkSpeed: number
  doubleBlink: number
  /** Spring used when entering this state (anticipation release), and wind-up before it. */
  windUp: number
  windSquash: number
  release: 'pop' | 'sink' | 'shiver' | 'lean' | 'settle'
  /** Phase lock strength to the partner's breath (connected). */
  sync: number
  /** Autonomy: sociability -1 retreat .. +1 approach, wander energy 0..1, roam radius px. */
  social: number
  wander: number
  roam: number
}

const base: Signature = {
  breathIn: 4, breathOut: 6, breathScale: 0.035, glowSwing: 0.1,
  idleAmp: 2.2, idleSpeed: 0.16, idleTilt: 0.012,
  jitter: 0, jitterTilt: 0, hop: 0, hopPeriod: 0.7,
  sink: 0, compress: 0, scale: 1, lean: 0, hesitancy: 0,
  fixation: [0.9, 2.6], glancePartner: 0.35, glanceRandom: 0.2, glanceDown: 0,
  pursuit: 5, pointerRange: 420,
  droop: 0, blinkSpeed: 1, doubleBlink: 0.14,
  windUp: 0.09, windSquash: 0.05, release: 'settle', sync: 0,
  social: 0.15, wander: 0.5, roam: 26,
}
const sig = (o: Partial<Signature>): Signature => ({ ...base, ...o })

export const PET_SIGNATURES: Record<string, Signature> = {
  neutral: sig({}),
  // lean in, quick glances, pointer-hungry
  curious: sig({
    breathIn: 3.4, breathOut: 5, idleAmp: 3, lean: 0.07, fixation: [0.22, 0.7], glancePartner: 0.45, glanceRandom: 0.4,
    pursuit: 9, pointerRange: 620, windUp: 0.11, windSquash: 0.06, release: 'lean', social: 0.5, wander: 0.65, roam: 30, doubleBlink: 0.08,
  }),
  // bouncy, warm, quick breath
  excited: sig({
    breathIn: 1.5, breathOut: 2.2, breathScale: 0.05, glowSwing: 0.16, idleAmp: 2.5, idleSpeed: 0.3, hop: 11, hopPeriod: 0.62,
    fixation: [0.35, 1.1], pursuit: 8, windUp: 0.1, windSquash: 0.09, release: 'pop', social: 0.7, wander: 0.9, roam: 34, doubleBlink: 0.22,
  }),
  // jittery, tight, fast shallow breath
  agitated: sig({
    breathIn: 0.9, breathOut: 1.2, breathScale: 0.03, glowSwing: 0.2, idleAmp: 1.5, idleSpeed: 0.5, jitter: 2.6, jitterTilt: 0.03,
    fixation: [0.12, 0.45], glanceRandom: 0.75, glancePartner: 0.15, pursuit: 14, windUp: 0.05, windSquash: 0.04, release: 'shiver',
    social: -0.1, wander: 0.4, roam: 14, doubleBlink: 0.3,
  }),
  // hesitant drift, gaze slides away, stop/start
  uncertain: sig({
    breathIn: 4.4, breathOut: 6.2, idleAmp: 7, idleSpeed: 0.2, idleTilt: 0.03, hesitancy: 0.8, fixation: [0.5, 1.8], glanceRandom: 0.5,
    glancePartner: 0.3, glanceDown: 0.2, pursuit: 3, windUp: 0.14, windSquash: 0.025, release: 'settle', social: 0.05, wander: 0.55, roam: 28,
  }),
  // sinks, heavy, slow
  rejected: sig({
    breathIn: 5, breathOut: 8, breathScale: 0.02, glowSwing: 0.06, idleAmp: 0.9, idleSpeed: 0.08, sink: 7, compress: 0.04, scale: 0.97,
    lean: -0.04, fixation: [2.2, 4.5], glancePartner: 0.1, glanceRandom: 0.1, glanceDown: 0.6, pursuit: 1.6, pointerRange: 240,
    droop: 0.12, blinkSpeed: 0.55, doubleBlink: 0.04, windUp: 0.18, windSquash: 0.02, release: 'sink', social: -0.55, wander: 0.2, roam: 12,
  }),
  // compressed, slow breath, smaller
  withdrawn: sig({
    breathIn: 5.5, breathOut: 9, breathScale: 0.016, glowSwing: 0.05, idleAmp: 0.7, idleSpeed: 0.06, compress: 0.07, scale: 0.95, sink: 3,
    fixation: [2.5, 5], glancePartner: 0.08, glanceRandom: 0.1, glanceDown: 0.45, pursuit: 1.4, pointerRange: 200,
    droop: 0.1, blinkSpeed: 0.6, doubleBlink: 0.03, windUp: 0.16, windSquash: 0.02, release: 'sink', social: -0.7, wander: 0.12, roam: 8,
  }),
  // synced breath with partner, soft sway toward them
  connected: sig({
    breathIn: 4, breathOut: 6, breathScale: 0.05, glowSwing: 0.16, idleAmp: 2, idleSpeed: 0.14, lean: 0.045, sync: 1,
    fixation: [1.2, 3.2], glancePartner: 0.7, pursuit: 4, windUp: 0.1, windSquash: 0.04, release: 'pop', social: 0.85, wander: 0.45, roam: 24,
  }),
}

export const PARTNER_SIGNATURES: Record<string, Signature> = {
  // warm, steady, slightly lively; keeps an eye on the Pet
  default: sig({ idleAmp: 2.6, idleSpeed: 0.2, breathScale: 0.04, glowSwing: 0.12, glancePartner: 0.6, fixation: [1, 2.8], social: 0.4, wander: 0.55, roam: 24, sync: 0.5 }),
  // looks right at the Pet, small lean
  glance: sig({ idleAmp: 2, lean: 0.05, glancePartner: 0.85, fixation: [1.4, 3], windUp: 0.1, windSquash: 0.04, release: 'lean', social: 0.55, wander: 0.4, roam: 22, sync: 0.5 }),
  // pulsing: brighter, quicker breath
  pulse: sig({
    breathIn: 2.2, breathOut: 3.2, breathScale: 0.06, glowSwing: 0.22, idleAmp: 2.4, glancePartner: 0.6, windSquash: 0.07, release: 'pop',
    social: 0.6, wander: 0.5, roam: 24, sync: 0.5,
  }),
  // quiet: small, slow, still
  quiet: sig({
    breathIn: 5, breathOut: 8, breathScale: 0.02, glowSwing: 0.06, idleAmp: 0.9, idleSpeed: 0.08, fixation: [2, 4.5], glancePartner: 0.3,
    droop: 0.06, blinkSpeed: 0.7, social: -0.15, wander: 0.2, roam: 10, release: 'sink', windUp: 0.15, windSquash: 0.02, sync: 0.3,
  }),
}

/** The violet Other: heavier, slower, rarely blinks; turning-away shows in shoulders drifting off. */
export const OTHER_SIGNATURES: Record<string, Signature> = {
  present: sig({
    breathIn: 4.8, breathOut: 7, breathScale: 0.022, glowSwing: 0.08, idleAmp: 1.4, idleSpeed: 0.11, idleTilt: 0.008,
    fixation: [1.8, 4.5], glancePartner: 0.55, pursuit: 2.4, pointerRange: 300, blinkSpeed: 0.8, social: 0.1, wander: 0.3, roam: 16,
  }),
  'turning-away': sig({
    breathIn: 5.2, breathOut: 8, breathScale: 0.018, glowSwing: 0.06, idleAmp: 1, idleSpeed: 0.08, lean: -0.05, sink: 2,
    fixation: [2.4, 5], glancePartner: 0.2, glanceDown: 0.2, pursuit: 1.5, pointerRange: 180, droop: 0.05, blinkSpeed: 0.65,
    windUp: 0.16, windSquash: 0.02, release: 'sink', social: -0.5, wander: 0.15, roam: 10,
  }),
}

export const signatureFor = (kind: 'pet' | 'partner' | 'other', stateKey: string): Signature => {
  const table = kind === 'pet' ? PET_SIGNATURES : kind === 'partner' ? PARTNER_SIGNATURES : OTHER_SIGNATURES
  const fallback = kind === 'pet' ? 'neutral' : kind === 'partner' ? 'default' : 'present'
  return table[stateKey] ?? table[fallback]
}
