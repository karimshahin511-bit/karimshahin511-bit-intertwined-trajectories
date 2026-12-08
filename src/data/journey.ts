/**
 * Typed, hand-curated view over the Figma extraction (src/data/figma/*.json).
 * The JSON stays the source of truth; this file only names things the code needs.
 */
import scenesJson from './figma/scenes.json'

export const SCENE_COUNT = 9
/**
 * Genesis (pre-graph) steps. 0a-0c: awakening (touch to wake, drawn thread). 0d: the opening flight along the continuous
 * trajectory (stars ignite, camera follows). shape / look / zoom / crowd / time: the Pet is shaped, looks around, zooms out, stands among many and lets time pass. 0e-0h: the Graph World reveal (the trajectory draws itself, bends, meets another, widens).
 */
export const GENESIS_STEPS = ['0a', '0b', '0c', '0d', 'shape', 'look', 'zoom', 'crowd', 'time', '0e', '0f', '0g', '0h'] as const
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

/** Index of a genesis step id (the store keeps the index). */
export const genesisIndex = (id: GenesisStepId): number => GENESIS_STEPS.indexOf(id)

export const GENESIS_COPY: Record<GenesisStepId, { instruction?: string; narrative: string; /** Screen-reader description of the interaction (not shown). */ sr?: string }> = {
  '0a': { instruction: 'Touch to wake', narrative: 'Before anything: a small light, asleep.' },
  '0b': { narrative: 'It wakes. Its light opens outward.' },
  '0c': { instruction: 'Drag down', narrative: 'A thread of light slips out beneath it.' },
  '0d': { narrative: '' },
  // the new steps carry (almost) no words: light, motion and the ghost gestures teach; only the time step keeps one hint
  shape: { instruction: 'Drag the edges to shape it', narrative: '', sr: 'Drag an edge to reshape the light. Keyboard: Tab selects an edge, arrow keys move it, Enter confirms.' },
  look: { instruction: 'Move to look around', narrative: '', sr: 'Move the pointer and the light follows it with its eyes. Arrow keys look left and right.' },
  zoom: { instruction: 'Scroll or pinch to zoom out', narrative: '', sr: 'Pinch, drag down, scroll, or press minus to zoom out.' },
  crowd: { instruction: 'Hold to slow down time', narrative: '', sr: 'Press and hold anywhere, or hold Space, to slow time.' },
  time: { instruction: 'Tap to let time pass', narrative: '', sr: 'Tap, click, press Enter or Space: each press lets one day pass.' },
  '0e': { narrative: 'A path, drawn by moving.' },
  '0f': { narrative: 'The path bends toward something.' },
  '0g': { narrative: 'Another light, faint and violet, on its own course.' },
  '0h': { narrative: 'The view widens: every path is part of one graph.' },
}

export const FRAME = { w: 1440, h: 900 } as const
