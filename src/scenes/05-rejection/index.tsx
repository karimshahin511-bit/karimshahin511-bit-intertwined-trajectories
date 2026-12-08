import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { GestureCue, HoldProgress, OtherFigure, Pet, RopeTrail, useFirstInputPending, useDraggableBody, type CharacterHandle, type OtherState, type PetState } from '../../characters'
import { SCENE_META } from '../../data/journey'
import { fieldState } from '../../engine/field'
import { createBody, usePhysics } from '../../physics'
import { subscribeKeys } from '../../engine/input'
import type { StageVariant } from '../../state/store'
import { useScene } from '../api'
import type { SceneModule, SceneProps } from '../types'
import { useSceneBeats } from '../../narrative/useBeat'
import { emitNarrative } from '../../narrative/events'
import { RelationalAura } from '../kit'
import { FadeToDark } from '../../engine/optics'
import { subscribeGesture } from '../../engine/input'
import { relational } from '../../engine/relational'
import { GlowDot, clamp01, damp, smooth, useHintDelay, useIntents, useRewindRef, useRewindState, useStageSync, useStepMachine, GlowLayer, Ripples, Thread, dbgB, type Intent, type QuadState, type Timer, type ThreadState } from '../kit'

const meta = SCENE_META[4]

/**
 * Scene 5 · Rejection (Figma "Scene 0"). Drag the Pet toward the violet figure (or Right / Enter): the closer you
 * reach, the further it drifts, then fades; the Pet goes rejected. Idle 8 s: you stop reaching (alt) and it settles
 * the same way. Left while reaching lets go early. Tap the Pet for a small pulse.
 *
 * Interaction layer: reaching is a continuous tug. How far you pull (drag distance, or how long Right is held)
 * is a tension 0..1 that drives the figure's drift speed, the repulsion, the tether between them (it thins and
 * frays as they part) and a warm light on the Pet. Letting go makes the Pet recoil and a cool ring answers;
 * the warm light cools as the distance grows. Releasing early (or letting go before the pull) is "you stop reaching".
 */
type Step = 'start' | 'acting' | 'alt' | 'consequence' | 'dark'
/**
 * Storyboard beats: REJECTION (the steps above: one last approach, the other withdraws on its own, the shared accent
 * disappears, the environment fractures, the Pet becomes the sad triangle) then DARKNESS (`dark`): the light fades, only a
 * faint gradient inside the triangle stays, and a hold on the triangle (discoverable, 1.2 s, an accumulating ring) lights the
 * way into Withdrawal. Nothing here implies that persistence could force reciprocity: the other leaves by itself.
 * The fracture into this background is played by the previous scene (FractureTransition); the fade to dark is FadeToDark.
 */
const HOLD_S = 1.2

const STAGE: Record<Step, StageVariant> = { start: 'start', acting: 'acting', alt: 'alt', consequence: 'consequence', dark: 'consequence' }
const TIMERS: Partial<Record<Step, Timer<Step>>> = { start: [8, 'alt'], acting: [1.2, 'consequence'], alt: [1.5, 'consequence'], consequence: [3, 'dark'] }

/** Figma px centres (frame top-left + half size from scenes.json). */
const PET_AT: Record<Step, [number, number]> = { start: [504, 359], acting: [648, 319], alt: [504, 359], consequence: [648, 350], dark: [720, 450] }
const OTHER_AT: Record<Step, [number, number]> = { start: [864, 313], acting: [979, 239], alt: [945, 285], consequence: [1040, 215], dark: [1040, 215] }
const PET: Record<Step, PetState> = { start: 'agitated', acting: 'agitated', alt: 'agitated', consequence: 'rejected', dark: 'rejected' }
const OTHER: Record<Step, OtherState> = { start: 'present', acting: 'turning-away', alt: 'turning-away', consequence: 'turning-away', dark: 'turning-away' }
const OTHER_OPACITY: Record<Step, number> = { start: 1, acting: 0.75, alt: 0.8, consequence: 0, dark: 0 }

function Rejection(_props: SceneProps) {
  const api = useScene(5)
  const world = usePhysics()
  const { reducedMotion, paused, complete } = api
  const pet = useMemo(() => world.add(createBody({ id: 'pet', x: 504, y: 359, radius: 110, stiffness: 14, damping: 7 })), [world])
  const other = useMemo(() => world.add(createBody({ id: 'other', x: 864, y: 313, radius: 80, stiffness: 6, damping: 4.6, drag: 1.6, magnet: 0 })), [world])
  const petRef = useRef<CharacterHandle>(null)
  const pulse = useRef(0)
  const ripples = useMemo(() => new Ripples(), [])
  const warm = useRef<QuadState>({ x: 504, y: 359, w: 200, h: 200, opacity: 0 })
  const cool = useRef<QuadState>({ x: 504, y: 359, w: 200, h: 200, opacity: 0 })
  const tug = useRef({ tn: 0, keyPull: 0, keyHeld: false, holdT: 0, wasDragging: false, peak: 0, recoils: 0, cool: 0, tetherOp: 0, frayed: 0 })
  const tether = useRef<ThreadState>({ pts: Array.from({ length: 10 }, () => ({ x: 0, y: 0 })), opacity: 0, width: 3 })

  useRewindRef('tug', tug, { omit: ['keyHeld'] })
  useRewindRef('warm', warm)
  useRewindRef('cool', cool)
  useRewindState(
    'pulse',
    () => pulse.current,
    (v) => (pulse.current = v),
  )
  const fin = useRef(false)
  const finish = () => {
    if (fin.current) return
    fin.current = true
    complete()
    api.transition('hold-bloom', 600)
  }
  const fadeP = useRef(0)
  const dark = useRef({ p: 0, holding: false, started: false, idle: 0, cue: false })
  const [cue, setCue] = useState(false)
  const m = useStepMachine<Step>({ initial: 'start', timers: TIMERS, onDone: finish, paused, gate: (s) => (s === 'start' ? !world.isDragging : s === 'acting' ? !((world.isDragging || tug.current.keyHeld) && tug.current.holdT < 6) : true) })
  const { step, stepRef, go, touch, done, time } = m
  useSceneBeats(5, step === 'dark' ? 'darkness' : 'rejection')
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
  }, [step, pet, other, field, reducedMotion])
  useEffect(
    () => () => {
      fieldState.dim = 0
      fieldState.energy = 0
    },
    [],
  )

  // Holding Right is the keyboard twin of pulling: the longer, the harder.
  useEffect(
    () =>
      subscribeKeys((e) => {
        if (e.key !== 'ArrowRight') return
        const t = tug.current
        t.keyHeld = e.type === 'down'
        if (e.type === 'down') t.holdT = 0
      }),
    [],
  )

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

  // DARKNESS: hold the triangle (pointer, touch or Space). The ring fills as you hold, keeps most of it if you let go.
  useEffect(() => {
    const D = dark.current
    const press = () => {
      if (stepRef.current !== 'dark' || D.holding || api.paused) return
      D.holding = true
      D.idle = 0
      if (!D.started) {
        D.started = true
        emitNarrative({ type: 'hold-start', beat: 'darkness', target: 'darkness-triangle' })
      }
    }
    const release = () => {
      D.holding = false
    }
    const offG = subscribeGesture((e) => {
      // anywhere: in the dark the whole screen is the triangle's (nothing else to find)
      if (e.type === 'down') press()
      else if (e.type === 'up') release()
    })
    const offK = subscribeKeys((e) => {
      if (e.key !== 'Space') return
      if (e.type === 'down' && !e.repeat) press()
      else if (e.type === 'up') release()
    })
    return () => {
      offG()
      offK()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pet])
  useFrame((_, dt) => {
    if (paused || world.rewinding || stepRef.current !== 'dark') return
    const D = dark.current
    // the environment and the Pet's light fade out; only a faint inner gradient stays
    fieldState.dim = damp(fieldState.dim, 0.92, 1.4, dt)
    fadeP.current = damp(fadeP.current, 1, 1.4, dt)
    fieldState.energy = damp(fieldState.energy, 0.04, 1.4, dt)
    D.idle += dt
    if (D.holding) {
      D.p = Math.min(1, D.p + dt / HOLD_S)
      emitNarrative({ type: 'hold-progress', beat: 'darkness', target: 'darkness-triangle', progress: D.p })
      if (D.p >= 1 && !fin.current) {
        emitNarrative({ type: 'hold-complete', beat: 'darkness', target: 'darkness-triangle' })
        finish()
      }
    } else D.p = Math.max(0, D.p - dt * 0.25)
    // the target is discoverable: after a quiet while a faint ring appears on the triangle; it vanishes once it has been used
    const want = !D.started && D.idle > 1.2
    if (want !== D.cue) {
      D.cue = want
      setCue(want)
    }
    // nobody holds for a long time: it goes on by itself (the dark does not trap anyone)
    if (D.idle > 16 && !fin.current) finish()
    dbgB('darkness', { p: D.p, holding: D.holding, idle: D.idle })
  })

  useDraggableBody(world, pet, { radius: 130, onGrab: touch, enabled: step !== 'dark' })
  useFrame((_, dt) => {
    if (paused || world.rewinding) return
    const T = tug.current
    const st = stepRef.current
    // after the rejection (consequence, then Darkness) nothing pulls and the tether is gone
    const over = st === 'consequence' || st === 'dark'
    pulse.current = Math.max(0, pulse.current - dt / 0.9)
    // dragging the Pet across toward the Other counts as reaching
    if (world.isDragging && st === 'start' && pet.pos.x > 585) reach()

    // ---- tension: drag distance, or how long Right is held ------------------------------------
    const dragging = world.isDragging && (st === 'start' || st === 'acting')
    const held = (dragging || T.keyHeld) && !over && st !== 'alt'
    T.holdT = held && st === 'acting' ? T.holdT + dt : 0
    T.keyPull = T.keyHeld ? Math.min(1, T.keyPull + dt / 0.9) : Math.max(0, T.keyPull - dt * 1.6)
    const reachPx = clamp01((pet.pos.x - 520) / 170)
    const goal = dragging ? reachPx : T.keyPull
    const prev = T.tn
    T.tn = damp(T.tn, over ? 0 : goal, dragging ? 16 : T.keyHeld ? 8 : 3.2, dt)
    const pulling = dragging || T.keyHeld
    if (pulling) T.peak = Math.max(T.peak, T.tn)
    if (T.wasDragging && !pulling && !over) {
      // let go: the Pet recoils, a cool ring answers
      if (T.peak > 0.25) {
        pet.vel.x -= 460 * T.peak
        pet.vel.y += 90 * T.peak
        petRef.current?.impulse(1.1)
        ripples.spawn(pet.pos.x, pet.pos.y, 0.5 + 0.5 * T.peak, '#a9c7e8', 200, 1.6)
        T.recoils++
      }
      T.peak = 0
    }
    if (!pulling && T.tn < 0.02) T.peak = 0
    T.wasDragging = pulling
    void prev

    // the harder you pull, the faster it drifts
    const base = OTHER_AT[st]
    const k = reducedMotion ? 3 : 1
    if (st === 'start' || st === 'acting') {
      other.target = { x: base[0] + 170 * T.tn, y: base[1] - 70 * T.tn }
      other.stiffness = ((st === 'acting' ? 9 : 5) + 16 * T.tn) * k
      field.strength = -2.2e7 * (1 + 1.6 * T.tn)
      if (T.keyHeld && st === 'acting') pet.target = { x: PET_AT.acting[0] + 55 * T.keyPull, y: PET_AT.acting[1] - 14 * T.keyPull }
      else if (st === 'acting') pet.target = { x: PET_AT.acting[0], y: PET_AT.acting[1] }
    }

    // ---- light: warm hope on the Pet cools as the distance grows ------------------------------
    const dist = Math.hypot(other.pos.x - pet.pos.x, other.pos.y - pet.pos.y)
    const coolGoal = over ? 1 : smooth((dist - 360) / 360)
    T.cool = damp(T.cool, coolGoal, 2.4, dt)
    const w = warm.current
    w.x = pet.pos.x
    w.y = pet.pos.y
    w.w = w.h = 190 + 170 * T.tn
    w.opacity = damp(w.opacity, (0.1 + 0.55 * T.tn) * (1 - T.cool), 8, dt)
    const c = cool.current
    c.x = pet.pos.x
    c.y = pet.pos.y
    c.w = c.h = 200 + 60 * T.cool
    c.opacity = damp(c.opacity, T.cool * (over ? 0.4 : 0.3), 4, dt)
    // in the Darkness the light belongs to the fade (below); this loop must not fight it
    if (st !== 'dark') {
      fieldState.energy = damp(fieldState.energy, st === 'consequence' ? 0.2 : 0.3 + 0.5 * T.tn, 3, dt)
      fieldState.dim = damp(fieldState.dim, st === 'consequence' ? 0.25 : st === 'alt' ? 0.1 : 0.22 * T.cool, 2, dt)
    }

    // ---- the tether: thins, then frays as they part --------------------------------------------
    T.frayed = clamp01((dist - 380) / 280)
    const tOp = (over ? 0 : 0.15 + 0.7 * T.tn) * (1 - T.frayed)
    T.tetherOp = damp(T.tetherOp, tOp, 10, dt)
    const th = tether.current
    th.opacity = T.tetherOp
    th.width = Math.max(0.8, 3.4 * (1 - 0.7 * T.frayed))
    const ax = pet.pos.x + 70
    const ay = pet.pos.y - 8
    const bx = other.pos.x - 60
    const by = other.pos.y + 4
    const sag = 26 * (1 - T.tn)
    for (let i = 0; i < th.pts.length; i++) {
      const u = i / (th.pts.length - 1)
      th.pts[i].x = ax + (bx - ax) * u
      th.pts[i].y = ay + (by - ay) * u + sag * Math.sin(Math.PI * u) + 3 * Math.sin(u * 9 + pet.pos.x * 0.03) * T.tn
    }
    ripples.update(dt)
    dbgB('rejection', { step: st, drag: world.isDragging, holdT: T.holdT, tension: T.tn, recoils: T.recoils, cool: T.cool, otherX: other.pos.x, ripples: ripples.total })
  })

  const firstInput = useFirstInputPending()
  const hint = (useHintDelay(m.idle, 3) || firstInput) && step === 'start'
  return (
    <>
      <FadeToDark progress={fadeP} />
      <GlowDot state={warm} renderOrder={3} />
      <GlowDot state={cool} color="#a9c7e8" renderOrder={3} />
      <RelationalAura pet={() => pet.pos} other={() => other.pos} size={240} />
      <GlowLayer
        count={Ripples.CAPACITY + 40}
        fill={(put) => {
          ripples.draw(put)
          if (stepRef.current === 'dark') {
            const D = dark.current
            // a faint inner gradient in the triangle (the hold ring itself is the HoldProgress below)
            put(pet.pos.x, pet.pos.y + 6, 120, 0.1 + 0.25 * D.p + 0.2 * relational.individual, '#9fb4d6')
          }
        }}
        renderOrder={4}
      />
      <RopeTrail body={pet} />
      <Thread get={() => tether.current} capacity={10} color="#fff2d6" glow="#ffd9a0" renderOrder={7} />
      <Pet body={pet} size={192} state={PET[step]} handleRef={petRef} />
      <OtherFigure body={other} size={210} variant="other-rejects-pet" state={OTHER[step]} opacity={OTHER_OPACITY[step]} ease={step === 'consequence' ? 2.4 : 5} />
      {step === 'dark' && <HoldProgress at={() => pet.pos} progress={() => dark.current.p} size={250} />}
      <GestureCue gesture="hold" at={() => pet.pos} on={cue && step === 'dark' && !dark.current.holding} />
      <GestureCue gesture="drag" at={() => ({ x: pet.pos.x + 200, y: pet.pos.y })} size={300} on={hint} />
    </>
  )
}

const mod: SceneModule = { id: 5, title: meta.title, figmaScene: meta.figmaScene, minDwellMs: meta.minDwellMs, Component: Rejection }
export default mod
