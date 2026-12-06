import { useEffect, useRef, useState } from 'react'
import { rewindInput, REWIND_MIN_DEPTH, useRewind } from '../physics'
import { subscribeGesture, subscribeKeys } from '../engine/input'
import { Button } from './Button'

/**
 * Rewind pill (same style as every secondary control). Progressively disclosed: it appears only once there is
 * history worth returning to AND the player has started acting in the scene. Press and hold = scrub back (hold Z
 * or two fingers do the same); a quick tap or Enter/Space jumps back about 3 s.
 */
export function RewindControl({ sceneKey }: { sceneKey: string }) {
  const depth = useRewind((s) => s.depth)
  const active = useRewind((s) => s.active)
  const [acted, setActed] = useState<string>('')
  const down = useRef(0)

  useEffect(() => {
    const mark = () => setActed(sceneKey)
    const offG = subscribeGesture((e) => e.type === 'down' && mark())
    const offK = subscribeKeys((e) => e.type === 'down' && e.key !== 'Escape' && mark())
    return () => {
      offG()
      offK()
    }
  }, [sceneKey])

  const shown = active || (depth >= REWIND_MIN_DEPTH && acted === sceneKey)
  if (!shown) return null
  const stop = () => {
    if (!down.current) return
    const held = performance.now() - down.current
    down.current = 0
    rewindInput.held.delete('btn')
    if (held < 260) rewindInput.jump += 2.5
  }
  return (
    <Button
      className="rewind"
      data-testid="rewind"
      data-active={active}
      aria-label="Rewind"
      aria-keyshortcuts="Z"
      title="Hold to rewind (Z)"
      onPointerDown={(e) => {
        try {
          e.currentTarget.setPointerCapture(e.pointerId)
        } catch {
          /* synthetic */
        }
        down.current = performance.now()
        rewindInput.held.add('btn')
      }}
      onPointerUp={stop}
      onPointerCancel={stop}
      onLostPointerCapture={stop}
      onClick={(e) => {
        // keyboard activation (Enter / Space) arrives as a click without a pointer
        if (e.detail === 0) rewindInput.jump += 3
      }}
    >
      <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
        <path d="M2.5 8a5.5 5.5 0 1 0 1.7-4M2.5 2.2v3.1h3.1" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      Rewind
    </Button>
  )
}
