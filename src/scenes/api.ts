import { useCallback, useEffect, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { create } from 'zustand'
import { useJourney, type StageVariant } from '../state/store'
import { subscribeGesture, subscribeKeys, input } from '../engine/input'
import { fieldState } from '../engine/field'
import { emitNarrative, type TransitionKind } from '../narrative/events'
import { currentBeat } from '../narrative/useBeat'
import { afterScene, LAST_ARC_SCENE } from '../narrative/flow'
import { firstBeatOfScene } from '../narrative/storyboard'
import { wallDt } from './kit/machine'

/** Narrative line currently shown in the aria-live region (DOM). */
export const useNarration = create<{ text: string | null; set(t: string | null): void }>()((set) => ({ text: null, set: (text) => set({ text }) }))

export interface SceneApi {
  id: number
  /** Current stage variant from the store. */
  stage: StageVariant
  setStage(v: StageVariant): void
  /** Signal that the scene has settled: reveals Continue (after min dwell) and marks the node complete. */
  complete(): void
  settled: boolean
  paused: boolean
  reducedMotion: boolean
  /** Show one narrative line (null clears). */
  narrate(text: string | null): void
  /** Optional reactive-field knobs. */
  field: typeof fieldState
  /**
   * The beat's authored hand-over: after `delayMs` (wall clock, held while paused) the story moves on by itself with the
   * named transition. INTEGRATE(optics): the visual of each `kind` (lensing, fracture, tap-zoom-into-light ...) is the optics
   * engineer's; until then the existing dissolve veil carries every hand-over.
   */
  transition(kind: TransitionKind, delayMs?: number): void
}

/** The scene-facing store facade. */
export function useScene(id: number): SceneApi {
  const stage = useJourney((s) => s.stage[id] ?? 'start')
  const settled = useJourney((s) => s.settled)
  const paused = useJourney((s) => s.paused)
  const reducedMotion = useJourney((s) => s.settings.reducedMotion)
  const setStageStore = useJourney((s) => s.setStage)
  const completeStore = useJourney((s) => s.completeScene)
  const narrate = useNarration((s) => s.set)
  const setStage = useCallback((v: StageVariant) => setStageStore(id, v), [id, setStageStore])
  const complete = useCallback(() => completeStore(id), [id, completeStore])
  useEffect(() => () => narrate(null), [narrate])
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const epoch0 = useRef(useJourney.getState().epoch)
  const transition = useCallback(
    (kind: TransitionKind, delayMs = 0) => {
      window.clearTimeout(timer.current)
      const reduced = useJourney.getState().settings.reducedMotion
      const fire = () => {
        const j = useJourney.getState()
        if (j.phase !== 'scene' || j.sceneId !== id || j.epoch !== epoch0.current) return
        if (j.paused || j.settingsOpen) {
          timer.current = window.setTimeout(fire, 400)
          return
        }
        const after = afterScene(id)
        emitNarrative({ type: 'transition', from: currentBeat(), to: typeof after === 'number' ? firstBeatOfScene(after) : after === 'graph' && id === LAST_ARC_SCENE ? 'reflection' : null, kind })
        j.nextScene()
      }
      timer.current = window.setTimeout(fire, reduced ? Math.min(delayMs, 400) : delayMs)
    },
    [id],
  )
  return { id, stage, setStage, complete, settled, paused, reducedMotion, narrate, field: fieldState, transition }
}

export interface SceneFlowTimers {
  /** Idle seconds in `start` before the scene acts on its own (Figma idle advance). */
  idleToActing?: number
  /** Seconds acting -> consequence. */
  actingToConsequence?: number
  /** Seconds consequence -> settled. */
  consequenceToSettled?: number
}

/**
 * Basic start -> acting -> consequence -> settled flow used by the placeholder scenes:
 * any drag / click / Enter / Space / arrow in `start` moves to `acting`; timers do the rest
 * (timer values from motion.json sceneStepTimers). Scenes agent: replace with real mechanics.
 */
export function usePlaceholderFlow(api: SceneApi, t: SceneFlowTimers = {}): void {
  const { idleToActing = 15, actingToConsequence = 6, consequenceToSettled = 2.5 } = t
  const clock = useRef(0)
  const last = useRef<StageVariant>('start')
  const apiRef = useRef(api)
  apiRef.current = api

  useEffect(() => {
    const go = () => {
      const a = apiRef.current
      if (a.paused) return
      if (a.stage === 'start') a.setStage('acting')
    }
    const offG = subscribeGesture((e) => {
      if (e.type === 'down' || (e.type === 'move' && e.moved)) go()
    })
    const offK = subscribeKeys((e) => {
      if (e.type === 'down' && ['Enter', 'Space', 'ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(e.key)) go()
    })
    return () => {
      offG()
      offK()
    }
  }, [])

  useFrame((_, dt) => {
    const a = apiRef.current
    if (a.paused) return
    if (last.current !== a.stage) {
      last.current = a.stage
      clock.current = 0
    }
    clock.current += wallDt(dt)
    const c = clock.current
    if (a.stage === 'start' && c > idleToActing && !input.down) a.setStage('acting')
    else if (a.stage === 'acting' && c > actingToConsequence) a.setStage('consequence')
    else if (a.stage === 'consequence' && c > consequenceToSettled && !a.settled) a.complete()
  })
}
