import { Atmosphere } from '../engine/Atmosphere'
import { useEffect, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { useJourney } from '../state/store'
import { GRAPH_NODES, FRAME_ORIGIN, FRAME_SCALE, SYMBOL, PET_LINE, PARTNER_LINE, fractionAlong, pointAt, regionsAfter, type Pt } from './data'
import { nextSceneId, nodeState } from '../narrative/flow'
import { graphUi, hotNode } from './GraphWorld'
import { GraphWorld, defaultGraphParams, type GraphParams } from './GraphWorld'
import { GRAPH_ZOOM_MAX, GRAPH_ZOOM_MIN, graphNav, graphView, resetGraphNav, zoomAbout } from './view'
import { fieldState, fieldRipple } from '../engine/field'
import { subscribeGesture, subscribePinch, subscribeWheel } from '../engine/input'
import { loadSceneLight } from './sceneLight'
import { dbgB } from '../debug'
import { settleForGraph } from '../narrative/relationalBeats'
import { SCENE_AFFECT, pathOffset, travelAlong, type LineAffect } from './affectLine'

/** The trajectory grows after every scene: a short beat on the lived node, then the stretch is drawn (s). */
export const GROW_DELAY = 0.7
export const GROW_S = 3.2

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
/** Seconds the graph rests on the newly drawn stretch before the story continues by itself. */
export const AUTO_CONTINUE_S = 1.6

export function GraphScreen() {
  const completed = useJourney((s) => s.completed)
  const choice = useJourney((s) => s.choice)
  const params = useRef<GraphParams>(defaultGraphParams())
  const target = useRef({ fx: 262, fy: 330, s: 1.5 })
  const headIdx = useRef(0)
  const sxView = useRef(0)
  /** How many scenes were completed when the last stretch was drawn (-1: none yet). The screen can stay mounted while a
   * short scene plays (the dissolve back is quicker than the unmount): a scene completed since then draws a new stretch. */
  const grown = useRef(-1)
  const endTo = useRef({ pet: 1, partner: 1 })
  /** The stretch just lived, drawn on arrival: the Pet travels it from the scene's node to the next one. */
  const grow = useRef<{ affect: LineAffect; a0: number; b0: number; t: number; wall: number; pa: number; pb: number; qa: number; qb: number; to: Pt; off: Pt; done: boolean } | null>(null)

  // mounted behind the dissolve: the black hole's darkness never follows the player out of its scene
  useEffect(() => settleForGraph(), [])
  /**
   * Faculty review (2026-12-10): stopping after every chapter felt like turning pages. When the graph opens to draw the
   * stretch just lived, the story then CONTINUES on its own into the next scene (the graph stays reachable from the
   * menu). Any input on the graph (a click, a drag, a key) means the player wants to look around: it cancels the
   * continuation. The Reflection choice after Withdrawal is the one stop that stays: it is a real choice.
   */
  const autoAt = useRef(0)
  useEffect(() => {
    // capture phase: read the phase BEFORE the input is handled, so the key that leaves a scene for the graph (n) does
    // not count as looking around on it
    const cancel = () => {
      if (useJourney.getState().phase === 'graph') autoAt.current = -1
    }
    window.addEventListener('pointerdown', cancel, true)
    window.addEventListener('keydown', cancel, true)
    window.addEventListener('wheel', cancel, true)
    return () => {
      window.removeEventListener('pointerdown', cancel, true)
      window.removeEventListener('keydown', cancel, true)
      window.removeEventListener('wheel', cancel, true)
    }
  }, [])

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
    const otherOff: Pt = n < 5 ? { x: 0.8, y: 0 } : n === 5 ? { x: 60, y: 27 } : { x: 0.8, y: 0 }
    const fresh = grown.current !== completed.length
    if (fresh && !done && last != null && last >= 1 && last <= 8 && GRAPH_NODES[last - 1] !== head) {
      const from = GRAPH_NODES[last - 1]
      const pa = Math.min(petTo, fractionAlong(PET_LINE, from) + 0.004)
      const qa = Math.min(partnerTo, fractionAlong(PARTNER_LINE, from) + 0.004)
      p.petEnd = pa
      p.partnerEnd = qa
      p.growing = last
      autoAt.current = 0 // a new stretch: an earlier look-around (which cancelled the continuation) does not carry over
      grow.current = { affect: SCENE_AFFECT[last] ?? 'neutral', a0: fractionAlong(PET_LINE, from), b0: fractionAlong(PET_LINE, head), t: 0, wall: 0, pa, pb: petTo, qa, qb: partnerTo, to: { x: head.x, y: head.y }, off: otherOff, done: false }
    } else if (fresh) {
      p.petEnd = petTo
      p.partnerEnd = partnerTo
    }
    grown.current = completed.length
    endTo.current = { pet: petTo, partner: partnerTo }
    const g = grow.current
    // while the stretch is drawn, the Pet (and the camera) start on the node of the scene just lived
    const at = g && !g.done ? pointAt(PET_LINE, p.petEnd) : { x: head.x, y: head.y }
    p.pet = { pt: at, opacity: 1 }
    graphUi.head = { x: at.x, y: at.y }
    if (n < 5) p.other = { pt: { x: at.x + otherOff.x, y: at.y + otherOff.y }, opacity: 1, color: '#7a70d6', core: '#e5e0ff' }
    else if (n === 5) p.other = { pt: { x: at.x + otherOff.x, y: at.y + otherOff.y }, opacity: 0.35, color: '#ffb559', core: '#fff2d6' }
    else p.other = { pt: { x: at.x + otherOff.x, y: at.y + otherOff.y }, opacity: 1, color: '#ffb559', core: '#fff2d6' }
    headIdx.current = idx
    target.current = { fx: at.x, fy: at.y, s: FRAME_SCALE }
    if (g && !g.done) {
      // the camera opens on the scene just lived (no swoop from elsewhere)
      graphView.fx = at.x
      graphView.fy = at.y
    }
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
    const p = params.current
    const g = grow.current
    if (g && !g.done) {
      // the newly lived stretch: a beat on the scene's node, then the Pet travels its own line to the next node,
      // drawing it (and the Partner's) as it goes; the camera follows. Wall-clock, so it reads the same at any frame rate.
      const w = now()
      if (g.wall && !useJourney.getState().paused) g.t += Math.min(w - g.wall, 0.25)
      g.wall = w
      const u = reduced ? 1 : Math.min(1, Math.max(0, (g.t - GROW_DELAY) / GROW_S))
      // the Pet travels the stretch just lived along its emotion's path (affectLine.ts: the line is drawn that way) with
      // the matching kinematics; the drawn line follows it
      const along = travelAlong(g.affect, u, reduced)
      p.petEnd = g.pa + (g.pb - g.pa) * along
      p.partnerEnd = g.qa + (g.qb - g.qa) * along
      const side = pathOffset(g.affect, (p.petEnd - g.a0) / Math.max(1e-6, g.b0 - g.a0))
      const on = pointAt(PET_LINE, p.petEnd)
      const ahead = pointAt(PET_LINE, Math.min(1, p.petEnd + 0.002))
      const back = pointAt(PET_LINE, Math.max(0, p.petEnd - 0.002))
      const tl = Math.hypot(ahead.x - back.x, ahead.y - back.y) || 1
      const nx = -(ahead.y - back.y) / tl
      const ny = (ahead.x - back.x) / tl
      // the last stretch settles exactly on the node
      const e = along
      const s = e ** 12
      const ox = on.x + nx * side
      const oy = on.y + ny * side
      const at = { x: ox + (g.to.x - ox) * s, y: oy + (g.to.y - oy) * s }
      p.pet.pt = at
      if (p.other.pt) p.other.pt = { x: at.x + g.off.x, y: at.y + g.off.y }
      graphUi.head = at
      target.current.fx = at.x
      target.current.fy = at.y
      if (u >= 1) {
        g.done = true
        p.growing = null
        fieldRipple(graphView.ax, HEAD_SCREEN_Y, 0.6)
        if (autoAt.current === 0) autoAt.current = now() + (reduced ? 0.6 : AUTO_CONTINUE_S)
      }
      dbgB('graphGrow', { u, petEnd: p.petEnd, done: g.done, affect: g.affect, side })
    }
    if (autoAt.current > 0 && now() >= autoAt.current) {
      const js = useJourney.getState()
      if (js.paused || js.settingsOpen) autoAt.current = now() + 0.4
      else {
        autoAt.current = -1
        const next = nextSceneId(js.completed, js.choice)
        dbgB('graphAuto', { next })
        if (js.phase === 'graph' && next != null) js.enterScene(next)
      }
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
    const growing = grow.current != null && !grow.current.done
    const k = reduced ? 1 : 1 - Math.exp(-(interacting && focus < 0 ? 26 : growing ? 9 : 2.6) * dt)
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
