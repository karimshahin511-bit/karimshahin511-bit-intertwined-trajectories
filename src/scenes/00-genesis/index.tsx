import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Pet, SvgSprite } from '../../characters'
import { LightField, type GenesisFieldParams } from '../../engine/LightField'
import { subscribeGesture, subscribeKeys } from '../../engine/input'
import { getStage } from '../../engine/metrics'
import { figmaToWorld } from '../../engine/stage'
import { createTrajectoryLineMaterial, RibbonGeometry } from '../../shaders'
import { GraphWorld, defaultGraphParams, type GraphParams } from '../../graph/GraphWorld'
import { GlowPoints } from '../../graph/GlowPoints'
import { GRAPH_NODES, NODE0_FRACTION } from '../../graph/data'
import { graphView } from '../../graph/view'
import { LAST_GENESIS, useJourney } from '../../state/store'
import { GENESIS_TARGETS, type GenesisTarget } from './steps'
import { create } from 'zustand'

const DOTS: Array<[number, number, number]> = [[325, 419, 5], [776, 712, 5.5], [730, 380, 5], [848, 612, 4], [1098, 634, 5], [1430, 691, 5.5], [318, 113, 5]]
const IDLE_HINT_0A = 5
const IDLE_HINT_0C = 9
const DRAG_TO_ADVANCE = 56
const TIP_MAX = 108

/** Smoothed numeric state the director animates toward GENESIS_TARGETS[step]. */
interface Live extends Omit<GenesisTarget, 'trail' | 'other' | 'auto'> {
  trailStart: number
  trailEnd: number
  trailOp: number
  otherX: number
  otherY: number
  tip: number
  tipOpacity: number
}

const liveFrom = (t: GenesisTarget): Live => ({
  ...t,
  trailStart: t.trail ? 0 : NODE0_FRACTION,
  trailEnd: NODE0_FRACTION,
  trailOp: t.trail ? 1 : 0,
  otherX: t.other.x,
  otherY: t.other.y,
  tip: 0,
  tipOpacity: 0,
})

const NODE0 = GRAPH_NODES[0]

/**
 * Genesis 0a-0h. A director eases one set of continuous values (pet, light, void, trail, graph pull-back)
 * toward per-step targets (steps.ts); the store's genesisStep selects the target. Interactions:
 * 0a touch/Enter/Space -> 0b; 0c drag down / Down / Enter / Space -> 0d; 0d,0e also accept input;
 * all other steps advance on timers (motion.json). Skip intro / Esc is handled by the UI layer.
 */
export function GenesisWorld() {
  const step = useJourney((s) => s.genesisStep)
  const stepRef = useRef(step)
  stepRef.current = step
  const live = useRef<Live>(liveFrom(GENESIS_TARGETS[0]))
  const field = useRef<GenesisFieldParams>({ cx: 720, cy: 450, voidOpacity: 0.12, lightOpacity: 0.15, lightSize: 260 })
  const params = useRef<GraphParams>({ ...defaultGraphParams(), next: null, nextScene: null, completed: [], nodeOpacity: 0, pet: { pt: null, opacity: 0 } })
  const petDrive = useRef({ x: 720, y: 450, size: 128, opacity: 0.35 })
  const clock = useRef({ step: -1, t: 0, idle: 0, dragging: false, dragDy: 0 })
  const hint = useRef(false)
  useEffect(() => () => publishHint(false), [])

  const tipGeo = useMemo(() => new RibbonGeometry(2), [])
  const tipMat = useMemo(() => createTrajectoryLineMaterial({ color: '#ffffff', glow: '#dbe6ff' }), [])
  const tipGlow = useMemo(() => new GlowPoints(2, 1), [])
  const dots = useMemo(() => new GlowPoints(DOTS.length, 0.5), [])
  useEffect(
    () => () => {
      tipGeo.dispose()
      tipMat.dispose()
      tipGlow.dispose()
      dots.dispose()
    },
    [tipGeo, tipMat, tipGlow, dots],
  )

  // reset graphView to the genesis anchor on mount
  useEffect(() => {
    graphView.fx = NODE0.x
    graphView.fy = NODE0.y
    graphView.s = 2
    graphView.ax = 720
    graphView.ay = 450
    graphView.opacity = 1
  }, [])

  // input
  useEffect(() => {
    const adv = () => useJourney.getState().advanceGenesis()
    const s = () => stepRef.current
    const resetIdle = () => {
      clock.current.idle = 0
    }
    const offG = subscribeGesture((e) => {
      resetIdle()
      const c = clock.current
      if (e.type === 'down') {
        if (s() === 0 && Math.hypot(e.x - 720, e.y - 450) < 190) adv()
        else if (s() === 2) c.dragging = true
        else if (s() === 3 || s() === 4) adv()
      } else if (e.type === 'move' && c.dragging) {
        c.dragDy = Math.max(0, e.dy)
        if (c.dragDy > DRAG_TO_ADVANCE) {
          c.dragging = false
          adv()
        }
      } else if (e.type === 'up') {
        // a plain click in the draw hit area also advances 0c (Figma: click/Enter/Space/Down)
        if (c.dragging && s() === 2 && !e.moved) adv()
        c.dragging = false
        c.dragDy = 0
      }
    })
    const offK = subscribeKeys((e) => {
      if (e.type !== 'down') return
      resetIdle()
      const k = e.key
      const st = s()
      if (st === 0 && (k === 'Enter' || k === 'Space')) adv()
      else if ((st === 2 || st === 3 || st === 4) && (k === 'Enter' || k === 'Space' || k === 'ArrowDown')) adv()
      else if (st === 6 && k === 'Enter') adv()
      else if (st === 7 && k === 'Enter') adv()
    })
    return () => {
      offG()
      offK()
    }
  }, [])

  useFrame((_, dt) => {
    const st = getStage()
    const reduced = useJourney.getState().settings.reducedMotion
    const c = clock.current
    const tgt = GENESIS_TARGETS[Math.min(stepRef.current, LAST_GENESIS)]
    if (c.step !== stepRef.current) {
      c.step = stepRef.current
      c.t = 0
      c.idle = 0
      if (c.step === 3 && !reduced) live.current.trailStart = NODE0_FRACTION // trail grows out of the pet
    }
    c.t += dt
    c.idle += dt
    const L = live.current
    const rate = reduced ? 14 : 3.2 / Math.max(0.35, tgt.settle)
    const k = 1 - Math.exp(-rate * dt)
    const ease = (key: keyof Live, to: number) => ((L[key] as number) += (to - (L[key] as number)) * k)

    // timers
    if (tgt.auto != null && c.t >= tgt.auto) {
      c.t = -1e6
      useJourney.getState().advanceGenesis()
    }
    const idleLimit = stepRef.current === 0 ? IDLE_HINT_0A : stepRef.current === 2 ? IDLE_HINT_0C : Infinity
    hint.current = c.idle > idleLimit
    publishHint(hint.current)

    ease('petX', tgt.petX)
    ease('petY', tgt.petY)
    ease('petSize', tgt.petSize)
    ease('petOpacity', tgt.petOpacity + (stepRef.current === 0 && hint.current ? 0.07 : 0))
    ease('voidOpacity', tgt.voidOpacity)
    ease('lightOpacity', tgt.lightOpacity)
    ease('lightSize', tgt.lightSize)
    ease('lightY', tgt.lightY)
    ease('scale', tgt.scale)
    ease('graphOpacity', tgt.graphOpacity)
    ease('headOpacity', tgt.headOpacity)
    ease('otherOpacity', tgt.otherOpacity)
    ease('otherX', tgt.other.x)
    ease('otherY', tgt.other.y)
    ease('dots', tgt.dots)
    ease('ringOpacity', tgt.ringOpacity + (stepRef.current === 0 && hint.current ? 0.35 : 0))
    ease('trailStart', tgt.trail ? 0 : NODE0_FRACTION)
    ease('trailEnd', tgt.graphOpacity > 0.5 ? 1 : NODE0_FRACTION)
    ease('trailOp', tgt.trail ? 1 : 0)

    // tip thread (0c)
    const wantTip = stepRef.current === 2 ? Math.min(1, c.dragDy / TIP_MAX) : stepRef.current === 3 ? 0 : 0
    const idleTip = stepRef.current === 2 && !c.dragging ? 0.12 : 0
    L.tip += (Math.max(wantTip, idleTip) - L.tip) * (1 - Math.exp(-14 * dt))
    L.tipOpacity += ((stepRef.current === 2 ? 0.9 : 0) - L.tipOpacity) * k

    const pd = petDrive.current
    pd.x = L.petX
    pd.y = L.petY
    pd.size = L.petSize
    pd.opacity = L.petOpacity
    // field
    const f = field.current
    f.cx = 720
    f.cy = L.lightY
    f.voidOpacity = L.voidOpacity
    f.lightOpacity = L.lightOpacity
    f.lightSize = L.lightSize

    // graph view: anchor node 0 at the pet (head) position
    graphView.s = L.scale
    graphView.ax = L.petX
    graphView.ay = L.petY
    graphView.fx = NODE0.x
    graphView.fy = NODE0.y
    graphView.opacity = 1
    const p = params.current
    p.partnerOpacity = L.graphOpacity
    p.dustOpacity = L.graphOpacity
    p.regionOpacity = 0
    p.nodeOpacity = 0
    p.petStart = Math.min(L.trailStart, NODE0_FRACTION)
    p.petEnd = L.trailEnd
    p.lineOpacity = L.trailOp
    p.pet = { pt: { x: NODE0.x, y: NODE0.y }, opacity: L.headOpacity }
    p.other = { pt: { x: L.otherX, y: L.otherY }, opacity: L.otherOpacity * 0.9, color: '#7a70d6', core: '#e5e0ff' }
    p.headBoost = 1

    // tip ribbon + glow (world coords)
    const w0 = figmaToWorld(L.petX, L.petY, st)
    const len = L.tip * TIP_MAX
    const ex = w0.x + 9 * L.tip
    const ey = w0.y - len - 22 * (L.tip > 0 ? 1 : 0)
    tipGeo.setPoints([{ x: w0.x, y: w0.y - 20 }, { x: ex, y: ey }])
    tipMat.uniforms.uHalfWidth.value = 4
    tipMat.uniforms.uCoreFrac.value = 0.45
    tipMat.uniforms.uOpacity.value = L.tipOpacity * Math.min(1, L.tip * 8)
    tipGlow.set(0, ex, -ey, 40, L.tipOpacity * (0.35 + L.tip * 0.6), '#dbe6ff')
    tipGlow.set(1, ex, -ey, 12, L.tipOpacity * (0.4 + L.tip * 0.6), '#ffffff')
    tipGlow.commit(st.scale * 1)
    // fixed dust dots
    DOTS.forEach(([x, y, r], i) => {
      const w = figmaToWorld(x, y, st)
      dots.set(i, w.x, -w.y, r * 2, 0.32 * L.dots, '#c8d0f0')
    })
    dots.commit(st.scale)
  })

  const ringOn = step <= 1
  return (
    <>
      <LightField mode="genesis" genesis={field} />
      <primitive object={dots.points} renderOrder={2} />
      <GraphWorld params={params} />
      <SvgSprite url="/assets/components/touch-ring-visible.svg" x={720} y={450} w={step === 0 ? 163.8 : 300} h={step === 0 ? 163.8 : 300} opacity={ringOn ? (step === 0 ? 0 : 0.55) : 0} ease={3} renderOrder={11} raster={3} />
      <Pet state="neutral" x={720} y={450} size={128} ease={0} drive={petDrive} />
      <mesh geometry={tipGeo} renderOrder={12} frustumCulled={false}>
        <primitive object={tipMat} attach="material" />
      </mesh>
      <primitive object={tipGlow.points} renderOrder={13} />
    </>
  )
}

/** Idle-hint visibility for the DOM (instruction text), written from the frame loop only on change. */
export const useGenesisHint = create<{ hint: boolean }>()(() => ({ hint: false }))
const publishHint = (v: boolean) => {
  if (useGenesisHint.getState().hint !== v) useGenesisHint.setState({ hint: v })
}
