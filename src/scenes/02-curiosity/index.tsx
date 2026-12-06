import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { HintChevron, OtherFigure, Pet, TouchRing, useDraggableBody, type OtherState, type PetState } from '../../characters'
import { SCENE_META } from '../../data/journey'
import { fieldState } from '../../engine/field'
import { createBody, usePhysics } from '../../physics'
import type { StageVariant } from '../../state/store'
import { useScene } from '../api'
import type { SceneModule, SceneProps } from '../types'
import { LiveAura, useHintDelay, useIntents, useStageSync, useStepMachine, type Intent, type Timer } from '../kit'

const meta = SCENE_META[1]

/**
 * Scene 2 · Curiosity (Figma "Scene 3"). Approach, stay, or step back.
 * Steps (scenes.json): rest -> noticed -> stay | near -> met | (near + approach again) rushed -> wary | back -> followed.
 * Slow approach is met by the Other; rushing makes it draw back to keep its own light.
 */
type Step = 'rest' | 'noticed' | 'stay' | 'near' | 'met' | 'rushed' | 'wary' | 'back' | 'followed'

const STAGE: Record<Step, StageVariant> = { rest: 'start', noticed: 'start', stay: 'consequence', near: 'acting', met: 'consequence', rushed: 'acting', wary: 'consequence', back: 'alt', followed: 'consequence' }

const TIMERS: Partial<Record<Step, Timer<Step>>> = {
  rest: [4, 'noticed'],
  noticed: [5, 'stay'],
  stay: [6, 'done'],
  near: [2.5, 'met'],
  met: [3, 'done'],
  rushed: [2, 'wary'],
  wary: [3, 'done'],
  back: [1.5, 'followed'],
  followed: [3, 'done'],
}

/** Figma-px centres per step. */
const HOME: Record<Step, { pet: [number, number]; other: [number, number] }> = {
  rest: { pet: [440, 418], other: [1100, 195] },
  noticed: { pet: [440, 418], other: [1075, 210] },
  stay: { pet: [440, 418], other: [900, 270] },
  near: { pet: [640, 380], other: [1050, 215] },
  met: { pet: [770, 340], other: [990, 262] },
  rushed: { pet: [760, 365], other: [1240, 135] },
  wary: { pet: [690, 385], other: [1300, 105] },
  back: { pet: [300, 440], other: [1100, 195] },
  followed: { pet: [300, 440], other: [830, 300] },
}

const PET: Record<Step, PetState> = { rest: 'neutral', noticed: 'curious', stay: 'curious', near: 'curious', met: 'connected', rushed: 'uncertain', wary: 'uncertain', back: 'uncertain', followed: 'curious' }
const OTHER: Record<Step, OtherState> = { rest: 'present', noticed: 'present', stay: 'present', near: 'present', met: 'present', rushed: 'turning-away', wary: 'turning-away', back: 'present', followed: 'present' }

function Curiosity(_props: SceneProps) {
  const api = useScene(2)
  const world = usePhysics()
  const { reducedMotion, paused, complete } = api
  const pet = useMemo(() => world.add(createBody({ id: 'pet', x: 440, y: 418, radius: 120, stiffness: 14, damping: 7 })), [world])
  const other = useMemo(() => world.add(createBody({ id: 'other', x: 1100, y: 195, radius: 90, stiffness: 5, damping: 4.4, drag: 1.4 })), [world])

  const rush = useRef({ t: 0 }).current
  const m = useStepMachine<Step>({ initial: 'rest', timers: TIMERS, onDone: complete, paused })
  const { step, stepRef, go, touch, done } = m
  useStageSync(api, step, (s) => STAGE[s], meta.narrative)

  // light attraction / repulsion between the two lights (soft; the spring leash does most of the work)
  const field = useMemo(() => world.addField({ a: pet, b: other, strength: 0, softening: 90, maxForce: 500 }), [world, pet, other])

  useEffect(() => {
    const h = HOME[step]
    pet.target = { x: h.pet[0], y: h.pet[1] }
    other.target = { x: h.other[0], y: h.other[1] }
    const q = reducedMotion ? 3 : 1
    pet.stiffness = 14 * q
    pet.damping = 7 * Math.sqrt(q)
    // the Other is an independent presence: gentle leash, quick retreat when it draws back
    const retreating = step === 'rushed' || step === 'wary'
    other.stiffness = (retreating ? 9 : 4.5) * q
    other.damping = (retreating ? 6 : 4.2) * Math.sqrt(q)
    field.strength = step === 'near' || step === 'met' ? 1.2e6 : retreating ? -4e6 : 0
    fieldState.energy = step === 'rest' ? 0.2 : step === 'met' ? 0.85 : retreating ? 0.35 : 0.55
    fieldState.dim = step === 'back' || retreating ? 0.18 : 0
  }, [step, pet, other, field, reducedMotion])
  useEffect(() => () => void (fieldState.dim = 0), [])

  // approach / retreat intents (pointer + keyboard)
  const act = (i: Intent) => {
    if (done.current || api.paused) return
    const s = stepRef.current
    const open = s === 'rest' || s === 'noticed' || s === 'stay'
    const approach = () => {
      touch()
      if (open) go('near')
      else if (s === 'near') go('rushed') // approaching again before they have settled: too fast
      else if (s === 'back' || s === 'followed') go('near')
    }
    const back = () => {
      touch()
      if (open || s === 'near' || s === 'met' || s === 'rushed' || s === 'wary') go('back')
    }
    switch (i.type) {
      case 'right':
      case 'select':
        approach()
        break
      case 'left':
        back()
        break
      case 'tap': {
        // click the Pet's head = approach; click behind it = step back; elsewhere right of it = approach
        const px = pet.pos.x
        if (Math.hypot(i.x - px, i.y - pet.pos.y) < 150) approach()
        else if (i.x < px) back()
        else approach()
        break
      }
      case 'holdStart':
        touch() // staying still keeps the idle clock honest: waiting is a valid answer
        break
    }
  }
  useIntents(act)

  // the Pet follows the pointer while grabbed; rushing it at the Other is felt physically
  useDraggableBody(world, pet, { radius: 140, onGrab: touch })
  useFrame((_, dt) => {
    if (paused || done.current) return
    const dx = other.pos.x - pet.pos.x
    const dy = other.pos.y - pet.pos.y
    const d = Math.hypot(dx, dy) || 1
    const closing = (pet.vel.x * dx + pet.vel.y * dy) / d
    const s = stepRef.current
    if (world.isDragging && closing > 380 && d < 560 && (s === 'near' || s === 'noticed' || s === 'stay' || s === 'rest')) {
      // flinch: nudge the Other away in proportion to how fast it is approached
      other.vel.x -= (dx / d) * (closing - 380) * 2.2 * dt
      other.vel.y -= (dy / d) * (closing - 380) * 2.2 * dt
      rush.t += dt
      if (rush.t > 0.3) {
        rush.t = 0
        go('rushed')
      }
    } else rush.t = Math.max(0, rush.t - dt)
  })

  const showHint = useHintDelay(m.idle, 9) && (step === 'rest' || step === 'noticed')
  const glow = () => {
    const x = (pet.pos.x + other.pos.x) / 2
    const y = (pet.pos.y + other.pos.y) / 2
    const d = Math.hypot(other.pos.x - pet.pos.x, other.pos.y - pet.pos.y)
    const near = Math.max(0, 1 - d / 760)
    return { x, y, size: 520, opacity: 0.1 + near * 0.55, radius: 0.3, fill: 0.5, ring: 0 }
  }

  return (
    <>
      <LiveAura get={glow} color="#a9c7e8" renderOrder={4} />
      <Pet body={pet} size={270} state={PET[step]} />
      <OtherFigure body={other} size={240} variant="other-rejects-pet" state={OTHER[step]} opacity={step === 'wary' ? 0.8 : 1} ease={5} />
      {showHint && <HintChevron x={pet.pos.x + 190} y={pet.pos.y} size={44} />}
      {showHint && <TouchRing x={pet.pos.x} y={pet.pos.y - 10} size={200} />}
    </>
  )
}

const mod: SceneModule = { id: 2, title: meta.title, figmaScene: meta.figmaScene, minDwellMs: meta.minDwellMs, Component: Curiosity }
export default mod
