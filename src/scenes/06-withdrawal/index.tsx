import { useEffect, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { Pet, TouchRing, type PetState } from '../../characters'
import { SCENE_META } from '../../data/journey'
import { fieldState } from '../../engine/field'
import { input, subscribeGesture, subscribeKeys } from '../../engine/input'
import { usePhysics } from '../../physics'
import { useScene } from '../api'
import type { SceneModule, SceneProps } from '../types'
import { RefAura, clamp01, damp, smooth, useBody, useStageClock, type AuraState } from '../kit'

const meta = SCENE_META[5]

// Figma coordinates (centres, frame px; the exported frames sit 40px lower than the raw layer data).
const HOME = { x: 720, y: 359 }
const DONE = { x: 749, y: 359 } // consequence: Pet neutral 108.8, drifted outward
const SHRUNK = { x: 634, y: 405 } // alt (tap): Pet 83.2, curled in
const HOLD_TOTAL = 8 // acting 4s + acting-2 4s
const TAP_MAX = 0.28
const HIT = 170

/**
 * Scene 6 · Withdrawal (Figma "Scene 1"). Press and hold the Pet (pointer or Space) to breathe: the first
 * 4 s is the inhale (acting), the next 4 s the exhale (acting-2), then a little light has returned
 * (consequence). Releasing keeps what has been breathed. A quick tap (or Enter) curls the Pet in (alt).
 */
function Withdrawal(_props: SceneProps) {
  const api = useScene(6)
  const world = usePhysics()
  const apiRef = useRef(api)
  apiRef.current = api
  const { stage, narrate } = api
  const clock = useStageClock(stage)

  const pet = useBody(world, { id: 'pet', x: HOME.x, y: HOME.y, radius: 80, stiffness: 11, damping: 6.5, drag: 1.2 })
  const drive = useRef({ x: HOME.x, y: HOME.y, size: 102.4, opacity: 1 })
  const aura = useRef<AuraState>({ x: HOME.x, y: HOME.y, size: 260, radius: 0.3, opacity: 0.3, fill: 0.3, ring: 0.45 })
  const petState: PetState = stage === 'consequence' ? 'neutral' : 'withdrawn'
  const [hint, setHint] = useState(false)

  const s = useRef({ hold: 0, holding: false, downAt: 0, heldFor: 0, idle: 0, level: 0, breath: 0, tapT: 0, tapKick: 0, done: false, shown: 'start' })

  const tap = () => {
    const a = apiRef.current
    if (a.paused || a.stage === 'consequence' || a.stage === 'alt') return
    s.current.tapKick = 1
    s.current.hold = Math.max(0, s.current.hold - s.current.heldFor)
    s.current.idle = 0
    a.setStage('alt')
  }
  const press = () => {
    const a = apiRef.current
    if (a.paused || a.stage === 'consequence') return
    s.current.holding = true
    s.current.heldFor = 0
    s.current.idle = 0
  }
  const release = () => {
    const st = s.current
    if (!st.holding) return
    st.holding = false
    const a = apiRef.current
    if (st.heldFor < TAP_MAX && (a.stage === 'start' || a.stage === 'acting') && !st.done) tap()
    else if (a.stage === 'acting') a.setStage('start') // "kept": progress stays, the light waits
  }

  useEffect(() => {
    const offG = subscribeGesture((e) => {
      if (e.type === 'down' && Math.hypot(e.x - pet.pos.x, e.y - pet.pos.y) <= HIT) press()
      else if (e.type === 'up') release()
    })
    const offK = subscribeKeys((e) => {
      if (e.key === 'Space') {
        if (e.type === 'down' && !e.repeat) press()
        else if (e.type === 'up') release()
      } else if (e.key === 'Enter' && e.type === 'down' && !e.repeat) tap()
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
      api.complete()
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
    if (a.paused) return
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
    if (stg === 'alt' && clock.current > 3) a.setStage('start')
    setHintIf(st.idle > 4 && stg === 'start' && !st.done)

    const h = st.hold
    const inhale = smooth(h / 4) // 0..1 over the first 4 s
    const exhale = smooth((h - 4) / 4)
    const breathTarget = st.done ? 0 : h <= 0 ? 0 : (st.holding ? inhale * (1 - exhale) : 0)
    st.breath = damp(st.breath, breathTarget, reduced ? 20 : 3.2, dt)
    st.level = damp(st.level, st.done ? 1 : clamp01(h / HOLD_TOTAL), 4 * quick, dt)
    const L = st.level
    st.tapKick = damp(st.tapKick, 0, 2.2, dt)

    // ---- targets ----------------------------------------------------------------------
    const alt = stg === 'alt'
    const goal = alt ? SHRUNK : { x: HOME.x + (DONE.x - HOME.x) * L, y: HOME.y }
    pet.target = goal
    pet.stiffness = alt ? 9 : 11
    const size = alt ? 83.2 : 102.4 + (108.8 - 102.4) * L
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

    fieldState.dim = damp(fieldState.dim, alt ? 0.78 : 0.7 - 0.35 * L, 2, dt)
    fieldState.energy = damp(fieldState.energy, 0.08 + 0.45 * L + 0.2 * st.breath, 2, dt)

    // pointer shy field only while the Pet is not being held
    world.pointer.active = input.seen && !st.holding && !st.done && !alt
    world.pointer.pos.x = input.x
    world.pointer.pos.y = input.y
  })

  const hintRef = useRef(false)
  const setHintIf = (v: boolean) => {
    if (hintRef.current !== v) {
      hintRef.current = v
      setHint(v)
    }
  }

  return (
    <>
      <RefAura state={aura} />
      <TouchRing x={HOME.x} y={HOME.y} size={176} opacity={stage === 'start' || stage === 'acting' ? (hint ? 0.7 : 0.35) : 0} pulse={hint} faded={!hint} />
      <Pet drive={drive} size={102.4} x={HOME.x} y={HOME.y} state={petState} />
    </>
  )
}

const mod: SceneModule = { id: 6, title: meta.title, figmaScene: meta.figmaScene, minDwellMs: meta.minDwellMs, Component: Withdrawal }
export default mod
