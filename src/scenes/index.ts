import { lazy, type ComponentType } from 'react'
import type { SceneModule, SceneProps } from './types'

/**
 * Scene loaders in prototype order; index = id - 1. Each scene is its own lazy chunk (code-split);
 * metadata needed by the DOM UI lives in data/journey.ts (SCENE_META), so nothing here is imported eagerly.
 */
export const SCENE_LOADERS: Array<() => Promise<{ default: SceneModule }>> = [
  // Scene 1 (Encounter) is the crowd beat of the prologue (genesis world, node 1 replays it): no scene module of its own.
  () => Promise.resolve({ default: { id: 1, title: 'Encounter', figmaScene: 0, minDwellMs: 0, Component: () => null } satisfies SceneModule }),
  () => import('./02-curiosity'),
  () => import('./03-connection'),
  () => import('./04-uncertainty'),
  () => import('./05-rejection'),
  () => import('./06-withdrawal'),
  () => import('./07-real-meeting'),
  () => import('./08-shared-moments'),
  () => import('./09-ending'),
]

/**
 * Start fetching every scene chunk (idempotent: dynamic import() is cached). Called while the player is on the
 * landing / genesis / graph screens, so choosing a node never waits on the network or the parser, and the first
 * input after a scene opens is never dropped because the scene was still loading.
 */
/** Resolves when the chunk of scene `id` is loaded (cached by the module system). */
export const loadScene = (id: number | null): Promise<unknown> => {
  if (id == null || !SCENE_LOADERS[id - 1]) return Promise.resolve()
  return SCENE_LOADERS[id - 1]().then((m) => {
    ready.set(id, m.default.Component)
  })
}
/** Scene components whose chunk has finished loading: rendering these never suspends (no Suspense gap on mount). */
const ready = new Map<number, ComponentType<SceneProps>>()
export const readyScene = (id: number | null): ComponentType<SceneProps> | undefined => (id == null ? undefined : ready.get(id))

let preloaded = false
export function preloadScenes(): void {
  if (preloaded) return
  preloaded = true
  SCENE_LOADERS.forEach((_, i) => void loadScene(i + 1).catch(() => (preloaded = false)))
}

export const LAZY_SCENES: ComponentType<SceneProps>[] = SCENE_LOADERS.map((load) => lazy(async () => ({ default: (await load()).default.Component })))
/** Lazy component for a scene id (module-level, stable identity, so remounts do not re-suspend). */
export const lazyScene = (id: number | null): ComponentType<SceneProps> | null => (id == null ? null : (LAZY_SCENES[id - 1] ?? null))
export type { SceneModule, SceneProps } from './types'
