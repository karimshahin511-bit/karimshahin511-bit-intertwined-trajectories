import { DustMotes, TwinkleStars } from '../engine/Atmosphere'
import { Suspense, createElement, useEffect, useMemo } from 'react'
import { PhysicsProvider } from '../physics'
import { BackgroundLayer, type BackgroundSource } from '../engine/optics'
import { fieldState, resetFieldState } from '../engine/field'
import { setAnxiety } from '../engine/relational'
import { framing, setShot } from '../engine/framing'
import { LAZY_SCENES, readyScene } from './index'
import motion from '../data/figma/motion.json'
import { SCENE_META } from '../data/journey'
import { background } from '../narrative/assets'
import { firstBeatOfScene } from '../narrative/storyboard'

const LEVELS = (motion.emotionCurve.anchorPoints as Array<{ level: number }>).map((a) => a.level)

/**
 * Mounts the active scene module inside its own physics world over the light field. The field plays the scene's original
 * animated background (Figma video fill) and shows its original poster until the first frame, or instead of the video
 * when it is missing or motion is reduced.
 */
export function SceneHost({ id, epoch }: { id: number | null; epoch: number }) {
  const Scene = id ? (readyScene(id) ?? LAZY_SCENES[id - 1]) : undefined
  const meta = id ? SCENE_META[id - 1] : null
  const bg = useMemo<BackgroundSource | null>(() => {
    if (!id || !meta?.poster) return null
    const beat = firstBeatOfScene(id)
    const video = beat ? background(beat)?.video : null
    return video ? { poster: meta.poster, video } : { poster: meta.poster }
  }, [id, meta])

  useEffect(() => {
    if (meta) fieldState.emotion = LEVELS[meta.figmaScene] ?? 0.4
    // group review (2026-12-12): every scene plays on a dark stage, the characters lead and the backdrop steps back
    // (the scene's own effects ran first: a scene that asked for its own night keeps it)
    if (fieldState.shadow === 0) fieldState.shadow = 0.8
    return () => {
      resetFieldState()
      setAnxiety(0)
      framing.strength = 1
      setShot(null)
    }
  }, [meta])

  if (!Scene || !meta) return null
  return (
    <PhysicsProvider key={`${id}-${epoch}`}>
      <BackgroundLayer src={bg} />
      <TwinkleStars opacity={0.8} />
      <DustMotes opacity={0.7} count={40} />
      <Suspense fallback={null}>
        {createElement(Scene, { meta })}
      </Suspense>
    </PhysicsProvider>
  )
}
