/** One intent stream (mouse + touch + keyboard) for scenes 2-10. */
import { useEffect, useRef } from 'react'
import { input, subscribeGesture, subscribeKeys } from '../../engine/input'
import { useRewinder } from '../../physics'

export interface Intent {
  type: 'right' | 'left' | 'up' | 'down' | 'select' | 'tap' | 'holdStart' | 'holdEnd'
  /** Figma px (pointer position; last known for keys). */
  x: number
  y: number
  src: 'key' | 'pointer'
  /** Pointer speed (px/s) at the time of the intent. */
  speed?: number
}

const STEP_PX = 110
const HOLD_MS = 320
const TAP_PX = 14
const DRAG_PX = 60

/**
 * One intent stream from pointer (mouse + touch) and keyboard.
 * Pointer: swipes emit right/left/up/down (repeating every STEP_PX of travel), a short press is a `tap`,
 * a press held still past HOLD_MS is holdStart .. holdEnd. Keys: arrows, Enter (select), Space hold.
 */
export interface IntentOptions {
  /** Travel (Figma px) after which a held press counts as a swipe instead (default 60). Infinity = a hold may drag (weaving, stroking). */
  holdDragPx?: number
  /** Return false to suppress pointer swipes that START at (x, y) (e.g. strokes on an object that is itself draggable). */
  swipeFrom?: (x: number, y: number) => boolean
}

export function useIntents(fn: (i: Intent) => void, enabled = true, opts: IntentOptions = {}): void {
  const optRef = useRef(opts)
  optRef.current = opts
  const ref = useRef(fn)
  ref.current = fn
  const rw = useRewinder()
  useEffect(() => {
    if (!enabled) return
    // no intents while history is replayed backwards
    const emit = (i: Intent) => {
      if (!rw?.active) ref.current(i)
    }
    const holders = new Set<string>()
    const hold = (id: string, on: boolean, x: number, y: number, src: Intent['src']) => {
      const was = holders.size > 0
      if (on) holders.add(id)
      else holders.delete(id)
      const now = holders.size > 0
      if (!was && now) emit({ type: 'holdStart', x, y, src })
      if (was && !now) emit({ type: 'holdEnd', x, y, src })
    }
    let timer: number | undefined
    let pointerHeld = false
    let travelled = false
    let swipeOk = true
    let levels = { r: 0, l: 0, u: 0, d: 0 }
    let last = { x: 720, y: 450 }
    const offG = subscribeGesture((e) => {
      last = { x: e.x, y: e.y }
      if (e.type === 'down') {
        travelled = false
        pointerHeld = false
        levels = { r: 0, l: 0, u: 0, d: 0 }
        swipeOk = optRef.current.swipeFrom ? optRef.current.swipeFrom(e.x, e.y) : true
        window.clearTimeout(timer)
        timer = window.setTimeout(() => {
          if (!travelled) {
            pointerHeld = true
            hold('pointer', true, last.x, last.y, 'pointer')
          }
        }, HOLD_MS)
      } else if (e.type === 'move') {
        if (Math.hypot(e.dx, e.dy) > TAP_PX && !pointerHeld) {
          travelled = true
          window.clearTimeout(timer)
        }
        if (pointerHeld && Math.hypot(e.dx, e.dy) > (optRef.current.holdDragPx ?? DRAG_PX)) {
          // a hold that turns into a clear drag is a swipe after all
          pointerHeld = false
          travelled = true
          hold('pointer', false, e.x, e.y, 'pointer')
        }
        if (pointerHeld || !travelled || !swipeOk) return
        const sp = input.speed
        const mk = (type: Intent['type']): Intent => ({ type, x: e.x, y: e.y, src: 'pointer', speed: sp })
        const lr = Math.floor(e.dx / STEP_PX)
        const ll = Math.floor(-e.dx / STEP_PX)
        const lu = Math.floor(-e.dy / STEP_PX)
        const ld = Math.floor(e.dy / STEP_PX)
        // Dominant axis only, so a diagonal wobble is not two intents.
        const horiz = Math.abs(e.dx) >= Math.abs(e.dy)
        if (horiz) {
          while (levels.r < lr) { levels.r++; emit(mk('right')) }
          while (levels.l < ll) { levels.l++; emit(mk('left')) }
        } else {
          while (levels.u < lu) { levels.u++; emit(mk('up')) }
          while (levels.d < ld) { levels.d++; emit(mk('down')) }
        }
      } else if (e.type === 'up') {
        window.clearTimeout(timer)
        if (pointerHeld) {
          pointerHeld = false
          hold('pointer', false, e.x, e.y, 'pointer')
        } else if (!travelled && Math.hypot(e.dx, e.dy) <= TAP_PX) {
          emit({ type: 'tap', x: e.x, y: e.y, src: 'pointer' })
        }
      }
    })
    const offK = subscribeKeys((e) => {
      const at = { x: last.x, y: last.y, src: 'key' as const }
      if (e.type === 'down') {
        if (e.repeat) return
        if (e.key === 'ArrowRight') emit({ type: 'right', ...at })
        else if (e.key === 'ArrowLeft') emit({ type: 'left', ...at })
        else if (e.key === 'ArrowUp') emit({ type: 'up', ...at })
        else if (e.key === 'ArrowDown') emit({ type: 'down', ...at })
        else if (e.key === 'Enter') emit({ type: 'select', ...at })
        else if (e.key === 'Space') hold('key', true, last.x, last.y, 'key')
      } else if (e.key === 'Space') hold('key', false, last.x, last.y, 'key')
    })
    return () => {
      window.clearTimeout(timer)
      offG()
      offK()
    }
  }, [enabled, rw])
}

