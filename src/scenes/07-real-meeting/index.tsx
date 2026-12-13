import { useEffect, useMemo, useRef, useState } from 'react'
import { useSceneBeats } from '../../narrative/useBeat'
import { setAnxiety } from '../../engine/relational'
import { useFrame } from '@react-three/fiber'
import { GestureCue, Partner, Pet, useDraggableBody, useFirstInputPending, type PartnerState, type PetState } from '../../characters'
import { SCENE_META } from '../../data/journey'
import { fieldState } from '../../engine/field'
import { subscribeGesture, subscribeKeys } from '../../engine/input'
import { usePhysics } from '../../physics'
import type { StageVariant } from '../../state/store'
import { useScene } from '../api'
import { setShot } from '../../engine/framing'
import { figmaToWorld, liveView, worldToScreen } from '../../engine/stage'
import { getStage } from '../../engine/metrics'
import type { SceneModule, SceneProps } from '../types'
import { sound } from '../../sound/engine'
import { CommonLight, SpeedMeter, slowness, GlowDot, clamp01, damp, smooth, useBody, useField, useRewindRef, useRewindState, useStageClock, dbgB, type QuadState } from '../kit'

const meta = SCENE_META[6]

type Phase = 'start' | 'acting' | 'alt' | 'meet' | 'hold' | 'consequence'
const STAGE_OF: Record<Phase, StageVariant> = { start: 'start', acting: 'acting', alt: 'alt', meet: 'acting', hold: 'acting', consequence: 'consequence' }
const PET_OF: Record<Phase, PetState> = { start: 'uncertain', acting: 'curious', alt: 'uncertain', meet: 'curious', hold: 'connected', consequence: 'connected' }
const PARTNER_OF: Record<Phase, PartnerState> = { start: 'default', acting: 'default', alt: 'pulse', meet: 'default', hold: 'pulse', consequence: 'pulse' }

// Figma centres (frame px, exported frames sit 40px lower than the raw layer data).
const PET0 = { x: 300, y: 460 }
const PET1 = { x: 596, y: 391 } // meet (a gap of light stays between them: personal space, physics/world.ts)
const PA0 = { x: 1296, y: 246 }
const PA1 = { x: 846, y: 363 }
const PA_WAIT = { x: 792, y: 294 } // alt: the Partner waits, unhurried, drifting a little closer
const HOLD_SECONDS = 2
/** Pointer path (Figma px) of gentle strokes over the pair that fills the meeting, like HOLD_SECONDS of a held key. */
const STROKE_PX = 900
/** Debug: the last caress step and its speed weight. */
const caress = { w: 0, step: 0 }
/** Debug: where the pair's midpoint is on screen, after the camera has moved. */
const pairOnScreen = (a: { x: number; y: number }, b: { x: number; y: number }) => {
  const m = getStage()
  const w = figmaToWorld((a.x + b.x) / 2, (a.y + b.y) / 2, m)
  const p = worldToScreen(w.x, w.y, m)
  return { x: Math.round(p.x), y: Math.round(p.y) }
}
const HIT = 135
/**
 * Owner review (2026-12-13): the new person arrives veiled, their light covered. SWIPE across them to uncover it
 * (screen px of brushing over the Partner that clears the whole veil). Arrow Up clears it from the keyboard; left
 * alone it lifts by itself, slowly, so no one is stuck.
 */
const UNVEIL_PX = 650
const VEIL_NEAR = 250

const petPath = (u: number) => ({ x: PET0.x + (PET1.x - PET0.x) * u, y: PET0.y + (PET1.y - PET0.y) * u + 37 * Math.sin(Math.PI * u) })
const partnerPath = (u: number) => ({ x: PA0.x + (PA1.x - PA0.x) * u, y: PA0.y + (PA1.y - PA0.y) * u + 10 * Math.sin(Math.PI * u) })
const projectU = (x: number) => clamp01((x - PET0.x) / (PET1.x - PET0.x))

/**
 * Scene 7 · Real meeting. Drag the Pet (or press Right / Enter) toward the rose Partner: they move too.
 * They meet halfway; then stroke the two gently back and forth (pointer), or hold Space for 2 s, and their light answers.
 * Hesitating for 6 s makes the Partner wait nearby, and after 7 s more they meet anyway.
 *
 * Interaction layer: mutual magnetism. The Partner also follows the Pet's height, a visible field between the two
 * densifies and pulses toward each other with nearness, a release past the middle is drawn the rest of the way,
 * and sustained proximity (not only the 2 s hold) slowly grows the warm light, which fades again if you drift apart.
 */
function RealMeeting(_props: SceneProps) {
  const api = useScene(7)
  useSceneBeats(7, 'partner-meeting')
  const world = usePhysics()
  const apiRef = useRef(api)
  apiRef.current = api
  const { narrate } = api

  const [phase, setPhaseState] = useState<Phase>('start')
  useEffect(() => setAnxiety(0.35), [])
  const phaseRef = useRef<Phase>('start')
  // narration + stage go to the store synchronously so no short line is skipped on slow frames
  const setPhase = (p: Phase) => {
    if (phaseRef.current === p) return
    phaseRef.current = p
    // a nervous heart at the first real meeting, calming once they are together
    setAnxiety(p === 'start' ? 0.35 : 0.1)
    // the light answers: the camera comes in on the two of them
    // no shot while the pair is being stroked: the camera must not move them from under the finger
    setShot(p === 'consequence' ? { zoom: 1.9, focus: 'pair' } : null)
    setPhaseState(p)
    const a = apiRef.current
    a.narrate(meta.narrative[p] ?? meta.narrative.start)
    a.setStage(STAGE_OF[p])
    if (p === 'meet') sound.cue('heartbeat-boom', { gap: 4 })
    if (p === 'consequence') {
      sound.cue('lights-on')
      a.complete()
    }
  }
  const clock = useStageClock(phase)

  const pet = useBody(world, { id: 'pet', x: PET0.x, y: PET0.y, radius: 96, stiffness: 9, damping: 6.2, drag: 1.4, magnet: 0, collide: false })
  const partner = useBody(world, { id: 'partner', x: PA0.x, y: PA0.y, radius: 96, stiffness: 5, damping: 4.4, drag: 1.4, magnet: 0, collide: false })
  const pull = useField(world, { a: pet, b: partner, strength: 0, softening: 80, maxForce: 500 })

  const meter = useMemo(() => new SpeedMeter(), [])
  const light = useRef<QuadState>({ x: 720, y: 377, w: 60, h: 60, opacity: 0 })
  const s = useRef({ goal: 0, holding: false, hold: 0, idle: 0, level: 0, grabbed: false, prox: 0, near: 0, t: 0, stroking: false, sx: 0, sy: 0, gain: 0, since: -1e9, veil: 1, sw: false, seen: false, swiped: 0 })

  useRewindRef('s', s, { omit: ['grabbed', 'holding', 'stroking', 'gain', 'sw'] })
  useRewindRef('light', light)
  useRewindState(
    'phase',
    () => phaseRef.current,
    (p: Phase) => {
      phaseRef.current = p
      setPhaseState(p)
      apiRef.current.narrate(meta.narrative[p] ?? meta.narrative.start)
    },
  )

  const meetReady = () => s.current.goal >= 1 && Math.hypot(pet.pos.x - PET1.x, pet.pos.y - PET1.y) < 28

  useDraggableBody(world, pet, {
    radius: HIT,
    enabled: phase !== 'meet' && phase !== 'hold' && phase !== 'consequence',
    onGrab: () => {
      s.current.grabbed = true
      s.current.idle = 0
    },
    onRelease: () => {
      const st = s.current
      st.grabbed = false
      const u = projectU(pet.pos.x)
      st.goal = u > 0.62 ? 1 : u < 0.12 ? 0 : u // past the middle the other light draws you the rest of the way
    },
  })

  const advance = (d: number) => {
    const a = apiRef.current
    if (a.paused) return
    const st = s.current
    if (phaseRef.current === 'consequence') return
    st.idle = 0
    st.goal = clamp01(Math.round((st.goal + d) * 2) / 2)
    if (phaseRef.current === 'alt' || phaseRef.current === 'start') setPhase(st.goal > 0 ? 'acting' : 'start')
    if (d < 0 && (phaseRef.current === 'meet' || phaseRef.current === 'hold')) {
      st.hold = 0
      setPhase('acting')
    }
  }

  useEffect(() => {
    const press = () => {
      const a = apiRef.current
      if (a.paused) return
      const p = phaseRef.current
      if (p === 'meet' || p === 'hold') s.current.holding = true
    }
    const release = () => {
      s.current.holding = false
    }
    // pointer: at the meeting point the two are STROKED, gently, back and forth (a press held still does nothing)
    const overPair = (x: number, y: number) =>
      Math.hypot(x - pet.pos.x, y - pet.pos.y) <= HIT ||
      Math.hypot(x - partner.pos.x, y - partner.pos.y) <= HIT ||
      Math.hypot(x - (pet.pos.x + partner.pos.x) / 2, y - (pet.pos.y + partner.pos.y) / 2) <= HIT
    const offG = subscribeGesture((e) => {
      const st = s.current
      const p = phaseRef.current
      if (e.type === 'down') {
        // a brush that starts on the veiled Partner (not on the Pet) uncovers its light
        st.sw = st.veil > 0 && Math.hypot(e.x - partner.pos.x, e.y - partner.pos.y) < VEIL_NEAR && Math.hypot(e.x - pet.pos.x, e.y - pet.pos.y) > HIT && !apiRef.current.paused
        st.stroking = (p === 'meet' || p === 'hold') && overPair(e.x, e.y) && !apiRef.current.paused
        st.sx = e.x
        st.sy = e.y
        meter.reset()
        meter.push(e.x, e.y, e.t ?? performance.now())
      } else if (e.type === 'move' && st.sw) {
        const step = Math.hypot(e.x - st.sx, e.y - st.sy)
        st.sx = e.x
        st.sy = e.y
        if (step < 400 && Math.hypot(e.x - partner.pos.x, e.y - partner.pos.y) < VEIL_NEAR * 1.4) {
          st.veil = Math.max(0, st.veil - (step * Math.max(1, liveView.zoom)) / UNVEIL_PX)
          st.swiped += step
          st.idle = 0
        }
      } else if (e.type === 'move' && st.stroking) {
        const step = Math.hypot(e.x - st.sx, e.y - st.sy)
        st.sx = e.x
        st.sy = e.y
        // a caress is slow: gentle strokes warm the light fully, rushed rubbing only a little
        const w = slowness(meter.push(e.x, e.y, e.t ?? performance.now()))
        caress.w = w
        caress.step = step
        if (step > 0.5 && step < 140 && overPair(e.x, e.y)) {
          // measured on screen: the camera leaning in must not make the same caress count for less
          st.gain += ((step * Math.max(1, liveView.zoom)) / STROKE_PX) * HOLD_SECONDS * w
          st.since = e.t ?? performance.now()
        }
      } else if (e.type === 'up') {
        st.stroking = false
        st.sw = false
        release()
      }
    })
    const offK = subscribeKeys((e) => {
      if (e.type === 'down') {
        if (e.key === 'Space') {
          if (phaseRef.current === 'meet' || phaseRef.current === 'hold') press()
          else if (!e.repeat) advance(0.5)
        } else if (e.key === 'ArrowUp' && s.current.veil > 0) s.current.veil = Math.max(0, s.current.veil - 0.34)
        else if (e.key === 'ArrowRight' || (e.key === 'Enter' && !e.repeat)) advance(0.5)
        else if (e.key === 'ArrowLeft') advance(-0.5)
      } else if (e.key === 'Space') release()
    })
    return () => {
      offG()
      offK()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pet])

  useEffect(() => {
    narrate(meta.narrative.start)
  }, [narrate])

  useEffect(
    () => () => {
      fieldState.energy = 0
    },
    [],
  )

  useFrame((_, dt) => {
    const a = apiRef.current
    if (a.paused || world.rewinding) return
    const st = s.current
    const p = phaseRef.current
    const reduced = a.reducedMotion

    // the veil over the new person: swiped away, or lifting by itself (quickly once the Pet is on its way)
    if (st.veil > 0 && !st.sw) st.veil = Math.max(0, st.veil - dt * (p === 'start' ? 0.05 : 0.45))
    if (!st.seen && st.veil < 0.2) {
      st.seen = true
      sound.cue('noticing') // their light, seen for the first time
    }

    // live progress of the Pet along the path drives the Partner ("every step is seen, they move too")
    const uLive = st.grabbed ? projectU(pet.pos.x) : Math.max(projectU(pet.pos.x), 0)
    if (p === 'start' || p === 'alt') {
      if (uLive > 0.1 && (st.grabbed || st.goal > 0)) setPhase('acting')
      else if (p === 'start') {
        // hesitation is counted once the new person is seen: the veil is theirs to lift first
        if (st.veil < 0.3) st.idle += dt
        if (st.idle > 6 && !st.grabbed) setPhase('alt')
      }
    }
    if (p === 'alt' && clock.current > 7) {
      st.goal = 1
      setPhase('acting')
    }
    if ((p === 'acting') && st.goal >= 1 && meetReady() && !st.grabbed) setPhase('meet')
    if (p === 'acting' && !st.grabbed && st.goal === 0 && uLive < 0.06) setPhase('start')

    // hold at the meeting point
    if (p === 'meet' || p === 'hold') {
      if (st.holding || st.gain > 0) {
        st.hold = Math.min(HOLD_SECONDS, st.hold + (st.holding ? dt : 0) + st.gain)
        st.gain = 0
        if (p === 'meet' && st.hold > 0.05) setPhase('hold')
      } else {
        // stopping the strokes lets the warmth ebb, but only after a real pause (wall clock: a slow frame is not a pause)
        const idle = (performance.now() - st.since) / 1000 - 2
        if (idle > 0) st.hold = Math.max(0, st.hold - Math.min(dt, idle) * 0.8)
        if (p === 'hold' && st.hold <= 0) setPhase('meet')
      }
      if (st.hold >= HOLD_SECONDS) setPhase('consequence')
    }
    const hp = p === 'consequence' ? 1 : st.hold / HOLD_SECONDS

    // ---- bodies --------------------------------------------------------------------------------
    const closeness = p === 'consequence' ? 1 : p === 'meet' || p === 'hold' ? 1 : uLive
    if (!st.grabbed) {
      const t = p === 'alt' ? petPath(0) : petPath(st.goal)
      pet.target = t
    }
    const pp = p === 'alt' ? PA_WAIT : partnerPath(p === 'meet' || p === 'hold' || p === 'consequence' ? 1 : uLive)
    // mutual magnetism: the Partner also meets the Pet's height, not only its progress
    const lift = (pet.pos.y - pp.y) * 0.4 * smooth(uLive) * (p === 'alt' ? 0 : 1)
    partner.target = { x: pp.x, y: pp.y + Math.max(-70, Math.min(70, lift)) }
    pull.strength = 2.4e6 * smooth(hp) * (p === 'consequence' ? 1.2 : 1)
    pet.stiffness = reduced ? 30 : 9
    partner.stiffness = reduced ? 30 : 5

    // the warm light between them (#fff2d6, 60x60 blurred, 0.5)
    const dist = Math.hypot(pet.pos.x - partner.pos.x, pet.pos.y - partner.pos.y)
    st.t += dt
    st.near = damp(st.near, smooth((580 - dist) / 360), 5, dt)
    st.prox = clamp01(st.prox + (st.near > 0.35 ? (dt * st.near) / 6 : -dt * 0.22))
    const L = light.current
    L.x = (pet.pos.x + partner.pos.x) / 2
    L.y = (pet.pos.y + partner.pos.y) / 2
    const lv = p === 'consequence' ? 1 : Math.max(smooth(hp), 0.62 * smooth(st.prox))
    L.w = L.h = 60 + 150 * lv
    L.opacity = damp(L.opacity, lv * 0.9, 4, dt)
    fieldState.energy = damp(fieldState.energy, 0.25 + 0.4 * closeness + 0.3 * hp + 0.2 * st.prox, 2, dt)
    dbgB('meeting', { veil: st.veil, swiped: st.swiped, partnerOnScreen: pairOnScreen(partner.pos, partner.pos), caress, mid: pairOnScreen(pet.pos, partner.pos), stroke: hp, near: st.near, prox: st.prox, dist, light: L.opacity, partnerY: partner.pos.y, petY: pet.pos.y })
  })


  const firstInput = useFirstInputPending()
  // the swipe cue stays while the veil is still mostly there (a state, so the cue can fade out)
  const [veiled, setVeiled] = useState(true)
  useFrame(() => {
    const v = s.current.veil > 0.3
    if (v !== veiled) setVeiled(v)
  })
  // drag the Pet toward the Partner (up and to the right), then stroke the two once they meet (Space: hold)
  const toPartner = { x: PA1.x - PET0.x, y: PA1.y - PET0.y }
  return (
    <>
      <GlowDot state={light} renderOrder={8} />
      <GestureCue gesture="swipe" size={280} at={() => partner.pos} on={phase === 'start' && veiled} />
      <GestureCue gesture="drag" size={300} at={() => ({ x: pet.pos.x + 190, y: pet.pos.y - 45 })} dir={toPartner} on={(phase === 'start' && firstInput && !veiled) || phase === 'alt'} />
      <GestureCue gesture="stroke" size={300} at={() => ({ x: (pet.pos.x + partner.pos.x) / 2, y: (pet.pos.y + partner.pos.y) / 2 })} on={phase === 'meet'} />
      {/* a new common light, built with the partner */}
      <CommonLight a={() => pet.pos} b={() => partner.pos} />
      <Partner body={partner} size={192} state={PARTNER_OF[phase]} light={() => 0.2 + 0.8 * (1 - s.current.veil)} />
      <Pet body={pet} size={192} state={PET_OF[phase]} />
    </>
  )
}

const mod: SceneModule = { id: 7, title: meta.title, figmaScene: meta.figmaScene, minDwellMs: meta.minDwellMs, Component: RealMeeting }
export default mod
