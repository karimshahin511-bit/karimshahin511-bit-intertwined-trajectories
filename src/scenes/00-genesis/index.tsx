import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Pet, SvgSprite } from '../../characters'
import { atmosphereCarry } from '../../engine/Atmosphere'
import { LightField, type GenesisFieldParams } from '../../engine/LightField'
import { input, subscribeGesture, subscribeKeys } from '../../engine/input'
import { getStage } from '../../engine/metrics'
import { figmaToWorld } from '../../engine/stage'
import { createTrajectoryLineMaterial, RibbonGeometry } from '../../shaders'
import { GraphWorld, defaultGraphParams, type GraphParams } from '../../graph/GraphWorld'
import { GlowPoints } from '../../graph/GlowPoints'
import { GRAPH_NODES, NODE0_FRACTION } from '../../graph/data'
import { graphView } from '../../graph/view'
import { useJourney } from '../../state/store'
import { GENESIS_STEPS, type GenesisStepId } from '../../data/journey'
import { targetFor, type GenesisTarget } from './steps'
import { GlowLayer, Ripples, dbgB, segDist } from '../kit'
import { FlightLayer, flightFx } from './flight'
import { ShapeLayer, loadGenesisShape } from './shape'
import { StoryLayer, timeFx } from './story'
import { publishHint } from './hint'

export { useGenesisHint } from './hint'
export { shapeBus, useShape } from './shape'

const DOTS: Array<[number, number, number]> = [[325, 419, 5], [776, 712, 5.5], [730, 380, 5], [848, 612, 4], [1098, 634, 5], [1430, 691, 5.5], [318, 113, 5]]
/** Seconds of stillness before a step shows its instruction (light and motion answer first; text is the last resort). */
const IDLE_HINT: Partial<Record<GenesisStepId, number>> = { '0a': 4, '0c': 6, shape: 5, look: 6, zoom: 4, crowd: 4, time: 3 }
const DRAG_TO_ADVANCE = 56
const TIP_MAX = 108
/** The drawn thread is a spring chain: rest shape = straight line from the Pet, points are plucked by the pointer. */
const ROPE_N = 16
const ROPE_K = 150
const ROPE_C = 5.5
const ROPE_COUPLE = 90
const PLUCK_REACH = 30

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
 *
 * Interaction layer: the void answers every touch with a ring of light (and breathes with it); the thread of 0c is a
 * spring chain you can pluck by sweeping the pointer through it (Left / Right strum it from the keyboard); a pluck
 * rings the void and brightens the wake. Drawing it down still advances.
 */
export function GenesisWorld() {
  const step = useJourney((s) => s.genesisStep)
  const stepRef = useRef(step)
  stepRef.current = step
  const sid = GENESIS_STEPS[step]
  const idOf = () => GENESIS_STEPS[stepRef.current]
  const live = useRef<Live>(liveFrom(targetFor(0)))
  const field = useRef<GenesisFieldParams>({ cx: 720, cy: 450, voidOpacity: 0.12, lightOpacity: 0.15, lightSize: 260, ink: '#525cb8', lightCol: '#bdcccc' })
  const params = useRef<GraphParams>({ ...defaultGraphParams(), next: null, nextScene: null, completed: [], nodeOpacity: 0, pet: { pt: null, opacity: 0 } })
  const petDrive = useRef({ x: 720, y: 450, size: 128, opacity: 0.35 })
  const clock = useRef({ step: -1, t: 0, idle: 0, dragging: false, dragDy: 0 })
  const hint = useRef(false)
  useEffect(() => () => publishHint(false), [])

  const ripples = useMemo(() => new Ripples(), [])
  const rope = useRef({
    x: new Float32Array(ROPE_N),
    y: new Float32Array(ROPE_N),
    vx: new Float32Array(ROPE_N),
    vy: new Float32Array(ROPE_N),
    init: false,
    amp: 0,
    maxAmp: 0,
    plucks: 0,
    cooldown: 0,
    glow: 0,
    px: 0,
    py: 0,
    pInit: false,
    nudge: 0,
    touchT: 0,
    lastTrail: { x: 0, y: 0 },
  })
  const tipGeo = useMemo(() => new RibbonGeometry(ROPE_N), [])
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
    const resetIdle = () => {
      clock.current.idle = 0
    }
    const offG = subscribeGesture((e) => {
      resetIdle()
      const c = clock.current
      if (e.type === 'down') {
        // the void answers every touch
        ripples.spawn(e.x, e.y, idOf() === '0a' ? 0.9 : 0.7, '#c8d0f0', 200)
        rope.current.lastTrail = { x: e.x, y: e.y }
      } else if (e.type === 'move' && Math.hypot(e.x - rope.current.lastTrail.x, e.y - rope.current.lastTrail.y) > 150) {
        ripples.spawn(e.x, e.y, 0.35, '#c8d0f0', 120, 1.1)
        rope.current.lastTrail = { x: e.x, y: e.y }
      }
      if (e.type === 'down') {
        if (idOf() === '0a' && Math.hypot(e.x - 720, e.y - 450) < 190) adv()
        else if (idOf() === '0c') c.dragging = true
        else if (idOf() === '0e' || idOf() === '0f') adv()
      } else if (e.type === 'move' && c.dragging) {
        c.dragDy = Math.max(0, e.dy)
        if (c.dragDy > DRAG_TO_ADVANCE) {
          c.dragging = false
          adv()
        }
      } else if (e.type === 'up') {
        // a plain click in the draw hit area also advances 0c (Figma: click/Enter/Space/Down)
        if (c.dragging && idOf() === '0c' && !e.moved) adv()
        c.dragging = false
        c.dragDy = 0
      }
    })
    const offK = subscribeKeys((e) => {
      if (e.type !== 'down') return
      resetIdle()
      const k = e.key
      const st = idOf()
      // keyboard twin of the pluck: Left / Right strum the thread, Enter / Space ripple the void from the Pet
      if (k === 'ArrowLeft' || k === 'ArrowRight') {
        const R = rope.current
        const dir = k === 'ArrowRight' ? 1 : -1
        for (let i = 1; i < ROPE_N; i++) R.vx[i] += dir * 260 * Math.sin((Math.PI * i) / (ROPE_N - 1))
        R.nudge = 1
        R.touchT = 0.9
      }
      if (k === 'Enter' || k === 'Space') ripples.spawn(live.current.petX, live.current.petY, 0.8, '#c8d0f0', 200)
      if (st === '0a' && (k === 'Enter' || k === 'Space')) adv()
      else if ((st === '0c' || st === '0e' || st === '0f') && (k === 'Enter' || k === 'Space' || k === 'ArrowDown')) adv()
      else if ((st === '0g' || st === '0h') && k === 'Enter') adv()
    })
    return () => {
      offG()
      offK()
    }
  }, [ripples])

  useFrame((_, dt) => {
    const st = getStage()
    const reduced = useJourney.getState().settings.reducedMotion
    const c = clock.current
    const tgt = targetFor(stepRef.current)
    const id = idOf()
    if (c.step !== stepRef.current) {
      c.step = stepRef.current
      c.t = 0
      c.idle = 0
      if (id === '0e' && !reduced) live.current.trailStart = NODE0_FRACTION // trail grows out of the pet
      if (id === '0d') loadGenesisShape() // the flight starts: the shape layers share one contour, loaded from the store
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
    const idleLimit = IDLE_HINT[id] ?? Infinity
    // the one-line hint shows briefly as each step opens, then again only after stillness
    hint.current = idleLimit < Infinity && ((c.t > 1.2 && c.t < 6.5) || c.idle > idleLimit)
    publishHint(hint.current)

    ease('petX', tgt.petX)
    ease('petY', tgt.petY)
    ease('petSize', tgt.petSize)
    ease('petOpacity', tgt.petOpacity + (id === '0a' && hint.current ? 0.07 : 0))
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
    ease('ringOpacity', tgt.ringOpacity + (id === '0a' && hint.current ? 0.35 : 0))
    ease('trailStart', tgt.trail ? 0 : NODE0_FRACTION)
    ease('trailEnd', tgt.graphOpacity > 0.5 ? 1 : NODE0_FRACTION)
    ease('trailOp', tgt.trail ? 1 : 0)

    // tip thread (0c): a spring chain you can pluck
    const wantTip = id === '0c' ? Math.min(1, c.dragDy / TIP_MAX) : 0
    const idleTip = id === '0c' && !c.dragging ? 0.12 : 0
    L.tip += (Math.max(wantTip, idleTip) - L.tip) * (1 - Math.exp(-14 * dt))
    L.tipOpacity += ((id === '0c' ? 0.9 : 0) - L.tipOpacity) * k

    const R = rope.current
    const sdt = Math.min(dt, 0.25)
    const nSub = Math.min(12, Math.max(2, Math.ceil(sdt * 90)))
    const rootX = L.petX
    const rootY = L.petY + 20
    const total = 58 + 0.9 * L.tip * TIP_MAX
    const sway = 9 * L.tip
    // pointer sweep since the last frame (segment test: a fast flick cannot skip the thread)
    if (!R.pInit) {
      R.px = input.x
      R.py = input.y
      R.pInit = true
    }
    const pdx = input.x - R.px
    const pdy = input.y - R.py
    const sweeping = (pdx * pdx + pdy * pdy) > 1 && input.seen && L.tipOpacity > 0.15
    R.amp = 0
    let peak = 0
    for (let sub = 0; sub < nSub; sub++) {
      const h = sdt / nSub
      for (let i = 0; i < ROPE_N; i++) {
        const u = i / (ROPE_N - 1)
        const bx = rootX + sway * u
        const by = rootY + total * u
        if (!R.init) {
          R.x[i] = bx
          R.y[i] = by
        }
        if (i === 0) {
          R.x[0] = rootX
          R.y[0] = rootY
          continue
        }
        const lx = i < ROPE_N - 1 ? R.x[i + 1] : R.x[i]
        const ly = i < ROPE_N - 1 ? R.y[i + 1] : R.y[i]
        let ax = (bx - R.x[i]) * ROPE_K - R.vx[i] * ROPE_C + (R.x[i - 1] + lx - 2 * R.x[i]) * ROPE_COUPLE
        let ay = (by - R.y[i]) * ROPE_K - R.vy[i] * ROPE_C + (R.y[i - 1] + ly - 2 * R.y[i]) * ROPE_COUPLE
        if (sub === 0 && sweeping && segDist(R.x[i], R.y[i], R.px, R.py, input.x, input.y) < PLUCK_REACH) {
          const fall = 1 - segDist(R.x[i], R.y[i], R.px, R.py, input.x, input.y) / PLUCK_REACH
          R.touchT = 0.9
          R.vx[i] += Math.max(-420, Math.min(420, pdx * 16)) * fall * (0.35 + 0.65 * u)
          R.vy[i] += Math.max(-420, Math.min(420, pdy * 16)) * fall * 0.4 * (0.35 + 0.65 * u)
        }
        if (reduced) {
          ax = (bx - R.x[i]) * 400 - R.vx[i] * 40
          ay = (by - R.y[i]) * 400 - R.vy[i] * 40
        }
        R.vx[i] += ax * h
        R.vy[i] += ay * h
        R.x[i] += R.vx[i] * h
        R.y[i] += R.vy[i] * h
        peak = Math.max(peak, Math.hypot(R.x[i] - bx, R.y[i] - by))
      }
      R.init = true
    }
    R.px = input.x
    R.py = input.y
    let ampMax = 0
    for (let i = 1; i < ROPE_N; i++) {
      const u = i / (ROPE_N - 1)
      ampMax = Math.max(ampMax, Math.hypot(R.x[i] - (rootX + sway * u), R.y[i] - (rootY + total * u)))
    }
    R.amp = ampMax
    R.maxAmp = Math.max(R.maxAmp, ampMax, peak)
    R.cooldown = Math.max(0, R.cooldown - dt)
    R.touchT = Math.max(0, R.touchT - dt)
    if (Math.max(ampMax, peak) > 9 && R.cooldown <= 0 && R.touchT > 0 && L.tipOpacity > 0.15) {
      // a pluck: the void answers from the point that moved most
      let bi = ROPE_N - 1
      let bd = 0
      for (let i = 1; i < ROPE_N; i++) {
        const u = i / (ROPE_N - 1)
        const d = Math.hypot(R.x[i] - (rootX + sway * u), R.y[i] - (rootY + total * u))
        if (d > bd) { bd = d; bi = i }
      }
      ripples.spawn(R.x[bi], R.y[bi], Math.min(1, 0.4 + Math.max(ampMax, peak) / 60), '#dbe6ff', 170)
      R.plucks++
      R.cooldown = 0.45
      R.glow = Math.min(1, R.glow + 0.5)
    }
    R.glow = Math.max(0, R.glow - dt * 1.2)
    R.nudge = Math.max(0, R.nudge - dt * 2)
    ripples.update(reduced ? dt * 2 : dt)
    dbgB('genesis', { ropeAmp: R.amp, ropeMaxAmp: R.maxAmp, plucks: R.plucks, ripples: ripples.total, step: stepRef.current, id })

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
    // the flight (0d, and the Pet's birth in `shape`) paints the field itself: indigo planet -> the Pet's pale blue -> the moon's amber
    if (flightFx.active && (id === '0d' || id === 'shape')) {
      f.voidOpacity = flightFx.voidOp
      f.lightOpacity = flightFx.lightOp
      f.lightSize = flightFx.lightSize
      f.cy = flightFx.cy
      f.ink = flightFx.ink
      f.lightCol = flightFx.lightCol
    } else if (timeFx.active && id === 'time') {
      // time passes through the light: warm -> cool once per day
      f.ink = timeFx.ink
      f.lightCol = timeFx.lightCol
      f.lightOpacity = timeFx.lightOp
      f.lightSize = 780
      f.voidOpacity = 0.16
    } else {
      f.ink = '#525cb8'
      f.lightCol = '#bdcccc'
    }
    atmosphereCarry.cy = f.cy
    atmosphereCarry.voidOpacity = f.voidOpacity
    atmosphereCarry.lightOpacity = f.lightOpacity
    atmosphereCarry.lightSize = f.lightSize
    atmosphereCarry.valid = true
    // the wider light breathes with touches and plucks
    const re = Math.min(1, ripples.energy)
    f.lightOpacity += 0.2 * re + 0.12 * R.glow
    f.lightSize += 90 * re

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

    const wpts: Array<{ x: number; y: number }> = []
    for (let i = 0; i < ROPE_N; i++) {
      const wp = figmaToWorld(R.x[i], R.y[i], st)
      wpts.push({ x: wp.x, y: wp.y })
    }
    tipGeo.setPoints(wpts)
    const wl = wpts[ROPE_N - 1]
    tipMat.uniforms.uHalfWidth.value = 4 + 1.5 * R.glow
    tipMat.uniforms.uCoreFrac.value = 0.45
    tipMat.uniforms.uOpacity.value = L.tipOpacity * Math.min(1, L.tip * 8 + 0.2)
    tipGlow.set(0, wl.x, -wl.y, 40 + 30 * R.glow, L.tipOpacity * (0.35 + L.tip * 0.6 + 0.4 * R.glow), '#dbe6ff')
    tipGlow.set(1, wl.x, -wl.y, 12, L.tipOpacity * (0.4 + L.tip * 0.6), '#ffffff')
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
      {sid === '0d' && <FlightLayer phase="flight" />}
      {sid === 'shape' && <FlightLayer phase="birth" />}
      {sid === 'shape' && <ShapeLayer />}
      {(sid === 'look' || sid === 'zoom' || sid === 'crowd' || sid === 'time') && <StoryLayer id={sid} />}
      <primitive object={dots.points} renderOrder={2} />
      <GraphWorld params={params} />
      <SvgSprite url="/assets/components/touch-ring-visible.svg" x={720} y={450} w={step === 0 ? 163.8 : 300} h={step === 0 ? 163.8 : 300} opacity={ringOn ? (step === 0 ? 0 : 0.55) : 0} ease={3} renderOrder={11} raster={3} />
      <Pet state="neutral" x={720} y={450} size={128} ease={0} drive={petDrive} />
      <mesh geometry={tipGeo} renderOrder={12} frustumCulled={false}>
        <primitive object={tipMat} attach="material" />
      </mesh>
      <primitive object={tipGlow.points} renderOrder={13} />
      <GlowLayer count={Ripples.CAPACITY} fill={(put) => ripples.draw(put)} renderOrder={4} />
    </>
  )
}

