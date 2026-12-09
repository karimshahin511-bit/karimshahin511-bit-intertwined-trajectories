import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import { GestureCue, HoldProgress, OtherFigure, Pet, useFirstInputPending, type OtherState, type PetState } from '../../characters'
import { SCENE_META } from '../../data/journey'
import { fieldRipple, fieldState } from '../../engine/field'
import { input, subscribeGesture, subscribeKeys } from '../../engine/input'
import { getStage } from '../../engine/metrics'
import { figmaToWorld } from '../../engine/stage'
import { createTrajectoryLineMaterial, RibbonGeometry } from '../../shaders'
import { useBody, useField, usePhysics } from '../../physics'
import type { StageVariant } from '../../state/store'
import { useScene } from '../api'
import type { SceneModule, SceneProps } from '../types'
import { useSceneBeats } from '../../narrative/useBeat'
import { setRelational } from '../../engine/relational'
import { emitNarrative } from '../../narrative/events'
import { BlackHoleLensing } from '../../engine/optics'
import { RelationalAura, GrabHalo, LiveAura, clamp01, dbgB, useGrab, useHintDelay, useIntents, useRewindState, useStageSync, useStepMachine, type Intent, type Timer } from '../kit'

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
  pulse: [2.2, 'woven'],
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
    fieldState.mood = step === 'blackhole' ? 'withdrawn' : step === 'loose' ? 'withdrawn' : step === 'held-3' || step === 'woven' || step === 'answered' ? 'warm' : step === 'apart' ? 'curious' : 'connected'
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
  // a held press may drag: that is the weave
  useIntents(act, !done.current, { holdDragPx: Number.POSITIVE_INFINITY })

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
    fieldState.tension = w.tension * 0.85
    dbgB('orbit', { step: s, th: orbit.current.th, gap: Math.hypot(other.pos.x - pet.pos.x, other.pos.y - pet.pos.y), pet: [pet.pos.x, pet.pos.y], other: [other.pos.x, other.pos.y] })
    if (weaving && w.tension > 0.62) fieldState.mood = 'tense'
    else if (fieldState.mood === 'tense') fieldState.mood = s === 'held-3' || s === 'woven' ? 'warm' : 'connected'
  })

  const idleHint = useHintDelay(m.idle, 9)
  const firstInput = useFirstInputPending()
  const glow = () => ({ x: (pet.pos.x + other.pos.x) / 2, y: (pet.pos.y + other.pos.y) / 2, size: 760, opacity: GLOW[stepRef.current] * 0.7, radius: 0.32, fill: 0.55, ring: 0 })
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
      <LiveAura get={glow} color="#bfe6e0" renderOrder={3} />
      <BlackHoleLensing centre={{ x: 760, y: 450 }} />
      <Threads pet={pet} other={other} weave={weave} visible={() => GLOW[stepRef.current]} />
      <GrabHalo body={pet} grab={grab} size={380} />
      <HoldProgress at={() => pet.pos} progress={holdP} visible={() => (stepRef.current.startsWith('held') ? 0.9 : 0)} size={270} color="#bfe6e0" renderOrder={5} />
      <Pet body={pet} size={260} state={PET[step]} />
      <OtherFigure body={other} size={240} variant="other-rejects-pet" state={OTHER[step]} opacity={step === 'blackhole' ? 0 : 1} ease={step === 'blackhole' ? 1.1 : 5} />
      <GestureCue gesture="drag" at={() => ({ x: pet.pos.x + 210, y: pet.pos.y })} size={300} on={step === 'apart' && (firstInput || idleHint)} />
      <GestureCue gesture="hold" at={() => pet.pos} on={step === 'touch' || (step === 'loose' && idleHint)} />
      <GestureCue gesture="tap" at={() => other.pos} on={step === 'pulse'} />
    </>
  )
}

const THREAD_POINTS = 44

/** The two lines between the lights: they braid as the player weaves and shiver as the tension rises. */
function Threads({ pet, other, weave, visible }: { pet: { pos: { x: number; y: number } }; other: { pos: { x: number; y: number } }; weave: React.MutableRefObject<{ braid: number; phase: number; turns: number; tension: number }>; visible: () => number }) {
  const geoA = useMemo(() => new RibbonGeometry(THREAD_POINTS), [])
  const geoB = useMemo(() => new RibbonGeometry(THREAD_POINTS), [])
  const matA = useMemo(() => createTrajectoryLineMaterial({ color: '#cfe0ff', glow: '#8fb4ff' }), [])
  const matB = useMemo(() => createTrajectoryLineMaterial({ color: '#e1d4ff', glow: '#a98cff' }), [])
  useEffect(
    () => () => {
      geoA.dispose()
      geoB.dispose()
      matA.dispose()
      matB.dispose()
    },
    [geoA, geoB, matA, matB],
  )
  const buf = useMemo(() => [Array.from({ length: THREAD_POINTS }, () => new THREE.Vector2()), Array.from({ length: THREAD_POINTS }, () => new THREE.Vector2())], [])
  const t = useRef(0)
  const lvl = useRef(0)
  useFrame((_, dt) => {
    const w = weave.current
    t.current += dt
    const ax = pet.pos.x
    const ay = pet.pos.y
    const bx = other.pos.x
    const by = other.pos.y
    const dx = bx - ax
    const dy = by - ay
    const d = Math.hypot(dx, dy) || 1
    const ux = dx / d
    const uy = dy / d
    // the braid runs from one light to the other (no loose tips trailing past them)
    const sx = ax
    const sy = ay
    const L = d
    w.turns += (0.75 + Math.min(w.braid, 8) * 0.32 - w.turns) * (1 - Math.exp(-3.2 * dt))
    const amp = 34 + 40 * (1 - w.tension) + Math.min(24, w.braid * 3)
    const st = getStage()
    for (let i = 0; i < THREAD_POINTS; i++) {
      const u = i / (THREAD_POINTS - 1)
      const env = Math.pow(Math.sin(Math.PI * u), 0.75)
      const jit = 1 + w.tension * 0.35 * Math.sin(t.current * 23 + u * 31)
      const off = amp * env * jit * Math.sin(w.phase + w.turns * Math.PI * 2 * u)
      for (let j = 0; j < 2; j++) {
        const sgn = j === 0 ? 1 : -1
        const px = sx + ux * L * u - uy * off * sgn
        const py = sy + uy * L * u + ux * off * sgn
        const wp = figmaToWorld(px, py, st)
        buf[j][i].set(wp.x, wp.y)
      }
    }
    geoA.setPoints(buf[0])
    geoB.setPoints(buf[1])
    const want = Math.max(0, visible() - 0.35) * 1.1
    lvl.current += (want - lvl.current) * (1 - Math.exp(-4 * dt))
    for (const m of [matA, matB]) {
      m.uniforms.uHalfWidth.value = 7 + w.tension * 3
      m.uniforms.uCoreFrac.value = 0.3
      m.uniforms.uHaloAmount.value = 0.3 + w.tension * 0.4
      m.uniforms.uTaper.value = 0
      m.uniforms.uStart.value = 0
      m.uniforms.uProgress.value = 1
      m.uniforms.uOpacity.value = Math.min(0.9, lvl.current)
    }
  })
  return (
    <>
      <mesh geometry={geoA} renderOrder={8} frustumCulled={false}>
        <primitive object={matA} attach="material" />
      </mesh>
      <mesh geometry={geoB} renderOrder={8} frustumCulled={false}>
        <primitive object={matB} attach="material" />
      </mesh>
    </>
  )
}

const mod: SceneModule = { id: 3, title: meta.title, figmaScene: meta.figmaScene, minDwellMs: meta.minDwellMs, Component: Connection }
export default mod
