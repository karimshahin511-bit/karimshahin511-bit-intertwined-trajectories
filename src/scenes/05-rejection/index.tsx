import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { HintChevron, OtherFigure, Pet, RopeTrail, TouchRing, useDraggableBody, type CharacterHandle, type OtherState, type PetState } from '../../characters'
import { SCENE_META } from '../../data/journey'
import { fieldState } from '../../engine/field'
import { createBody, usePhysics } from '../../physics'
import type { StageVariant } from '../../state/store'
import { useScene } from '../api'
import type { SceneModule, SceneProps } from '../types'
import { useHintDelay, useIntents, useStageSync, useStepMachine, type Intent, type Timer } from '../02-curiosity/kit'

const meta = SCENE_META[4]

/**
 * Scene 5 · Rejection (Figma "Scene 0"). Drag the Pet toward the violet figure (or Right / Enter): the closer you
 * reach, the further it drifts, then fades; the Pet goes rejected. Idle 8 s: you stop reaching (alt) and it settles
 * the same way. Left while reaching lets go early. Tap the Pet for a small pulse.
 */
type Step = 'start' | 'acting' | 'alt' | 'consequence'

const STAGE: Record<Step, StageVariant> = { start: 'start', acting: 'acting', alt: 'alt', consequence: 'consequence' }
const TIMERS: Partial<Record<Step, Timer<Step>>> = { start: [8, 'alt'], acting: [1.2, 'consequence'], alt: [1.5, 'consequence'], consequence: [2.5, 'done'] }

/** Figma px centres (frame top-left + half size from scenes.json). */
const PET_AT: Record<Step, [number, number]> = { start: [504, 359], acting: [648, 319], alt: [504, 359], consequence: [648, 350] }
const OTHER_AT: Record<Step, [number, number]> = { start: [864, 313], acting: [979, 239], alt: [945, 285], consequence: [1040, 215] }
const PET: Record<Step, PetState> = { start: 'neutral', acting: 'curious', alt: 'neutral', consequence: 'rejected' }
const OTHER: Record<Step, OtherState> = { start: 'present', acting: 'turning-away', alt: 'turning-away', consequence: 'turning-away' }
const OTHER_OPACITY: Record<Step, number> = { start: 1, acting: 0.75, alt: 0.8, consequence: 0 }

function Rejection(_props: SceneProps) {
  const api = useScene(5)
  const world = usePhysics()
  const { reducedMotion, paused, complete } = api
  const pet = useMemo(() => world.add(createBody({ id: 'pet', x: 504, y: 359, radius: 110, stiffness: 14, damping: 7 })), [world])
  const other = useMemo(() => world.add(createBody({ id: 'other', x: 864, y: 313, radius: 80, stiffness: 6, damping: 4.6, drag: 1.6 })), [world])
  const petRef = useRef<CharacterHandle>(null)
  const pulse = useRef(0)

  const m = useStepMachine<Step>({ initial: 'start', timers: TIMERS, onDone: complete, paused, gate: (s) => (s === 'start' ? !world.isDragging : true) })
  const { step, stepRef, go, touch, done, time } = m
  useStageSync(api, step, (s) => STAGE[s], meta.narrative)

  // the violet figure keeps its distance: repulsion that grows as the Pet closes in
  const field = useMemo(() => world.addField({ a: other, b: pet, strength: 0, softening: 70, maxForce: 700, range: 520, oneWay: true }), [world, other, pet])
  useEffect(() => {
    const p = PET_AT[step]
    const o = OTHER_AT[step]
    pet.target = { x: p[0], y: p[1] }
    other.target = { x: o[0], y: o[1] }
    const q = reducedMotion ? 3 : 1
    pet.stiffness = 14 * q
    pet.damping = 7 * Math.sqrt(q)
    other.stiffness = (step === 'acting' ? 9 : step === 'alt' ? 3 : 5) * q
    other.damping = 4.6 * Math.sqrt(q)
    field.strength = step === 'start' || step === 'acting' ? -2.2e7 : 0
    fieldState.energy = step === 'consequence' ? 0.2 : step === 'acting' ? 0.7 : 0.4
    fieldState.dim = step === 'consequence' ? 0.25 : step === 'alt' ? 0.1 : 0
  }, [step, pet, other, field, reducedMotion])
  useEffect(() => () => void (fieldState.dim = 0), [])

  const reach = () => {
    touch()
    if (stepRef.current === 'start' || stepRef.current === 'alt') go('acting')
  }
  useIntents((i: Intent) => {
    if (done.current || api.paused) return
    const s = stepRef.current
    switch (i.type) {
      case 'right':
      case 'select':
        reach()
        break
      case 'left':
        if (s === 'acting') go('consequence') // let go early (dissipating -> consequence)
        break
      case 'tap':
        if (s === 'start' && Math.hypot(i.x - pet.pos.x, i.y - pet.pos.y) < 130) {
          time.current = 0
          pulse.current = 1
          petRef.current?.impulse(0.8)
        } else if (s === 'start' && i.x > pet.pos.x + 160) reach()
        break
    }
  })

  useDraggableBody(world, pet, { radius: 130, onGrab: touch })
  useFrame((_, dt) => {
    if (paused) return
    pulse.current = Math.max(0, pulse.current - dt / 0.9)
    // dragging the Pet across toward the Other counts as reaching
    if (world.isDragging && stepRef.current === 'start' && pet.pos.x > 585) reach()
  })

  const hint = useHintDelay(m.idle, 3) && step === 'start'
  return (
    <>
      <RopeTrail body={pet} />
      <Pet body={pet} size={192} state={PET[step]} handleRef={petRef} />
      <OtherFigure body={other} size={210} variant="other-rejects-pet" state={OTHER[step]} opacity={OTHER_OPACITY[step]} ease={step === 'consequence' ? 2.4 : 5} />
      {hint && <HintChevron x={pet.pos.x + 150} y={pet.pos.y} size={44} />}
      {hint && <TouchRing x={pet.pos.x} y={pet.pos.y} size={190} />}
    </>
  )
}

const mod: SceneModule = { id: 5, title: meta.title, figmaScene: meta.figmaScene, minDwellMs: meta.minDwellMs, Component: Rejection }
export default mod
