import { snapshot, useJourney } from './state/store'
import { getStage } from './engine/metrics'

/** Read-only state snapshot for automated tests. Only in dev builds or when the URL has `?test`. */
export function installDebug(): void {
  const enabled = import.meta.env.DEV || (typeof location !== 'undefined' && new URLSearchParams(location.search).has('test'))
  if (!enabled) return
  Object.defineProperty(window, '__IT_DEBUG', {
    configurable: true,
    enumerable: false,
    get: () => ({ ...snapshot(useJourney.getState()), stage: { ...getStage() } }),
  })
}
