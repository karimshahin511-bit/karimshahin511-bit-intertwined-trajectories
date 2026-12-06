import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react'
import { useFrame } from '@react-three/fiber'
import { PhysicsWorld } from './world'
import { useJourney } from '../state/store'

const Ctx = createContext<PhysicsWorld | null>(null)

/** One PhysicsWorld per scene mount; stepped from the R3F loop (paused when the overlay is open). */
export function PhysicsProvider({ children }: { children: ReactNode }) {
  const world = useMemo(() => new PhysicsWorld(), [])
  useEffect(() => () => world.dispose(), [world])
  useFrame((_, dt) => {
    if (useJourney.getState().paused) return
    world.step(dt)
  })
  return <Ctx.Provider value={world}>{children}</Ctx.Provider>
}

export function usePhysics(): PhysicsWorld {
  const w = useContext(Ctx)
  if (!w) throw new Error('usePhysics must be used inside <PhysicsProvider>')
  return w
}
