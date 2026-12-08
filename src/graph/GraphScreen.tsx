import { Atmosphere } from '../engine/Atmosphere'
import { useEffect, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { useJourney } from '../state/store'
import { GRAPH_NODES, FRAME_ORIGIN, FRAME_SCALE, SYMBOL, PET_LINE, PARTNER_LINE, fractionAlong, regionsAfter } from './data'
import { nextSceneId, nodeState } from '../narrative/flow'
import { graphUi, hotNode } from './GraphWorld'
import { GraphWorld, defaultGraphParams, type GraphParams } from './GraphWorld'
import { GRAPH_ZOOM_MAX, GRAPH_ZOOM_MIN, graphNav, graphView, resetGraphNav, zoomAbout } from './view'
import { fieldState, fieldRipple } from '../engine/field'
import { subscribeGesture, subscribePinch, subscribeWheel } from '../engine/input'
import { loadSceneLight } from './sceneLight'

/** Screen row (Figma px) where the head rests, per the Figma graph frames. */
export const HEAD_SCREEN_Y = 519

const now = () => performance.now() / 1000
/** Soft limits of the pan: the graph may leave the frame a little, never be lost. */
const limits = (s: number, headFy: number) => ({
  sxMax: 230 + 225 * s,
  pyMin: -headFy - 140 / s,
  pyMax: SYMBOL.h - headFy + 140 / s,
})

/** A magnetic click: the nearest node within reach of a tap on empty space is chosen (Fitts: a bigger target). */
export const NODE_REACH = 64

/**
 * Graph World screen: the camera rests so the Pet head (next node) sits at y=519 and regions follow progress, and the
 * player can take it over: drag to pan with inertia, wheel / pinch to zoom (limits), nodes pull toward the pointer.
 * It drifts back to the resting camera after a while without input.
 */
export function GraphScreen() {
  const completed = useJourney((s) => s.completed)
  const choice = useJourney((s) => s.choice)
  const params = useRef<GraphParams>(defaultGraphParams())
  const target = useRef({ fx: 262, fy: 330, s: 1.5 })
  const headIdx = useRef(0)
  const sxView = useRef(0)
  const grown = useRef(false)
  const endTo = useRef({ pet: 1, partner: 1 })

  useEffect(() => {
    const next = nextSceneId(completed, choice)
    // the head rests on the next scene to play; with nothing left to play it rests where the story stopped
    const idx = next != null ? next - 1 : completed.includes(9) ? 8 : completed.includes(6) ? 5 : 0
    const n = Math.min(completed.length, 9)
    const head = GRAPH_NODES[idx]
    const { reached, next: nextRegion } = regionsAfter(n)
    const p = params.current
    p.reached = reached
    p.next = nextRegion
    p.completed = completed
    p.nextScene = next
    p.locked = GRAPH_NODES.map((g) => g.scene).filter((sc) => nodeState(sc, completed, choice) === 'locked')
    p.ghost = 0.13
    // progressive reveal: the lines are drawn as far as the story has gone (chronological); the rest is a faint roadmap
    const done = completed.includes(9)
    // the trajectory GROWS to the new head: it starts from where the Pet stood before the scene just lived
    const petTo = done ? 1 : Math.min(1, fractionAlong(PET_LINE, head) + 0.004)
    const partnerTo = done ? 1 : Math.min(1, fractionAlong(PARTNER_LINE, head) + 0.004)
    const last = completed[completed.length - 1]
    if (!grown.current && last != null && last >= 1 && last <= 9) {
      const from = GRAPH_NODES[last - 1]
      p.petEnd = Math.min(petTo, fractionAlong(PET_LINE, from) + 0.004)
      p.partnerEnd = Math.min(partnerTo, fractionAlong(PARTNER_LINE, from) + 0.004)
    } else if (!grown.current) {
      p.petEnd = petTo
      p.partnerEnd = partnerTo
    }
    grown.current = true
    endTo.current = { pet: petTo, partner: partnerTo }
    p.pet = { pt: { x: head.x, y: head.y }, opacity: 1 }
    graphUi.head = { x: head.x, y: head.y }
    if (n < 5) p.other = { pt: { x: head.x + 0.8, y: head.y }, opacity: 1, color: '#7a70d6', core: '#e5e0ff' }
    else if (n === 5) p.other = { pt: { x: head.x + 60, y: head.y + 27 }, opacity: 0.35, color: '#ffb559', core: '#fff2d6' }
    else p.other = { pt: { x: head.x + 0.8, y: head.y }, opacity: 1, color: '#ffb559', core: '#fff2d6' }
    headIdx.current = idx
    target.current = { fx: head.x, fy: head.y, s: FRAME_SCALE }
    fieldState.energy = 0
    // visited scenes glow in their own light
    for (const sc of completed) void loadSceneLight(sc).then((c) => (graphUi.light[sc - 1] = c))
  }, [completed, choice])

  // direct manipulation: drag (pan + inertia), wheel and pinch (zoom), tap near a node
  useEffect(() => {
    resetGraphNav()
    let last = { x: 0, y: 0, t: 0 }
    let pinching = false
    let travelled = 0
    let tapNode = -1
    const touch = () => (graphNav.last = now())
    const offG = subscribeGesture((e) => {
      if (useJourney.getState().paused || pinching) return
      const s = FRAME_SCALE * graphNav.zoom
      if (e.type === 'down') {
        graphNav.dragging = true
        graphNav.vsx = 0
        graphNav.vpy = 0
        last = { x: e.x, y: e.y, t: now() }
        travelled = 0
        tapNode = hotNode() // the node the pointer was drawn to when it went down
        touch()
        fieldRipple(e.x, e.y, 0.4)
      } else if (e.type === 'move' && graphNav.dragging) {
        const t = now()
        const dts = Math.max(0.008, t - last.t)
        const ddx = e.x - last.x
        const ddy = e.y - last.y
        travelled += Math.hypot(ddx, ddy)
        if (travelled > 6) {
          graphNav.sx += ddx
          graphNav.py -= ddy / s
          const k = Math.min(1, dts / 0.06)
          graphNav.vsx += (ddx / dts - graphNav.vsx) * k
          graphNav.vpy += (-ddy / s / dts - graphNav.vpy) * k
          touch()
        }
        last = { x: e.x, y: e.y, t }
      } else if (e.type === 'up' && graphNav.dragging) {
        graphNav.dragging = false
        if (now() - last.t > 0.09) {
          graphNav.vsx = 0
          graphNav.vpy = 0
        }
        if (travelled <= 10) {
          // a tap that missed every button: the nearest node in reach is chosen
          graphNav.vsx = 0
          graphNav.vpy = 0
          if (tapNode >= 0) {
            const js = useJourney.getState()
            const sc = GRAPH_NODES[tapNode].scene
            if (nodeState(sc, js.completed, js.choice) !== 'locked') js.enterScene(sc)
          }
        }
        touch()
      }
    })
    const offW = subscribeWheel((e) => {
      if (useJourney.getState().paused) return
      const f = Math.exp(-e.dy * (e.pinch ? 0.01 : 0.0016))
      zoomAbout(graphNav, f, e.x, e.y, FRAME_SCALE, FRAME_ORIGIN.x, HEAD_SCREEN_Y)
      if (!e.pinch && Math.abs(e.dx) > Math.abs(e.dy)) graphNav.sx -= e.dx
      touch()
    })
    const offP = subscribePinch((e) => {
      if (e.type === 'start') {
        pinching = true
        graphNav.dragging = false
      } else if (e.type === 'end') pinching = false
      else {
        zoomAbout(graphNav, e.scale, e.x, e.y, FRAME_SCALE, FRAME_ORIGIN.x, HEAD_SCREEN_Y)
        graphNav.sx += e.dx
        graphNav.py -= e.dy / (FRAME_SCALE * graphNav.zoom)
      }
      touch()
    })
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || useJourney.getState().paused) return
      const cx = 720
      if (e.key === '+' || e.key === '=') zoomAbout(graphNav, 1.18, cx, HEAD_SCREEN_Y, FRAME_SCALE, FRAME_ORIGIN.x, HEAD_SCREEN_Y)
      else if (e.key === '-' || e.key === '_') zoomAbout(graphNav, 1 / 1.18, cx, HEAD_SCREEN_Y, FRAME_SCALE, FRAME_ORIGIN.x, HEAD_SCREEN_Y)
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        // keyboard twin of dragging the graph: a small fling that travels with inertia
        const kick = 420
        if (e.key === 'ArrowLeft') graphNav.vsx += kick
        else if (e.key === 'ArrowRight') graphNav.vsx -= kick
        else if (e.key === 'ArrowUp') graphNav.vpy -= kick / (FRAME_SCALE * graphNav.zoom)
        else graphNav.vpy += kick / (FRAME_SCALE * graphNav.zoom)
      } else if (e.key === '0') {
        graphNav.sx = 0
        graphNav.py = 0
        graphNav.zoom = 1
      } else return
      touch()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      offG()
      offW()
      offP()
      window.removeEventListener('keydown', onKey)
      graphNav.dragging = false
    }
  }, [])

  useFrame((_, dt) => {
    const reduced = useJourney.getState().settings.reducedMotion
    {
      // the newly lived stretch is drawn along the line (about 2.5 s), never backwards
      const p = params.current
      const k = reduced ? 1 : 1 - Math.exp(-1.6 * Math.min(dt, 0.1))
      p.petEnd += Math.max(0, endTo.current.pet - p.petEnd) * k
      p.partnerEnd += Math.max(0, endTo.current.partner - p.partnerEnd) * k
      if (p.petEnd > endTo.current.pet) p.petEnd = endTo.current.pet
      if (p.partnerEnd > endTo.current.partner) p.partnerEnd = endTo.current.partner
    }
    const focus = graphUi.focus
    const s = FRAME_SCALE * graphNav.zoom
    const headFy = GRAPH_NODES[headIdx.current].y
    const lim = limits(s, headFy)
    const t = now()

    // inertia + soft limits + drift back to the resting camera after a quiet while
    if (!graphNav.dragging) {
      graphNav.sx += graphNav.vsx * dt
      graphNav.py += graphNav.vpy * dt
      const fr = Math.exp(-(reduced ? 8 : 3.2) * dt)
      graphNav.vsx *= fr
      graphNav.vpy *= fr
      if (Math.abs(graphNav.vsx) + Math.abs(graphNav.vpy) * s > 4) graphNav.last = t
      const over = (v: number, lo: number, hi: number) => (v < lo ? v - lo : v > hi ? v - hi : 0)
      const ox = over(graphNav.sx, -lim.sxMax, lim.sxMax)
      const oy = over(graphNav.py, lim.pyMin, lim.pyMax)
      if (ox) {
        graphNav.sx -= ox * (1 - Math.exp(-9 * dt))
        graphNav.vsx *= 0.8
      }
      if (oy) {
        graphNav.py -= oy * (1 - Math.exp(-9 * dt))
        graphNav.vpy *= 0.8
      }
      if (t - graphNav.last > 9) {
        const k = 1 - Math.exp(-(reduced ? 6 : 0.9) * dt)
        graphNav.sx -= graphNav.sx * k
        graphNav.py -= graphNav.py * k
        graphNav.zoom += (1 - graphNav.zoom) * k
      }
    } else {
      // resistance past the limits while dragging (rubber band)
      const clampSoft = (v: number, lo: number, hi: number) => (v < lo ? lo + (v - lo) * 0.45 : v > hi ? hi + (v - hi) * 0.45 : v)
      graphNav.sx = clampSoft(graphNav.sx, -lim.sxMax, lim.sxMax)
      graphNav.py = clampSoft(graphNav.py, lim.pyMin, lim.pyMax)
    }
    graphNav.zoom = Math.min(GRAPH_ZOOM_MAX, Math.max(GRAPH_ZOOM_MIN, graphNav.zoom))

    // keyboard / hover focus pans the camera to that node; otherwise rest on the head (+ what the player did)
    const tgt =
      focus >= 0
        ? { fy: GRAPH_NODES[focus].y, sx: 0 }
        : { fy: target.current.fy + graphNav.py, sx: graphNav.sx }
    const interacting = graphNav.dragging || t - graphNav.last < 0.6
    const k = reduced ? 1 : 1 - Math.exp(-(interacting && focus < 0 ? 26 : 2.6) * dt)
    const tfx = focus >= 0 ? GRAPH_NODES[focus].x : target.current.fx
    graphView.fx += (tfx - graphView.fx) * k
    graphView.fy += (tgt.fy - graphView.fy) * k
    graphView.s += (s - graphView.s) * k
    sxView.current += (tgt.sx - sxView.current) * k
    graphView.ax = FRAME_ORIGIN.x + graphView.fx * graphView.s + sxView.current
    graphView.ay = HEAD_SCREEN_Y
    graphView.opacity += (1 - graphView.opacity) * (reduced ? 1 : 1 - Math.exp(-6 * dt))
  })

  return (
    <>
      <Atmosphere light={0.05} size={560} voidOpacity={0.14} />
      <GraphWorld params={params} />
    </>
  )
}
