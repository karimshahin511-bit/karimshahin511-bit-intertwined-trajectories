import { useEffect, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { Partner, Pet, TouchRing, useDraggableBody, type PartnerState, type PetState } from '../../characters'
import { SCENE_META } from '../../data/journey'
import { fieldState } from '../../engine/field'
import { subscribeGesture, subscribeKeys } from '../../engine/input'
import { usePhysics } from '../../physics'
import type { StageVariant } from '../../state/store'
import { useScene } from '../api'
import type { SceneModule, SceneProps } from '../types'
import { GlowDot, clamp01, damp, smooth, useBody, useField, useStageClock, type QuadState } from '../06-withdrawal/kit'

const meta = SCENE_META[6]

type Phase = 'start' | 'acting' | 'alt' | 'meet' | 'hold' | 'consequence'
const STAGE_OF: Record<Phase, StageVariant> = { start: 'start', acting: 'acting', alt: 'alt', meet: 'acting', hold: 'acting', consequence: 'consequence' }
const PET_OF: Record<Phase, PetState> = { start: 'uncertain', acting: 'curious', alt: 'uncertain', meet: 'curious', hold: 'connected', consequence: 'connected' }
const PARTNER_OF: Record<Phase, PartnerState> = { start: 'default', acting: 'default', alt: 'pulse', meet: 'default', hold: 'pulse', consequence: 'pulse' }

// Figma centres (frame px, exported frames sit 40px lower than the raw layer data).
const PET0 = { x: 300, y: 460 }
const PET1 = { x: 616, y: 391 } // meet
const PA0 = { x: 1296, y: 246 }
const PA1 = { x: 824, y: 363 }
const PA_WAIT = { x: 792, y: 294 } // alt: the Partner waits, unhurried, drifting a little closer
const HOLD_SECONDS = 2
const HIT = 135

const petPath = (u: number) => ({ x: PET0.x + (PET1.x - PET0.x) * u, y: PET0.y + (PET1.y - PET0.y) * u + 37 * Math.sin(Math.PI * u) })
const partnerPath = (u: number) => ({ x: PA0.x + (PA1.x - PA0.x) * u, y: PA0.y + (PA1.y - PA0.y) * u + 10 * Math.sin(Math.PI * u) })
const projectU = (x: number) => clamp01((x - PET0.x) / (PET1.x - PET0.x))

/**
 * Scene 7 · Real meeting. Drag the Pet (or press Right / Enter) toward the amber Partner: they move too.
 * They meet halfway; then press and hold the Pet (pointer or Space) for 2 s and their light answers.
 * Hesitating for 6 s makes the Partner wait nearby, and after 7 s more they meet anyway.
 */
function RealMeeting(_props: SceneProps) {
  const api = useScene(7)
  const world = usePhysics()
  const apiRef = useRef(api)
  apiRef.current = api
  const { narrate } = api

  const [phase, setPhaseState] = useState<Phase>('start')
  const phaseRef = useRef<Phase>('start')
  // narration + stage go to the store synchronously so no short line is skipped on slow frames
  const setPhase = (p: Phase) => {
    if (phaseRef.current === p) return
    phaseRef.current = p
    setPhaseState(p)
    const a = apiRef.current
    a.narrate(meta.narrative[p] ?? meta.narrative.start)
    a.setStage(STAGE_OF[p])
    if (p === 'consequence') a.complete()
  }
  const clock = useStageClock(phase)

  const pet = useBody(world, { id: 'pet', x: PET0.x, y: PET0.y, radius: 96, stiffness: 9, damping: 6.2, drag: 1.4 })
  const partner = useBody(world, { id: 'partner', x: PA0.x, y: PA0.y, radius: 96, stiffness: 5, damping: 4.4, drag: 1.4 })
  const pull = useField(world, { a: pet, b: partner, strength: 0, softening: 80, maxForce: 500 })

  const light = useRef<QuadState>({ x: 720, y: 377, w: 60, h: 60, opacity: 0 })
  const s = useRef({ goal: 0, holding: false, hold: 0, idle: 0, level: 0, grabbed: false })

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
      st.goal = u > 0.78 ? 1 : u < 0.12 ? 0 : u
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
    const offG = subscribeGesture((e) => {
      if (e.type === 'down') {
        if (Math.hypot(e.x - pet.pos.x, e.y - pet.pos.y) <= HIT) press()
      } else if (e.type === 'up') release()
    })
    const offK = subscribeKeys((e) => {
      if (e.type === 'down') {
        if (e.key === 'Space') {
          if (phaseRef.current === 'meet' || phaseRef.current === 'hold') press()
          else if (!e.repeat) advance(0.5)
        } else if (e.key === 'ArrowRight' || (e.key === 'Enter' && !e.repeat)) advance(0.5)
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
    if (a.paused) return
    const st = s.current
    const p = phaseRef.current
    const reduced = a.reducedMotion

    // live progress of the Pet along the path drives the Partner ("every step is seen, they move too")
    const uLive = st.grabbed ? projectU(pet.pos.x) : Math.max(projectU(pet.pos.x), 0)
    if (p === 'start' || p === 'alt') {
      if (uLive > 0.1 && (st.grabbed || st.goal > 0)) setPhase('acting')
      else if (p === 'start') {
        st.idle += dt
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
      if (st.holding) {
        st.hold = Math.min(HOLD_SECONDS, st.hold + dt)
        if (p === 'meet' && st.hold > 0.05) setPhase('hold')
      } else {
        st.hold = Math.max(0, st.hold - dt * 1.4)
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
    partner.target = pp
    pull.strength = 2.4e6 * smooth(hp) * (p === 'consequence' ? 1.2 : 1)
    pet.stiffness = reduced ? 30 : 9
    partner.stiffness = reduced ? 30 : 5

    // the warm light between them (#fff2d6, 60x60 blurred, 0.5)
    const L = light.current
    L.x = (pet.pos.x + partner.pos.x) / 2
    L.y = (pet.pos.y + partner.pos.y) / 2
    const lv = p === 'consequence' ? 1 : smooth(hp)
    L.w = L.h = 60 + 150 * lv
    L.opacity = damp(L.opacity, lv * 0.9, 4, dt)
    fieldState.energy = damp(fieldState.energy, 0.25 + 0.4 * closeness + 0.3 * hp, 2, dt)
  })

  const ringAt = phase === 'meet' || phase === 'hold' ? PET1 : PET0
  const ringShown = phase === 'start' || phase === 'alt' || phase === 'meet' || phase === 'hold'
  return (
    <>
      <GlowDot state={light} renderOrder={8} />
      <TouchRing x={ringAt.x} y={ringAt.y} size={246} opacity={ringShown ? (phase === 'hold' ? 0.8 : 0.55) : 0} pulse={phase !== 'hold'} faded={phase === 'start'} />
      <Partner body={partner} size={192} state={PARTNER_OF[phase]} />
      <Pet body={pet} size={192} state={PET_OF[phase]} />
    </>
  )
}

const mod: SceneModule = { id: 7, title: meta.title, figmaScene: meta.figmaScene, minDwellMs: meta.minDwellMs, Component: RealMeeting }
export default mod
