import type { ComponentType } from 'react'
import type { SceneMeta } from '../data/journey'

/** What every scene module default-exports (see src/scenes/README.md). */
export interface SceneModule {
  id: number
  title: string
  figmaScene: number
  minDwellMs: number
  /** Rendered inside <PhysicsProvider> + <LightField poster> inside the R3F canvas. */
  Component: ComponentType<SceneProps>
}

export interface SceneProps {
  meta: SceneMeta
}
