import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react'
import { useFrame } from '@react-three/fiber'
import { PhysicsWorld } from './world'
import { Rewinder, rewindInput } from './rewind'
import { useJourney } from '../state/store'
import { input, subscribeTouches } from '../engine/input'
import { fieldState } from '../engine/field'
import { getStage } from '../engine/metrics'

const Ctx = createContext<PhysicsWorld | null>(null)
const RewindCtx = createContext<Rewinder | null>(null)

/** Hit radius (Figma px) under which the pointer reads as "on" a draggable body (>= 44 screen px, Fitts). */
export function grabRadius(bodyRadius: number, radius = 0): number {
  const min = 44 / Math.max(0.2, getStage().scale)
  return Math.max(radius, bodyRadius * 0.8, min)
}

/**
 * One PhysicsWorld per scene mount; stepped from the R3F loop (paused when the overlay is open).
 * Also wires the shared continuous layers: Proximity (pointer magnetic field), soft collisions and the rewind
 * history (hold Z, two fingers, or the on-screen Rewind control).
 */
export function PhysicsProvider({ children }: { children: ReactNode }) {
  const world = useMemo(() => {
    const w = new PhysicsWorld()
    w.proximity.enabled = true
    w.collisions.enabled = true
    return w
  }, [])
  const rewinder = useMemo(() => new Rewinder(world), [world])

  useEffect(() => {
    rewinder.register('field', {
      capture: () => ({ energy: fieldState.energy, emotion: fieldState.emotion, dim: fieldState.dim, tension: fieldState.tension, mood: fieldState.mood }),
      restore: (s) => Object.assign(fieldState, s as object),
    })
    rewinder.register('stage', {
      capture: () => {
        const j = useJourney.getState()
        return j.sceneId == null ? null : { id: j.sceneId, v: j.stage[j.sceneId] }
      },
      restore: (s) => {
        const o = s as { id: number; v: 'start' | 'acting' | 'consequence' | 'alt' | undefined } | null
        if (o && o.v) useJourney.getState().setStage(o.id, o.v)
      },
    })
    const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.tagName === 'INPUT' || t.isContentEditable)
    const dn = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'z' || e.metaKey || e.ctrlKey || e.altKey || typing(e.target)) return
      rewindInput.held.add('key')
    }
    const up = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'z') rewindInput.held.delete('key')
    }
    const blur = () => rewindInput.held.clear()
    window.addEventListener('keydown', dn)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', blur)
    const offT = subscribeTouches((n) => {
      if (n >= 2 && rewindInput.twoFinger) rewindInput.held.add('touch')
      else rewindInput.held.delete('touch')
    })
    return () => {
      window.removeEventListener('keydown', dn)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', blur)
      offT()
      rewindInput.held.clear()
      rewindInput.jump = 0
      rewinder.dispose()
      world.dispose()
    }
  }, [world, rewinder])

  useFrame((_, dt) => {
    const j = useJourney.getState()
    if (j.paused) return
    // Proximity follows the live pointer (bodies feel it within ~200 px; a held body is exempt)
    const px = world.proximity
    px.pos.x = input.x
    px.pos.y = input.y
    px.enabled = input.seen && !j.settings.reducedMotion
    const jump = rewindInput.jump
    rewindInput.jump = 0
    const frozen = rewinder.update(Math.min(dt, 0.1), rewindInput.held.size > 0, jump)
    rewinder.publish()
    if (frozen) return
    world.step(dt)
    // cursor affordance: grab over a draggable body (hover), grabbing while held
    const stage = document.querySelector<HTMLElement>('[data-testid="stage"]')
    if (stage) {
      let cur = ''
      if (world.held) cur = 'grabbing'
      else if (input.seen) for (const b of world.draggables) if (Math.hypot(input.x - b.pos.x, input.y - b.pos.y) <= grabRadius(b.radius)) cur = 'grab'
      if (stage.style.cursor !== cur) stage.style.cursor = cur
    }
  })
  return (
    <Ctx.Provider value={world}>
      <RewindCtx.Provider value={rewinder}>{children}</RewindCtx.Provider>
    </Ctx.Provider>
  )
}

export function usePhysics(): PhysicsWorld {
  const w = useContext(Ctx)
  if (!w) throw new Error('usePhysics must be used inside <PhysicsProvider>')
  return w
}

/** The scene's rewind history (null outside a PhysicsProvider). */
export function useRewinder(): Rewinder | null {
  return useContext(RewindCtx)
}
