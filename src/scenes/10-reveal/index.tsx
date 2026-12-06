import { useEffect, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { create } from 'zustand'
import { Aura, Partner, Pet } from '../../characters'
import { LightField } from '../../engine/LightField'
import { subscribeKeys } from '../../engine/input'
import { GraphWorld, defaultGraphParams, type GraphParams } from '../../graph/GraphWorld'
import { GRAPH_NODES, REGIONS } from '../../graph/data'
import { graphView } from '../../graph/view'
import { useJourney } from '../../state/store'

/** Final Reveal (Figma 9b Close, 9c Pullback, 9d Whole graph). */
export const REVEAL_STEPS = ['close', 'pullback', 'whole'] as const
export const useReveal = create<{ step: number; set(n: number): void }>()((set) => ({ step: 0, set: (step) => set({ step }) }))

const END = GRAPH_NODES[8]
const TARGETS = [
  { s: 4.4, fx: END.x, fy: END.y, ax: 720, ay: 500, chars: 1, heads: 0, ink: 0.62, region: 0.5, auto: 5.5 },
  { s: 1.5, fx: END.x, fy: END.y, ax: 720, ay: 519, chars: 0, heads: 1, ink: 0.85, region: 0.8, auto: 4.5 },
  { s: 0.27, fx: 225, fy: 1525, ax: 720, ay: 450, chars: 0, heads: 1, ink: 1, region: 1, auto: null },
] as const

export function RevealWorld() {
  const step = useReveal((s) => s.step)
  const stepRef = useRef(step)
  stepRef.current = step
  const params = useRef<GraphParams>({ ...defaultGraphParams(), reached: [...REGIONS], next: null, completed: [1, 2, 3, 4, 5, 6, 7, 8, 9], nextScene: null })
  const live = useRef({ s: 4.4, fx: END.x, fy: END.y, ax: 720, ay: 500, chars: 1, heads: 0, ink: 0.62, region: 0.5, t: 0, last: -1 })

  useEffect(() => {
    useReveal.getState().set(0)
    Object.assign(graphView, { s: 4.4, fx: END.x, fy: END.y, ax: 720, ay: 500, opacity: 1 })
    const off = subscribeKeys((e) => {
      if (e.type === 'down' && (e.key === 'Enter' || e.key === 'Space' || e.key === 'ArrowRight')) {
        const cur = useReveal.getState().step
        if (cur < 2) useReveal.getState().set(cur + 1)
      }
    })
    return off
  }, [])

  useFrame((_, dt) => {
    const L = live.current
    const T = TARGETS[stepRef.current]
    if (L.last !== stepRef.current) {
      L.last = stepRef.current
      L.t = 0
    }
    if (!useJourney.getState().paused) L.t += dt
    if (T.auto != null && L.t > T.auto && stepRef.current < 2) useReveal.getState().set(stepRef.current + 1)
    const reduced = useJourney.getState().settings.reducedMotion
    const k = reduced ? 1 : 1 - Math.exp(-1.3 * dt)
    L.s += (T.s - L.s) * k
    L.fx += (T.fx - L.fx) * k
    L.fy += (T.fy - L.fy) * k
    L.ax += (T.ax - L.ax) * k
    L.ay += (T.ay - L.ay) * k
    L.chars += (T.chars - L.chars) * k
    L.heads += (T.heads - L.heads) * k
    L.ink += (T.ink - L.ink) * k
    L.region += (T.region - L.region) * k
    Object.assign(graphView, { s: L.s, fx: L.fx, fy: L.fy, ax: L.ax, ay: L.ay, opacity: 1 })
    const p = params.current
    p.pet = { pt: { x: END.x, y: END.y }, opacity: L.heads }
    p.other = { pt: { x: END.x + 0.8, y: END.y }, opacity: L.heads, color: '#ffb559', core: '#fff2d6' }
    p.nodeOpacity = L.heads
    p.lineOpacity = L.ink
    p.regionOpacity = L.region
  })

  return (
    <>
      <LightField mode="void" />
      <GraphWorld params={params} />
      {step === 0 && (
        <>
          <Aura x={627} y={454} size={420} radius={0.3} color="#a9c7e8" fill={0.25} ring={0} breathe={false} opacity={0.8} />
          <Aura x={811} y={451} size={420} radius={0.3} color="#f2c27a" fill={0.25} ring={0} breathe={false} opacity={0.8} />
          <Pet state="neutral" x={627} y={454} size={150} />
          <Partner state="default" x={811} y={451} size={150} />
        </>
      )}
    </>
  )
}
