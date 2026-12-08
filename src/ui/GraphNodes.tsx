import { useEffect, useRef, useState } from 'react'
import { useJourney } from '../state/store'
import { GRAPH_NODES } from '../graph/data'
import { graphNav, graphView } from '../graph/view'
import { graphUi, hotNode } from '../graph/GraphWorld'
import { NODE_REACH } from '../graph/GraphScreen'
import { loadSceneLight, sceneLightCached } from '../graph/sceneLight'
import { SCENE_META } from '../data/journey'
import { nodeState } from '../narrative/flow'
import { getStage } from '../engine/metrics'
import { input } from '../engine/input'
import { pointerSnap } from '../engine/field'

const firstLine = (i: number) => {
  const n = SCENE_META[i]?.narrative ?? {}
  return n.start ?? Object.values(n)[0] ?? ''
}

/**
 * Accessible DOM hit targets (44px) over the graph nodes. Positions follow the animated graph camera every frame.
 * Nodes are magnetic: within reach of the pointer they lean toward it, the nearest one lights up with a preview of its
 * scene (title, first line, the colour of its light) and a tap in reach chooses it. Arrow keys move focus between nodes,
 * Enter/Space enters the scene.
 */
export function GraphNodes() {
  const refs = useRef<Array<HTMLButtonElement | null>>([])
  const previewRef = useRef<HTMLDivElement>(null)
  const nameRef = useRef<HTMLParagraphElement>(null)
  const petName = useJourney((s) => s.petName)
  const completed = useJourney((s) => s.completed)
  const labels = useJourney((s) => s.settings.graphLabels)
  const choice = useJourney((s) => s.choice)
  const enterScene = useJourney((s) => s.enterScene)
  const stateOf = (scene: number) => nodeState(scene, completed, choice)
  const [hot, setHot] = useState(-1)
  const [light, setLight] = useState<string | null>(null)
  const hotRef = useRef(-1)

  useEffect(() => {
    let raf = 0
    let lastT = performance.now()
    const tick = () => {
      const now = performance.now()
      const dt = Math.min(0.05, (now - lastT) / 1000)
      lastT = now
      const m = getStage()
      const v = graphView
      const k = 1 - Math.exp(-14 * dt)
      // pass 1: where is every node on screen (Figma px), which one is the pointer drawn to
      let near = -1
      let nd = NODE_REACH
      const pos = GRAPH_NODES.map((n, i) => {
        const fx = v.ax + (n.x - v.fx) * v.s
        const fy = v.ay + (n.y - v.fy) * v.s
        if (input.seen && !graphNav.dragging) {
          const d = Math.hypot(input.x - fx, input.y - fy)
          if (d < nd) {
            nd = d
            near = i
          }
        }
        return { fx, fy }
      })
      graphUi.near = near
      GRAPH_NODES.forEach((_, i) => {
        const el = refs.current[i]
        if (!el) return
        const { fx, fy } = pos[i]
        const d = Math.hypot(input.x - fx, input.y - fy)
        const reach = NODE_REACH * 1.7
        let tx = 0
        let ty = 0
        if (input.seen && !graphNav.dragging && d < reach && d > 0.5) {
          const pull = (1 - d / reach) ** 2 * 16
          tx = ((input.x - fx) / d) * pull
          ty = ((input.y - fy) / d) * pull
        }
        const p = graphUi.pull[i]
        p.x += (tx - p.x) * k
        p.y += (ty - p.y) * k
        const sx = m.width / 2 + (fx + p.x - 720) * m.compress * m.scale
        const sy = m.height / 2 + (fy + p.y - 450) * m.scale
        el.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px)`
      })
      // the Pet's name rides just below its head
      const nm = nameRef.current
      if (nm && graphUi.head) {
        const fx = v.ax + (graphUi.head.x - v.fx) * v.s
        const fy = v.ay + (graphUi.head.y - v.fy) * v.s
        const sx = m.width / 2 + (fx - 720) * m.compress * m.scale
        const sy = m.height / 2 + (fy - 450) * m.scale
        nm.style.transform = `translate(-50%, 0) translate(${sx.toFixed(1)}px, ${(sy + 30).toFixed(1)}px)`
      }
      // the pointer light is drawn onto the node it is near
      const target = near >= 0 ? 0.55 * (1 - nd / NODE_REACH) + 0.2 : 0
      pointerSnap.k += (target - pointerSnap.k) * k
      if (near >= 0) {
        pointerSnap.x = pos[near].fx
        pointerSnap.y = pos[near].fy
      }
      // preview card follows the hot node
      const h = hotNode()
      if (h !== hotRef.current) {
        hotRef.current = h
        setHot(h)
        setLight(h >= 0 ? (graphUi.light[h] ?? sceneLightCached(h + 1)) : null)
        if (h >= 0)
          void loadSceneLight(h + 1).then((c) => {
            graphUi.light[h] = c
            if (hotRef.current === h) setLight(c)
          })
      }
      const pv = previewRef.current
      if (pv && h >= 0) {
        const { fx, fy } = pos[h]
        const sx = m.width / 2 + (fx - 720) * m.compress * m.scale
        const sy = m.height / 2 + (fy - 450) * m.scale
        const left = sx > m.width - 330
        pv.style.transform = `translate(${(left ? sx - 34 - 280 : sx + 34).toFixed(1)}px, ${(sy - 30).toFixed(1)}px)`
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      graphUi.hover = -1
      graphUi.focus = -1
      graphUi.near = -1
      pointerSnap.k = 0
    }
  }, [])

  const move = (i: number, d: number) => {
    const j = Math.max(0, Math.min(GRAPH_NODES.length - 1, i + d))
    refs.current[j]?.focus({ preventScroll: true })
  }

  const n = hot >= 0 ? GRAPH_NODES[hot] : null
  const state = n ? { completed: 'completed', available: 'available', locked: 'locked' }[stateOf(n.scene)] : ''
  return (
    <div className={`layer nodes-layer${labels ? ' labels-on' : ''}`} role="group" aria-label="Scenes on the graph" data-testid="graph-nodes">
      {petName && (
        <p ref={nameRef} className="pet-name-tag" data-testid="pet-name-tag">
          {petName}
        </p>
      )}
      {GRAPH_NODES.map((nd, i) => (
        <button
          key={nd.scene}
          ref={(el) => {
            refs.current[i] = el
          }}
          type="button"
          className="node-hit hit"
          data-testid={`node-${nd.scene}`}
          data-state={stateOf(nd.scene)}
          aria-disabled={stateOf(nd.scene) === 'locked' ? true : undefined}
          aria-label={`Scene ${nd.scene}: ${nd.label}, ${stateOf(nd.scene)}`}
          onClick={() => {
            if (stateOf(nd.scene) !== 'locked') enterScene(nd.scene)
          }}
          onPointerEnter={() => (graphUi.hover = i)}
          onPointerLeave={() => (graphUi.hover = -1)}
          onFocus={() => (graphUi.focus = i)}
          onBlur={() => (graphUi.focus = -1)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
              e.preventDefault()
              move(i, 1)
            } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
              e.preventDefault()
              move(i, -1)
            } else if (e.key === 'Home') {
              e.preventDefault()
              move(i, -99)
            } else if (e.key === 'End') {
              e.preventDefault()
              move(i, 99)
            }
          }}
        >
          <span className="node-label">{nd.label}</span>
        </button>
      ))}
      <div ref={previewRef} className="node-preview" data-testid="node-preview" data-node={n?.scene ?? ''} data-open={n != null} aria-hidden="true" style={{ ['--light' as string]: light ?? '#a9c7e8' }}>
        {n && (
          <>
            <span className="node-preview__glow" />
            <span className="node-preview__title">{n.label}</span>
            <span className="node-preview__meta">
              Scene {n.scene} · {state}
            </span>
            <span className="node-preview__line">{firstLine(n.scene - 1)}</span>
          </>
        )}
      </div>
    </div>
  )
}
