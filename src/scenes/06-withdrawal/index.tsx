import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { GestureCue, HoldProgress, Pet, useFirstInputPending, type PetState } from '../../characters'
import { SCENE_META } from '../../data/journey'
import { fieldState } from '../../engine/field'
import { input, subscribeGesture, subscribeKeys } from '../../engine/input'
import { usePhysics } from '../../physics'
import { useScene } from '../api'
import { setShot, type Shot } from '../../engine/framing'
import { liveView } from '../../engine/stage'
import { setRelational } from '../../engine/relational'
import { emitNarrative } from '../../narrative/events'
import { useSceneBeats } from '../../narrative/useBeat'
import type { SceneModule, SceneProps } from '../types'
import { CircleTrace, SpeedMeter, slowness, GlowDot, RefAura, RelationalAura, clamp01, damp, smooth, useBody, useRewindRef, useStageClock, GlowLayer, Ripples, dbgB, type AuraState, type QuadState } from '../kit'

const meta = SCENE_META[5]

// Figma coordinates (centres, frame px; the exported frames sit 40px lower than the raw layer data).
const HOME = { x: 720, y: 359 }
const DONE = { x: 749, y: 359 } // consequence: Pet neutral 108.8, drifted outward
const SHRUNK = { x: 634, y: 405 } // alt (tap): Pet 83.2, curled in
const HOLD_TOTAL = 8 // acting 4s + acting-2 4s
const TAP_MAX = 0.28
const HIT = 170
/** The Pet's own body, in world units: always pressable, however close the camera is. */
const PET_R = 55
/** Seconds of breath one loop traced around the Pet is worth (about four loops bring the light back). */
const CIRCLE_S = 2

/**
 * Scene 6 · Withdrawal (Figma "Scene 1"). Press and hold the Pet (pointer or Space) to breathe: the first
 * 4 s is the inhale (acting), the next 4 s the exhale (acting-2), then a little light has returned
 * (consequence). Releasing keeps what has been breathed. A quick tap (or Enter) curls the Pet in (alt).
 *
 * Interaction layer: breathing is an instrument. The light blooms with the held breath and, on release, a ring of
 * warmth leaves the Pet sized by how long the breath was; each kept breath is remembered and can be taken back
 * (Left, or a tap in the empty space). Extra taps curl the Pet deeper and keep it curled a little longer. Its
 * shyness of the pointer relaxes as the light returns, and a slow field of motes opens out around it. If you stop
 * breathing the space closes again, very slowly.
 */
const closeUp: Shot = { zoom: 4.2, focus: 'pet' }

function Withdrawal(_props: SceneProps) {
  const api = useScene(6)
  const world = usePhysics()
  const apiRef = useRef(api)
  apiRef.current = api
  const { stage, narrate } = api
  const clock = useStageClock(stage)
  useSceneBeats(6, 'withdrawal')
  const lightAt = useRef(0)

  const pet = useBody(world, { id: 'pet', x: HOME.x, y: HOME.y, radius: 80, stiffness: 11, damping: 6.5, drag: 1.2, magnet: 0 })
  const drive = useRef({ x: HOME.x, y: HOME.y, size: 102.4, opacity: 1 })
  const aura = useRef<AuraState>({ x: HOME.x, y: HOME.y, size: 260, radius: 0.3, opacity: 0.3, fill: 0.3, ring: 0.45 })
  const petState: PetState = stage === 'consequence' ? 'neutral' : 'withdrawn'
  const [hint, setHint] = useState(false)
  const firstInput = useFirstInputPending()
  const ripples = useMemo(() => new Ripples(), [])
  const bloom = useRef<QuadState>({ x: HOME.x, y: HOME.y, w: 200, h: 200, opacity: 0 })

  const s = useRef({
    segs: [] as number[],
    holdAtPress: 0,
    curls: 0,
    altExtra: 0,
    shy: 0,
    reopen: 0,
    spawned: 0,
    farDown: null as null | { x: number; y: number; t: number }, hold: 0, holding: false, downAt: 0, heldFor: 0, idle: 0, level: 0, breath: 0, tapT: 0, tapKick: 0, done: false, shown: 'start' })

  // pointer state (holding / farDown) stays live; everything the story has built up is part of the history
  useRewindRef('s', s, { omit: ['holding', 'farDown'] })
  useRewindRef('drive', drive)
  useRewindRef('aura', aura)
  useRewindRef('bloom', bloom)

  const tap = () => {
    const a = apiRef.current
    if (a.paused || a.stage === 'consequence') return
    const st = s.current
    if (a.stage === 'alt') {
      // more small taps: the Pet curls deeper and stays curled a little longer
      st.tapKick = 1
      st.curls = Math.min(3, st.curls + 1)
      st.altExtra = Math.min(3, st.altExtra + 0.8)
      ripples.spawn(pet.pos.x, pet.pos.y, 0.2, '#8aa0c8', 90, 1)
      return
    }
    st.tapKick = 1
    st.hold = Math.max(0, st.hold - st.heldFor)
    st.idle = 0
    st.curls = 0
    st.altExtra = 0
    a.setStage('alt')
    ripples.spawn(pet.pos.x, pet.pos.y, 0.25, '#8aa0c8', 110, 1.1)
  }
  const press = () => {
    const a = apiRef.current
    if (a.paused || a.stage === 'consequence') return
    s.current.holding = true
    emitNarrative({ type: 'hold-start', beat: 'withdrawal', target: 'withdrawal-pet' })
    s.current.heldFor = 0
    s.current.holdAtPress = s.current.hold
    s.current.idle = 0
  }
  /** Take back the last kept breath. */
  const takeBack = () => {
    const a = apiRef.current
    const st = s.current
    if (a.paused || st.done || st.holding || a.stage === 'alt') return
    const seg = st.segs.pop()
    if (seg == null) return
    st.hold = Math.max(0, st.hold - seg)
    st.idle = 0
    ripples.spawn(pet.pos.x, pet.pos.y, 0.3, '#8aa0c8', 140, 1.2)
  }
  const release = () => {
    const st = s.current
    if (!st.holding) return
    st.holding = false
    const a = apiRef.current
    if (st.heldFor < TAP_MAX && (a.stage === 'start' || a.stage === 'acting') && !st.done) tap()
    else {
      if (!st.done && st.heldFor >= TAP_MAX) {
        // the light leaves with the breath: a ring as large and warm as the breath was long
        const gain = st.hold - st.holdAtPress
        if (gain > 0.2) st.segs.push(gain)
        ripples.spawn(pet.pos.x, pet.pos.y, 0.35 + 0.65 * clamp01(st.heldFor / 4), '#ffe9c0', 150 + 90 * clamp01(st.heldFor / 4), 1.9)
        st.spawned++
      }
      if (a.stage === 'acting') a.setStage('start') // "kept": progress stays, the light waits
    }
  }

  /** Loops traced around the Pet: holding yourself. Each loop gathers light, like a breath (faculty review: more gestures). */
  const trace = useMemo(() => new CircleTrace(HOME.x, HOME.y, 90, 360), [])
  const circleRef = useRef(0)
  const meter = useMemo(() => new SpeedMeter(), [])
  const traceAdd = (add: number) => {
    const a = apiRef.current
    const st = s.current
    if (add <= 0 || a.paused || st.done || a.stage === 'alt' || a.stage === 'consequence') return
    if (a.stage === 'start') a.setStage('acting')
    st.hold = Math.min(HOLD_TOTAL, st.hold + add * CIRCLE_S)
    st.idle = 0
    circleRef.current += add
    // every quarter loop leaves a small ring of warmth where the hand passed
    if (circleRef.current >= 0.25) {
      circleRef.current = 0
      ripples.spawn(pet.pos.x, pet.pos.y, 0.3, '#ffe9c0', 130, 1.4)
      st.spawned++
    }
    dbgB('circle', { turns: trace.turns, hold: st.hold })
    if (st.hold >= HOLD_TOTAL) a.setStage('consequence')
  }

  useEffect(() => {
    let down = false
    const offG = subscribeGesture((e) => {
      if (e.type === 'down') {
        down = true
        trace.cx = pet.pos.x
        trace.cy = pet.pos.y
        trace.reset()
        trace.step(e.x, e.y)
        meter.reset()
        meter.push(e.x, e.y, e.t ?? performance.now())
      } else if (e.type === 'move' && down) {
        // holding yourself is slow: a calm loop gathers its full light, a hurried one only a little
        const v = meter.push(e.x, e.y, e.t ?? performance.now())
        traceAdd(trace.step(e.x, e.y) * slowness(v))
      }
      else if (e.type === 'up') down = false
      // reach is measured on screen: in a close-up the Pet is big, and the empty space is still the edge of the frame
      const zoom = Math.max(1, liveView.zoom)
      const reach = Math.hypot(e.x - pet.pos.x, e.y - pet.pos.y) * zoom
      if (e.type === 'down' && reach <= Math.max(HIT, PET_R * zoom)) press()
      else if (e.type === 'down' && reach > Math.max(HIT, PET_R * zoom) + 90) s.current.farDown = { x: e.x, y: e.y, t: performance.now() }
      else if (e.type === 'up') {
        const f = s.current.farDown
        s.current.farDown = null
        if (f && !s.current.holding && !e.moved && performance.now() - f.t < 450) takeBack()
        release()
      }
    })
    const offK = subscribeKeys((e) => {
      if (e.key === 'Space') {
        if (e.type === 'down' && !e.repeat) press()
        else if (e.type === 'up') release()
      } else if (e.key === 'Enter' && e.type === 'down' && !e.repeat) tap()
      else if ((e.key === 'ArrowLeft' || e.key === 'Backspace') && e.type === 'down') takeBack()
    })
    return () => {
      offG()
      offK()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pet])

  // narrative + stage-bound look
  useEffect(() => {
    narrate(meta.narrative[stage] ?? meta.narrative.start)
    if (stage === 'consequence') {
      s.current.done = true
      // the Pet's own light is back (never the shared colour): commit it before the scene completes
      setRelational({ individual: 1, intensity: 0.3 })
      emitNarrative({ type: 'hold-complete', beat: 'withdrawal', target: 'withdrawal-pet' })
      api.complete()
      // then the story steps back to Graph World, where it reflects
      api.transition('graph-reveal', 3200)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, narrate])

  useEffect(() => {
    world.pointer.strength = -6e6 // a withdrawn Pet shies away from a close pointer
    world.pointer.range = 380
    return () => {
      world.pointer.strength = 0
    }
  }, [world])

  useEffect(
    () => () => {
      fieldState.dim = 0
      fieldState.energy = 0
    },
    [],
  )

  useFrame((_, dt) => {
    const a = apiRef.current
    if (a.paused || world.rewinding) return
    const st = s.current
    const reduced = a.reducedMotion
    const stg = a.stage
    const quick = reduced ? 30 : 1

    // ---- hold / breathe -------------------------------------------------------------
    if (st.holding) {
      st.heldFor += dt
      st.idle = 0
      if ((stg === 'start' || stg === 'acting') && !st.done && st.heldFor > TAP_MAX) {
        if (stg === 'start') a.setStage('acting')
        st.hold = Math.min(HOLD_TOTAL, st.hold + dt)
        if (st.hold >= HOLD_TOTAL) a.setStage('consequence')
      }
    } else if (stg === 'start') {
      st.idle += dt
    }
    if (stg === 'alt' && clock.current > 3 + st.altExtra) a.setStage('start')
    // if the breathing stops, the space closes again, very slowly
    if (!st.holding && !st.done && stg === 'start' && st.idle > 6 && st.hold > 0) st.hold = Math.max(0, st.hold - dt * 0.12)
    setHintIf(st.idle > 4 && stg === 'start' && !st.done)

    const h = st.hold
    const inhale = smooth(h / 4) // 0..1 over the first 4 s
    const exhale = smooth((h - 4) / 4)
    const breathTarget = st.done ? 0 : h <= 0 ? 0 : (st.holding ? inhale * (1 - exhale) : 0)
    st.breath = damp(st.breath, breathTarget, reduced ? 20 : 3.2, dt)
    st.level = damp(st.level, st.done ? 1 : clamp01(h / HOLD_TOTAL), 4 * quick, dt)
    const L = st.level
    // perspective (after Headspace): alone and small inside, the Pet fills half the screen; as its own light returns the
    // camera pulls back and the world opens again
    closeUp.zoom = 4.2 - 3.2 * smooth(L)
    setShot(L > 0.985 ? null : closeUp)
    // holding turns the triangle into the hexagon and restores the Pet's OWN light, progressively (released: it keeps what it has)
    lightAt.current += dt
    if (lightAt.current > 0.2 && !st.done) {
      lightAt.current = 0
      setRelational({ individual: 0.05 + 0.95 * L, intensity: 0.2 + 0.2 * L })
      if (st.holding) emitNarrative({ type: 'hold-progress', beat: 'withdrawal', target: 'withdrawal-pet', progress: clamp01(h / HOLD_TOTAL) })
    }
    st.tapKick = damp(st.tapKick, 0, 2.2, dt)

    // ---- targets ----------------------------------------------------------------------
    const alt = stg === 'alt'
    const goal = alt ? SHRUNK : { x: HOME.x + (DONE.x - HOME.x) * L, y: HOME.y }
    pet.target = goal
    pet.stiffness = alt ? 9 : 11
    // shyness: a close pointer makes the Pet draw in a little, less so as the light returns
    const pd = Math.hypot(input.x - pet.pos.x, input.y - pet.pos.y)
    const shyGoal = input.seen && !st.holding && !st.done && !alt ? smooth(1 - pd / 300) * (1 - 0.85 * L) : 0
    st.shy = damp(st.shy, shyGoal, 6, dt)
    st.reopen = damp(st.reopen, st.done ? 1 : L, 1.6, dt)
    const size = (alt ? 83.2 * (1 - 0.07 * st.curls) : 102.4 + (108.8 - 102.4) * L) * (1 - 0.1 * st.shy)
    const breathScale = reduced ? 1 : 1 + 0.12 * st.breath
    drive.current.x = pet.pos.x
    drive.current.y = pet.pos.y
    drive.current.size = damp(drive.current.size, size * breathScale, reduced ? 30 : 6, dt)
    drive.current.opacity = 1

    const A = aura.current
    A.x = pet.pos.x
    A.y = pet.pos.y
    A.size = 260
    A.radius = 0.3 + (reduced ? 0 : 0.12 * st.breath) + 0.04 * L
    const aTarget = alt ? 0.12 : 0.28 + 0.52 * L + 0.18 * st.breath
    A.opacity = damp(A.opacity, aTarget, 3, dt)
    A.fill = 0.12 + 0.2 * L
    A.ring = 0.04

    // bloom: the breath held as light on the Pet
    const B = bloom.current
    B.x = pet.pos.x
    B.y = pet.pos.y
    B.w = B.h = 150 + 230 * st.breath + 90 * L
    B.opacity = damp(B.opacity, alt ? 0 : (0.06 + 0.45 * st.breath + 0.2 * L) * 0.9, 6, dt)
    ripples.update(reduced ? dt * 2 : dt)
    world.pointer.strength = -6e6 * (1 - 0.8 * st.reopen)
    world.pointer.range = 380 * (1 - 0.4 * st.reopen)
    dbgB('withdrawal', { hold: st.hold, level: st.level, segs: st.segs.length, curls: st.curls, rings: st.spawned, ripples: ripples.total, shy: st.shy })

    fieldState.dim = damp(fieldState.dim, alt ? 0.78 : 0.7 - 0.35 * L, 2, dt)
    fieldState.energy = damp(fieldState.energy, 0.08 + 0.45 * L + 0.2 * st.breath, 2, dt)

    // pointer shy field only while the Pet is not being held
    world.pointer.active = input.seen && !st.holding && !st.done && !alt
    world.pointer.pos.x = input.x
    world.pointer.pos.y = input.y
  })

  const motes = useRef({ t: 0 })
  const fillMotes = (put: (x: number, y: number, size: number, alpha: number, color?: string) => void, dt: number) => {
    ripples.draw(put)
    const m = motes.current
    m.t += dt
    const o = s.current.reopen
    for (let i = 0; i < 14; i++) {
      // the space opening out: motes drift from the Pet outwards as the light returns
      const th = (i / 14) * Math.PI * 2 + m.t * 0.05 * (i % 2 ? 1 : -1)
      const r = 120 + (170 + 120 * ((i * 7) % 5) / 4) * o
      put(pet.pos.x + Math.cos(th) * r * 1.3, pet.pos.y + Math.sin(th) * r * 0.8, 9 + 5 * ((i * 3) % 4), 0.08 + 0.34 * o * (0.5 + 0.5 * Math.sin(m.t * 0.7 + i)), '#fff2d6')
    }
  }

  const hintRef = useRef(false)
  const setHintIf = (v: boolean) => {
    if (hintRef.current !== v) {
      hintRef.current = v
      setHint(v)
    }
  }

  return (
    <>
      <GlowDot state={bloom} renderOrder={4} />
      <GlowLayer count={Ripples.CAPACITY + 14} fill={(put, dt) => fillMotes(put, dt)} renderOrder={4} />
      <RelationalAura pet={() => pet.pos} size={260} />
      <RefAura state={aura} />
      <HoldProgress at={() => HOME} progress={() => (s.current.done ? 1 : s.current.hold / HOLD_TOTAL)} visible={() => (!s.current.done && (s.current.hold > 0 || s.current.holding) ? 1 : 0)} size={200} />
      <GestureCue gesture="hold" at={HOME} on={(stage === 'start' && (hint || firstInput) && s.current.segs.length === 0) || (stage === 'acting' && hint && s.current.segs.length === 0)} />
      {/* after a first breath, the other way to gather light: trace loops around yourself */}
      <GestureCue gesture="circle" at={HOME} size={420} on={(stage === 'start' || stage === 'acting') && hint && s.current.segs.length > 0} />
      <Pet drive={drive} size={102.4} x={HOME.x} y={HOME.y} state={petState} />
    </>
  )
}

const mod: SceneModule = { id: 6, title: meta.title, figmaScene: meta.figmaScene, minDwellMs: meta.minDwellMs, Component: Withdrawal }
export default mod
