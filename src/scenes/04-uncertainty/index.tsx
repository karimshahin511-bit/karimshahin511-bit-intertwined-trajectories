import { useEffect, useRef, useState, type MutableRefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import { OtherFigure, Pet, SvgSprite, TouchRing, type CharacterHandle, type OtherState, type PetState } from '../../characters'
import { SCENE_META } from '../../data/journey'
import { fieldRipple, fieldState } from '../../engine/field'
import { input, subscribeGesture } from '../../engine/input'
import { useBody, usePhysics } from '../../physics'
import type { StageVariant } from '../../state/store'
import { useScene } from '../api'
import type { SceneModule, SceneProps } from '../types'
import { GlowDot, LiveAura, clamp01, useHintDelay, useIntents, useRewindState, useStageSync, useStepMachine, type Intent, type QuadState, type Timer } from '../kit'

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
  const pet = useBody(world, { id: 'pet', x: 720, y: 437, radius: 130, stiffness: 12, damping: 6.5 })
  const other = useBody(world, { id: 'other', x: 1243, y: 567, radius: 70, stiffness: 4, damping: 4 })
  const petRef = useRef<CharacterHandle>(null)
  const holding = useRef(false)
  /**
   * The ring's three loops. `relief` fills with gentle strokes along the ring and with stillness; a full measure
   * unwinds a level (or lets the ring breathe). Rough, fast strokes agitate (`agit`) and tighten it again.
   */
  const loops = useRef({ relief: 0, agit: 0, still: 0, local: [0, 0, 0], off: [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }], active: false, lastX: 0, lastY: 0, lastT: 0, near: -1, spin: 0 })
  const calm = useRef(false)
  useRewindState(
    'loops',
    () => ({ relief: loops.current.relief, agit: loops.current.agit, local: [...loops.current.local], holding: holding.current }),
    (v) => {
      loops.current.relief = v.relief
      loops.current.agit = v.agit
      loops.current.local = [...v.local]
      holding.current = v.holding
    },
  )
  const [flinch, setFlinch] = useState(false)

  const m = useStepMachine<Step>({
    initial: 'quiet',
    timers: TIMERS,
    onDone: complete,
    paused,
    gate: (s) => (s === 'breathe' ? holding.current || calm.current : true),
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
    fieldState.mood = lvl >= 2 ? 'tense' : step === 'breathe' || step === 'clear' ? 'calm' : step === 'reply' || step === 'followed' ? 'curious' : step.startsWith('away') ? 'withdrawn' : 'wary'
  }, [step, pet, other, reducedMotion])
  useEffect(
    () => () => {
      fieldState.dim = 0
      fieldState.tension = 0
    },
    [],
  )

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

  const ringR = () => COIL[stepRef.current] / 2
  const inBand = (x: number, y: number) => Math.abs(Math.hypot(x - pet.pos.x, y - pet.pos.y) - ringR()) < 120

  // direct manipulation of the loops: gentle strokes along the ring loosen them, rough ones tighten them
  useEffect(() => {
    const off = subscribeGesture((e) => {
      const L = loops.current
      if (api.paused) return
      if (e.type === 'down') {
        L.active = inBand(e.x, e.y)
        L.lastX = e.x
        L.lastY = e.y
        L.lastT = performance.now()
        const r = Math.hypot(e.x - pet.pos.x, e.y - pet.pos.y)
        if (L.active) fieldRipple(e.x, e.y, 0.35)
        void r
      } else if (e.type === 'move' && L.active) {
        const now = performance.now()
        const dts = Math.max(0.008, (now - L.lastT) / 1000)
        const seg = Math.hypot(e.x - L.lastX, e.y - L.lastY)
        const speed = seg / dts
        L.lastX = e.x
        L.lastY = e.y
        L.lastT = now
        if (done.current || !LEVEL_OR_QUIET.has(stepRef.current)) return
        touch()
        // which loop is the hand on
        const ang = Math.atan2(e.y - pet.pos.y, e.x - pet.pos.x)
        let best = 0
        let bd = 9
        for (let k = 0; k < 3; k++) {
          const a = loopAngle(k, performance.now() / 1000)
          const d = Math.abs(Math.atan2(Math.sin(ang - a), Math.cos(ang - a)))
          if (d < bd) {
            bd = d
            best = k
          }
        }
        L.near = best
        if (speed < 1000) {
          L.relief = Math.min(1.2, L.relief + seg / 520)
          L.local[best] = Math.min(1, L.local[best] + seg / 360)
          L.agit = Math.max(0, L.agit - seg / 1600)
        } else if (speed > 1500) {
          L.agit += seg / 1100
          L.relief = Math.max(0, L.relief - seg / 1500)
        }
      } else if (e.type === 'up') {
        L.active = false
        L.near = -1
      }
    })
    return off
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api.paused])

  useFrame((_, dt) => {
    if (paused || world.rewinding || done.current) return
    const L = loops.current
    const s = stepRef.current
    const lvl0 = LEVEL[s] ?? 0
    // stillness (no hand, no keys) is calming too
    const still = !input.down && input.speed < 140 && input.keys.size === 0
    L.still = still ? L.still + dt : 0
    calm.current = L.still > 0.6
    if (L.still > 1.5 && lvl0 > 0 && L.relief < 1) L.relief = Math.min(1.2, L.relief + 0.06 * dt)
    if (!L.active) L.relief = Math.max(0, L.relief - (still ? 0 : 0.03) * dt)
    for (let k = 0; k < 3; k++) L.local[k] = Math.max(0, L.local[k] - 0.1 * dt)
    // enough gentle strokes: unwind one level, or loosen into a breath from the lightest tangle
    if (L.relief >= 1) {
      L.relief = 0
      L.local = [0, 0, 0]
      if (lvl0 > 1) go(`tangle-${lvl0 - 1}` as Step)
      else if (lvl0 === 1 || s === 'quiet') go('breathe')
      fieldRipple(pet.pos.x, pet.pos.y, 0.7)
    }
    // rough handling tightens it
    if (L.agit >= 1) {
      L.agit = 0
      poke()
    }
    L.agit = Math.max(0, L.agit - 0.15 * dt)
    fieldState.tension = clamp01((lvl0 / 3) * 0.9 + L.agit * 0.4 - L.relief * 0.25)
  })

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
  }, true, { swipeFrom: (x, y) => !inBand(x, y) })

  const hint = useHintDelay(m.idle, 9) && step === 'quiet'
  const coilUrl = flinch ? '/assets/components/ring-coil-flinch.svg' : step === 'tangle-3' || step === 'reply' ? '/assets/components/ring-coil-pulse-b.svg' : '/assets/components/ring-coil-calm.svg'
  const coil = COIL[step]
  const lvl = LEVEL[step] ?? 0
  const ringGlow = () => ({ x: pet.pos.x, y: pet.pos.y, size: COIL[stepRef.current] * 1.45, opacity: 0.55 + (LEVEL[stepRef.current] ?? 0) * 0.1, radius: 0.34, fill: 0.1, ring: 0.28 })

  return (
    <>
      <LiveAura get={ringGlow} color="#a9c7e8" renderOrder={4} />
      <SvgSprite url={coilUrl} x={pet.pos.x} y={pet.pos.y} w={coil} h={coil} opacity={0.35 + lvl * 0.18} renderOrder={7} ease={reducedMotion ? 0 : 7} rotation={lvl * 0.35} />
      <LoopHandles pet={pet} loops={loops} coil={() => COIL[stepRef.current]} level={() => LEVEL[stepRef.current] ?? 0} />
      <Pet body={pet} size={270} state={PET[step]} handleRef={petRef} />
      <OtherFigure body={other} size={160} variant="other-rejects-pet" state={OTHER[step]} ease={5} />
      {hint && <TouchRing x={720} y={437} size={300} />}
    </>
  )
}

const LEVEL_OR_QUIET = new Set<Step>(['quiet', 'tangle-1', 'tangle-2', 'tangle-3'])
/** Angle of loop k on the ring (they drift slowly; a tight ring drifts faster). */
const loopAngle = (k: number, t: number) => -Math.PI / 2 + (k * Math.PI * 2) / 3 + t * 0.12

/** Three light beads where the ring has folded into loops: they wobble with the tangle and follow a stroking hand. */
function LoopHandles({ pet, loops, coil, level }: { pet: { pos: { x: number; y: number } }; loops: MutableRefObject<{ agit: number; local: number[]; off: Array<{ x: number; y: number }>; active: boolean; lastX: number; lastY: number; near: number }>; coil: () => number; level: () => number }) {
  const states = useRef<MutableRefObject<QuadState>[]>([0, 1, 2].map(() => ({ current: { x: 0, y: 0, w: 0, h: 0, opacity: 0 } })))
  const t = useRef(0)
  useFrame((_, dt) => {
    t.current += dt
    const L = loops.current
    const tight = level() / 3
    for (let k = 0; k < 3; k++) {
      const knot = clamp01(tight + L.agit * 0.4 - L.local[k] * 0.9)
      const a = loopAngle(k, t.current)
      const R = coil() / 2 + Math.sin(t.current * (2.2 + k) + k) * 6 * knot
      let tx = 0
      let ty = 0
      if (L.active && L.near === k) {
        tx = Math.max(-70, Math.min(70, (L.lastX - (pet.pos.x + Math.cos(a) * R)) * 0.6))
        ty = Math.max(-70, Math.min(70, (L.lastY - (pet.pos.y + Math.sin(a) * R)) * 0.6))
      }
      const o = L.off[k]
      const kk = 1 - Math.exp(-(tx || ty ? 16 : 6) * dt)
      o.x += (tx - o.x) * kk
      o.y += (ty - o.y) * kk
      const st = states.current[k].current
      st.x = pet.pos.x + Math.cos(a) * R + o.x + Math.sin(t.current * 9 + k * 2) * 5 * knot
      st.y = pet.pos.y + Math.sin(a) * R + o.y + Math.cos(t.current * 8 + k) * 5 * knot
      const sz = 34 + 46 * knot
      st.w = sz
      st.h = sz
      st.opacity = 0.2 + 0.55 * knot + (L.active && L.near === k ? 0.2 : 0)
    }
  })
  return (
    <>
      {states.current.map((st, k) => (
        <GlowDot key={k} state={st} color="#cfe3ff" renderOrder={8} />
      ))}
    </>
  )
}

const mod: SceneModule = { id: 4, title: meta.title, figmaScene: meta.figmaScene, minDwellMs: meta.minDwellMs, Component: Uncertainty }
export default mod
