import { useEffect } from 'react'
import { subscribeGesture } from '../engine/input'
import type { Body, PhysicsWorld } from '../physics/world'

/**
 * Make a physics body draggable with the pointer (fling on release).
 * `radius` is the grab radius in Figma px. Returns nothing; unsubscribes on unmount.
 * `onGrab` / `onRelease` let scenes react (e.g. setStage('acting')).
 */
export function useDraggableBody(
  world: PhysicsWorld,
  body: Body,
  opts: { radius?: number; enabled?: boolean; onGrab?: () => void; onMove?: (dx: number, dy: number) => void; onRelease?: (fling: { x: number; y: number }) => void } = {},
): void {
  const { radius = 90, enabled = true } = opts
  useEffect(() => {
    if (!enabled) return
    let held = false
    const off = subscribeGesture((e) => {
      if (e.type === 'down') {
        if (Math.hypot(e.x - body.pos.x, e.y - body.pos.y) <= Math.max(radius, body.radius)) {
          held = true
          world.grab(body, e.x, e.y, performance.now() / 1000)
          opts.onGrab?.()
        }
      } else if (e.type === 'move' && held) {
        world.dragTo(e.x, e.y, performance.now() / 1000)
        opts.onMove?.(e.dx, e.dy)
      } else if (e.type === 'up' && held) {
        held = false
        const v = world.release(performance.now() / 1000)
        opts.onRelease?.(v)
      }
    })
    return () => {
      off()
      if (held) world.release()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [world, body, radius, enabled])
}

export const hitTest = (body: { pos: { x: number; y: number } }, x: number, y: number, r: number): boolean =>
  Math.hypot(x - body.pos.x, y - body.pos.y) <= r
