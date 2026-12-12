import { Atmosphere } from '../../engine/Atmosphere'
import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { create } from 'zustand'
import { Partner, Pet } from '../../characters'
import { SoulFlight } from '../../motion/flight'
import { subscribeGesture, subscribeKeys, subscribePinch } from '../../engine/input'
import { GlowLayer, Ripples, dbgB } from '../kit'
import { GraphWorld, defaultGraphParams, type GraphParams } from '../../graph/GraphWorld'
import { GRAPH_NODES, REGIONS, SYMBOL } from '../../graph/data'
import { graphView } from '../../graph/view'
import { useJourney } from '../../state/store'
import { beginBeat, endBeat } from '../../narrative/useBeat'
import { RelationalAura } from '../kit'

/** Final Reveal (Figma 9b Close, 9c Pullback, 9d Whole graph). */
const smoothstep01 = (v: number) => {
  const x = Math.min(1, Math.max(0, v))
  return x * x * (3 - 2 * x)
}

export const REVEAL_STEPS = ['close', 'pullback', 'whole'] as const
export const useReveal = create<{ step: number; set(n: number): void }>()((set) => ({ step: 0, set: (step) => set({ step }) }))

const END = GRAPH_NODES[8]
/** The whole chart in one view (it reads left to right: fit its width, with a margin). */
const WHOLE_S = Math.min(1.2, 1240 / SYMBOL.w)
const TARGETS = [
  { s: 4.4, fx: END.x, fy: END.y, ax: 720, ay: 500, chars: 1, heads: 0, ink: 0.62, region: 0.5, auto: 12.5 },
  { s: 1.5, fx: END.x, fy: END.y, ax: 720, ay: 519, chars: 0, heads: 1, ink: 0.85, region: 0.8, auto: 4.5 },
  { s: WHOLE_S, fx: SYMBOL.cx, fy: SYMBOL.cy, ax: 720, ay: 450, chars: 0, heads: 1, ink: 1, region: 1, auto: null },
] as const

/** Explorable whole graph (step 2): symbol-space view limits and the glow of the nine scenes. */
const VIEW = { sMin: Math.min(0.2, WHOLE_S * 0.8), sMax: 2.4, fxMin: SYMBOL.x0 - 40, fxMax: SYMBOL.x1 + 40, fyMin: SYMBOL.y0 - 100, fyMax: SYMBOL.y1 + 100 }
const clampN = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
const NODE_COLORS = ['#dbe6ff', '#dbe6ff', '#dbe6ff', '#dbe6ff', '#c9bdf2', '#a9c7e8', '#ffe2b0', '#ffe2b0', '#fff2d6']

/**
 * Final Reveal. Steps 0 and 1 are the authored close and pull-back. At the whole graph (step 2) it becomes
 * explorable: drag to travel the graph with inertia (a rubber band at its edges), +/- or the wheel to zoom, arrow
 * keys to travel, 1-9 to fly to a scene, a tap on a scene to fly to it and a tap on empty space to pull back to the
 * whole. Each of the nine scenes lights as the view passes it (and rings once, the first time), and stays faintly
 * remembered.
 */
export function RevealWorld() {
  const step = useReveal((s) => s.step)
  // the NO ending: the Pet alone with its recovered own light, no partner
  const peaceful = useJourney((s) => s.choice) === 'no'
  const peacefulRef = useRef(peaceful)
  peacefulRef.current = peaceful
  const stepRef = useRef(step)
  stepRef.current = step
  const params = useRef<GraphParams>({ ...defaultGraphParams(), reached: [...REGIONS], next: null, completed: [1, 2, 3, 4, 5, 6, 7, 8, 9], nextScene: null })
  const ripples = useMemo(() => new Ripples(), [])
  const ex = useRef({
    // the step-2 target, mutated by exploring
    s: WHOLE_S,
    fx: SYMBOL.cx,
    fy: SYMBOL.cy,
    vx: 0,
    vy: 0,
    dragging: false,
    lastX: 0,
    lastY: 0,
    lastT: 0,
    moved: false,
    lit: new Float32Array(9),
    seen: new Uint8Array(9),
    rings: 0,
    pos: GRAPH_NODES.map(() => ({ x: 0, y: 0 })),
    flights: 0,
  })
  useEffect(() => {
    beginBeat(peaceful ? 'ending-peaceful' : 'ending-positive', false)
    return () => endBeat(peaceful ? 'ending-peaceful' : 'ending-positive', true)
  }, [peaceful])
  const flight = useMemo(() => new SoulFlight({ a: { x: 627, y: 454 }, b: { x: 811, y: 451 } }), [])
  const reach = useRef(0)
  const dPet = useRef({ x: 627, y: 760, size: 150, opacity: 1 })
  const dPartner = useRef({ x: 811, y: 760, size: 150, opacity: 1 })
  const live = useRef({ s: 4.4, fx: END.x, fy: END.y, ax: 720, ay: 500, chars: 1, heads: 0, ink: 0.62, region: 0.5, t: 0, last: -1 })

  useEffect(() => {
    useReveal.getState().set(0)
    Object.assign(graphView, { s: 4.4, fx: END.x, fy: END.y, ax: 720, ay: 500, opacity: 1 })
    const E = ex.current
    const reset = () => Object.assign(E, { s: WHOLE_S, fx: SYMBOL.cx, fy: SYMBOL.cy, vx: 0, vy: 0, dragging: false })
    reset()
    const exploring = () => useReveal.getState().step === 2
    const flyTo = (i: number) => {
      const n = GRAPH_NODES[i]
      E.fx = n.x
      E.fy = n.y
      E.s = 1.15
      E.vx = E.vy = 0
      E.flights++
    }
    const zoom = (f: number) => {
      E.s = clampN(E.s * f, VIEW.sMin, VIEW.sMax)
    }
    const offK = subscribeKeys((e) => {
      if (e.type !== 'down') return
      const cur = useReveal.getState().step
      if (cur < 2 && (e.key === 'Enter' || e.key === 'Space' || e.key === 'ArrowRight')) useReveal.getState().set(cur + 1)
      else if (cur === 2) {
        const kick = 520 / Math.max(0.2, E.s) // a key nudge is a small fling: it travels with inertia
        if (e.key === 'ArrowLeft') E.vx -= kick
        else if (e.key === 'ArrowRight') E.vx += kick
        else if (e.key === 'ArrowUp') E.vy -= kick
        else if (e.key === 'ArrowDown') E.vy += kick
        else if (e.key === '+' || e.key === '=') zoom(1.35)
        else if (e.key === '-' || e.key === '_') zoom(1 / 1.35)
        else if (e.key === 'Home' || e.key === '0') reset()
        else if (e.key >= '1' && e.key <= '9') flyTo(Number(e.key) - 1)
      }
    })
    const offG = subscribeGesture((e) => {
      if (useReveal.getState().step === 0) {
        if (e.type === 'down') reach.current = 1
        else if (e.type === 'up') reach.current = 0
      }
      if (!exploring()) return
      const now = performance.now()
      if (e.type === 'down') {
        E.dragging = true
        E.moved = false
        E.lastX = e.x
        E.lastY = e.y
        E.lastT = now
        E.vx = E.vy = 0
      } else if (e.type === 'move' && E.dragging) {
        const dx = e.x - E.lastX
        const dy = e.y - E.lastY
        if (e.moved) E.moved = true
        if (E.moved) {
          // 1:1 with the pointer while it is down
          const ls = live.current.s
          E.fx = E.fx - dx / ls
          E.fy = E.fy - dy / ls
          const dt = Math.max(0.004, (now - E.lastT) / 1000)
          E.vx += (-dx / ls / dt - E.vx) * 0.35
          E.vy += (-dy / ls / dt - E.vy) * 0.35
        }
        E.lastX = e.x
        E.lastY = e.y
        E.lastT = now
      } else if (e.type === 'up' && E.dragging) {
        E.dragging = false
        if (now - E.lastT > 90) E.vx = E.vy = 0 // stopped before letting go
        if (!E.moved) {
          // a tap: fly to the scene under it, or pull back to the whole
          let hit = -1
          let best = 48
          GRAPH_NODES.forEach((_n, i) => {
            const d = Math.hypot(e.x - E.pos[i].x, e.y - E.pos[i].y)
            if (d < best) { best = d; hit = i }
          })
          if (hit >= 0) flyTo(hit)
          else if (E.s > 0.6) reset()
        }
      }
    })
    const onWheel = (ev: WheelEvent) => {
      if (!exploring()) return
      zoom(Math.exp(-ev.deltaY * 0.0014))
    }
    window.addEventListener('wheel', onWheel, { passive: true })
    // two-finger pinch zooms (and travels with the midpoint) while exploring
    const offP = subscribePinch((e) => {
      if (!exploring()) return
      if (e.type === 'start') E.dragging = false
      else if (e.type === 'move') {
        zoom(e.scale)
        E.fx -= e.dx / Math.max(0.2, live.current.s)
        E.fy -= e.dy / Math.max(0.2, live.current.s)
      }
    })
    return () => {
      offK()
      offG()
      offP()
      window.removeEventListener('wheel', onWheel)
    }
  }, [])

  useFrame((_, dt) => {
    const L = live.current
    const E = ex.current
    const T0 = TARGETS[stepRef.current]
    const T: { s: number; fx: number; fy: number; ax: number; ay: number; chars: number; heads: number; ink: number; region: number; auto: number | null } = { ...T0 }
    if (stepRef.current === 2) {
      T.s = E.s
      T.fx = E.fx
      T.fy = E.fy
    }
    if (L.last !== stepRef.current) {
      L.last = stepRef.current
      L.t = 0
    }
    if (!useJourney.getState().paused) L.t += dt
    if (T.auto != null && L.t > T.auto && stepRef.current < 2 && (stepRef.current > 0 || peacefulRef.current || flight.u >= 1 || L.t > T.auto + 20)) useReveal.getState().set(stepRef.current + 1)
    const reduced = useJourney.getState().settings.reducedMotion
    let k = reduced ? 1 : 1 - Math.exp(-1.3 * dt)
    if (stepRef.current === 2 && L.t > 1.5) {
      // exploring: inertia, rubber band, and the view follows its target quickly (1:1 while the pointer is down)
      const paused = useJourney.getState().paused
      const h = paused ? 0 : Math.min(dt, 0.05)
      if (!E.dragging) {
        E.fx += E.vx * h
        E.fy += E.vy * h
        const f = Math.exp(-3.4 * h)
        E.vx *= f
        E.vy *= f
        const cx = clampN(E.fx, VIEW.fxMin, VIEW.fxMax)
        const cy = clampN(E.fy, VIEW.fyMin, VIEW.fyMax)
        E.vx += (cx - E.fx) * 26 * h
        E.vy += (cy - E.fy) * 26 * h
        E.fx += (cx - E.fx) * Math.min(1, 7 * h)
        E.fy += (cy - E.fy) * Math.min(1, 7 * h)
        if (Math.hypot(E.vx, E.vy) * E.s < 2) E.vx = E.vy = 0
      } else {
        E.fx = clampN(E.fx, VIEW.fxMin - 60, VIEW.fxMax + 60)
        E.fy = clampN(E.fy, VIEW.fyMin - 60, VIEW.fyMax + 60)
      }
      T.s = E.s
      T.fx = E.fx
      T.fy = E.fy
      k = reduced ? 1 : E.dragging ? 1 : 1 - Math.exp(-9 * dt)
    }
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
    p.other = { pt: { x: END.x, y: END.y }, opacity: peacefulRef.current ? 0 : L.heads, color: '#ffb559', core: '#fff2d6' }
    p.partnerOpacity = peacefulRef.current ? 0 : 1
    p.nodeOpacity = L.heads
    p.lineOpacity = L.ink
    p.regionOpacity = L.region

    // ---- the nine scenes light as the view passes them ------------------------------------------------
    const open = stepRef.current === 2 && L.t > 1.5
    GRAPH_NODES.forEach((n, i) => {
      const sx = L.ax + L.s * (n.x - L.fx)
      const sy = L.ay + L.s * (n.y - L.fy)
      E.pos[i].x = sx
      E.pos[i].y = sy
      const d = Math.hypot(sx - 720, sy - 450)
      const prox = open ? smoothstep01(1 - d / 190) : 0
      E.lit[i] = Math.max(prox, E.lit[i] - dt * 0.6)
      if (prox > 0.8 && !E.seen[i]) {
        E.seen[i] = 1
        E.rings++
        ripples.spawn(sx, sy, 0.6, NODE_COLORS[i], 120, 1.6)
      }
    })
    ripples.update(dt)
    if (stepRef.current === 0 && !useJourney.getState().paused && !peacefulRef.current) {
      const st = flight.update(dt, reach.current, reduced)
      dPet.current.x = st.a.x
      dPet.current.y = st.a.y
      dPartner.current.x = st.b.x
      dPartner.current.y = st.b.y
    }
    const fs = flight.state
    dbgB('reveal', { whole: WHOLE_S, flight: { u: fs.u, r: fs.r, dist: fs.dist, phase: fs.phase, k: fs.k }, step: stepRef.current, s: L.s, fx: L.fx, fy: L.fy, seen: Array.from(E.seen).reduce((a, b) => a + b, 0), rings: E.rings, vx: E.vx, flights: E.flights, open, pos: E.pos.map((q) => [q.x, q.y]) })
  })

  const fillNodes = (put: (x: number, y: number, size: number, alpha: number, color?: string) => void) => {
    const E = ex.current
    ripples.draw(put)
    if (stepRef.current === 0 && !peacefulRef.current) {
      const fl = flight
      const n = fl.trailA.length
      for (let i = 0; i < n; i += 2) {
        const f = (i / n) ** 2
        put(fl.trailA[i].x, fl.trailA[i].y, 7 + 12 * f, 0.5 * f, '#a9c7e8')
        put(fl.trailB[i].x, fl.trailB[i].y, 7 + 12 * f, 0.5 * f, '#f2c27a')
      }
      // the link between the pair brightens with the phase lock
      const st = fl.state
      const lock = st.r * st.r
      for (let i = 1; i < 6; i++) {
        const q = i / 6
        put(st.a.x + (st.b.x - st.a.x) * q, st.a.y + (st.b.y - st.a.y) * q, 14 + 22 * lock, 0.04 + 0.34 * lock * Math.sin(q * Math.PI), '#fff2d6')
      }
      put(st.a.x, st.a.y, 330, 0.18, '#a9c7e8')
      put(st.b.x, st.b.y, 330, 0.18, '#f2c27a')
    }
    for (let i = 0; i < 9; i++) {
      const lit = E.lit[i]
      const mem = E.seen[i] ? 0.22 : 0
      const a = Math.max(lit, mem) * (stepRef.current === 2 ? 1 : 0)
      put(E.pos[i].x, E.pos[i].y, 22 + 70 * lit, 0.12 + 0.7 * a, NODE_COLORS[i])
    }
  }

  return (
    <>
      <Atmosphere light={0.05} size={560} voidOpacity={0.14} />
      <GraphWorld params={params} />
      <GlowLayer count={Ripples.CAPACITY + 9 + 64} fill={fillNodes} renderOrder={6} />
      {step === 0 && !peaceful && (
        <>
          <Pet state="neutral" drive={dPet} size={150} />
          <Partner state="default" drive={dPartner} size={150} />
        </>
      )}
      {step === 0 && peaceful && (
        <>
          <RelationalAura pet={() => ({ x: 720, y: 450 })} size={220} />
          <Pet state="neutral" x={720} y={450} size={170} />
        </>
      )}
    </>
  )
}
