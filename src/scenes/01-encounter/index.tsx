import { useEffect, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { OtherFigure, Pet, RopeTrail, TouchRing, type OtherState, type PetState } from '../../characters'
import { SCENE_META } from '../../data/journey'
import { dentEnergy, fieldPush, fieldState } from '../../engine/field'
import { input, subscribeGesture, subscribeKeys } from '../../engine/input'
import { useBody, useField, usePhysics } from '../../physics'
import type { StageVariant } from '../../state/store'
import { useScene } from '../api'
import type { SceneModule, SceneProps } from '../types'
import { GrabHalo, useGrab, useHintDelay, useRewindState, useStageSync, useStepMachine, type Timer } from '../kit'

const meta = SCENE_META[0]

/**
 * Scene 1 · Encounter (Figma "Scene 2"). A light at the edge of the night; another, cool and moving on its own.
 *
 * Mechanic (Figma): drag the Pet right to meet them (acting), left to turn away (alt); idle, they approach anyway.
 * Activity: SCULPT THE LIGHT. Dragging through the field pushes the light itself; the band bends where you stroke and
 * settles back under continuous physics, the Pet's trail reshapes with it, and the Other leans toward where the light
 * was disturbed. Enough sculpting (or a drag right, Enter, Right) lets the two lights notice each other.
 * Keyboard: arrows brush the light from the Pet (Right / Enter / Space also approach, Left turns away).
 */
type Step = 'start' | 'acting' | 'consequence' | 'alt'
const STAGE: Record<Step, StageVariant> = { start: 'start', acting: 'acting', consequence: 'consequence', alt: 'alt' }
const TIMERS: Partial<Record<Step, Timer<Step>>> = {
  start: [15, 'acting'],
  acting: [6, 'consequence'],
  consequence: [2.5, 'done'],
  alt: [6, 'done'],
}
const HOME: Record<Step, { pet: [number, number]; other: [number, number] }> = {
  start: { pet: [432, 359], other: [1288, 314] },
  acting: { pet: [432, 359], other: [835, 274] },
  consequence: { pet: [432, 308], other: [1080, 380] },
  alt: { pet: [216, 359], other: [1288, 314] },
}
const PET: Record<Step, PetState> = { start: 'neutral', acting: 'neutral', consequence: 'curious', alt: 'neutral' }
const OTHER: Record<Step, OtherState> = { start: 'present', acting: 'present', consequence: 'present', alt: 'turning-away' }
const SCULPT_TO_ACT = 1

function Encounter(_props: SceneProps) {
  const api = useScene(1)
  const world = usePhysics()
  const { paused, complete, reducedMotion } = api
  const pet = useBody(world, { id: 'pet', x: 432, y: 359, radius: 96, stiffness: 14, damping: 7 })
  const other = useBody(world, { id: 'other', x: 1288, y: 314, radius: 60, stiffness: 10, damping: 6 })
  const sculpt = useRef({ v: 0, x: 1000, y: 330, live: 0 })

  const m = useStepMachine<Step>({
    initial: 'start',
    timers: TIMERS,
    onDone: complete,
    paused,
    gate: (s) => (s === 'start' ? !input.down : true),
  })
  const { step, stepRef, go, touch } = m
  useStageSync(api, step, (s) => STAGE[s], meta.narrative)
  useRewindState(
    'sculpt',
    () => ({ ...sculpt.current }),
    (s) => Object.assign(sculpt.current, s),
  )

  // weak magnetic pull between the two lights (attracts once acting)
  const field = useField(world, { a: pet, b: other, strength: 0, softening: 80, maxForce: 600 })
  useEffect(() => {
    field.strength = step === 'acting' || step === 'consequence' ? 9e6 : 0
    const h = HOME[step]
    pet.target = { x: h.pet[0], y: h.pet[1] }
    other.target = { x: h.other[0], y: h.other[1] }
    const q = reducedMotion ? 3 : 1
    pet.stiffness = 14 * q
    // the Other is a distant presence: only the field nudges it, its spring leashes it home
    other.stiffness = (step === 'start' ? 10 : 3) * q
    fieldState.energy = step === 'start' ? 0.2 : 0.7
    fieldState.mood = step === 'alt' ? 'withdrawn' : step === 'start' ? 'neutral' : 'curious'
  }, [step, pet, other, field, reducedMotion])
  useEffect(
    () => () => {
      fieldState.sculpt = 0.35
    },
    [],
  )

  const grab = useGrab(world, pet, {
    radius: 110,
    onGrab: touch,
    onMove: (dx) => {
      if (dx > 140 && stepRef.current === 'start') go('acting')
      if (dx < -140 && stepRef.current === 'start') go('alt')
    },
  })

  // sculpting: strokes through the light (anywhere but on the Pet) bend it; the amount is the stroke length
  useEffect(() => {
    fieldState.sculpt = 2.4
    let last: { x: number; y: number } | null = null
    const off = subscribeGesture((e) => {
      if (api.paused) return
      if (e.type === 'down') last = { x: e.x, y: e.y }
      else if (e.type === 'move' && last) {
        const d = Math.hypot(e.x - last.x, e.y - last.y)
        last = { x: e.x, y: e.y }
        if (grab.held.current) return
        touch()
        const sc = sculpt.current
        sc.v = Math.min(1.6, sc.v + d / 1500)
        sc.x = e.x
        sc.y = e.y
        if (sc.v >= SCULPT_TO_ACT && stepRef.current === 'start') go('acting')
      } else if (e.type === 'up') last = null
    })
    // keyboard: arrows brush the light from the Pet
    const offK = subscribeKeys((e) => {
      if (e.type !== 'down' || api.paused) return
      const dir: Record<string, [number, number]> = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
      const d = dir[e.key]
      if (d) {
        touch()
        fieldPush(pet.pos.x + d[0] * 90, pet.pos.y + d[1] * 90, d[0] * 900, d[1] * 900, 2)
        const sc = sculpt.current
        sc.v = Math.min(1.6, sc.v + 0.22)
        sc.x = pet.pos.x + d[0] * 240
        sc.y = pet.pos.y + d[1] * 240
        if (e.key === 'ArrowLeft' && stepRef.current === 'start') go('alt')
        else if ((e.key === 'ArrowRight' || sc.v >= SCULPT_TO_ACT) && stepRef.current === 'start') go('acting')
      } else if ((e.key === 'Enter' || e.key === 'Space') && stepRef.current === 'start') {
        touch()
        go('acting')
      }
    })
    return () => {
      off()
      offK()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api.paused])

  useFrame((_, dt) => {
    if (paused || world.rewinding) return
    const sc = sculpt.current
    // how much light is bent right now (0..1) -> the Other leans toward where it was disturbed
    const live = Math.min(1, dentEnergy() / 1.4)
    sc.live += (live - sc.live) * (1 - Math.exp(-5 * dt))
    sc.v = Math.max(0, sc.v - 0.012 * dt)
    const home = HOME[stepRef.current].other
    const dx = sc.x - home[0]
    const dy = sc.y - home[1]
    const d = Math.hypot(dx, dy) || 1
    const lean = stepRef.current === 'alt' ? -0.4 : 1
    other.target = { x: home[0] + (dx / d) * 70 * sc.live * lean, y: home[1] + (dy / d) * 50 * sc.live * lean }
    if (stepRef.current === 'start') {
      fieldState.energy = 0.2 + sc.live * 0.45
      fieldState.mood = sc.live > 0.15 ? 'curious' : 'neutral'
    }
  })

  const showHint = useHintDelay(m.idle, 8) && step === 'start'
  const otherSize = step === 'start' || step === 'alt' ? 96 : 192
  return (
    <>
      <GrabHalo body={pet} grab={grab} size={340} />
      <RopeTrail body={pet} />
      <Pet body={pet} size={192} state={PET[step]} />
      <OtherFigure body={other} size={otherSize} ease={5} variant="other-rejects-pet" state={OTHER[step]} />
      {showHint && <TouchRing x={pet.pos.x} y={pet.pos.y} size={190} />}
    </>
  )
}

const mod: SceneModule = { id: 1, title: meta.title, figmaScene: meta.figmaScene, minDwellMs: meta.minDwellMs, Component: Encounter }
export default mod
