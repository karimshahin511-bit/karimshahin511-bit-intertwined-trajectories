import { useEffect, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { useJourney } from '../state/store'
import { LightField } from '../engine/LightField'
import { GRAPH_NODES, FRAME_ORIGIN, FRAME_SCALE, regionsAfter } from './data'
import { graphUi } from './GraphWorld'
import { GraphWorld, defaultGraphParams, type GraphParams } from './GraphWorld'
import { graphView } from './view'
import { fieldState } from '../engine/field'
import { SCENE_COUNT } from '../data/journey'

/** First scene id (1..9) not yet completed, or null when the journey is complete. */
export function nextSceneId(completed: number[]): number | null {
  for (let i = 1; i <= SCENE_COUNT; i++) if (!completed.includes(i)) return i
  return null
}

/** Screen row (Figma px) where the head rests, per the Figma graph frames. */
export const HEAD_SCREEN_Y = 519

/** Graph World screen: camera glides so the Pet head (next node) rests at y=519, regions follow progress. */
export function GraphScreen() {
  const completed = useJourney((s) => s.completed)
  const params = useRef<GraphParams>(defaultGraphParams())
  const target = useRef({ fx: 262, fy: 330, s: 1.5 })
  const headIdx = useRef(0)

  useEffect(() => {
    const next = nextSceneId(completed)
    const idx = next == null ? GRAPH_NODES.length - 1 : next - 1
    const n = Math.min(completed.length, 9)
    const head = GRAPH_NODES[idx]
    const { reached, next: nextRegion } = regionsAfter(n)
    const p = params.current
    p.reached = reached
    p.next = nextRegion
    p.completed = completed
    p.nextScene = next
    p.pet = { pt: { x: head.x, y: head.y }, opacity: 1 }
    if (n < 5) p.other = { pt: { x: head.x + 0.8, y: head.y }, opacity: 1, color: '#7a70d6', core: '#e5e0ff' }
    else if (n === 5) p.other = { pt: { x: head.x + 60, y: head.y + 27 }, opacity: 0.35, color: '#ffb559', core: '#fff2d6' }
    else p.other = { pt: { x: head.x + 0.8, y: head.y }, opacity: 1, color: '#ffb559', core: '#fff2d6' }
    headIdx.current = idx
    target.current = { fx: head.x, fy: head.y, s: FRAME_SCALE }
    fieldState.energy = 0
  }, [completed])

  useFrame((_, dt) => {
    // keyboard/hover focus pans the camera to that node; otherwise rest on the head
    const fi = graphUi.focus >= 0 ? graphUi.focus : headIdx.current
    const t = graphUi.focus >= 0 ? { fx: GRAPH_NODES[fi].x, fy: GRAPH_NODES[fi].y, s: FRAME_SCALE } : target.current
    const reduced = useJourney.getState().settings.reducedMotion
    const k = reduced ? 1 : 1 - Math.exp(-2.6 * dt)
    graphView.fx += (t.fx - graphView.fx) * k
    graphView.fy += (t.fy - graphView.fy) * k
    graphView.s += (t.s - graphView.s) * k
    graphView.ax = FRAME_ORIGIN.x + graphView.fx * graphView.s
    graphView.ay = HEAD_SCREEN_Y
    graphView.opacity += (1 - graphView.opacity) * (reduced ? 1 : 1 - Math.exp(-6 * dt))
  })

  return (
    <>
      <LightField mode="void" />
      <GraphWorld params={params} />
    </>
  )
}
