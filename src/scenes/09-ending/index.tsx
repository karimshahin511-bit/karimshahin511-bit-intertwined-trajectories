import { useEffect, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { HintChevron, Partner, Pet, type PartnerState, type PetState } from '../../characters'
import { ENDING_COPY, SCENE_META } from '../../data/journey'
import { fieldState } from '../../engine/field'
import { input, subscribeGesture, subscribeKeys } from '../../engine/input'
import { usePhysics } from '../../physics'
import { useScene } from '../api'
import type { SceneModule, SceneProps } from '../types'
import { GlowDot, Rect, clamp01, damp, useBody, type QuadState } from '../06-withdrawal/kit'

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
 */
function Ending(_props: SceneProps) {
  const api = useScene(9)
  const world = usePhysics()
  const apiRef = useRef(api)
  apiRef.current = api
  const { narrate } = api
  const [pos, setPos] = useState(0)
  const posRef = useRef(0)
  const [hint, setHint] = useState(true)

  const pet = useBody(world, { id: 'pet', x: petX(0), y: Y, radius: 48, stiffness: 7, damping: 5.5, drag: 1 })
  const partner = useBody(world, { id: 'partner', x: partnerX(0), y: Y, radius: 48, stiffness: 6, damping: 5.2, drag: 1 })
  const partnerDrive = useRef({ x: partnerX(0), y: Y, size: 96, opacity: 0.28 })
  const playhead = useRef<QuadState>({ x: PLAYHEAD_X(0), y: 351, w: 2, h: 394, opacity: 0.18 })
  const handle = useRef<QuadState>({ x: PLAYHEAD_X(0), y: 548, w: 34, h: 34, opacity: 0.55 })
  const s = useRef({ t: 0, goal: 0, dragging: false, t0: 0, x0: 0, completed: false, idle: 0, grab: 0 })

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
      } else if (e.type === 'move' && st.dragging) {
        goTo(st.t0 + (e.x - st.x0) / PX_PER_STEP)
      } else if (e.type === 'up' && st.dragging) {
        st.dragging = false
        // a tap on the right half steps forward, on the left half steps back
        if (!e.moved) goTo(Math.round(st.goal) + (e.x > 720 ? 1 : -1))
        else goTo(Math.round(st.goal))
      }
    })
    const offK = subscribeKeys((e) => {
      const a = apiRef.current
      if (e.type !== 'down' || a.paused) return
      const cur = Math.round(s.current.goal)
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
    return () => {
      fieldState.dim = 0
      fieldState.energy = 0
    }
  }, [])

  useFrame((_, dt) => {
    const a = apiRef.current
    if (a.paused) return
    const st = s.current
    const reduced = a.reducedMotion
    // t eases toward the goal: 0.6 s [0.37,0,0.2,1] per step, 1.6 s settle on arrival (approximated by damping)
    st.t = reduced ? st.goal : damp(st.t, st.goal, st.dragging ? 14 : 4.2, dt)
    if (Math.abs(st.t - st.goal) < 0.002) st.t = st.goal
    const i = Math.round(st.t)
    if (i !== posRef.current) {
      posRef.current = i
      setPos(i)
      a.narrate(ENDING_COPY[i] ?? null)
      a.setStage(i >= STEPS ? 'consequence' : i === 0 ? 'start' : 'acting')
      if (i >= STEPS && !st.completed) {
        st.completed = true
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
    fieldState.energy = damp(fieldState.energy, 0.2 + 0.35 * (st.t / STEPS), 2, dt)
    void input
  })

  return (
    <>
      <Rect state={playhead} />
      <GlowDot state={handle} color="#ffffff" hard={0.3} renderOrder={7} />
      {hint && <HintChevron x={petX(0) + 92} y={Y} size={40} />}
      <Partner drive={partnerDrive} size={96} state={PARTNER_STATES[pos]} />
      <Pet body={pet} size={96} state={PET_STATES[pos]} />
    </>
  )
}

const mod: SceneModule = { id: 9, title: meta.title, figmaScene: meta.figmaScene, minDwellMs: meta.minDwellMs, Component: Ending }
export default mod
