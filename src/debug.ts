import { snapshot, useJourney } from './state/store'
import { getStage } from './engine/metrics'
import { GENESIS_STEPS, type GenesisStepId } from './data/journey'
import { narrativeLog } from './narrative/events'
import { relational, heartbeat, nearness } from './engine/relational'
import { liveView } from './engine/stage'

/** Read-only state snapshot for automated tests. Only in dev builds or when the URL has `?test`. */
export function installDebug(): void {
  const enabled = import.meta.env.DEV || (typeof location !== 'undefined' && new URLSearchParams(location.search).has('test'))
  if (!enabled) return
  Object.defineProperty(window, '__IT_DEBUG', {
    configurable: true,
    enumerable: false,
    get: () => ({ ...snapshot(useJourney.getState()), view: { ...getStage() }, relational: { ...relational }, heart: { bpm: heartbeat.bpm, amp: heartbeat.amp, nearness: nearness.value }, camera: { ...liveView } }),
  })
  Object.defineProperty(window, '__IT_EVENTS', { configurable: true, enumerable: false, get: () => narrativeLog.map((e) => ({ ...e })) })
  // test-only navigation: jump into a genesis step / the reveal / a scene without playing the steps before it
  Object.defineProperty(window, '__IT_GO', {
    configurable: true,
    enumerable: false,
    value: {
      genesis: (id: GenesisStepId) => {
        const s = useJourney.getState()
        if (s.phase !== 'genesis') s.begin()
        useJourney.getState().setGenesisStep(GENESIS_STEPS.indexOf(id))
      },
      reveal: () => useJourney.getState().enterReveal(),
      scene: (id: number) => useJourney.getState().enterScene(id),
      /** Mark scenes 1..n as lived (unlocks the next node) without playing them. */
      progress: (n: number) => {
        const s = useJourney.getState()
        for (let i = 1; i <= n; i++) s.completeScene(i)
      },
      store: useJourney,
    },
  })
}

/** Test-only observation point (dev or `?test`): scenes publish what they simulate so e2e can assert on it. */
export function dbgB(key: string, value: unknown): void {
  if (typeof window === 'undefined') return
  if (!import.meta.env.DEV && !new URLSearchParams(location.search).has('test')) return
  const w = window as unknown as { __IT_B?: Record<string, unknown> }
  ;(w.__IT_B ??= {})[key] = value
}
