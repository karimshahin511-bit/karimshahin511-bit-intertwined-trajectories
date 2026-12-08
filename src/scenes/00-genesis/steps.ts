import { GENESIS_STEPS, type GenesisStepId } from '../../data/journey'

/** Per-step targets for the genesis director (Figma px; scenes.json genesis-0a..0h, motion.json navigation). */
export interface GenesisTarget {
  petX: number
  petY: number
  petSize: number
  petOpacity: number
  /** Indigo void weight and wake-light weight/size/centre. */
  voidOpacity: number
  lightOpacity: number
  lightSize: number
  lightY: number
  /** Touch ring (size px, opacity). */
  ringSize: number
  ringOpacity: number
  /** Graph world view: symbol focus (node 0) anchored at the pet. */
  scale: number
  /** Visible Pet-line window (fraction of arc length): trail behind the pet. */
  trail: boolean
  /** Full graph (both lines, nodes, dust) opacity. */
  graphOpacity: number
  /** Pet / Other head glow opacity (replace the Pet sprite from 0g). */
  headOpacity: number
  otherOpacity: number
  /** Other head position along the partner line (symbol units). */
  other: { x: number; y: number }
  /** Fixed dust dots opacity (0a-0f). */
  dots: number
  /** Seconds the visuals take to settle (smart-animate duration). */
  settle: number
  /** Seconds after entry before auto-advance (null = needs interaction). */
  auto: number | null
}

const base: GenesisTarget = {
  petX: 720, petY: 450, petSize: 128, petOpacity: 1, voidOpacity: 0.35, lightOpacity: 0.7, lightSize: 400, lightY: 450,
  ringSize: 300, ringOpacity: 0, scale: 2, trail: false, graphOpacity: 0, headOpacity: 0, otherOpacity: 0,
  other: { x: 344, y: 262 }, dots: 1, settle: 0.9, auto: null,
}

/** The 0a-0c awakening, the four new steps (the Pet is drawn by its own layers: SVG Pet hidden) and the 0e-0h graph reveal. */
const hidden: Partial<GenesisTarget> = { petOpacity: 0, ringOpacity: 0, trail: false, graphOpacity: 0, headOpacity: 0, otherOpacity: 0 }

export const GENESIS_TARGETS: Record<GenesisStepId, GenesisTarget> = {
  '0a': { ...base, petOpacity: 0.35, voidOpacity: 0.09, lightOpacity: 0.15, lightSize: 260, settle: 1, auto: 7 },
  '0b': { ...base, petSize: 140, lightOpacity: 0.95, lightSize: 640, ringOpacity: 0.55, voidOpacity: 0.35, settle: 0.9, auto: 1.6 },
  '0c': { ...base, voidOpacity: 0.245, lightOpacity: 0.3, lightSize: 600, settle: 1.2, auto: 10 },
  // the opening flight: the light leaves its body and travels the trajectory (FlightLayer owns the picture and the hand-over)
  '0d': { ...base, ...hidden, voidOpacity: 0.2, lightOpacity: 0.12, lightSize: 500, settle: 0.8, auto: null },
  shape: { ...base, ...hidden, voidOpacity: 0.16, lightOpacity: 0.34, lightSize: 680, settle: 1.4, auto: null },
  look: { ...base, ...hidden, voidOpacity: 0.14, lightOpacity: 0.26, lightSize: 640, settle: 1.2, auto: null },
  zoom: { ...base, ...hidden, voidOpacity: 0.1, lightOpacity: 0.12, lightSize: 520, settle: 1.6, auto: null },
  crowd: { ...base, ...hidden, voidOpacity: 0.08, lightOpacity: 0.1, lightSize: 440, settle: 1.6, auto: null },
  time: { ...base, ...hidden, voidOpacity: 0.12, lightOpacity: 0.2, lightSize: 640, settle: 1.4, auto: null },
  '0e': { ...base, petY: 470, petSize: 112, voidOpacity: 0.22, lightOpacity: 0.13, lightSize: 560, lightY: 470, trail: true, scale: 1.6, settle: 0.6, auto: 1.2 },
  '0f': { ...base, petY: 470, petSize: 92, voidOpacity: 0.175, lightOpacity: 0.06, lightSize: 500, lightY: 470, trail: true, scale: 2.4, settle: 1.2, auto: 1.0 },
  '0g': { ...base, petY: 470, petSize: 92, petOpacity: 0, voidOpacity: 0.155, lightOpacity: 0.05, lightSize: 400, lightY: 470, trail: true, scale: 2.8, headOpacity: 1, otherOpacity: 0.9, dots: 0.4, settle: 1.6, auto: 2.6 },
  '0h': { ...base, petX: 760, petY: 505, petSize: 92, petOpacity: 0, voidOpacity: 0.07, lightOpacity: 0.12, lightSize: 240, lightY: 505, trail: true, scale: 2.0, graphOpacity: 0.9, headOpacity: 1, otherOpacity: 1, other: { x: 299.5, y: 299.5 }, dots: 0, settle: 2.2, auto: 0.8 },
}

export const STEP_COUNT = GENESIS_STEPS.length
export const targetFor = (i: number): GenesisTarget => GENESIS_TARGETS[GENESIS_STEPS[Math.min(GENESIS_STEPS.length - 1, Math.max(0, i))]]
