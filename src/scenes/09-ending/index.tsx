import { useEffect, useRef, useState } from 'react'
import { useSceneBeats } from '../../narrative/useBeat'
import { useFrame } from '@react-three/fiber'
import { GestureCue, Partner, Pet, type PartnerState, type PetState } from '../../characters'
import { ENDING_COPY, SCENE_META } from '../../data/journey'
import { fieldState } from '../../engine/field'
import { framing } from '../../engine/framing'
import { input, subscribeGesture, subscribeKeys } from '../../engine/input'
import { usePhysics } from '../../physics'
import { useScene } from '../api'
import type { SceneModule, SceneProps } from '../types'
import { sound } from '../../sound/engine'
import { CommonLight, GlowDot, clamp01, damp, smooth, useBody, useRewindRef, GlowLayer, dbgB, type QuadState, type ThreadState } from '../kit'

/** How long an arrow must be held before it scrubs continuously (ms, about a keyboard's repeat delay). */
const HOLD_MS = 500
const meta = SCENE_META[8]

// scenes.json: positions pos-0..pos-7, end. Pet 312..600 and Partner 1032..744 (frame left) at 96x96.
const PET_STATES: PetState[] = ['neutral', 'curious', 'connected', 'uncertain', 'rejected', 'withdrawn', 'curious', 'connected', 'connected']
const PARTNER_STATES: PartnerState[] = ['default', 'default', 'glance', 'default', 'pulse', 'default', 'quiet', 'pulse', 'default']
/** The Partner only enters the picture where the story does (pos-2: "a closeness"). */
const PARTNER_PRESENCE = [0.28, 0.45, 1, 1, 1, 1, 1, 1, 1]
const STEPS = 8
const Y = 420
const petX = (t: number) => 360 + ((648 - 360) * t) / STEPS
const partnerX = (t: number) => 1080 + ((792 - 1080) * t) / STEPS
const PX_PER_STEP = 130 // drag distance for one position
const PLAYHEAD_X = (t: number) => 144 + 144 * t

/**
 * Scene 9 · Ending. Scrub the path: drag along it (or Right / Left, Home, End) to look back through
 * the trajectory, one line of the closing poem per position. At the end the two lights sit side by
 * side and the title is spoken; Continue then opens the Final Reveal.
 *
 * Interaction layer: the path is a timeline of light you can move along both ways. The track keeps a station for
 * every moment (they light as you pass, in either direction, and can be tapped to jump); the walked part of the
 * track and both lights' paths glow, the rest waits dim; moving leaves a comet along the trajectory, so a jump
 * replays the whole history as light. Grab the handle itself to follow the pointer 1:1; holding Left / Right
 * scrubs continuously.
 */
const TRACK_Y = 548
const STATION_X = (i: number) => 144 + 144 * i
const DOTS_PER_SEG = 12
function Ending(_props: SceneProps) {
  const api = useScene(9)
  useSceneBeats(9, 'ending-positive')
  const world = usePhysics()
  const apiRef = useRef(api)
  apiRef.current = api
  const { narrate } = api
  const [pos, setPos] = useState(0)
  const posRef = useRef(0)
  const [hint, setHint] = useState(true)

  const pet = useBody(world, { id: 'pet', x: petX(0), y: Y, radius: 48, stiffness: 7, damping: 5.5, drag: 1, magnet: 0, collide: false })
  const partner = useBody(world, { id: 'partner', x: partnerX(0), y: Y, radius: 48, stiffness: 6, damping: 5.2, drag: 1, magnet: 0, collide: false })
  const partnerDrive = useRef({ x: partnerX(0), y: Y, size: 96, opacity: 0.28 })
  const playhead = useRef<QuadState>({ x: PLAYHEAD_X(0), y: 351, w: 2, h: 394, opacity: 0.18 })
  const handle = useRef<QuadState>({ x: PLAYHEAD_X(0), y: 548, w: 34, h: 34, opacity: 0.55 })
  const s = useRef({ t: 0, goal: 0, dragging: false, t0: 0, x0: 0, completed: false, idle: 0, grab: 0, handle: false, hOff: 0, key: 0, keyT: 0, keyAt: 0, keyGoal: 0, prevT: 0, vel: 0, flash: new Float32Array(9), passes: 0, taps: 0, shine: 0, glows: 0 })
  /** At the end, a tap on the two lights makes them shine together (as often as you like). */
  const shineDot = useRef<QuadState>({ x: 720, y: Y, w: 120, h: 120, opacity: 0 })
  const [shone, setShone] = useState(false)
  const petTrail = useRef<ThreadState>({ pts: Array.from({ length: 14 }, () => ({ x: 0, y: 0 })), opacity: 0, width: 3 })
  const partnerTrail = useRef<ThreadState>({ pts: Array.from({ length: 14 }, () => ({ x: 0, y: 0 })), opacity: 0, width: 3 })

  // rewind: the playhead and everything it lit; live pointer / key holds are not history
  useRewindRef('s', s, {
    omit: ['dragging', 'handle', 'hOff', 'key', 'keyT', 'keyAt', 'keyGoal', 't0', 'x0'],
    after: (st) => {
      const i = Math.round(st.t)
      if (i !== posRef.current) {
        posRef.current = i
        setPos(i)
        apiRef.current.narrate(ENDING_COPY[i] ?? null)
      }
    },
  })
  useRewindRef('playhead', playhead)
  useRewindRef('handle', handle)

  const goTo = (v: number) => {
    const st = s.current
    st.goal = clamp01(v / STEPS) * STEPS
    st.idle = 0
  }

  useEffect(() => {
    const offG = subscribeGesture((e) => {
      const a = apiRef.current
      const st = s.current
      if (a.paused) return
      if (e.type === 'down') {
        st.dragging = true
        st.t0 = st.goal
        st.x0 = e.x
        st.idle = 0
        // the handle itself is grabbed 1:1
        st.handle = Math.abs(e.y - TRACK_Y) <= 34 && Math.abs(e.x - STATION_X(st.t)) <= 44
        st.hOff = STATION_X(st.t) - e.x
      } else if (e.type === 'move' && st.dragging) {
        if (st.handle) goTo((e.x + st.hOff - STATION_X(0)) / 144)
        else goTo(st.t0 + (e.x - st.x0) / PX_PER_STEP)
      } else if (e.type === 'up' && st.dragging) {
        st.dragging = false
        // at the end, a tap on the pair: their light shines out together
        const mx = (pet.pos.x + partner.pos.x) / 2
        if (!e.moved && st.completed && Math.abs(e.x - mx) <= 190 && Math.abs(e.y - Y) <= 110) {
          st.shine = 1
          st.glows++
          setShone(true)
          sound.cue('shimmer', { gap: 0.4 })
          st.handle = false
          return
        }
        // a tap on a station jumps to it; elsewhere the right half steps forward, the left half back
        let near = -1
        for (let i = 0; i <= STEPS; i++) if (Math.hypot(e.x - STATION_X(i), e.y - TRACK_Y) <= 30) near = i
        if (!e.moved && near >= 0) {
          st.taps++
          goTo(near)
        } else if (!e.moved) goTo(Math.round(st.goal) + (e.x > 720 ? 1 : -1))
        else goTo(Math.round(st.goal))
        st.handle = false
      }
    })
    const offK = subscribeKeys((e) => {
      const a = apiRef.current
      if (e.type === 'up' && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
        const sc = s.current
        // a quick press is one step, whatever the frame rate did meanwhile (event time, not frame time)
        const pressed = (e.t ?? performance.now()) - sc.keyAt
        if (sc.key !== 0 && pressed < HOLD_MS) goTo(sc.keyGoal)
        else if (sc.key !== 0 && sc.keyT > 0.35) goTo(Math.round(sc.goal)) // a held scrub comes to rest on a moment
        sc.key = 0
      }
      if (e.type !== 'down' || a.paused) return
      const cur = Math.round(s.current.goal)
      if (e.repeat && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) return // held: continuous scrub in the frame loop
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        s.current.key = e.key === 'ArrowRight' ? 1 : -1
        s.current.keyT = 0
        s.current.keyAt = e.t ?? performance.now()
        s.current.keyGoal = Math.max(0, Math.min(STEPS, cur + s.current.key))
      }
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === 'Enter' || e.key === 'Space') goTo(cur + 1)
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp' || e.key === 'Backspace') goTo(cur - 1)
      else if (e.key === 'Home') goTo(0)
      else if (e.key === 'End') goTo(STEPS)
    })
    return () => {
      offG()
      offK()
    }
  }, [])

  useEffect(() => {
    narrate(ENDING_COPY[0] ?? null)
  }, [narrate])

  useEffect(() => {
    fieldState.dim = 0.3
    // the timeline is scrubbed 1:1 under the finger: the camera stays still here
    framing.strength = 0
    return () => {
      fieldState.dim = 0
      fieldState.energy = 0
    }
  }, [])

  useFrame((_, dt) => {
    const a = apiRef.current
    if (a.paused || world.rewinding) return
    const st = s.current
    const reduced = a.reducedMotion
    // t eases toward the goal: 0.6 s [0.37,0,0.2,1] per step, 1.6 s settle on arrival (approximated by damping)
    // holding Left / Right past a short press scrubs continuously
    if (st.key !== 0) {
      st.keyT += dt
      // a hold is told by the clock, like a keyboard's own repeat delay: a slow frame does not turn a press into a scrub
      if (st.keyT > 0.35 && performance.now() - st.keyAt > HOLD_MS) goTo(st.goal + st.key * 2.4 * dt)
    }
    st.t = reduced ? st.goal : damp(st.t, st.goal, st.dragging ? 14 : 4.2, dt)
    if (Math.abs(st.t - st.goal) < 0.002) st.t = st.goal
    const i = Math.round(st.t)
    if (i !== posRef.current) {
      sound.cue('water-touch', { gap: 0.15, rate: 0.9 + 0.03 * i })
      posRef.current = i
      setPos(i)
      a.narrate(ENDING_COPY[i] ?? null)
      a.setStage(i >= STEPS ? 'consequence' : i === 0 ? 'start' : 'acting')
      if (i >= STEPS && !st.completed) {
        st.completed = true
        sound.cue('always-glowing')
        a.complete()
      }
    }
    st.idle += dt
    const wantHint = st.goal === 0 && st.idle > 3
    setHint((h) => (h === wantHint ? h : wantHint))

    pet.target = { x: petX(st.t), y: Y }
    partner.target = { x: partnerX(st.t), y: Y }
    pet.stiffness = reduced ? 40 : 7
    partner.stiffness = reduced ? 40 : 6

    const lerpT = Math.min(st.t, STEPS)
    const f = Math.floor(lerpT)
    const presence = PARTNER_PRESENCE[f] + (PARTNER_PRESENCE[Math.min(8, f + 1)] - PARTNER_PRESENCE[f]) * (lerpT - f)
    partnerDrive.current.x = partner.pos.x
    partnerDrive.current.y = partner.pos.y
    partnerDrive.current.opacity = presence

    const ph = playhead.current
    ph.x = PLAYHEAD_X(st.t)
    ph.opacity = damp(ph.opacity, st.dragging ? 0.5 : 0.2, 6, dt)
    const hd = handle.current
    hd.x = ph.x
    hd.opacity = damp(hd.opacity, st.dragging ? 1 : 0.55, 6, dt)
    hd.w = hd.h = 30 + (st.dragging ? 10 : 0)
    // ---- history as light -------------------------------------------------------------------------------
    const v = dt > 0 ? (st.t - st.prevT) / dt : 0
    st.vel = damp(st.vel, v, 10, dt)
    // crossing a station (either direction) lights it
    const lo = Math.min(st.prevT, st.t)
    const hi = Math.max(st.prevT, st.t)
    for (let i = 0; i <= STEPS; i++) if (i >= lo && i <= hi && lo !== hi) { st.flash[i] = 1; st.passes++ }
    for (let i = 0; i <= STEPS; i++) st.flash[i] = Math.max(0, st.flash[i] - dt * 1.4)
    st.prevT = st.t
    let fl = 0
    for (let i = 0; i <= STEPS; i++) fl = Math.max(fl, st.flash[i])
    const pt = petTrail.current
    const qt = partnerTrail.current
    const px0 = petX(0)
    const walked = Math.max(0, pet.pos.x - px0)
    pt.opacity = damp(pt.opacity, walked > 10 ? 0.4 : 0, 6, dt)
    pt.width = 2.4
    for (let i = 0; i < pt.pts.length; i++) {
      const u = i / (pt.pts.length - 1)
      pt.pts[i].x = px0 + walked * u
      pt.pts[i].y = Y + 3 * Math.sin(u * 6 + st.t)
    }
    const qx0 = partnerX(0)
    const qwalk = Math.max(0, qx0 - partner.pos.x)
    qt.opacity = damp(qt.opacity, qwalk > 10 ? 0.3 * Math.min(1, presence * 1.4) : 0, 6, dt)
    qt.width = 2.4
    for (let i = 0; i < qt.pts.length; i++) {
      const u = i / (qt.pts.length - 1)
      qt.pts[i].x = qx0 - qwalk * u
      qt.pts[i].y = Y + 3 * Math.sin(u * 6 + st.t + 1.7)
    }
    st.shine = Math.max(0, st.shine - dt * 0.7)
    const sd = shineDot.current
    sd.x = (pet.pos.x + partner.pos.x) / 2
    sd.y = Y
    sd.w = sd.h = 120 + 420 * smooth(st.shine)
    sd.opacity = 0.75 * smooth(st.shine)
    dbgB('ending', { glows: st.glows, t: st.t, goal: st.goal, passes: st.passes, taps: st.taps, flash: fl, vel: st.vel })
    fieldState.energy = damp(fieldState.energy, 0.2 + 0.35 * (st.t / STEPS) + 0.25 * fl, 2, dt)
    void input
  })

  const fillTrack = (put: (x: number, y: number, size: number, alpha: number, color?: string) => void) => {
    const st = s.current
    const hx = STATION_X(st.t)
    // no dotted track between the stations (owner: no lines inside the scenes): the moments are lights in a row
    // stations: one per moment; they flash as the playhead crosses them
    for (let i = 0; i <= STEPS; i++) {
      const passed = smooth((st.t - i) / 0.5 + 0.5)
      const cool = i === 4 || i === 5 || i === 3
      put(STATION_X(i), TRACK_Y, 10 + 8 * passed + 22 * st.flash[i], 0.14 + 0.5 * passed + 0.4 * st.flash[i], cool ? '#a9c7e8' : '#fff2d6')
    }
    // a comet behind the playhead while it moves, either way
    const sp = Math.abs(st.vel)
    const dir = st.vel >= 0 ? -1 : 1
    for (let i = 1; i <= 10; i++) put(hx + dir * i * (5 + sp * 9), TRACK_Y, 14 - i, Math.min(0.7, sp * 0.5) * (1 - i / 11), '#ffffff')
  }

  return (
    <>
      <GlowLayer count={STEPS * DOTS_PER_SEG + 9 + 10} fill={fillTrack} renderOrder={5} />
      <GlowDot state={handle} color="#ffffff" hard={0.3} renderOrder={7} />
      <GestureCue gesture="drag" at={{ x: petX(0) + 92, y: Y }} on={hint} size={200} />
      <GlowDot state={shineDot} color="#fff2d6" renderOrder={6} />
      <GestureCue gesture="tap" at={() => ({ x: (pet.pos.x + partner.pos.x) / 2, y: Y })} on={pos >= STEPS && !shone} size={200} />
      <CommonLight a={() => pet.pos} b={() => partnerDrive.current} />
      <Partner drive={partnerDrive} size={96} state={PARTNER_STATES[pos]} />
      <Pet body={pet} size={96} state={PET_STATES[pos]} />
    </>
  )
}

const mod: SceneModule = { id: 9, title: meta.title, figmaScene: meta.figmaScene, minDwellMs: meta.minDwellMs, Component: Ending }
export default mod
