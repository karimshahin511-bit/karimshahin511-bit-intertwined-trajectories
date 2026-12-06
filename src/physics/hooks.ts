import { useEffect, useMemo } from 'react'
import { createBody, type Body, type BodyInit, type FieldPair, type PhysicsWorld } from './world'

/**
 * A body owned by the component: created purely in render (useMemo), registered in an effect and removed on
 * cleanup. Survives React StrictMode's dev-only mount/unmount/mount (the world is emptied by the provider's
 * simulated unmount and the effect re-registers the body). `init` is read once per world.
 */
export function useBody(world: PhysicsWorld, init: BodyInit): Body {
  const body = useMemo(() => createBody(init), [world]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!world.bodies.includes(body)) world.add(body)
    return () => world.remove(body)
  }, [world, body])
  return body
}

/** Same as useBody for a pairwise field. Mutate the returned object (e.g. `strength`) to drive it. */
export function useField(world: PhysicsWorld, pair: FieldPair): FieldPair {
  const f = useMemo(() => ({ ...pair }), [world]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!world.fields.includes(f)) world.addField(f)
    return () => {
      world.fields = world.fields.filter((x) => x !== f)
    }
  }, [world, f])
  return f
}
