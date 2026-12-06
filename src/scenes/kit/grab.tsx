/** Direct manipulation helpers: grab + fling with hover/press feedback, enlarged hit areas, a halo that answers. */
import { useEffect, useRef, type MutableRefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import { fieldRipple } from '../../engine/field'
import { input, subscribeGesture } from '../../engine/input'
import { grabRadius, useRewinder, type Body, type PhysicsWorld } from '../../physics'
import { LiveAura } from './visuals'

export interface GrabOptions {
  /** Extra grab radius in Figma px (the hit area is never smaller than 44 CSS px or 80 % of the body radius). */
  radius?: number
  enabled?: boolean
  onGrab?: () => void
  onMove?: (dx: number, dy: number, x: number, y: number) => void
  onRelease?: (fling: { x: number; y: number }) => void
}

export interface GrabState {
  /** 0..1 eased: the pointer is over the body. */
  hover: MutableRefObject<number>
  /** 0..1 eased: the body is held. */
  press: MutableRefObject<number>
  held: MutableRefObject<boolean>
}

/**
 * Drag a body with the pointer (1:1 while held, fling with momentum on release). Registers the body as draggable (the
 * cursor turns to a grab hand over it), answers a press with a ripple in the light field in the same frame, and exposes
 * eased hover/press values for `<GrabHalo>`. Superset of `useDraggableBody` (kept for old scenes).
 */
export function useGrab(world: PhysicsWorld, body: Body, opts: GrabOptions = {}): GrabState {
  const { radius = 0, enabled = true } = opts
  const o = useRef(opts)
  o.current = opts
  const hover = useRef(0)
  const press = useRef(0)
  const held = useRef(false)
  const rw = useRewinder()

  useEffect(() => {
    if (!enabled) return
    world.draggables.add(body)
    const off = subscribeGesture((e) => {
      if (rw?.active) return
      if (e.type === 'down') {
        if (Math.hypot(e.x - body.pos.x, e.y - body.pos.y) <= grabRadius(body.radius, radius)) {
          held.current = true
          world.grab(body, e.x, e.y, performance.now() / 1000)
          fieldRipple(body.pos.x, body.pos.y, 0.5)
          o.current.onGrab?.()
        }
      } else if (e.type === 'move' && held.current) {
        world.dragTo(e.x, e.y, performance.now() / 1000)
        o.current.onMove?.(e.dx, e.dy, e.x, e.y)
      } else if (e.type === 'up' && held.current) {
        held.current = false
        const v = world.release(performance.now() / 1000)
        o.current.onRelease?.(v)
      }
    })
    return () => {
      off()
      world.draggables.delete(body)
      if (held.current) world.release()
      held.current = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [world, body, radius, enabled, rw])

  useFrame((_, dt) => {
    const near = enabled && input.seen && Math.hypot(input.x - body.pos.x, input.y - body.pos.y) <= grabRadius(body.radius, radius)
    const k = 1 - Math.exp(-14 * dt)
    hover.current += ((near ? 1 : 0) - hover.current) * k
    press.current += ((held.current ? 1 : 0) - press.current) * k
    if (rw?.active && held.current) held.current = false
  })
  return { hover, press, held }
}

/** Soft halo around a body that brightens on hover and on press (the "this is touchable" answer). */
export function GrabHalo({ body, grab, size = 320, color = '#a9c7e8', renderOrder = 4 }: { body: Body; grab: GrabState; size?: number; color?: string; renderOrder?: number }) {
  return (
    <LiveAura
      color={color}
      renderOrder={renderOrder}
      get={() => ({ x: body.pos.x, y: body.pos.y, size: size * (1 + grab.press.current * 0.12), opacity: grab.hover.current * 0.3 + grab.press.current * 0.35, radius: 0.34, fill: 0.2, ring: 0.45 })}
    />
  )
}
