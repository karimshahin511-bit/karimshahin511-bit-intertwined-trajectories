import { DustMotes } from '../engine/Atmosphere'
import { Suspense, createElement, useEffect } from 'react'
import { PhysicsProvider } from '../physics'
import { LightField } from '../engine/LightField'
import { fieldState, resetFieldState } from '../engine/field'
import { LAZY_SCENES, readyScene } from './index'
import motion from '../data/figma/motion.json'
import { SCENE_META } from '../data/journey'

const LEVELS = (motion.emotionCurve.anchorPoints as Array<{ level: number }>).map((a) => a.level)

/** Mounts the active scene module inside its own physics world over the poster-driven light field. */
export function SceneHost({ id, epoch }: { id: number | null; epoch: number }) {
  const Scene = id ? (readyScene(id) ?? LAZY_SCENES[id - 1]) : undefined
  const meta = id ? SCENE_META[id - 1] : null

  useEffect(() => {
    if (meta) fieldState.emotion = LEVELS[meta.figmaScene] ?? 0.4
    return resetFieldState
  }, [meta])

  if (!Scene || !meta) return null
  return (
    <PhysicsProvider key={`${id}-${epoch}`}>
      <LightField mode="poster" poster={meta.poster} />
      <DustMotes opacity={0.7} count={40} />
      <Suspense fallback={null}>
        {createElement(Scene, { meta })}
      </Suspense>
    </PhysicsProvider>
  )
}
