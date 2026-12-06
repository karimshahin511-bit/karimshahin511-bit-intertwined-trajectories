import { lazy, type ComponentType } from 'react'
import type { SceneModule, SceneProps } from './types'

/**
 * Scene loaders in prototype order; index = id - 1. Each scene is its own lazy chunk (code-split);
 * metadata needed by the DOM UI lives in data/journey.ts (SCENE_META), so nothing here is imported eagerly.
 */
export const SCENE_LOADERS: Array<() => Promise<{ default: SceneModule }>> = [
  () => import('./01-encounter'),
  () => import('./02-curiosity'),
  () => import('./03-connection'),
  () => import('./04-uncertainty'),
  () => import('./05-rejection'),
  () => import('./06-withdrawal'),
  () => import('./07-real-meeting'),
  () => import('./08-shared-moments'),
  () => import('./09-ending'),
]

export const LAZY_SCENES: ComponentType<SceneProps>[] = SCENE_LOADERS.map((load) => lazy(async () => ({ default: (await load()).default.Component })))
/** Lazy component for a scene id (module-level, stable identity, so remounts do not re-suspend). */
export const lazyScene = (id: number | null): ComponentType<SceneProps> | null => (id == null ? null : (LAZY_SCENES[id - 1] ?? null))
export type { SceneModule, SceneProps } from './types'
