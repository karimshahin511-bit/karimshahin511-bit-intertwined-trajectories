import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { createTrajectoryLineMaterial, RibbonGeometry } from '../shaders'
import { createRope, type Body } from '../physics/world'
import { usePhysics } from '../physics'
import { getStage } from '../engine/metrics'
import { figmaToWorld } from '../engine/stage'
import { useJourney } from '../state/store'
import { Spring, springFromHz } from '../motion'

export interface RopeTrailProps {
  body: Body
  color?: string
  glow?: string
  /** Rope points and spacing (Figma px). */
  points?: number
  segment?: number
  /** Half-width of the ribbon in Figma px (halo extent). */
  width?: number
  opacity?: number
  /** Fade the trail out while the body is still. */
  fadeWhenIdle?: boolean
  renderOrder?: number
}

/** Trajectory line that trails a physics body as a verlet rope (soft constraint). */
export function RopeTrail({ body, color = '#dbebff', glow = '#cfe3ff', points = 48, segment = 9, width = 7, opacity = 0.9, fadeWhenIdle = true, renderOrder = 8 }: RopeTrailProps) {
  const world = usePhysics()
  const geo = useMemo(() => new RibbonGeometry(points), [points])
  const mat = useMemo(() => createTrajectoryLineMaterial({ color, glow }), [color, glow])
  const rope = useMemo(() => createRope(points, body.pos, { x: 0, y: -1 }, segment, { damping: 0.97, stiffness: 0.85 }), [points, segment, body])
  const buf = useRef<Array<{ x: number; y: number }>>(Array.from({ length: points }, () => ({ x: 0, y: 0 })))
  const level = useRef(0)
  // Follow-through: each point trails the physical rope through its own underdamped spring. The head is exact; the
  // further down the line, the later and the softer (a little overshoot), so the tip lags and eases into place.
  const tips = useMemo(
    () =>
      Array.from({ length: points }, (_, i) => ({
        x: new Spring(0, springFromHz(Math.max(1.1, 9 - i * 0.16), 0.62 + Math.min(0.3, i * 0.006))),
        y: new Spring(0, springFromHz(Math.max(1.1, 9 - i * 0.16), 0.62 + Math.min(0.3, i * 0.006))),
        init: false,
      })),
    [points],
  )

  useEffect(() => {
    world.addRope(body, rope)
    return () => {
      world.ropes = world.ropes.filter((r) => r.rope !== rope)
    }
  }, [world, body, rope])
  useEffect(
    () => () => {
      geo.dispose()
      mat.dispose()
    },
    [geo, mat],
  )

  useFrame((_, dt) => {
    const st = getStage()
    const reduced = useJourney.getState().settings.reducedMotion
    for (let i = 0; i < rope.points.length; i++) {
      const rp = rope.points[i]
      let px = rp.x
      let py = rp.y
      if (!reduced && i > 0) {
        const tp = tips[i]
        if (!tp.init) {
          tp.x.snap(px)
          tp.y.snap(py)
          tp.init = true
        }
        tp.x.to(px)
        tp.y.to(py)
        px = tp.x.step(dt)
        py = tp.y.step(dt)
      } else if (tips[i]) {
        tips[i].init = false
      }
      const w = figmaToWorld(px, py, st)
      buf.current[i].x = w.x
      buf.current[i].y = w.y
    }
    geo.setPoints(buf.current)
    const sp = Math.hypot(body.vel.x, body.vel.y)
    const target = fadeWhenIdle ? Math.min(1, sp / 160) : 1
    level.current += (target - level.current) * (1 - Math.exp(-(target > level.current ? 10 : 1.6) * dt))
    mat.uniforms.uHalfWidth.value = width
    mat.uniforms.uCoreFrac.value = 0.22
    mat.uniforms.uHaloAmount.value = 0.35
    mat.uniforms.uTaper.value = 0
    mat.uniforms.uStart.value = 0
    mat.uniforms.uProgress.value = 1
    mat.uniforms.uOpacity.value = opacity * (reduced ? Math.min(0.6, level.current) : level.current)
  })

  return (
    <mesh geometry={geo} renderOrder={renderOrder} frustumCulled={false}>
      <primitive object={mat} attach="material" />
    </mesh>
  )
}
