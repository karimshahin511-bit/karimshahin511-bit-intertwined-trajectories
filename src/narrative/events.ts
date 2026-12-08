/**
 * Narrative events for future audio / haptics (hooks only: no sound is produced here).
 * Every beat, every action and every transition emits one typed event; listeners subscribe with `onNarrative`.
 * A short ring buffer is kept so tests (`window.__IT_EVENTS`, only with `?test`) can assert on the sequence.
 */
import type { BeatId } from './storyboard'

export type TransitionKind = 'optical-dissolve' | 'tap-zoom-into-light' | 'catch-up' | 'lensing' | 'fracture' | 'fade-to-dark' | 'hold-bloom' | 'graph-reveal' | 'cut'
export type TapTarget = 'other-light' | 'disturbance' | 'pet' | 'node' | 'choice' | 'pulse' | 'space'
export type HoldTarget = 'crowd' | 'darkness-triangle' | 'withdrawal-pet' | 'connection' | 'space'

export type NarrativeEvent =
  | { type: 'beat-enter'; beat: BeatId; replay: boolean }
  | { type: 'beat-exit'; beat: BeatId; completed: boolean }
  | { type: 'tap'; beat: BeatId | null; target: TapTarget }
  | { type: 'hold-start'; beat: BeatId | null; target: HoldTarget }
  | { type: 'hold-progress'; beat: BeatId | null; target: HoldTarget; progress: number }
  | { type: 'hold-complete'; beat: BeatId | null; target: HoldTarget }
  | { type: 'transition'; from: BeatId | null; to: BeatId | null; kind: TransitionKind }
  | { type: 'choice'; question: 'open-to-new-connection'; value: 'yes' | 'no' }

type Listener = (e: NarrativeEvent) => void
const listeners = new Set<Listener>()
const LOG_LIMIT = 200
export const narrativeLog: Array<NarrativeEvent & { t: number }> = []

/** Subscribe to narrative events (audio, haptics, tests). Returns the unsubscribe function. */
export function onNarrative(fn: Listener): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

/** hold-progress is thinned: one event per 10 % step, never one per frame. */
const lastProgress = new Map<string, number>()

export function emitNarrative(e: NarrativeEvent): void {
  if (e.type === 'hold-progress') {
    const key = `${e.beat}:${e.target}`
    const step = Math.floor(e.progress * 10)
    if (lastProgress.get(key) === step) return
    lastProgress.set(key, step)
  } else if (e.type === 'hold-start' || e.type === 'hold-complete') lastProgress.delete(`${e.beat}:${e.target}`)
  narrativeLog.push({ ...e, t: typeof performance !== 'undefined' ? performance.now() : 0 })
  if (narrativeLog.length > LOG_LIMIT) narrativeLog.shift()
  for (const fn of listeners) fn(e)
}

export function resetNarrativeLog(): void {
  narrativeLog.length = 0
  lastProgress.clear()
}
