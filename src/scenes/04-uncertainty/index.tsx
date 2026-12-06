import { useEffect, useMemo, useRef, useState } from 'react'
import { OtherFigure, Pet, SvgSprite, TouchRing, type CharacterHandle, type OtherState, type PetState } from '../../characters'
import { SCENE_META } from '../../data/journey'
import { fieldState } from '../../engine/field'
import { createBody, usePhysics } from '../../physics'
import type { StageVariant } from '../../state/store'
import { useScene } from '../api'
import type { SceneModule, SceneProps } from '../types'
import { LiveAura, useHintDelay, useIntents, useStageSync, useStepMachine, type Intent, type Timer } from '../02-curiosity/kit'

const meta = SCENE_META[3]

/**
 * Scene 4 · Uncertainty (Figma "Scene 6"). Taps (click / Enter) tangle the ring around the Pet; each tangle
 * decays after 4 s. Stillness (hold Space, or press and hold) lets it breathe, loosen, clear; a reply follows.
 * Turning away (Left / swipe left) lets the distance grow instead.
 */
type Step = 'quiet' | 'tangle-1' | 'tangle-2' | 'tangle-3' | 'breathe' | 'clear' | 'reply' | 'followed' | 'away' | 'away-diverge'

const STAGE: Record<Step, StageVariant> = {
  quiet: 'start',
  'tangle-1': 'acting',
  'tangle-2': 'acting',
  'tangle-3': 'acting',
  breathe: 'acting',
  clear: 'consequence',
  reply: 'consequence',
  followed: 'consequence',
  away: 'alt',
  'away-diverge': 'alt',
}

const TIMERS: Partial<Record<Step, Timer<Step>>> = {
  'tangle-1': [4, 'quiet'],
  'tangle-2': [4, 'tangle-1'],
  'tangle-3': [4, 'tangle-2'],
  breathe: [6, 'clear'],
  clear: [3.5, 'reply'],
  reply: [2, 'done'],
  followed: [2.5, 'reply'],
  away: [3, 'away-diverge'],
  'away-diverge': [3, 'done'],
}

const PET_AT: Record<Step, [number, number]> = {
  quiet: [720, 437], 'tangle-1': [720, 437], 'tangle-2': [720, 437], 'tangle-3': [720, 437], breathe: [720, 437],
  clear: [720, 437], reply: [700, 437], followed: [690, 437], away: [560, 450], 'away-diverge': [520, 455],
}
const OTHER_AT: Record<Step, [number, number]> = {
  quiet: [1243, 567], 'tangle-1': [1250, 572], 'tangle-2': [1262, 580], 'tangle-3': [1275, 590], breathe: [1235, 565],
  clear: [1150, 555], reply: [1060, 545], followed: [980, 538], away: [1290, 610], 'away-diverge': [1380, 720],
}
const PET: Record<Step, PetState> = {
  quiet: 'uncertain', 'tangle-1': 'uncertain', 'tangle-2': 'agitated', 'tangle-3': 'agitated', breathe: 'uncertain',
  clear: 'neutral', reply: 'curious', followed: 'curious', away: 'withdrawn', 'away-diverge': 'withdrawn',
}
const OTHER: Record<Step, OtherState> = { quiet: 'present', 'tangle-1': 'present', 'tangle-2': 'present', 'tangle-3': 'present', breathe: 'present', clear: 'present', reply: 'present', followed: 'present', away: 'turning-away', 'away-diverge': 'turning-away' }
/** Coil diameter in Figma px: 468 calm -> 324 fully tangled. */
const COIL: Record<Step, number> = { quiet: 468, 'tangle-1': 420, 'tangle-2': 372, 'tangle-3': 324, breathe: 480, clear: 520, reply: 540, followed: 530, away: 440, 'away-diverge': 420 }
const LEVEL: Partial<Record<Step, number>> = { 'tangle-1': 1, 'tangle-2': 2, 'tangle-3': 3 }

function Uncertainty(_props: SceneProps) {
  const api = useScene(4)
  const world = usePhysics()
  const { reducedMotion, paused, complete } = api
  const pet = useMemo(() => world.add(createBody({ id: 'pet', x: 720, y: 437, radius: 130, stiffness: 12, damping: 6.5 })), [world])
  const other = useMemo(() => world.add(createBody({ id: 'other', x: 1243, y: 567, radius: 70, stiffness: 4, damping: 4 })), [world])
  const petRef = useRef<CharacterHandle>(null)
  const holding = useRef(false)
  const [flinch, setFlinch] = useState(false)

  const m = useStepMachine<Step>({
    initial: 'quiet',
    timers: TIMERS,
    onDone: complete,
    paused,
    gate: (s) => (s === 'breathe' ? holding.current : true),
  })
  const { step, stepRef, go, touch, done, time } = m
  useStageSync(api, step, (s) => STAGE[s], meta.narrative)

  useEffect(() => {
    const p = PET_AT[step]
    const o = OTHER_AT[step]
    pet.target = { x: p[0], y: p[1] }
    other.target = { x: o[0], y: o[1] }
    const q = reducedMotion ? 3 : 1
    pet.stiffness = 12 * q
    pet.damping = 6.5 * Math.sqrt(q)
    other.stiffness = 4 * q
    other.damping = 4 * Math.sqrt(q)
    const lvl = LEVEL[step] ?? 0
    fieldState.energy = step === 'clear' || step === 'reply' || step === 'followed' ? 0.6 : 0.25 + lvl * 0.18
    fieldState.dim = lvl === 3 ? 0.2 : step.startsWith('away') ? 0.15 : 0
  }, [step, pet, other, reducedMotion])
  useEffect(() => () => void (fieldState.dim = 0), [])

  useEffect(() => {
    if (!flinch) return
    const t = window.setTimeout(() => setFlinch(false), reducedMotion ? 120 : 320)
    return () => window.clearTimeout(t)
  }, [flinch, reducedMotion])

  const poke = () => {
    const s = stepRef.current
    const lvl = LEVEL[s]
    if (s === 'quiet') go('tangle-1')
    else if (lvl && lvl < 3) go(`tangle-${lvl + 1}` as Step)
    else if (lvl === 3) time.current = 0 // already as tight as it gets: keep it tight
    else return
    time.current = 0
    setFlinch(true)
    petRef.current?.impulse(0.7)
    if (!reducedMotion) {
      pet.vel.x += (Math.random() - 0.5) * 260
      pet.vel.y += (Math.random() - 0.5) * 200
    }
  }
  const turnAway = () => {
    const s = stepRef.current
    if (s === 'clear' || s === 'reply') go('followed') // they follow, at their own distance
    else if (s === 'quiet' || s.startsWith('tangle') || s === 'breathe') go('away')
  }

  useIntents((i: Intent) => {
    if (done.current || api.paused) return
    if (i.type !== 'holdEnd') touch()
    switch (i.type) {
      case 'tap':
      case 'select':
      case 'down':
        poke()
        break
      case 'left':
        turnAway()
        break
      case 'holdStart': {
        holding.current = true
        const s = stepRef.current
        if (s === 'quiet' || s.startsWith('tangle')) go('breathe')
        break
      }
      case 'holdEnd':
        holding.current = false
        if (stepRef.current === 'breathe') go('quiet')
        break
    }
  })

  const hint = useHintDelay(m.idle, 9) && step === 'quiet'
  const coilUrl = flinch ? '/assets/components/ring-coil-flinch.svg' : step === 'tangle-3' || step === 'reply' ? '/assets/components/ring-coil-pulse-b.svg' : '/assets/components/ring-coil-calm.svg'
  const coil = COIL[step]
  const lvl = LEVEL[step] ?? 0
  const ringGlow = () => ({ x: pet.pos.x, y: pet.pos.y, size: COIL[stepRef.current] * 1.45, opacity: 0.55 + (LEVEL[stepRef.current] ?? 0) * 0.1, radius: 0.34, fill: 0.1, ring: 0.28 })

  return (
    <>
      <LiveAura get={ringGlow} color="#a9c7e8" renderOrder={4} />
      <SvgSprite url={coilUrl} x={pet.pos.x} y={pet.pos.y} w={coil} h={coil} opacity={0.35 + lvl * 0.18} renderOrder={7} ease={reducedMotion ? 0 : 7} rotation={lvl * 0.35} />
      <Pet body={pet} size={270} state={PET[step]} handleRef={petRef} />
      <OtherFigure body={other} size={160} variant="other-rejects-pet" state={OTHER[step]} ease={5} />
      {hint && <TouchRing x={720} y={437} size={300} />}
    </>
  )
}

const mod: SceneModule = { id: 4, title: meta.title, figmaScene: meta.figmaScene, minDwellMs: meta.minDwellMs, Component: Uncertainty }
export default mod
