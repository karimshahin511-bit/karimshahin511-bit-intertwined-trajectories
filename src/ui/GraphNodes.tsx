import { useEffect, useRef } from 'react'
import { useJourney } from '../state/store'
import { GRAPH_NODES } from '../graph/data'
import { graphView } from '../graph/view'
import { graphUi } from '../graph/GraphWorld'
import { getStage } from '../engine/metrics'

/**
 * Accessible DOM hit targets (44px) over the graph nodes. Positions follow the animated
 * graph camera every frame; arrow keys move focus between nodes, Enter/Space enters the scene.
 */
export function GraphNodes() {
  const refs = useRef<Array<HTMLButtonElement | null>>([])
  const completed = useJourney((s) => s.completed)
  const labels = useJourney((s) => s.settings.graphLabels)
  const enterScene = useJourney((s) => s.enterScene)

  useEffect(() => {
    let raf = 0
    const tick = () => {
      const m = getStage()
      const v = graphView
      GRAPH_NODES.forEach((n, i) => {
        const el = refs.current[i]
        if (!el) return
        const dx = v.ax + (n.x - v.fx) * v.s
        const dy = v.ay + (n.y - v.fy) * v.s
        const sx = m.width / 2 + (dx - 720) * m.compress * m.scale
        const sy = m.height / 2 + (dy - 450) * m.scale
        el.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px)`
      })
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      graphUi.hover = -1
      graphUi.focus = -1
    }
  }, [])

  const move = (i: number, d: number) => {
    const j = Math.max(0, Math.min(GRAPH_NODES.length - 1, i + d))
    refs.current[j]?.focus({ preventScroll: true })
  }

  return (
    <div className={`layer nodes-layer${labels ? ' labels-on' : ''}`} role="group" aria-label="Scenes on the graph" data-testid="graph-nodes">
      {GRAPH_NODES.map((n, i) => (
        <button
          key={n.scene}
          ref={(el) => {
            refs.current[i] = el
          }}
          type="button"
          className="node-hit hit"
          data-testid={`node-${n.scene}`}
          aria-label={`Scene ${n.scene}: ${n.label}${completed.includes(n.scene) ? ', visited' : ''}`}
          onClick={() => enterScene(n.scene)}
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
          <span className="node-label">{n.label}</span>
        </button>
      ))}
    </div>
  )
}
