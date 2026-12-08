import { useEffect, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { HintChevron, OtherFigure, Pet, RopeTrail, TouchRing, type OtherState, type PetState } from '../../characters'
import { SCENE_META } from '../../data/journey'
import { fieldState } from '../../engine/field'
import { input } from '../../engine/input'
import { useBody, useField, usePhysics } from '../../physics'
import type { StageVariant } from '../../state/store'
import { useScene } from '../api'
import type { SceneModule, SceneProps } from '../types'
import { PARTNER_LINE, GRAPH_NODES, fractionAlong } from '../../graph/data'
import { fitToRect, followLag, leaderProgress, makeSampler, slicePolyline } from '../../narrative/trajectory'
import { useSceneBeats } from '../../narrative/useBeat'
import { compose } from '../../narrative/compose'
import { relational } from '../../engine/relational'
import { RelationalAura, GrabHalo, LiveAura, clamp01, useGrab, useHintDelay, useIntents, useRewindState, useStageSync, useStepMachine, type Intent, type Timer } from '../kit'

const meta = SCENE_META[1]

/**
 * Scene 2 · Curiosity (Figma "Scene 3"). Approach, stay, or step back.
 * Steps (scenes.json): rest -> noticed -> stay | near -> met | (near + approach again) rushed -> wary | back -> followed.
 * Slow approach is met by the Other; rushing makes it draw back to keep its own light.
 * Storyboard beats: CURIOSITY (every step above; the accent of the other's colour appears around the Pet's aura and stays)
 * then FOLLOWING (`follow`): the Other moves off along an irregular authored line and the Pet follows it; after ~5.5 s they
 * catch up and the story moves on to Connection. Every route through Curiosity ends in `follow`.
 */
type Step = 'rest' | 'noticed' | 'stay' | 'near' | 'met' | 'rushed' | 'wary' | 'back' | 'followed' | 'follow'
/** Seconds the Pet takes to catch the Other (the storyboard says ~5-6 s) and the whole follow step. */
const CATCH_UP_S = 5.5
const FOLLOW_S = 6.4

const STAGE: Record<Step, StageVariant> = { rest: 'start', noticed: 'start', stay: 'consequence', near: 'acting', met: 'consequence', rushed: 'acting', wary: 'consequence', back: 'alt', followed: 'consequence', follow: 'acting' }

const TIMERS: Partial<Record<Step, Timer<Step>>> = {
  rest: [4, 'noticed'],
  noticed: [5, 'stay'],
  stay: [6, 'follow'],
  near: [2.5, 'met'],
  met: [3, 'follow'],
  rushed: [2, 'wary'],
  wary: [3, 'follow'],
  back: [1.5, 'followed'],
  followed: [3, 'follow'],
  follow: [FOLLOW_S, 'done'],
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
  follow: { pet: [440, 418], other: [900, 270] },
}

const PET: Record<Step, PetState> = { rest: 'neutral', noticed: 'curious', stay: 'curious', near: 'curious', met: 'connected', rushed: 'uncertain', wary: 'uncertain', back: 'uncertain', followed: 'curious', follow: 'curious' }
const OTHER: Record<Step, OtherState> = { rest: 'present', noticed: 'present', stay: 'present', near: 'present', met: 'present', rushed: 'turning-away', wary: 'turning-away', back: 'present', followed: 'present', follow: 'present' }

function Curiosity(_props: SceneProps) {
  const api = useScene(2)
  const world = usePhysics()
  const { reducedMotion, paused, complete } = api
  const pet = useBody(world, { id: 'pet', x: 440, y: 418, radius: 120, stiffness: 14, damping: 7 })
  const other = useBody(world, { id: 'other', x: 1100, y: 195, radius: 90, stiffness: 5, damping: 4.4, drag: 1.4 })

  const rush = useRef({ t: 0 }).current
  /** Live wariness 0..1: how fast the Pet is closing on them, read and shaped by the player. `hold` = keyboard creep time. */
  const wary = useRef({ w: 0, hold: 0, px: Number.NaN, py: 0, cl: 0, sustain: 0 })
  useRewindState(
    'wary',
    () => ({ ...wary.current }),
    (v) => Object.assign(wary.current, v),
  )
  // a slow approach lets them settle; while they are still wary the touch waits
  const m = useStepMachine<Step>({ initial: 'rest', timers: TIMERS, onDone: complete, paused, gate: (st) => st !== 'near' || wary.current.w < 0.5 })
  const { step, stepRef, go, touch, done } = m
  useStageSync(api, step, (s) => STAGE[s], meta.narrative)

  // light attraction / repulsion between the two lights (soft; the spring leash does most of the work)
  const field = useField(world, { a: pet, b: other, strength: 0, softening: 90, maxForce: 500 })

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
    fieldState.mood = retreating ? 'wary' : step === 'met' ? 'connected' : step === 'rest' ? 'neutral' : 'curious'
  }, [step, pet, other, field, reducedMotion])
  useEffect(
    () => () => {
      fieldState.dim = 0
      fieldState.tension = 0
    },
    [],
  )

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
  const grab = useGrab(world, pet, { radius: 140, onGrab: touch })
  useFrame((_, dt) => {
    const wy = wary.current
    if (paused || done.current || world.rewinding) {
      wy.px = Number.NaN // the next measured speed must not include a teleport
      return
    }
    const dx = other.pos.x - pet.pos.x
    const dy = other.pos.y - pet.pos.y
    const d = Math.hypot(dx, dy) || 1
    const closing = (pet.vel.x * dx + pet.vel.y * dy) / d
    const s = stepRef.current
    // keyboard: hold Right past a beat to keep approaching; the longer it is held, the faster you close in
    const creeping = input.keys.has('ArrowRight') && (s === 'near' || s === 'noticed' || s === 'stay' || s === 'rest')
    wy.hold = creeping ? wy.hold + dt : 0
    if (wy.hold > 0.35 && pet.target) pet.target = { x: Math.min(other.pos.x - 240, pet.target.x + (70 + 420 * clamp01((wy.hold - 0.35) / 1.6)) * dt), y: pet.target.y }
    // wariness: continuous in approach speed (rises quickly, settles slowly), felt by the Other as a push away
    // measured closing speed of the Pet (a held body has no velocity of its own, so read its actual travel)
    if (!Number.isNaN(wy.px) && dt > 0) {
      const mc = ((pet.pos.x - wy.px) * dx + (pet.pos.y - wy.py) * dy) / d / dt
      wy.cl += (mc - wy.cl) * (1 - Math.exp(-12 * dt))
    }
    wy.px = pet.pos.x
    wy.py = pet.pos.y
    const approaching = (world.isDragging || wy.hold > 0.35) && d < 780
    const wt = approaching ? clamp01((Math.max(closing, wy.cl) - 90) / 460) : 0
    wy.w += (wt - wy.w) * (1 - Math.exp(-(wt > wy.w ? 6 : 0.9) * dt))
    if (wy.w > 0.02 && s !== 'rushed' && s !== 'wary') {
      other.vel.x -= (dx / d) * wy.w * 190 * dt
      other.vel.y -= (dy / d) * wy.w * 190 * dt
    }
    // sustained rushing (not a single quick move) is too fast
    wy.sustain = wy.w > 0.85 ? wy.sustain + dt : Math.max(0, wy.sustain - dt)
    if (wy.sustain > 0.5 && (s === 'near' || s === 'noticed' || s === 'stay' || s === 'rest')) {
      wy.sustain = 0
      go('rushed')
    }
    fieldState.tension = wy.w * 0.9
    if (wy.w > 0.3 && s !== 'rushed' && s !== 'wary') fieldState.mood = 'wary'
    else if (fieldState.mood === 'wary' && s !== 'rushed' && s !== 'wary') fieldState.mood = s === 'met' ? 'connected' : s === 'rest' ? 'neutral' : 'curious'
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

  // their personal space, readable: it widens and brightens as they grow wary, and glows softly when you are welcome
  const comfort = () => {
    const w = wary.current.w
    const d = Math.hypot(other.pos.x - pet.pos.x, other.pos.y - pet.pos.y)
    const r = 250 + 260 * w
    const welcome = stepRef.current === 'met' ? 0.35 : d < r && w < 0.2 ? 0.16 : 0
    return { x: other.pos.x, y: other.pos.y, size: r * 2, opacity: 0.1 + w * 0.5 + welcome, radius: 0.46, fill: 0.04 + w * 0.1, ring: 0.45 + w * 0.4 }
  }

  return (
    <>
      <LiveAura get={glow} color="#a9c7e8" renderOrder={4} />
      <LiveAura get={comfort} color="#b9a7ff" renderOrder={3} />
      <GrabHalo body={pet} grab={grab} size={360} />
      <Pet body={pet} size={270} state={PET[step]} />
      <OtherFigure body={other} size={240} variant="other-rejects-pet" state={OTHER[step]} opacity={step === 'wary' ? 0.8 : 1} ease={5} />
      {showHint && <HintChevron x={pet.pos.x + 190} y={pet.pos.y} size={44} />}
      {showHint && <TouchRing x={pet.pos.x} y={pet.pos.y - 10} size={200} />}
    </>
  )
}

const mod: SceneModule = { id: 2, title: meta.title, figmaScene: meta.figmaScene, minDwellMs: meta.minDwellMs, Component: Curiosity }
export default mod
