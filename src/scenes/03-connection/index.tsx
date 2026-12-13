import { useEffect, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { GestureCue, HoldProgress, OtherFigure, PET_STATES, Pet, useFirstInputPending, type OtherState, type PetState } from '../../characters'
import { affectionLight, type AffectionLight } from './affection'
import { SCENE_META } from '../../data/journey'
import { fieldRipple, fieldState } from '../../engine/field'
import { input, subscribeGesture, subscribeKeys, subscribePinch, subscribeWheel } from '../../engine/input'
import { rewindInput, useBody, useField, usePhysics } from '../../physics'
import type { StageVariant } from '../../state/store'
import { useScene } from '../api'
import { setShot } from '../../engine/framing'
import { figmaToScreen } from '../../engine/stage'
import { getStage } from '../../engine/metrics'
import type { SceneModule, SceneProps } from '../types'
import { useSceneBeats } from '../../narrative/useBeat'
import { setAnxiety, setRelational } from '../../engine/relational'
import { emitNarrative } from '../../narrative/events'
import { BlackHoleLensing } from '../../engine/optics'
import { sound } from '../../sound/engine'
import { CommonLight, RelationalAura, GrabHalo, LiveAura, clamp01, dbgB, useGrab, useHintDelay, useIntents, useRewindState, useStageSync, useStepMachine, type Intent, type Timer } from '../kit'

const meta = SCENE_META[2]

/**
 * Scene 3 · Connection (Figma "Scene 4"). Two lights on one loop.
 * apart -> (drag / Right / click) touch -> hold Space or press-and-hold: held-1 -> held-2 -> held-3 -> release: woven
 * -> a pulse from the Partner: answer it (Enter / click / Space) -> answered, or it fades back to woven.
 * Releasing at held-2 loosens the hold: loose.
 */
type Step = 'apart' | 'touch' | 'held-1' | 'held-2' | 'held-3' | 'woven' | 'pulse' | 'answered' | 'loose' | 'blackhole'
/**
 * Storyboard beats: CONNECTION (every step above) then BLACK HOLE (`blackhole`): a dark spiral emerges at the centre of the
 * infinity, absorbs the shared light, the motion desynchronises, the other detaches and gently disappears, the Pet stays central.
 * Every route ends there: answering the pulse, being woven for a while, or loosening the hold.
 */

const STAGE: Record<Step, StageVariant> = { apart: 'start', touch: 'acting', 'held-1': 'acting', 'held-2': 'acting', 'held-3': 'acting', woven: 'consequence', pulse: 'consequence', answered: 'consequence', loose: 'alt', blackhole: 'consequence' }

const TIMERS: Partial<Record<Step, Timer<Step>>> = {
  touch: [15, 'done'],
  'held-1': [2.5, 'held-2'],
  'held-2': [2.5, 'held-3'],
  woven: [4, 'pulse'],
  pulse: [4, 'woven'], // time to notice the pulse and answer it
  answered: [3, 'blackhole'],
  loose: [6, 'blackhole'],
  blackhole: [8, 'done'],
}

const HOME: Record<Step, { pet: [number, number]; other: [number, number] }> = {
  apart: { pet: [457, 488], other: [1020, 481] },
  touch: { pet: [590, 450], other: [930, 452] },
  'held-1': { pet: [630, 450], other: [890, 455] },
  'held-2': { pet: [660, 450], other: [895, 455] },
  'held-3': { pet: [690, 448], other: [850, 450] },
  woven: { pet: [660, 450], other: [865, 452] },
  pulse: { pet: [655, 450], other: [870, 452] },
  answered: { pet: [690, 448], other: [835, 450] },
  loose: { pet: [520, 470], other: [985, 480] },
  blackhole: { pet: [430, 560], other: [1400, 250] }, // the Pet is left aside, watching the shared light go
}

/**
 * Once they touch, the two lights share one orbit around the point between them (the storyboard's loop): opposite
 * each other on the same circle, so they turn together and never overlap. ORBIT_MIN is a hard floor on the distance
 * between their centres, above the sum of their visible bodies.
 */
const ORBIT_C = { x: 745, y: 450 }
const ORBIT_MIN = 290
/**
 * The loop they share is the infinity drawn in the background (a lemniscate, half-width LOOP_A, lobes LOOP_K tall): both
 * lights travel ALL of it, one behind the other by LOOP_PHASE (the phase that keeps them farthest apart: never closer
 * than ~370 px, so they never touch or overlap), like two lights on the same loop.
 */
const LOOP_A = 445
const LOOP_K = 1.18
const LOOP_PHASE = 1.3
function loopAt(t: number): { x: number; y: number } {
  const s = Math.sin(t)
  const d = 1 + s * s
  return { x: ORBIT_C.x + (LOOP_A * Math.cos(t)) / d, y: ORBIT_C.y + (LOOP_K * LOOP_A * s * Math.cos(t)) / d }
}
/** The loop parameter nearest a point (to join the loop from where the Pet stands, without a jump). */
function loopParam(x: number, y: number): number {
  let best = 0
  let bd = Infinity
  for (let i = 0; i < 128; i++) {
    const t = (i / 128) * Math.PI * 2
    const p = loopAt(t)
    const d = (p.x - x) ** 2 + (p.y - y) ** 2
    if (d < bd) {
      bd = d
      best = t
    }
  }
  return best
}
const ORBITING = new Set<Step>(['held-1', 'held-2', 'held-3', 'woven', 'pulse', 'answered'])
const HOLD_S = 2.5 // per held step (TIMERS)

const PET: Record<Step, PetState> = { apart: 'curious', touch: 'curious', 'held-1': 'connected', 'held-2': 'connected', 'held-3': 'connected', woven: 'connected', pulse: 'connected', answered: 'excited', loose: 'curious', blackhole: 'neutral' }
const OTHER: Record<Step, OtherState> = { apart: 'present', touch: 'present', 'held-1': 'present', 'held-2': 'turning-away', 'held-3': 'present', woven: 'present', pulse: 'present', answered: 'present', loose: 'turning-away', blackhole: 'turning-away' }
/** between-glow intensity (Figma: 0.3 -> 0.9 as held). */
const GLOW: Record<Step, number> = { apart: 0.3, touch: 0.4, 'held-1': 0.55, 'held-2': 0.7, 'held-3': 0.9, woven: 0.75, pulse: 0.95, answered: 1, loose: 0.35, blackhole: 0 }

function Connection(_props: SceneProps) {
  const api = useScene(3)
  const world = usePhysics()
  const { reducedMotion, paused, complete } = api
  const pet = useBody(world, { id: 'pet', x: 457, y: 488, radius: 120, stiffness: 10, damping: 6 })
  const other = useBody(world, { id: 'other', x: 1020, y: 481, radius: 100, stiffness: 7, damping: 5.2 })
  const holding = useRef(false)
  /** Weave: `braid` counts half-twists of the two threads, `phase` swings with the hand, `tension` is how hard they are pulled. */
  const weave = useRef({ braid: 0, phase: 0, turns: 0.75, tension: 0, over: 0, lastY: 0 })
  useRewindState(
    'weave',
    () => ({ ...weave.current, holding: holding.current }),
    (v) => {
      Object.assign(weave.current, v)
      holding.current = v.holding
    },
  )

  /** Affection told by light: each light's level and how far their colours meet (smoothed; see affection.ts). */
  const aff = useRef<AffectionLight>({ pet: 1, other: 1, align: 0, overshadow: 0, smother: 0 })
  const fin = useRef(false)
  const finish = () => {
    if (fin.current) return
    fin.current = true
    complete()
    // the optical distortion carries the story into Uncertainty
    api.transition('lensing', 500)
  }
  const woven = useRef(0)
  /** angle of the Pet on the shared orbit (the Other sits opposite). */
  const orbit = useRef({ th: Math.PI, w: 0 })
  const m = useStepMachine<Step>({ initial: 'apart', timers: TIMERS, onDone: finish, paused, gate: (s) => (s === 'held-1' || s === 'held-2' ? holding.current : true) })
  const { step, stepRef, go, touch, done } = m
  useStageSync(api, step, (s) => STAGE[s], meta.narrative)
  useSceneBeats(3, step === 'blackhole' ? 'blackhole' : 'connection')
  // relational light of the Connection beat: the shared light and the coordination grow with the hold, the intensity follows
  useEffect(() => {
    if (step === 'blackhole') return
    setRelational({ shared: GLOW[step] * 0.9, coherence: step === 'loose' ? 0.15 : GLOW[step], intensity: 0.4 + 0.5 * GLOW[step] })
    if (step === 'woven' && ++woven.current >= 3) go('blackhole') // woven for a while: the black hole emerges
    if (step === 'held-3') emitNarrative({ type: 'hold-complete', beat: 'connection', target: 'connection' })
    if (step === 'touch') sound.cue('heartbeat-boom')
    if (step === 'answered') sound.cue('moon-expanding') // answered: their light opens outward
    sound.layer('gesture', step === 'held-1' || step === 'held-2' ? 'puzzle-drag' : null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step])

  // the two lights lean toward each other once touching (soft magnetic field)
  const field = useField(world, { a: pet, b: other, strength: 0, softening: 120, maxForce: 300 })
  useEffect(() => {
    const h = HOME[step]
    pet.target = { x: h.pet[0], y: h.pet[1] }
    other.target = { x: h.other[0], y: h.other[1] }
    const q = reducedMotion ? 3 : 1
    pet.stiffness = 10 * q
    pet.damping = 6 * Math.sqrt(q)
    other.stiffness = 7 * q
    other.damping = 5.2 * Math.sqrt(q)
    field.strength = 0 // the shared orbit replaces the pull: a pull would press the two bodies into each other
    fieldState.energy = 0.25 + GLOW[step] * 0.6
    fieldState.dim = step === 'blackhole' ? 0.3 : 0
    // group review (2026-12-12): a dark stage, only the loop of light and the two characters
    fieldState.shadow = 0.9
    // the heart: a flutter as they touch, racing as the black hole swallows the shared light
    setAnxiety(step === 'blackhole' ? 0.85 : step === 'touch' ? 0.35 : step === 'loose' ? 0.45 : 0)
    // bound together, the two fill the screen; the black hole pulls back to show how small they are
    // one steady shot from the weaving to the answer (no zooming out for the pulse in between)
    setShot(step === 'held-3' || step === 'woven' || step === 'pulse' || step === 'answered' ? { zoom: 1.7, focus: 'pair' } : null)
    fieldState.mood = step === 'blackhole' ? 'withdrawn' : step === 'loose' ? 'withdrawn' : step === 'held-3' || step === 'woven' || step === 'answered' ? 'warm' : step === 'apart' ? 'curious' : 'connected'
    if (step === 'woven' || step === 'pulse' || step === 'answered') complete()
  }, [step, pet, other, field, reducedMotion, complete])

  const actRef = useRef<(i: Intent) => void>(() => {})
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
  actRef.current = act
  // a held press may drag: that is the weave
  useIntents(act, !done.current, { holdDragPx: Number.POSITIVE_INFINITY })

  // bringing two fingers together brings the two lights together (approach: De Rooij & Jones 2015); a trackpad pinch
  // does the same on a laptop. Spreading the fingers apart lets go. The one-finger hold and Space stay the alternatives.
  useEffect(() => {
    rewindInput.twoFinger = false
    let pinching = false
    let total = 1
    let least = 1
    let quiet: number | undefined
    const begin = (x: number, y: number) => {
      if (pinching) return
      pinching = true
      total = 1
      least = 1
      actRef.current({ type: 'holdStart', x, y, src: 'pointer' })
    }
    const end = (x: number, y: number) => {
      if (!pinching) return
      pinching = false
      actRef.current({ type: 'holdEnd', x, y, src: 'pointer' })
    }
    const offP = subscribePinch((e) => {
      if (e.type === 'start') begin(e.x, e.y)
      else if (e.type === 'move') {
        total *= e.scale
        least = Math.min(least, total)
        if (total / least > 1.3) end(e.x, e.y) // fingers spread apart again: letting go
      } else end(e.x, e.y)
    })
    const offW = subscribeWheel((e) => {
      if (!e.pinch || e.dy <= 0) return // trackpad pinch-in arrives as ctrl+wheel with positive dy
      begin(e.x, e.y)
      window.clearTimeout(quiet)
      quiet = window.setTimeout(() => end(e.x, e.y), 320)
    })
    return () => {
      offP()
      offW()
      window.clearTimeout(quiet)
      rewindInput.twoFinger = true
    }
  }, [])

  const grab = useGrab(world, pet, { radius: 140, enabled: step === 'apart' || step === 'touch', onGrab: touch })

  // weaving: while holding, strokes up and down braid the two lines; hands that pull hard strain them
  useEffect(() => {
    const isHeld = () => holding.current && stepRef.current.startsWith('held')
    const off = subscribeGesture((e) => {
      const w = weave.current
      if (e.type === 'down') w.lastY = e.y
      else if (e.type === 'move') {
        const dy = e.y - w.lastY
        w.lastY = e.y
        if (!isHeld() || api.paused) return
        w.braid += Math.abs(dy) / 190
        w.phase += dy / 120
        touch()
      }
    })
    const offK = subscribeKeys((e) => {
      if (e.type !== 'down' || e.repeat || !isHeld() || api.paused) return
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        const w = weave.current
        w.braid += 0.7
        w.phase += e.key === 'ArrowUp' ? -1.1 : 1.1
        w.tension = Math.min(1, w.tension + 0.12)
        touch()
      }
    })
    return () => {
      off()
      offK()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api.paused])
  useFrame((_, dt) => {
    // a stray release (e.g. window blur) must not leave the hold stuck
    if (holding.current && !(step.startsWith('held'))) holding.current = step === 'touch' ? holding.current : false
    if (paused || world.rewinding) return
    const w = weave.current
    const s = stepRef.current
    const weaving = holding.current && s.startsWith('held')
    const gap = Math.hypot(other.pos.x - pet.pos.x, other.pos.y - pet.pos.y)
    const sp = input.down ? Math.min(1, input.speed / 1700) : 0
    const target = weaving ? clamp01(0.1 + sp * 0.85 + Math.max(0, gap - 330) / 420) : s === 'woven' || s === 'pulse' ? 0.08 : 0.03
    w.tension += (target - w.tension) * (1 - Math.exp(-(target > w.tension ? 5 : 1.3) * dt))
    // threads settle back toward a relaxed braid when left alone
    if (!weaving) w.braid = Math.max(0, w.braid - 0.08 * dt)
    // a braided hold passes the time a little faster
    if (weaving && w.braid > 2.5 && !done.current && m.time.current >= 0) m.time.current += dt * 0.5
    // pulled too hard: the threads slip, the braid loosens, the Partner drifts a little away
    w.over = w.tension > 0.9 ? w.over + dt : Math.max(0, w.over - dt)
    if (w.over > 0.5) {
      w.over = 0
      w.braid *= 0.4
      w.tension = 0.45
      other.vel.x += 240
      fieldRipple((pet.pos.x + other.pos.x) / 2, (pet.pos.y + other.pos.y) / 2, 0.9)
    }
    // the shared orbit: both targets on one circle, opposite each other; the turn quickens as the bond grows
    const o = orbit.current
    if (ORBITING.has(s)) {
      // same clock as the physics (clamped), so the bodies can follow the turn on a slow device too
      const dtc = Math.min(dt, 0.05)
      // a full turn of the loop takes ~8-14 s and quickens as the bond grows
      const wTarget = reducedMotion ? 0.05 : 0.45 + 0.35 * GLOW[s] + Math.min(w.braid, 6) * 0.02
      o.w += (wTarget - o.w) * (1 - Math.exp(-1.2 * dtc))
      o.th += o.w * dtc
      const pp = loopAt(o.th)
      const op = loopAt(o.th + LOOP_PHASE)
      pet.target = { x: pp.x, y: pp.y }
      other.target = { x: op.x, y: op.y }
      // carried along the orbit (kinematic), easing in from wherever they stand
      const k = 1 - Math.exp(-(reducedMotion ? 12 : 4) * dtc)
      for (const [b, tx, ty] of [[pet, pp.x, pp.y], [other, op.x, op.y]] as const) {
        b.pos.x += (tx - b.pos.x) * k
        b.pos.y += (ty - b.pos.y) * k
        b.vel.x *= 0.5
        b.vel.y *= 0.5
      }
    } else {
      o.w = 0
      // re-enter the orbit from where the Pet stands (no jump)
      o.th = loopParam(pet.pos.x, pet.pos.y)
    }
    // never overlapping: a hard floor on the distance between the two centres
    if (s !== 'blackhole') {
      const dx = other.pos.x - pet.pos.x
      const dy = other.pos.y - pet.pos.y
      const d = Math.hypot(dx, dy) || 1
      if (d < ORBIT_MIN) {
        const push = (ORBIT_MIN - d) / 2
        const ux = dx / d
        const uy = dy / d
        pet.pos.x -= ux * push
        pet.pos.y -= uy * push
        other.pos.x += ux * push
        other.pos.y += uy * push
        const vn = (other.vel.x - pet.vel.x) * ux + (other.vel.y - pet.vel.y) * uy
        if (vn < 0) {
          pet.vel.x += ux * vn * 0.5
          pet.vel.y += uy * vn * 0.5
          other.vel.x -= ux * vn * 0.5
          other.vel.y -= uy * vn * 0.5
        }
      }
    }
    // affection as light intensity: a steady hold lights both equally, a hard pull lets the Pet outshine the Other,
    // merging for too long dims them both
    {
      const want = s === 'blackhole' ? { pet: 0.8, other: 0.4, align: 0, overshadow: 0, smother: 0 } : affectionLight({ bond: GLOW[s], tension: w.tension, braid: w.braid })
      const a = aff.current
      const k = 1 - Math.exp(-2.5 * Math.min(dt, 0.1))
      a.pet += (want.pet - a.pet) * k
      a.other += (want.other - a.other) * k
      a.align += (want.align - a.align) * k
      a.overshadow = want.overshadow
      a.smother = want.smother
      dbgB('affection', { ...a })
    }
    fieldState.tension = w.tension * 0.85
    dbgB('orbit', { step: s, th: orbit.current.th, gap: Math.hypot(other.pos.x - pet.pos.x, other.pos.y - pet.pos.y), pet: [pet.pos.x, pet.pos.y], other: [other.pos.x, other.pos.y], otherOnScreen: figmaToScreen(other.pos.x, other.pos.y, getStage()) })
    if (weaving && w.tension > 0.62) fieldState.mood = 'tense'
    else if (fieldState.mood === 'tense') fieldState.mood = s === 'held-3' || s === 'woven' ? 'warm' : 'connected'
  })

  const idleHint = useHintDelay(m.idle, 9)
  const firstInput = useFirstInputPending()
  // the light where their colours meet: as bright as the two lights are aligned
  const glow = () => ({ x: (pet.pos.x + other.pos.x) / 2, y: (pet.pos.y + other.pos.y) / 2, size: 760, opacity: aff.current.align * 0.7, radius: 0.32, fill: 0.55, ring: 0 })
  // each light's own halo: its size and brightness ARE its affection; as the colours align, each halo takes the shared hue
  // (one quad per light whose hue shifts, not two crossfading: the overdraw is what costs on slow GPUs)
  const halo = (b: { pos: { x: number; y: number } }, lv: () => number) => () => {
    const l = lv()
    const al = aff.current.align
    const own = 1 - 0.6 * al
    const shared = 0.9 * al
    return { x: b.pos.x, y: b.pos.y, size: 300 + 260 * l, opacity: Math.min(0.9, 0.45 * l * l) * (own + shared), mix: shared / (own + shared), radius: 0.3, fill: 0.55, ring: 0 }
  }
  const petLight = () => aff.current.pet
  const otherLight = () => aff.current.other
  // hold progress along the shared orbit itself: held-1 fills the first half, held-2 the second, held-3 is complete
  const holdP = () => {
    const s = stepRef.current
    if (s === 'held-1') return 0.5 * clamp01(m.time.current / HOLD_S)
    if (s === 'held-2') return 0.5 + 0.5 * clamp01(m.time.current / HOLD_S)
    return s === 'held-3' ? 1 : 0
  }

  return (
    <>
      <RelationalAura pet={() => pet.pos} other={() => other.pos} size={300} />
      {/* the light they build together; when the black hole takes the other, what is left of it stays by the Pet */}
      <CommonLight a={() => pet.pos} b={() => (stepRef.current === 'blackhole' ? null : other.pos)} />
      <LiveAura get={glow} color="#bfe6e0" renderOrder={3} />
      <BlackHoleLensing centre={{ x: 760, y: 450 }} />
      <LiveAura get={halo(pet, petLight)} color={PET_STATES[PET[step]].glow} mixTo="#ffd9c0" renderOrder={4} />
      <LiveAura get={halo(other, otherLight)} color="#7a70d6" mixTo="#ffd9c0" renderOrder={4} />
      <GrabHalo body={pet} grab={grab} size={380} />
      <HoldProgress at={() => pet.pos} progress={holdP} visible={() => (stepRef.current.startsWith('held') ? 0.9 : 0)} size={270} color="#bfe6e0" renderOrder={5} />
      <Pet body={pet} size={260} state={PET[step]} light={petLight} />
      <OtherFigure body={other} size={240} variant="other-rejects-pet" state={OTHER[step]} light={otherLight} opacity={step === 'blackhole' ? 0 : 1} ease={step === 'blackhole' ? 1.1 : 5} />
      <GestureCue gesture="drag" at={() => ({ x: pet.pos.x + 210, y: pet.pos.y })} size={300} on={step === 'apart' && (firstInput || idleHint)} />
      <GestureCue gesture="hold" at={() => pet.pos} on={step === 'touch' || (step === 'loose' && idleHint)} />
      <GestureCue gesture="tap" at={() => other.pos} on={step === 'pulse'} />
    </>
  )
}

const mod: SceneModule = { id: 3, title: meta.title, figmaScene: meta.figmaScene, minDwellMs: meta.minDwellMs, Component: Connection }
export default mod
