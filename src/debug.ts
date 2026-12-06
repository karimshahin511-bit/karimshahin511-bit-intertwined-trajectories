import { snapshot, useJourney } from './state/store'
import { getStage } from './engine/metrics'

/** Read-only state snapshot for automated tests. Only in dev builds or when the URL has `?test`. */
export function installDebug(): void {
  const enabled = import.meta.env.DEV || (typeof location !== 'undefined' && new URLSearchParams(location.search).has('test'))
  if (!enabled) return
  Object.defineProperty(window, '__IT_DEBUG', {
    configurable: true,
    enumerable: false,
    get: () => ({ ...snapshot(useJourney.getState()), view: { ...getStage() } }),
  })
}

/** Test-only observation point (dev or `?test`): scenes publish what they simulate so e2e can assert on it. */
export function dbgB(key: string, value: unknown): void {
  if (typeof window === 'undefined') return
  if (!import.meta.env.DEV && !new URLSearchParams(location.search).has('test')) return
  const w = window as unknown as { __IT_B?: Record<string, unknown> }
  ;(w.__IT_B ??= {})[key] = value
}
