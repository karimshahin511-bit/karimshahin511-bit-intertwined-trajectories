/**
 * Typed, hand-curated view over the Figma extraction (src/data/figma/*.json).
 * The JSON stays the source of truth; this file only names things the code needs.
 */
import scenesJson from './figma/scenes.json'

export const SCENE_COUNT = 9
export const GENESIS_STEPS = ['0a', '0b', '0c', '0d', '0e', '0f', '0g', '0h'] as const
export type GenesisStepId = (typeof GENESIS_STEPS)[number]

/** Prototype order (scene ids 1..9). `node` indexes GRAPH_NODES. */
export interface SceneMeta {
  id: number
  slug: string
  title: string
  figmaScene: number
  /** Seconds before "Continue" may appear (tokens.json dwellSeconds by figma scene). */
  minDwellMs: number
  /** Narrative copy per step name (scenes.json). */
  narrative: Record<string, string>
  poster: string | null
}

const DWELL_BY_FIGMA = [12, 20, 12, 15, 20, 20, 20, 15, 0]

const raw = scenesJson.scenes as unknown as Array<Record<string, unknown>>

const slugs = [
  'encounter',
  'curiosity',
  'connection',
  'uncertainty',
  'rejection',
  'withdrawal',
  'real-meeting',
  'shared-moments',
  'ending',
]

export const SCENE_META: SceneMeta[] = slugs.map((slug, i) => {
  const id = i + 1
  const entry = raw.find((s) => s.id && String(s.id).startsWith(`scene-${id}-`)) as
    | Record<string, unknown>
    | undefined
  const figmaScene = (entry?.figmaScene as number | undefined) ?? i
  const narrativeRaw = (entry?.narrative as Record<string, string> | undefined) ?? {}
  const narrative: Record<string, string> = {}
  for (const [k, v] of Object.entries(narrativeRaw)) if (!k.startsWith('_')) narrative[k] = v
  const title = String(entry?.title ?? slug)
  return {
    id,
    slug,
    title,
    figmaScene,
    minDwellMs: (DWELL_BY_FIGMA[figmaScene] ?? 12) * 1000,
    narrative,
    poster: `/assets/backgrounds/scene-${id}-${slug === 'real-meeting' ? 'real-meeting' : slug}-video-poster.png`,
  }
})

export const ENDING_COPY: string[] = (raw.find((s) => s.id === 'scene-9-ending')?.copy as string[]) ?? []

export const GENESIS_COPY: Record<GenesisStepId, { instruction?: string; narrative: string }> = {
  '0a': { instruction: 'Touch to wake', narrative: 'Before anything: a small light, asleep.' },
  '0b': { narrative: 'It wakes. Its light opens outward.' },
  '0c': { instruction: 'Drag down', narrative: 'A thread of light slips out beneath it.' },
  '0d': { narrative: 'Where it moves, the light stays.' },
  '0e': { narrative: 'A path, drawn by moving.' },
  '0f': { narrative: 'The path bends toward something.' },
  '0g': { narrative: 'Another light, faint and violet, on its own course.' },
  '0h': { narrative: 'The view widens: every path is part of one graph.' },
}

export const FRAME = { w: 1440, h: 900 } as const
