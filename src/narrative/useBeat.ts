/**
 * Beat lifecycle for scenes: entering a scene snaps the relational light to where the journey stands (or where the beat
 * starts on a replay), every beat change writes that beat's light targets and emits beat-enter / beat-exit events.
 */
import { useEffect, useRef } from 'react'
import { setRelational } from '../engine/relational'
import { useJourney } from '../state/store'
import { emitNarrative } from './events'
import { snapToScene } from './relationalBeats'
import { beatById, type BeatId } from './storyboard'

let current: BeatId | null = null
export const currentBeat = (): BeatId | null => current

export function beginBeat(id: BeatId, replay: boolean): void {
  if (current === id) return
  if (current) endBeat(current, true)
  current = id
  emitNarrative({ type: 'beat-enter', beat: id, replay })
  setRelational(beatById(id).light)
}

export function endBeat(id: BeatId, completed: boolean): void {
  if (current !== id) return
  current = null
  emitNarrative({ type: 'beat-exit', beat: id, completed })
}

/**
 * Drive the beats of one scene. `beat` is the beat the scene is in right now (null while none). The first call of a mount
 * snaps the live light to the start of the scene (stored journey state, else the storyboard table).
 */
export function useSceneBeats(scene: number, beat: BeatId | null): void {
  const snapped = useRef(false)
  if (!snapped.current) {
    snapped.current = true
    const s = useJourney.getState()
    snapToScene(scene, s.lightBefore(scene))
  }
  useEffect(() => {
    if (beat) beginBeat(beat, useJourney.getState().replay)
  }, [beat])
  useEffect(
    () => () => {
      if (current) endBeat(current, useJourney.getState().completed.includes(scene))
    },
    [scene],
  )
}
