import { useEffect, useRef } from 'react'
import { useRewinder, type RewindParticipant } from '../../physics'

/**
 * Put scene-local state into the rewind history. `capture` must return plain data; `restore` puts it back.
 * Step machines (`useStepMachine`) already register themselves; use this for refs of your own activity
 * (hold flags, tension, sculpt amounts ...). `key` must be unique within the scene.
 */
export function useRewindState<T>(key: string, capture: () => T, restore: (s: T) => void): void {
  const rw = useRewinder()
  const fns = useRef({ capture, restore })
  fns.current = { capture, restore }
  useEffect(() => {
    if (!rw) return
    const p: RewindParticipant = { capture: () => fns.current.capture(), restore: (s) => fns.current.restore(s as T) }
    return rw.register(key, p)
  }, [rw, key])
}

/** Returns a getter: true while the scene history is being replayed backwards (freeze your own frame logic). */
export function useIsRewinding(): () => boolean {
  const rw = useRewinder()
  return () => !!rw?.active
}
