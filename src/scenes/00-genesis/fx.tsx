/**
 * Local interaction helpers shared by the scenes owned by interaction agent B (00, 05-10).
 * Candidates to move into src/scenes/kit: GlowLayer, Ripples, segDist, sweepImpulse, dbgB.
 */
import { useEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import { GlowPoints } from '../../graph/GlowPoints'
import { RibbonGeometry, createTrajectoryLineMaterial } from '../../shaders'
import { getStage } from '../../engine/metrics'
import { figmaToWorld } from '../../engine/stage'
import { useJourney } from '../../state/store'

/** put(x, y, size, alpha, color) in Figma px (y down); size in Figma px. */
export type Put = (x: number, y: number, size: number, alpha: number, color?: string) => void

/**
 * A pool of soft light dots drawn from one Points object. `fill` runs every frame (dt = 0 while paused) and
 * calls `put` for each dot it wants; unused slots go dark.
 */
export function GlowLayer({ count, fill, soft = 0.7, renderOrder = 9 }: { count: number; fill: (put: Put, dt: number) => void; soft?: number; renderOrder?: number }) {
  const gp = useMemo(() => new GlowPoints(count, soft), [count, soft])
  useEffect(() => () => gp.dispose(), [gp])
  useFrame((_, dt) => {
    const st = getStage()
    const paused = useJourney.getState().paused
    let n = 0
    const put: Put = (x, y, size, alpha, color = '#fff2d6') => {
      if (n >= count) return
      const w = figmaToWorld(x, y, st)
      gp.set(n++, w.x, -w.y, size, alpha, color)
    }
    fill(put, paused ? 0 : Math.min(dt, 0.05))
    for (; n < count; n++) gp.set(n, 0, 0, 1, 0, '#000000')
    gp.commit(st.scale)
  })
  return <primitive object={gp.points} renderOrder={renderOrder} />
}

export interface ThreadState {
  /** Polyline in Figma px (y down), at most `capacity` points. */
  pts: Array<{ x: number; y: number }>
  opacity: number
  /** Half-width in Figma px. */
  width: number
}

/** A glowing ribbon along a live polyline (same material as the trajectory lines). */
export function Thread({ get, capacity = 16, color = '#dbebff', glow = '#cfe3ff', renderOrder = 8 }: { get: () => ThreadState; capacity?: number; color?: string; glow?: string; renderOrder?: number }) {
  const geo = useMemo(() => new RibbonGeometry(capacity), [capacity])
  const mat = useMemo(() => createTrajectoryLineMaterial({ color, glow }), [color, glow])
  useEffect(
    () => () => {
      geo.dispose()
      mat.dispose()
    },
    [geo, mat],
  )
  useFrame(() => {
    const t = get()
    const st = getStage()
    if (t.pts.length < 2 || t.opacity < 0.004) {
      mat.uniforms.uOpacity.value = 0
      return
    }
    geo.setPoints(t.pts.map((p) => figmaToWorld(p.x, p.y, st)))
    mat.uniforms.uHalfWidth.value = t.width
    mat.uniforms.uCoreFrac.value = 0.4
    mat.uniforms.uOpacity.value = t.opacity
  })
  return (
    <mesh geometry={geo} renderOrder={renderOrder} frustumCulled={false}>
      <primitive object={mat} attach="material" />
    </mesh>
  )
}

interface Ring {
  x: number
  y: number
  age: number
  life: number
  reach: number
  power: number
  color: string
}

/** Expanding rings of light (the void answering a touch). Pure state; draw with `draw(put)`. */
export class Ripples {
  rings: Ring[] = []
  total = 0
  static readonly MAX = 8
  static readonly DOTS = 22
  static readonly CAPACITY = Ripples.MAX * Ripples.DOTS
  spawn(x: number, y: number, power = 1, color = '#c8d0f0', reach = 220, life = 1.5): void {
    if (this.rings.length >= Ripples.MAX) this.rings.shift()
    this.rings.push({ x, y, age: 0, life, reach, power, color })
    this.total++
  }
  update(dt: number): void {
    for (const r of this.rings) r.age += dt
    this.rings = this.rings.filter((r) => r.age < r.life)
  }
  /** Sum of current ring brightness (0..~2), for driving the wider light. */
  get energy(): number {
    let e = 0
    for (const r of this.rings) e += r.power * (1 - r.age / r.life) ** 2
    return e
  }
  draw(put: Put): void {
    for (const r of this.rings) {
      const u = r.age / r.life
      const e = 1 - (1 - u) ** 3
      const rad = 14 + r.reach * Math.sqrt(r.power) * e
      const a = 0.55 * r.power * (1 - u) ** 2
      for (let i = 0; i < Ripples.DOTS; i++) {
        const th = (i / Ripples.DOTS) * Math.PI * 2
        put(r.x + Math.cos(th) * rad, r.y + Math.sin(th) * rad, Math.max(14, ((Math.PI * 2 * rad) / Ripples.DOTS) * 1.35) * (0.7 + 0.3 * (1 - u)), Math.min(0.9, a * 0.7))
      }
    }
  }
}

/** Distance from point p to segment a-b (all Figma px), plus the closest parameter. */
export function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax
  const dy = by - ay
  const l2 = dx * dx + dy * dy
  const t = l2 < 1e-6 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2))
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t))
}

/** Test-only observation point (`?test` builds): scenes publish what they simulate so e2e can assert on it. */
export function dbgB(key: string, value: unknown): void {
  if (typeof window === 'undefined') return
  if (!import.meta.env.DEV && !new URLSearchParams(location.search).has('test')) return
  const w = window as unknown as { __IT_B?: Record<string, unknown> }
  ;(w.__IT_B ??= {})[key] = value
}
