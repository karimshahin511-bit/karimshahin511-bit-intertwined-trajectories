import { useEffect, useRef, useState } from 'react'
import { useSceneBeats } from '../../narrative/useBeat'
import { useFrame } from '@react-three/fiber'
import { GestureCue, Partner, Pet, useDraggableBody, useFirstInputPending, type PartnerState, type PetState } from '../../characters'
import { SCENE_META } from '../../data/journey'
import { fieldState } from '../../engine/field'
import { subscribeGesture, subscribeKeys } from '../../engine/input'
import { usePhysics } from '../../physics'
import type { StageVariant } from '../../state/store'
import { useScene } from '../api'
import type { SceneModule, SceneProps } from '../types'
import { GlowDot, clamp01, damp, smooth, useBody, useField, useRewindRef, useRewindState, useStageClock, GlowLayer, dbgB, type QuadState } from '../kit'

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

  const pet = useBody(world, { id: 'pet', x: PET0.x, y: PET0.y, radius: 96, stiffness: 9, damping: 6.2, drag: 1.4, magnet: 0, collide: false })
  const partner = useBody(world, { id: 'partner', x: PA0.x, y: PA0.y, radius: 96, stiffness: 5, damping: 4.4, drag: 1.4, magnet: 0, collide: false })
  const pull = useField(world, { a: pet, b: partner, strength: 0, softening: 80, maxForce: 500 })

  const light = useRef<QuadState>({ x: 720, y: 377, w: 60, h: 60, opacity: 0 })
  const s = useRef({ goal: 0, holding: false, hold: 0, idle: 0, level: 0, grabbed: false, prox: 0, near: 0, t: 0 })

  useRewindRef('s', s, { omit: ['grabbed', 'holding'] })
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
    if (a.paused || world.rewinding) return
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
    dbgB('meeting', { near: st.near, prox: st.prox, dist, light: L.opacity, partnerY: partner.pos.y, petY: pet.pos.y })
  })

  const fillField = (put: (x: number, y: number, size: number, alpha: number, color?: string) => void) => {
    // field lines between the two bodies: dense and pulsing toward each other as they near
    const st = s.current
    const n = Math.min(20, Math.round(4 + 16 * st.near))
    const ax = pet.pos.x
    const ay = pet.pos.y
    const bx = partner.pos.x
    const by = partner.pos.y
    const nx = -(by - ay)
    const ny = bx - ax
    const nl = Math.hypot(nx, ny) || 1
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n
      const bow = Math.sin(Math.PI * u) * 34 * (1 - 0.6 * st.near)
      const wave = Math.sin(u * 7 - st.t * 3.2) * 0.5 + 0.5
      const x = ax + (bx - ax) * u + (nx / nl) * bow
      const y = ay + (by - ay) * u + (ny / nl) * bow
      put(x, y, 7 + 9 * wave * st.near, (0.04 + 0.4 * st.near) * (0.35 + 0.65 * wave) * Math.sin(Math.PI * u), i % 2 ? '#fff2d6' : '#cfe3ff')
    }
  }

  const firstInput = useFirstInputPending()
  // drag the Pet toward the Partner (up and to the right), then hold it once they meet
  const toPartner = { x: PA1.x - PET0.x, y: PA1.y - PET0.y }
  return (
    <>
      <GlowDot state={light} renderOrder={8} />
      <GlowLayer count={20} fill={fillField} renderOrder={6} />
      <GestureCue gesture="drag" size={300} at={() => ({ x: pet.pos.x + 190, y: pet.pos.y - 45 })} dir={toPartner} on={(phase === 'start' && firstInput) || phase === 'alt'} />
      <GestureCue gesture="hold" at={() => pet.pos} on={phase === 'meet'} />
      <Partner body={partner} size={192} state={PARTNER_OF[phase]} />
      <Pet body={pet} size={192} state={PET_OF[phase]} />
    </>
  )
}

const mod: SceneModule = { id: 7, title: meta.title, figmaScene: meta.figmaScene, minDwellMs: meta.minDwellMs, Component: RealMeeting }
export default mod
