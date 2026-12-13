/** State -> visual parameters, mapped from the Figma character component sets. */
export type PetState = 'neutral' | 'curious' | 'connected' | 'excited' | 'agitated' | 'withdrawn' | 'rejected' | 'uncertain'
export type PartnerState = 'default' | 'glance' | 'pulse' | 'quiet'
export type OtherVariant = 'other-rejects-pet' | 'pet-rejects-other'
export type OtherState = 'present' | 'turning-away'

export interface CharacterLook {
  url: string
  /** Halo / light colour the optical field bounces off this character. */
  glow: string
  /** 0..1 how strongly it lights the field and bloom. */
  energy: number
  /** Breath amplitude multiplier. */
  breath: number
  /** Blink interval range (s). */
  blink: [number, number]
  /** Eye look strength (art px). */
  gaze: number
  /** Overall sprite alpha. */
  opacity: number
  /** Tilt (radians) to bias the silhouette. */
  tilt: number
}

const pet = (file: string, glow: string, energy: number, extra: Partial<CharacterLook> = {}): CharacterLook => ({
  url: `/assets/characters/pet-${file}.svg`,
  glow,
  energy,
  breath: 1,
  blink: [2.8, 6],
  gaze: 5,
  opacity: 1,
  tilt: 0,
  ...extra,
})

export const PET_STATES: Record<PetState, CharacterLook> = {
  neutral: pet('neutral', '#a9c7e8', 0.3),
  curious: pet('curious', '#d9b27a', 0.5, { gaze: 7 }),
  connected: pet('connected', '#e0a96a', 0.65, { breath: 1.3 }),
  excited: pet('excited', '#f2a64d', 0.9, { breath: 1.6, blink: [1.6, 3.4] }),
  agitated: pet('agitated', '#ff4d5e', 1, { breath: 2.2, blink: [4, 8], gaze: 2 }),
  withdrawn: pet('withdrawn', '#7f93a8', 0.12, { breath: 0.6, gaze: 2, blink: [4, 8] }),
  rejected: pet('rejected', '#8aa0b8', 0.18, { breath: 0.5, gaze: 1, blink: [5, 9] }),
  uncertain: pet('uncertain', '#7b6fd6', 0.4, { breath: 1.2, gaze: 3 }),
}

const partner = (file: string, extra: Partial<CharacterLook> = {}): CharacterLook => ({
  url: `/assets/characters/partner-rose-flower-${file}.svg`,
  glow: '#f59ab4',
  energy: 0.55,
  breath: 1,
  blink: [3, 6.5],
  gaze: 5,
  opacity: 1,
  tilt: 0,
  ...extra,
})

export const PARTNER_STATES: Record<PartnerState, CharacterLook> = {
  default: partner('default'),
  glance: partner('glance', { gaze: 8, energy: 0.6 }),
  pulse: partner('pulse', { energy: 0.95, breath: 1.5 }),
  quiet: partner('quiet', { energy: 0.2, opacity: 0.85, breath: 0.6 }),
}

export const otherLook = (variant: OtherVariant, state: OtherState): CharacterLook => ({
  url: `/assets/characters/other-figure-${variant}-${state}.svg`,
  glow: '#7a70d6',
  energy: state === 'present' ? 0.4 : 0.2,
  breath: 0.8,
  blink: [3.5, 7],
  gaze: 4,
  opacity: 1,
  tilt: 0,
})

/** Art box (viewBox) = frame * ART_SCALE for the 168px Pet/Partner sprites. */
export const ART_SCALE = 1.3125
/** Other-figure art scale per frame height (Figma frame -> SVG art). */
export const OTHER_ART_PER_HEIGHT = 0.0073

export const CHARACTER_COLORS = {
  pet: '#a9c7e8',
  partner: '#f59ab4',
  other: '#7a70d6',
  petLine: '#dbebff',
  partnerLine: '#f59ab4',
} as const
