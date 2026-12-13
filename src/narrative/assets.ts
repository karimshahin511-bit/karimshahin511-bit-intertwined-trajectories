/**
 * Typed lookups from storyboard beats to ORIGINAL Figma assets (see docs/scene-asset-manifest.md).
 * Rule: a missing original resolves to null, never to an invented or approximated asset.
 */
import type { AuthoredPath } from '../motion/affect/types'
import type { BeatId, PetComponent } from './storyboard'
import trajectoryData from '../data/figma/trajectories.json'

const CHAR = '/assets/characters/'
const BG = '/assets/backgrounds/'

/** Original Pet components (Figma page 02 Characters, component set "Pet"; node ids in the manifest). */
const PET_FILES: Record<PetComponent, string | null> = {
  neutral: CHAR + 'pet-neutral.svg', // state=neutral, 3:2
  shy: CHAR + 'pet-curious.svg', // state=curious, 3:21 (the storyboard itself shows the neutral Pet leaning, open question F3)
  happy: CHAR + 'pet-connected.svg', // state=connected, 3:44
  spiky: CHAR + 'pet-agitated.svg', // state=agitated, 3:87 (the red star)
  'sad-triangle': CHAR + 'pet-rejected.svg', // state=rejected, 3:131 (inverted sad triangle)
  hexagon: CHAR + 'pet-withdrawn.svg', // state=withdrawn, 3:150
  // The customised Pet is generated at runtime from the user's contour; there is no Figma file for it.
  'custom-contour': null,
}

export function petComponent(name: PetComponent): string | null {
  return PET_FILES[name]
}

/** Poster still + optional video source of the ORIGINAL animated background of a beat. */
export interface BackgroundAsset {
  /** Original Figma video fill, exported as MP4/WebM by the user. null until the file exists (see manifest). */
  video: string | null
  /** Original 1920x1080 poster extracted from the same Figma node. */
  poster: string
}

/**
 * The original backgrounds are Figma VIDEO fills. The owner supplied the source MP4s (8 s, 1920x1080, 30 fps); each was
 * matched to its Figma node by comparing frames with the node's poster (SSIM 0.73-0.99, then checked by eye) and
 * re-encoded for the web (H.264 CRF 27, no audio, faststart; SSIM >= 0.98 against the source).
 * An id listed here has public/assets/backgrounds/<id>.mp4; any other id falls back to its poster.
 */
export const VIDEOS_PRESENT: ReadonlySet<string> = new Set<string>([
  'encounter',
  'curiosity',
  'connection',
  'uncertainty',
  'rejection',
  'withdrawal',
  'real-meeting',
  'shared-moments',
  'ending',
])

interface BgDef {
  id: string
  poster: string
}

const BG_DEFS: Partial<Record<BeatId, BgDef>> = {
  crowd: { id: 'encounter', poster: 'scene-1-encounter-video-poster.png' }, // 59:8733 "encounter"
  curiosity: { id: 'curiosity', poster: 'scene-2-curiosity-video-poster.png' }, // 59:8732 (named "connection")
  following: { id: 'curiosity', poster: 'scene-2-curiosity-video-poster.png' },
  connection: { id: 'connection', poster: 'scene-3-connection-video-poster.png' }, // 59:8730 (named "connection-rej")
  blackhole: { id: 'connection', poster: 'scene-3-connection-video-poster.png' }, // distorts into Uncertainty
  overthinking: { id: 'uncertainty', poster: 'scene-4-uncertainty-video-poster.png' }, // 59:8729 "unceartantity"
  convergence: { id: 'rejection', poster: 'scene-5-rejection-video-poster.png' }, // scene 5 opens on the same background
  rejection: { id: 'rejection', poster: 'scene-5-rejection-video-poster.png' }, // 59:8735
  jealousy: { id: 'rejection', poster: 'scene-5-rejection-video-poster.png' },
  withdrawal: { id: 'withdrawal', poster: 'scene-6-withdrawal-video-poster.png' }, // 59:8734 "withdrawn"
  'partner-meeting': { id: 'real-meeting', poster: 'scene-7-real-meeting-video-poster.png' }, // 59:8728
  'partner-moments': { id: 'shared-moments', poster: 'scene-8-shared-moments-video-poster.png' }, // 59:8731
  'ending-positive': { id: 'ending', poster: 'scene-9-ending-video-poster.png' }, // 59:8727 "final connection"
  // prologue (GlowLab procedural), darkness (fade to void), reflection (Graph World art), ending-peaceful: no original
  // background exists in Figma for these. Intentionally absent: resolve to null.
}

export function background(beat: BeatId): BackgroundAsset | null {
  const d = BG_DEFS[beat]
  if (!d) return null
  return { video: VIDEOS_PRESENT.has(d.id) ? `${BG}${d.id}.mp4` : null, poster: BG + d.poster }
}

/**
 * The other entity: the original has no separate character component. It is the Light / Other FX instance
 * (violet, layers spill/bounce/bloom/key/core in components/light-field) plus a smaller neutral Pet in the storyboard.
 * Rejection uses the Other figure variants.
 */
export const otherEntity = {
  body: CHAR + 'pet-neutral.svg',
  light: (layer: 'spill' | 'bounce' | 'bloom' | 'key' | 'core', phase: 'in' | 'out' = 'in') =>
    `/assets/components/light-field/light-field-other-${phase}-${layer}.svg`,
  figure: {
    present: CHAR + 'other-figure-other-rejects-pet-present.svg',
    turningAway: CHAR + 'other-figure-other-rejects-pet-turning-away.svg',
    // "gone" variants (3:258, 3:273) have no exported file: null, not invented.
    gone: null as string | null,
  },
} as const

/** The new Partner (rose flower, its own shape and colour, Figma 02 Characters / Partner). */
export const partner = {
  default: CHAR + 'partner-rose-flower-default.svg', // 3:170
  quiet: CHAR + 'partner-rose-flower-quiet.svg', // 3:188
  pulse: CHAR + 'partner-rose-flower-pulse.svg', // 3:206
  glance: CHAR + 'partner-rose-flower-glance.svg', // 3:225
} as const

/** Original irregular path geometry as exported from Figma (see trajectories.json; `space` tells the coordinate frame). */
export interface FigmaPath extends AuthoredPath {
  beat: BeatId
  scene: string
  label: string
  space: string
  schematic?: boolean
  refersTo?: string | null
}

export const trajectories = trajectoryData as unknown as FigmaPath[]

export function trajectoriesFor(beat: BeatId): FigmaPath[] {
  return trajectories.filter((t) => t.beat === beat)
}

export function trajectory(id: string): FigmaPath | null {
  return trajectories.find((t) => t.id === id) ?? null
}
