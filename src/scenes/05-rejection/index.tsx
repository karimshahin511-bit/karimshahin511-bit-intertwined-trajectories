import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { GestureCue, HoldProgress, OtherFigure, Pet, useFirstInputPending, useDraggableBody, type CharacterHandle, type OtherState, type PetState } from '../../characters'
import { SCENE_META } from '../../data/journey'
import { fieldState } from '../../engine/field'
import { useBody, useField, usePhysics } from '../../physics'
import { subscribeKeys } from '../../engine/input'
import type { StageVariant } from '../../state/store'
import { useScene } from '../api'
import { setShot } from '../../engine/framing'
import type { SceneModule, SceneProps } from '../types'
import { useSceneBeats } from '../../narrative/useBeat'
import { emitNarrative } from '../../narrative/events'
import { CommonLight, RelationalAura } from '../kit'
import { FadeToDark } from '../../engine/optics'
import { subscribeGesture } from '../../engine/input'
import { relational, setAnxiety, setRelational } from '../../engine/relational'
import { GlowDot, LiveAura, clamp01, damp, smooth, useHintDelay, useIntents, useRewindRef, useRewindState, useStageSync, useStepMachine, wallDt, GlowLayer, Ripples, Thread, dbgB, type Intent, type QuadState, type Timer, type ThreadState } from '../kit'
import { advanceTimeFlow, createTimeFlow } from '../kit/timeFlow'
import { SocialComparison } from './SocialComparison'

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
type Step = 'start' | 'acting' | 'alt' | 'consequence' | 'compare' | 'dark'
/**
 * Storyboard beats: REJECTION (the steps above: one last approach, the other withdraws on its own, the shared accent
 * disappears, the environment fractures, the Pet becomes the sad triangle) then DARKNESS (`dark`): the light fades, only a
 * faint gradient inside the triangle stays, and a hold on the triangle (discoverable, 1.2 s, an accumulating ring) lights the
 * way into Withdrawal. Nothing here implies that persistence could force reciprocity: the other leaves by itself.
 * The fracture into this background is played by the previous scene (FractureTransition); the fade to dark is FadeToDark.
 */
const HOLD_S = 1.2

/**
 * UNANSWERED CONVERGENCE (beat `convergence`, the `start` step): the final approach opens on a memory. Where the two lights
 * once shared one orbit (Connection's point of convergence: the shared colour, the accent, two lights turning opposite each
 * other) a glow is recalled between the Pet and the other. The Pet reaches toward it (keep tapping, drag, Right / Enter)
 * and its own light pulses out to it; nothing answers. Around the Pet the DAYS go by: a warm light crosses the sky like a
 * sun, then a cool one like a moon, again and again, each day quicker and fainter than the last (the genesis time flow in
 * reverse, kit/timeFlow: there time slowed as the Pet found the other; here it runs ahead while the Pet stays, waiting). The
 * environmental light fades, the point of convergence goes out, and the rejection follows (acting if the Pet is still
 * reaching, else alt). Short and wall-clock: CONV_S whatever the player does. No people, no calendar, no text. Never a
 * flash: a day is a light travelling an arc, at most ~1.5 days per second. Reduced motion: no passing days, a calm dim.
 */
const CONV_S = 6.5
/** The recalled point of convergence (Figma px): between the Pet's and the other's homes, where their orbit was shared. */
const CONV_AT = { x: 690, y: 330 }
const CONV_ORBIT_R = 140
const CONV_ORBIT_ASPECT = 0.8
/** The Pet's own luminous signals (seconds into the beat); each goes out to the point and nothing answers. */
const SIGNALS = [1.4, 3.0]
const TS_FROM = 0.1
const TS_TO = 3.4
const TS_MAX = 3.6
/** One day (sun arc + moon arc) at time factor 1, in seconds; the sky's arc in Figma px. */
const DAY_S = 2.2
const SKY = { x0: 110, x1: 1330, horizon: 760, top: 140 }
const skyAt = (f: number) => ({ x: SKY.x0 + (SKY.x1 - SKY.x0) * f, y: SKY.horizon - (SKY.horizon - SKY.top) * Math.sin(Math.PI * f) })

/**
 * JEALOUSY (beat `jealousy`, the `compare` step; faculty review 2026-12-10: the emotion is jealousy, not comparison
 * or ghosting): non-interactive. It is told in light: when the pair is glimpsed the Pet flares, sharp and spiky (its
 * agitated form), then its light sinks below what it was. After the consequence the environment keeps
 * collapsing while the other is glimpsed in a peripheral corner with someone else (SocialComparison, optical work); the
 * Pet's attention turns toward it, then the Darkness takes over. Inputs do nothing here.
 */
const COMPARE_S = 5.5
const CORNER = { x: 1205, y: 190 }

const STAGE: Record<Step, StageVariant> = { start: 'start', acting: 'acting', alt: 'alt', consequence: 'consequence', compare: 'consequence', dark: 'consequence' }
/** `start` has no timer of its own: it ends with the convergence (CONV_S, wall clock): acting if reaching, else alt. */
const TIMERS: Partial<Record<Step, Timer<Step>>> = { acting: [1.2, 'consequence'], alt: [1.5, 'consequence'], consequence: [3, 'compare'], compare: [COMPARE_S, 'dark'] }
/** No new text: the comparison keeps the consequence's line. */
const NARRATIVE: Record<string, string> = { ...meta.narrative, ...(meta.narrative.consequence ? { compare: meta.narrative.consequence } : {}) }

/** Figma px centres (frame top-left + half size from scenes.json). */
const PET_AT: Record<Step, [number, number]> = { start: [504, 359], acting: [648, 319], alt: [504, 359], consequence: [648, 350], compare: [648, 350], dark: [720, 450] }
const OTHER_AT: Record<Step, [number, number]> = { start: [864, 313], acting: [979, 239], alt: [945, 285], consequence: [1580, 140], compare: [1580, 140], dark: [1580, 140] }
const PET: Record<Step, PetState> = { start: 'agitated', acting: 'agitated', alt: 'agitated', consequence: 'rejected', compare: 'agitated', dark: 'rejected' }
const OTHER: Record<Step, OtherState> = { start: 'present', acting: 'turning-away', alt: 'turning-away', consequence: 'turning-away', compare: 'turning-away', dark: 'turning-away' }
// it does not vanish in place: it LEAVES, its light travelling out of the frame toward the top-right (where it will be
// glimpsed again in the comparison), leaving a fading trail of its colour behind it
const OTHER_OPACITY: Record<Step, number> = { start: 1, acting: 0.75, alt: 0.8, consequence: 0.85, compare: 0, dark: 0 }

function Rejection(_props: SceneProps) {
  const api = useScene(5)
  const world = usePhysics()
  const { reducedMotion, paused, complete } = api
  const pet = useBody(world, { id: 'pet', x: 504, y: 359, radius: 110, stiffness: 14, damping: 7 })
  const other = useBody(world, { id: 'other', x: 864, y: 313, radius: 80, stiffness: 6, damping: 4.6, drag: 1.6, magnet: 0 })
  const petRef = useRef<CharacterHandle>(null)
  const pulse = useRef(0)
  const ripples = useMemo(() => new Ripples(), [])
  const warm = useRef<QuadState>({ x: 504, y: 359, w: 200, h: 200, opacity: 0 })
  const cool = useRef<QuadState>({ x: 504, y: 359, w: 200, h: 200, opacity: 0 })
  const tug = useRef({ tn: 0, keyPull: 0, keyHeld: false, holdT: 0, wasDragging: false, peak: 0, recoils: 0, cool: 0, tetherOp: 0, frayed: 0 })
  const tether = useRef<ThreadState>({ pts: Array.from({ length: 10 }, () => ({ x: 0, y: 0 })), opacity: 0, width: 3 })

  /** Unanswered convergence: clock, time flow, the recalled point's light, the Pet's signals (one travelling at a time). */
  const leave = useRef({ trail: [] as Array<{ x: number; y: number; age: number }>, acc: 0 })
  /** Signals the player sent by tapping (the cue to keep tapping goes once a few went out). */
  const tapsSent = useRef(0)
  const conv = useRef({ t: 0, done: false, reached: false, tf: createTimeFlow(TS_FROM), cp: 0, days: 0, day: 0, orbit: 0, sched: 0, signals: 0, cool: 0, travel: -1, released: false })
  useRewindRef('conv', conv)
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
  useSceneBeats(5, step === 'start' ? 'convergence' : step === 'compare' ? 'jealousy' : step === 'dark' ? 'darkness' : 'rejection')
  useStageSync(api, step, (s) => STAGE[s], NARRATIVE)
  // attention: toward the recalled point while it is there, toward the glimpsed corner in the comparison, then inward
  useEffect(() => {
    petRef.current?.lookAt(step === 'start' ? CONV_AT : step === 'compare' ? CORNER : null)
  }, [step])
  /** Jealousy as light: a flare as the pair is seen (first ~40 % of the beat), then the light sinks below its rest. */
  const petLight = () => {
    if (stepRef.current !== 'compare') return 1
    const u = clamp01(m.time.current / COMPARE_S)
    return u < 0.4 ? 1 + 0.6 * Math.sin((Math.PI * u) / 0.4) ** 2 : 1 - 0.55 * smooth((u - 0.4) / 0.6)
  }
  const cmpProgress = useMemo(() => () => (stepRef.current === 'compare' ? clamp01(m.time.current / COMPARE_S) : 0), [stepRef, m.time])

  // the violet figure keeps its distance: repulsion that grows as the Pet closes in
  const field = useField(world, { a: other, b: pet, strength: 0, softening: 70, maxForce: 700, range: 520, oneWay: true })
  useEffect(() => {
    const p = PET_AT[step]
    const o = OTHER_AT[step]
    pet.target = { x: p[0], y: p[1] }
    other.target = { x: o[0], y: o[1] }
    const q = reducedMotion ? 3 : 1
    pet.stiffness = 14 * q
    pet.damping = 7 * Math.sqrt(q)
    other.stiffness = (step === 'acting' ? 9 : step === 'alt' ? 3 : step === 'consequence' ? 1.6 : 5) * q
    other.damping = (step === 'consequence' ? 2.6 : 4.6) * Math.sqrt(q)
    field.strength = step === 'start' || step === 'acting' ? -2.2e7 : 0
    // the heart: racing as the Pet reaches and is refused, pounding at the jealousy, slow and heavy in the dark
    setAnxiety({ start: 0.55, acting: 0.75, alt: 0.6, consequence: 0.7, compare: 0.95, dark: 0.4 }[step])
    // in the dark the world shrinks to the Pet alone: a close-up (perspective after Headspace)
    setShot(step === 'dark' ? { zoom: 3.0, focus: 'pet' } : null)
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

  /** The Pet's own light goes out toward the point of convergence (a ring and a travelling glow); nothing answers. */
  const signal = (cool = 1.4) => {
    const C = conv.current
    C.signals++
    C.cool = cool
    C.travel = 0
    petRef.current?.impulse(0.7)
    ripples.spawn(pet.pos.x, pet.pos.y, 0.7, relational.ownColor, 240, 1.6)
  }
  const reach = () => {
    touch()
    const C = conv.current
    if (stepRef.current === 'start' && !C.done) {
      // during the convergence reaching is the approach: the Pet signals, the rejection waits for the beat to end
      C.reached = true
      if (C.cool <= 0) signal()
      return
    }
    if (stepRef.current === 'start' || stepRef.current === 'alt') go('acting')
  }
  useIntents((i: Intent) => {
    if (done.current || api.paused || stepRef.current === 'compare') return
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
        // group review (2026-12-12): tap again and again, a message after a message; each tap sends the Pet's light out
        // to the recalled point, and nothing answers (a few a second at most)
        if (s === 'start' && !conv.current.done && conv.current.cool <= 1.05) {
          conv.current.reached = true
          time.current = 0
          pulse.current = 1
          signal(1.4)
          tapsSent.current++
        } else if (s === 'start' && Math.hypot(i.x - pet.pos.x, i.y - pet.pos.y) < 130) {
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

  // UNANSWERED CONVERGENCE (wall clock, so it stays short under any frame rate)
  useFrame((_, dt) => {
    if (paused || world.rewinding) return
    const C = conv.current
    const st = stepRef.current
    const d = wallDt(dt)
    if (st === 'start' && !C.done) {
      C.t += d
      const t = C.t
      const u = clamp01(t / CONV_S)
      // time: the slowed time of the first encounter, then the world runs ahead while the Pet stays
      const tsT = reducedMotion ? 1 : TS_FROM + (TS_TO - TS_FROM) * smooth((t - 1.1) / (CONV_S - 1.6))
      if (reducedMotion) C.tf.ts = 1
      else advanceTimeFlow(C.tf, tsT, d, { max: TS_MAX })
      // the recalled point blooms, holds while the Pet signals, then goes out; every unanswered signal leaves it fainter
      C.cp = smooth(t / 1.1) * (1 - smooth((u - 0.5) / 0.42)) * Math.max(0.45, 1 - 0.12 * C.signals)
      C.days = reducedMotion ? 0 : smooth(t / 0.9) * (1 - smooth((u - 0.7) / 0.28))
      if (!reducedMotion) C.orbit += d * 0.9
      C.cool = Math.max(0, C.cool - d)
      if (C.sched < SIGNALS.length && t >= SIGNALS[C.sched]) {
        C.sched++
        signal()
      }
      if (u >= 0.55 && !C.released) {
        C.released = true
        setRelational({ shared: 0 })
      }
      if (t >= CONV_S) {
        C.done = true
        C.cp = 0
        C.days = 0
        const reaching = C.reached || tug.current.keyHeld || world.isDragging
        go(reaching ? 'acting' : 'alt')
      }
    } else {
      // left the beat any other way (rewind, skip): its lights go out, never left hanging in the dark
      C.days = Math.max(0, C.days - d * 2)
      C.cp = Math.max(0, C.cp - d * 2)
    }
    if (C.travel >= 0) {
      C.travel += d / 0.9
      if (C.travel >= 1) C.travel = -1
    }
    // the other's departure: a trail of its own light marks the way it went, fading behind it
    const Lv = leave.current
    for (const q of Lv.trail) q.age += d
    while (Lv.trail.length && Lv.trail[0].age > 1.6) Lv.trail.shift()
    if (st === 'consequence' && !reducedMotion) {
      Lv.acc += d
      if (Lv.acc > 0.08 && other.pos.x < 1500) {
        Lv.acc = 0
        Lv.trail.push({ x: other.pos.x, y: other.pos.y, age: 0 })
        if (Lv.trail.length > 18) Lv.trail.shift()
      }
    }
    // the days go by while the Pet waits: their pace follows the time flow (never below a slow first day)
    if (st === 'start' && !C.done && C.days > 0) C.day += (d * Math.max(0.35, C.tf.ts)) / DAY_S
    dbgB('convergence', { t: C.t, timeScale: C.tf.ts, answered: false, done: C.done, reached: C.reached, signals: C.signals, point: C.cp, pet: { x: pet.pos.x, y: pet.pos.y } })
    if (st === 'compare' || st === 'dark') {
      // the pair's own progress returns to 0 when the beat ends (SocialComparison contract); the beat itself is complete
      dbgB('jealousy', { p: st === 'dark' ? 1 : cmpProgress(), done: st === 'dark' })
    }
  })

  useDraggableBody(world, pet, { radius: 130, onGrab: touch, enabled: step !== 'dark' && step !== 'compare' })
  useFrame((_, dt) => {
    if (paused || world.rewinding) return
    const T = tug.current
    const st = stepRef.current
    // after the rejection (consequence, then Darkness) nothing pulls and the tether is gone
    const over = st === 'consequence' || st === 'compare' || st === 'dark'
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
      else if (st === 'start') {
        // the approach toward the recalled point (keyboard / tap): a few steps, never past where the drag would reach
        const a = conv.current.reached && !conv.current.done ? 0.3 + 0.08 * T.keyPull : 0
        pet.target = { x: PET_AT.start[0] + (CONV_AT.x - PET_AT.start[0]) * a, y: PET_AT.start[1] + (CONV_AT.y - PET_AT.start[1]) * a }
      }
    }
    // comparison: the Pet stays where the rejection left it (no travel, so its trail settles); only its gaze turns to the
    // corner (lookAt, above) and the sad triangle keeps its own unstable motion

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
    if (st === 'compare') {
      // the environment keeps collapsing while the pair is glimpsed; the Darkness takes over from here
      fieldState.energy = damp(fieldState.energy, 0.12, 1.6, dt)
      fieldState.dim = damp(fieldState.dim, 0.6, 1.1, dt)
      fadeP.current = damp(fadeP.current, 0.45, 0.9, dt)
    } else if (st !== 'dark') {
      // the convergence: the environmental light fades as the point goes out, the running world agitates the field
      const C = conv.current
      const convDim = st === 'start' && !C.done ? 0.38 * smooth(C.t / CONV_S) : 0
      const rush = st === 'start' && !C.done ? 0.15 * clamp01((C.tf.ts - 1) / 2.4) : 0
      fieldState.energy = damp(fieldState.energy, st === 'consequence' ? 0.2 : 0.3 + 0.5 * T.tn + rush, 3, dt)
      fieldState.dim = damp(fieldState.dim, st === 'consequence' ? 0.25 : st === 'alt' ? Math.max(0.1, convDim) : Math.max(0.22 * T.cool, convDim), 2, dt)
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

  const convShared = () => ({ x: CONV_AT.x, y: CONV_AT.y, size: 400, opacity: 0.95 * conv.current.cp, radius: 0.3, fill: 0.6, ring: 0 })
  const convAccent = () => ({ x: CONV_AT.x, y: CONV_AT.y, size: 250, opacity: 0.6 * conv.current.cp, radius: 0.3, fill: 0.45, ring: 0 })
  const firstInput = useFirstInputPending()
  const hint = (useHintDelay(m.idle, 3) || firstInput) && step === 'start'
  return (
    <>
      <FadeToDark progress={fadeP} />
      <LiveAura get={convShared} color="#ffd9f0" renderOrder={3} />
      <LiveAura get={convAccent} color={relational.accentColor} renderOrder={3} />
      <GlowDot state={warm} renderOrder={3} />
      <GlowDot state={cool} color="#a9c7e8" renderOrder={3} />
      <RelationalAura pet={() => pet.pos} other={() => other.pos} size={240} />
      {/* their common light goes out with the rejection (relational.shared falls to 0) */}
      <CommonLight a={() => pet.pos} b={() => (stepRef.current === 'start' || stepRef.current === 'acting' || stepRef.current === 'alt' ? other.pos : null)} />
      <GlowLayer
        count={Ripples.CAPACITY + 40}
        fill={(put) => {
          ripples.draw(put)
          const C = conv.current
          for (const q of leave.current.trail) {
            const a = 1 - q.age / 1.6
            put(q.x, q.y, 150 * (0.6 + 0.4 * a), 0.3 * a * a, relational.accentColor)
          }
          if (C.days > 0.002) {
            // the passing days: a warm sun-light crosses the sky, then a cool moon-light; each day fainter (the light fades)
            const n = Math.floor(C.day)
            const f = C.day - n
            const fade = C.days * Math.max(0.25, 1 - 0.16 * n)
            const sun = f < 0.5
            const ph = sun ? f / 0.5 : (f - 0.5) / 0.5
            const p = skyAt(ph)
            const lift = Math.sin(Math.PI * ph)
            // the sky answers softly: brighter by day, darker by night (a slow wash, not a flash)
            put(720, 380, 1500, (sun ? 0.07 : 0.02) * lift * fade, sun ? '#ffe2b0' : '#a9c7e8')
            // a short afterimage when the days run fast: the light smears along its arc
            const smear = clamp01((C.tf.ts - 1) / 2.4)
            for (let k = 3; k >= 1; k--) {
              const q = skyAt(Math.max(0, ph - k * 0.035 * smear))
              put(q.x, q.y, sun ? 110 : 80, (sun ? 0.16 : 0.08) * smear * fade * (1 - k / 4), sun ? '#ffd9a0' : '#a9c7e8')
            }
            if (sun) {
              put(p.x, p.y, 170, 0.42 * fade * (0.5 + 0.5 * lift), '#ffd9a0')
              put(p.x, p.y, 54, 0.75 * fade * (0.5 + 0.5 * lift), '#fff6e0')
            } else {
              put(p.x, p.y, 110, 0.26 * fade * (0.5 + 0.5 * lift), '#a9c7e8')
              put(p.x, p.y, 36, 0.5 * fade * (0.5 + 0.5 * lift), '#eef4ff')
            }
          }
          if (C.cp > 0.002) {
            // the point of convergence: a core and, as a memory, the two lights on their shared orbit (Connection)
            put(CONV_AT.x, CONV_AT.y, 96, 0.9 * C.cp, '#fff2f8')
            const ox = Math.cos(C.orbit) * CONV_ORBIT_R
            const oy = Math.sin(C.orbit) * CONV_ORBIT_R * CONV_ORBIT_ASPECT
            put(CONV_AT.x + ox, CONV_AT.y + oy, 64, 0.65 * C.cp, relational.ownColor)
            put(CONV_AT.x - ox, CONV_AT.y - oy, 64, 0.65 * C.cp, relational.accentColor)
          }
          if (C.travel >= 0) {
            // the Pet's signal travels to the point and dies there: nothing comes back
            const e = smooth(C.travel)
            put(pet.pos.x + (CONV_AT.x - pet.pos.x) * e, pet.pos.y + (CONV_AT.y - pet.pos.y) * e, 46, 0.6 * (1 - C.travel) ** 1.5, relational.ownColor)
          }
          if (stepRef.current === 'dark') {
            const D = dark.current
            // a faint inner gradient in the triangle (the hold ring itself is the HoldProgress below)
            put(pet.pos.x, pet.pos.y + 6, 120, 0.1 + 0.25 * D.p + 0.2 * relational.individual, '#9fb4d6')
          }
        }}
        renderOrder={4}
      />
      <Thread get={() => tether.current} capacity={10} color="#fff2d6" glow="#ffd9a0" renderOrder={7} />
      <Pet body={pet} size={192} state={PET[step]} light={petLight} handleRef={petRef} />
      <OtherFigure body={other} size={210} variant="other-rejects-pet" state={OTHER[step]} opacity={OTHER_OPACITY[step]} ease={step === 'consequence' ? 1.2 : 5} />
      <SocialComparison progress={cmpProgress} corner={CORNER} petAt={() => pet.pos} />
      {step === 'dark' && <HoldProgress at={() => pet.pos} progress={() => dark.current.p} size={250} />}
      <GestureCue gesture="hold" at={() => pet.pos} on={cue && step === 'dark' && !dark.current.holding} />
      {/* during the unanswered convergence: keep tapping (sending light after light); after it, drag to reach */}
      <GestureCue gesture="taps" at={() => pet.pos} size={260} on={hint && !conv.current.done && tapsSent.current < 3} />
      <GestureCue gesture="drag" at={() => ({ x: pet.pos.x + 200, y: pet.pos.y })} size={300} on={hint && (conv.current.done || tapsSent.current >= 3)} />
    </>
  )
}

const mod: SceneModule = { id: 5, title: meta.title, figmaScene: meta.figmaScene, minDwellMs: meta.minDwellMs, Component: Rejection }
export default mod
