import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { HintChevron, OtherFigure, Pet, SvgSprite, TouchRing, useDraggableBody, type OtherState, type PetState } from '../../characters'
import { SCENE_META } from '../../data/journey'
import { fieldState } from '../../engine/field'
import { createBody, usePhysics } from '../../physics'
import type { StageVariant } from '../../state/store'
import { useScene } from '../api'
import type { SceneModule, SceneProps } from '../types'
import { LiveAura, useHintDelay, useIntents, useStageSync, useStepMachine, type Intent, type Timer } from '../02-curiosity/kit'

const meta = SCENE_META[2]

/**
 * Scene 3 · Connection (Figma "Scene 4"). Two lights on one loop.
 * apart -> (drag / Right / click) touch -> hold Space or press-and-hold: held-1 -> held-2 -> held-3 -> release: woven
 * -> a pulse from the Partner: answer it (Enter / click / Space) -> answered, or it fades back to woven.
 * Releasing at held-2 loosens the hold: loose.
 */
type Step = 'apart' | 'touch' | 'held-1' | 'held-2' | 'held-3' | 'woven' | 'pulse' | 'answered' | 'loose'

const STAGE: Record<Step, StageVariant> = { apart: 'start', touch: 'acting', 'held-1': 'acting', 'held-2': 'acting', 'held-3': 'acting', woven: 'consequence', pulse: 'consequence', answered: 'consequence', loose: 'alt' }

const TIMERS: Partial<Record<Step, Timer<Step>>> = {
  touch: [15, 'done'],
  'held-1': [2.5, 'held-2'],
  'held-2': [2.5, 'held-3'],
  woven: [4, 'pulse'],
  pulse: [2.2, 'woven'],
  answered: [3, 'done'],
  loose: [6, 'done'],
}

const HOME: Record<Step, { pet: [number, number]; other: [number, number] }> = {
  apart: { pet: [457, 488], other: [1020, 481] },
  touch: { pet: [600, 450], other: [900, 455] },
  'held-1': { pet: [630, 450], other: [890, 455] },
  'held-2': { pet: [660, 450], other: [895, 455] },
  'held-3': { pet: [690, 448], other: [850, 450] },
  woven: { pet: [660, 450], other: [865, 452] },
  pulse: { pet: [655, 450], other: [870, 452] },
  answered: { pet: [690, 448], other: [835, 450] },
  loose: { pet: [520, 470], other: [985, 480] },
}

const PET: Record<Step, PetState> = { apart: 'curious', touch: 'curious', 'held-1': 'connected', 'held-2': 'connected', 'held-3': 'connected', woven: 'connected', pulse: 'connected', answered: 'excited', loose: 'curious' }
const OTHER: Record<Step, OtherState> = { apart: 'present', touch: 'present', 'held-1': 'present', 'held-2': 'turning-away', 'held-3': 'present', woven: 'present', pulse: 'present', answered: 'present', loose: 'turning-away' }
/** between-glow intensity (Figma: 0.3 -> 0.9 as held). */
const GLOW: Record<Step, number> = { apart: 0.3, touch: 0.4, 'held-1': 0.55, 'held-2': 0.7, 'held-3': 0.9, woven: 0.75, pulse: 0.95, answered: 1, loose: 0.35 }

function Connection(_props: SceneProps) {
  const api = useScene(3)
  const world = usePhysics()
  const { reducedMotion, paused, complete } = api
  const pet = useMemo(() => world.add(createBody({ id: 'pet', x: 457, y: 488, radius: 120, stiffness: 10, damping: 6 })), [world])
  const other = useMemo(() => world.add(createBody({ id: 'other', x: 1020, y: 481, radius: 100, stiffness: 7, damping: 5.2 })), [world])
  const holding = useRef(false)

  const m = useStepMachine<Step>({ initial: 'apart', timers: TIMERS, onDone: complete, paused, gate: (s) => (s === 'held-1' || s === 'held-2' ? holding.current : true) })
  const { step, stepRef, go, touch, done } = m
  useStageSync(api, step, (s) => STAGE[s], meta.narrative)

  // the two lights lean toward each other once touching (soft magnetic field)
  const field = useMemo(() => world.addField({ a: pet, b: other, strength: 0, softening: 120, maxForce: 300 }), [world, pet, other])
  useEffect(() => {
    const h = HOME[step]
    pet.target = { x: h.pet[0], y: h.pet[1] }
    other.target = { x: h.other[0], y: h.other[1] }
    const q = reducedMotion ? 3 : 1
    pet.stiffness = 10 * q
    pet.damping = 6 * Math.sqrt(q)
    other.stiffness = 7 * q
    other.damping = 5.2 * Math.sqrt(q)
    field.strength = step.startsWith('held') || step === 'woven' ? 6e5 : 0
    fieldState.energy = 0.25 + GLOW[step] * 0.6
    fieldState.dim = 0
    if (step === 'woven' || step === 'pulse' || step === 'answered') complete()
  }, [step, pet, other, field, reducedMotion, complete])

  const act = (i: Intent) => {
    if (api.paused) return
    const s = stepRef.current
    if (i.type !== 'holdEnd') touch()
    switch (i.type) {
      case 'right':
      case 'select':
        if (s === 'apart') go('touch')
        else if (s === 'pulse' && i.type === 'select') go('answered')
        break
      case 'tap':
        if (s === 'apart') go('touch')
        else if (s === 'pulse' && Math.hypot(i.x - other.pos.x, i.y - other.pos.y) < 230) go('answered')
        break
      case 'holdStart':
        if (s === 'apart' || s === 'touch') {
          holding.current = true
          go('held-1')
        } else if (s === 'pulse') go('answered') // Space answers the pulse too
        else if (s === 'loose') {
          holding.current = true
          go('held-1')
        } else holding.current = true
        break
      case 'holdEnd':
        holding.current = false
        if (s === 'held-1') go('touch')
        else if (s === 'held-2') go('loose')
        else if (s === 'held-3') go('woven')
        break
    }
  }
  useIntents(act, !done.current)

  useDraggableBody(world, pet, { radius: 140, enabled: step === 'apart' || step === 'touch', onGrab: touch })
  useFrame(() => {
    // a stray release (e.g. window blur) must not leave the hold stuck
    if (holding.current && !(step.startsWith('held'))) holding.current = step === 'touch' ? holding.current : false
  })

  const idleHint = useHintDelay(m.idle, 9)
  const pulseOn = step === 'pulse' || step === 'answered'
  const glow = () => ({ x: (pet.pos.x + other.pos.x) / 2, y: (pet.pos.y + other.pos.y) / 2, size: 760, opacity: GLOW[stepRef.current] * 0.7, radius: 0.32, fill: 0.55, ring: 0 })
  const ringUrl = pulseOn ? '/assets/components/ring-loop-pulse-b.svg' : '/assets/components/ring-loop-calm.svg'
  const ringW = pulseOn ? 384 * (667.6 / 642) : 384

  return (
    <>
      <LiveAura get={glow} color="#bfe6e0" renderOrder={3} />
      <SvgSprite url={ringUrl} x={760} y={410} w={ringW} h={204} opacity={0.25 + GLOW[step] * 0.45} renderOrder={6} ease={4} />
      <Pet body={pet} size={260} state={PET[step]} />
      <OtherFigure body={other} size={240} variant="other-rejects-pet" state={OTHER[step]} ease={5} />
      {step === 'apart' && idleHint && <HintChevron x={pet.pos.x + 190} y={pet.pos.y} size={44} />}
      {(step === 'touch' || step === 'apart') && idleHint && <TouchRing x={pet.pos.x} y={pet.pos.y} size={210} />}
      {step === 'pulse' && <TouchRing x={other.pos.x} y={other.pos.y} size={260} opacity={0.8} />}
    </>
  )
}

const mod: SceneModule = { id: 3, title: meta.title, figmaScene: meta.figmaScene, minDwellMs: meta.minDwellMs, Component: Connection }
export default mod
