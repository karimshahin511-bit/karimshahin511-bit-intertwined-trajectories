import { useEffect } from 'react'
import { PhysicsProvider } from '../physics'
import { useJourney } from '../state/store'
import { LightField } from '../engine/LightField'
import { fieldState, resetFieldState } from '../engine/field'
import { sceneById } from './index'
import motion from '../data/figma/motion.json'
import { SCENE_META } from '../data/journey'

const LEVELS = (motion.emotionCurve.anchorPoints as Array<{ level: number }>).map((a) => a.level)

/** Mounts the active scene module inside its own physics world over the poster-driven light field. */
export function SceneHost() {
  const id = useJourney((s) => s.sceneId)
  const epoch = useJourney((s) => s.epoch)
  const mod = sceneById(id)
  const meta = id ? SCENE_META[id - 1] : null

  useEffect(() => {
    if (meta) fieldState.emotion = LEVELS[meta.figmaScene] ?? 0.4
    return resetFieldState
  }, [meta])

  if (!mod || !meta) return null
  const Scene = mod.Component
  return (
    <PhysicsProvider key={`${mod.id}-${epoch}`}>
      <LightField mode="poster" poster={meta.poster} />
      <Scene meta={meta} />
    </PhysicsProvider>
  )
}
