/** Step machine, stage sync, hint delay, stage clock and small math helpers shared by scenes 2-10. */
import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import { useJourney, type StageVariant } from '../../state/store'
import { useRewinder } from '../../physics'
import type { SceneApi } from '../api'

/**
 * Narrative / step timers run on wall-clock time: physics clamps its own step for stability, but story timing
 * must not slow down when the frame rate sags. Only absurd gaps (tab restored after a pause) are cut.
 */
export const wallDt = (dt: number) => Math.min(dt, 1)

export const clamp01 = (v: number) => Math.min(1, Math.max(0, v))
export const smooth = (v: number) => {
  const x = clamp01(v)
  return x * x * (3 - 2 * x)
}
/** Frame-rate independent exponential approach. */
export const damp = (cur: number, target: number, rate: number, dt: number) => cur + (target - cur) * (1 - Math.exp(-rate * dt))

/* ------------------------------------------------------------------ step machine */

export type Timer<S extends string> = [seconds: number, next: S | 'done']

export interface StepMachineOpts<S extends string> {
  initial: S
  /** step -> [seconds, next]. `done` calls onDone() (scene settled). */
  timers: Partial<Record<S, Timer<S>>>
  /** Per-step gate: a timer only runs while this returns true (e.g. "while holding"). */
  gate?: (s: S) => boolean
  onDone: () => void
  paused: boolean
}

export interface StepMachine<S extends string> {
  step: S
  stepRef: React.MutableRefObject<S>
  /** Seconds spent in the current step. */
  time: React.MutableRefObject<number>
  /** Seconds since the last user input (reset by `touch()`). */
  idle: React.MutableRefObject<number>
  go(s: S): void
  touch(): void
  /** True once a `done` timer fired. */
  done: React.MutableRefObject<boolean>
}

export function useStepMachine<S extends string>(o: StepMachineOpts<S>): StepMachine<S> {
  const [step, setStep] = useState<S>(o.initial)
  const stepRef = useRef<S>(o.initial)
  const time = useRef(0)
  const idle = useRef(0)
  const done = useRef(false)
  const opts = useRef(o)
  opts.current = o
  const rw = useRewinder()
  const go = useCallback((s: S) => {
    if (stepRef.current === s) return
    stepRef.current = s
    time.current = 0
    setStep(s)
  }, [])
  const touch = useCallback(() => {
    idle.current = 0
  }, [])
  // rewind: the step, its clock and the done flag are part of the scene history
  useEffect(() => {
    if (!rw) return
    return rw.register(`step:${o.initial}`, {
      capture: () => ({ step: stepRef.current, time: time.current, done: done.current }),
      restore: (v) => {
        const s = v as { step: S; time: number; done: boolean }
        go(s.step)
        time.current = s.time
        done.current = s.done
        idle.current = 0
      },
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rw, go])
  useFrame((_, dt) => {
    const c = opts.current
    if (c.paused || rw?.active) return
    const d = wallDt(dt)
    idle.current += d
    const s = stepRef.current
    const t = c.timers[s]
    if (!t) return
    if (c.gate && !c.gate(s)) return
    time.current += d
    if (time.current >= t[0]) {
      if (t[1] === 'done') {
        time.current = -1e9 // fire once
        done.current = true
        c.onDone()
      } else go(t[1])
    }
  })
  return { step, stepRef, time, idle, go, touch, done }
}

/** Mirror a step into the store stage variant + narration. */
export function useStageSync<S extends string>(api: SceneApi, step: S, stageOf: (s: S) => StageVariant, narrative: Record<string, string>) {
  const { setStage, narrate } = api
  useEffect(() => {
    setStage(stageOf(step))
    narrate(narrative[step] ?? null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, setStage, narrate])
}

/** After `delay` seconds of no input in a start-like step, a hint may show (Figma hintDelayed 9-12 s). */
export function useHintDelay(idle: React.MutableRefObject<number>, delay = 9): boolean {
  const [on, setOn] = useState(false)
  useFrame(() => {
    const v = idle.current > delay
    if (v !== on) setOn(v)
  })
  return on
}

/** Seconds spent in the current stage (resets on change, frozen while paused or rewinding, part of the rewind history). */
export function useStageClock(stage: string): MutableRefObject<number> {
  const t = useRef(0)
  const last = useRef<string>(stage)
  const rw = useRewinder()
  if (last.current !== stage) {
    last.current = stage
    t.current = 0
  }
  useEffect(() => {
    if (!rw) return
    return rw.register('stageclock', {
      capture: () => ({ t: t.current, stage: last.current }),
      restore: (v) => {
        const o = v as { t: number; stage: string }
        t.current = o.t
        last.current = o.stage
      },
    })
  }, [rw])
  useFrame((_, dt) => {
    if (useJourney.getState().paused || rw?.active) return
    t.current += wallDt(dt)
  })
  return t
}
