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

/**
 * Rewind a ref of plain data (numbers, strings, arrays, typed arrays, nested plain objects). `omit` lists keys that
 * must stay live (handles, functions). On restore the object is updated in place so other readers keep their reference.
 * `after` runs once after a restore (sync React state, narration ...).
 */
export function useRewindRef<T extends object>(key: string, ref: { current: T }, opts: { omit?: Array<keyof T>; after?: (s: T) => void } = {}): void {
  const o = useRef(opts)
  o.current = opts
  useRewindState<Partial<T>>(
    key,
    () => {
      const src = ref.current
      const plain: Partial<T> = {}
      for (const k of Object.keys(src) as Array<keyof T>) if (!o.current.omit?.includes(k)) plain[k] = src[k]
      return structuredClone(plain)
    },
    (snap) => {
      Object.assign(ref.current, structuredClone(snap))
      o.current.after?.(ref.current)
    },
  )
}
