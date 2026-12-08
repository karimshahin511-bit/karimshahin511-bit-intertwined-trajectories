import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { Pet, TouchRing } from '../../characters'
import { SCENE_META } from '../../data/journey'
import { fieldRipple, fieldState } from '../../engine/field'
import { input, subscribeGesture, subscribeKeys } from '../../engine/input'
import { getStage } from '../../engine/metrics'
import { FRACTURE_MS, FractureTransition, LightDisturbance, runProgress } from '../../engine/optics'
import { setRelational } from '../../engine/relational'
import { createRng } from '../../motion/rng'
import { emitNarrative } from '../../narrative/events'
import { petStateOf } from '../../narrative/compose'
import { useSceneBeats } from '../../narrative/useBeat'
import { usePhysics } from '../../physics'
import { useScene } from '../api'
import type { SceneModule, SceneProps } from '../types'
import { GlowLayer, RelationalAura, Ripples, dbgB, damp, useRewindState } from '../kit'

const meta = SCENE_META[3]

/**
 * Scene 4 - OVERTHINKING (storyboard "light, crisis and disorder"). The spiky Pet amid luminous disturbances: irregular
 * kinematics, oscillation, hesitation. The player tries to reorganise them by direct manipulation:
 *  - drag a disturbance: it follows the pointer 1:1; where it is let go it settles a moment, but its neighbours are jostled;
 *  - tap one (or Left / Right to choose + Enter): it calms with a pulse of light, and two others flare up in answer.
 * Each action answers locally (a ring of light at that disturbance). Full control is impossible by design: calm decays,
 * every calm one excites others, and the total never settles. Restrained: seven disturbances, one colour, no sound.
 * Hold-nothing, tap / drag only. Complete after enough attempts (or by itself), then the story moves on.
 * INTEGRATE(motion): the Pet's irregular kinematics are authored here with a few seeded sines; the 'fear' AffectMover profile
 * replaces them. The optics LightDisturbance adds the bokeh and spiky glow, driven by the chaos.
 */
const N = 7
const HOME_R = 300
const BOUNDS = { x0: 130, x1: 1310, y0: 110, y1: 790 }
const PET_AT = { x: 720, y: 450 }
const MIN_ACTS = 3
const MIN_TIME = 6
const MAX_TIME = 20 // owner review: the crisis says what it has to say quickly; it never drags on

interface Orb {
  x: number
  y: number
  vx: number
  vy: number
  hx: number
  hy: number
  calm: number
  flare: number
  size: number
  ph: number
}

function Overthinking(_props: SceneProps) {
  const api = useScene(4)
  const world = usePhysics()
  const { reducedMotion, paused, complete } = api
  const apiRef = useRef(api)
  apiRef.current = api
  const [cue, setCue] = useState(true)
  const rng = useMemo(() => createRng(41), [])
  const orbs = useRef<Orb[]>(
    Array.from({ length: N }, (_, i) => {
      const a = (i / N) * Math.PI * 2 + 0.4
      const hx = PET_AT.x + Math.cos(a) * HOME_R * 1.25
      const hy = PET_AT.y + Math.sin(a) * HOME_R * 0.78
      return { x: hx, y: hy, vx: 0, vy: 0, hx, hy, calm: 0, flare: 0, size: 150 + (i % 3) * 36, ph: i * 1.7 }
    }),
  )
  const S = useRef({ t: 0, acts: 0, grab: -1, sel: -1, hover: -1, done: false, first: false, kick: 0, hesT: 0, hes: 0, discovered: false, lastLight: 0, chaos: 1 })
  const ripples = useMemo(() => new Ripples(), [])
  const fracP = useRef(0)
  const disturbance = useRef({ current: 0 }).current
  const drive = useRef({ x: PET_AT.x, y: PET_AT.y, size: 250, opacity: 1 })
  useSceneBeats(4, 'overthinking')
  useRewindState(
    'overthink',
    () => ({ t: S.current.t, acts: S.current.acts, orbs: orbs.current.map((o) => ({ ...o })) }),
    (v) => {
      S.current.t = v.t
      S.current.acts = v.acts
      v.orbs.forEach((o, i) => Object.assign(orbs.current[i], o))
    },
  )

  useEffect(() => {
    api.narrate(meta.narrative.quiet ?? null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /** Hit radius in Figma px: >= 44 CSS px across at any size of the stage. */
  const hitR = () => Math.max(74, 30 / getStage().scale)
  const nearest = (x: number, y: number): number => {
    let best = -1
    let bd = hitR()
    orbs.current.forEach((o, i) => {
      const d = Math.hypot(o.x - x, o.y - y)
      if (d < bd) {
        bd = d
        best = i
      }
    })
    return best
  }
  const act = (i: number, kind: 'tap' | 'drop') => {
    const s = S.current
    if (s.done) return
    const o = orbs.current[i]
    s.acts++
    s.discovered = true
    setCue(false)
    if (!s.first) {
      s.first = true
      apiRef.current.setStage('acting')
      apiRef.current.narrate(meta.narrative['tangle-1'] ?? null)
    } else if (s.acts === 4) apiRef.current.narrate(meta.narrative['tangle-3'] ?? null)
    o.calm = kind === 'tap' ? 1 : 0.7
    o.flare = 0
    ripples.spawn(o.x, o.y, kind === 'tap' ? 0.6 : 0.4, '#cfc8ff', kind === 'tap' ? 170 : 120, 1.3)
    fieldRipple(o.x, o.y, 0.4)
    emitNarrative({ type: 'tap', beat: 'overthinking', target: 'disturbance' })
    // control is never gained: the others answer. Two of them flare, the near ones are jostled.
    const others = orbs.current.map((q, k) => ({ q, k })).filter((e) => e.k !== i)
    for (let n = 0; n < 2; n++) {
      const pick = others.splice(Math.floor(rng.next() * others.length), 1)[0]
      if (!pick) break
      pick.q.calm = Math.max(0, pick.q.calm - 0.6)
      pick.q.flare = 1
      const a = rng.next() * Math.PI * 2
      pick.q.vx += Math.cos(a) * 170
      pick.q.vy += Math.sin(a) * 170
    }
    for (const q of orbs.current) {
      if (q === o) continue
      const d = Math.hypot(q.x - o.x, q.y - o.y)
      if (d < 240 && d > 1) {
        q.vx += ((q.x - o.x) / d) * 130
        q.vy += ((q.y - o.y) / d) * 130
      }
    }
  }

  useEffect(() => {
    let downAt = { x: 0, y: 0 }
    const offG = subscribeGesture((e) => {
      const s = S.current
      if (apiRef.current.paused || s.done) return
      if (e.type === 'down') {
        downAt = { x: e.x, y: e.y }
        s.grab = nearest(e.x, e.y)
        s.sel = s.grab
      } else if (e.type === 'move' && s.grab >= 0) {
        const o = orbs.current[s.grab]
        if (Math.hypot(e.x - downAt.x, e.y - downAt.y) > 12) {
          o.x = Math.min(BOUNDS.x1, Math.max(BOUNDS.x0, e.x))
          o.y = Math.min(BOUNDS.y1, Math.max(BOUNDS.y0, e.y))
          o.vx = o.vy = 0
        }
      } else if (e.type === 'up' && s.grab >= 0) {
        const i = s.grab
        s.grab = -1
        act(i, Math.hypot(e.x - downAt.x, e.y - downAt.y) > 12 ? 'drop' : 'tap')
      }
    })
    const offK = subscribeKeys((e) => {
      const s = S.current
      if (e.type !== 'down' || e.repeat || apiRef.current.paused || s.done) return
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        s.sel = (s.sel < 0 ? 0 : s.sel + (e.key === 'ArrowRight' ? 1 : -1) + N) % N
        s.discovered = true
        setCue(false)
      } else if (e.key === 'Enter' && s.sel >= 0) act(s.sel, 'tap')
      else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && s.sel >= 0) {
        const o = orbs.current[s.sel]
        o.y += e.key === 'ArrowUp' ? -90 : 90
        o.y = Math.min(BOUNDS.y1, Math.max(BOUNDS.y0, o.y))
        act(s.sel, 'drop')
      }
    })
    return () => {
      offG()
      offK()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useFrame((_, dtRaw) => {
    if (paused || world.rewinding) return
    const dt = Math.min(dtRaw, 0.05)
    const s = S.current
    s.t += dt
    const reduced = reducedMotion
    // ---- disturbances: restless drift around their homes; calm ones hold still for a moment, then decay
    let calmSum = 0
    for (let i = 0; i < N; i++) {
      const o = orbs.current[i]
      const held = s.grab === i
      o.calm = Math.max(0, o.calm - dt * (held ? 0 : 0.32))
      o.flare = Math.max(0, o.flare - dt * 0.9)
      calmSum += o.calm
      if (held) continue
      const rest = 1 - 0.85 * o.calm
      const t = s.t * (0.6 + 0.07 * i) + o.ph
      const wob = reduced ? 0 : 1
      o.vx += (Math.sin(t * 1.3) * 90 * rest * wob + (o.hx - o.x) * 0.9) * dt
      o.vy += (Math.cos(t * 1.7) * 90 * rest * wob + (o.hy - o.y) * 0.9) * dt
      const damping = Math.exp(-(1.1 + 3 * o.calm) * dt)
      o.vx *= damping
      o.vy *= damping
      o.x += o.vx * dt
      o.y += o.vy * dt
      // keep a clear space around the spiky Pet
      const dx = o.x - PET_AT.x
      const dy = o.y - PET_AT.y
      const d = Math.hypot(dx, dy)
      if (d < 190 && d > 1) {
        o.x = PET_AT.x + (dx / d) * 190
        o.y = PET_AT.y + (dy / d) * 190
      }
      o.x = Math.min(BOUNDS.x1, Math.max(BOUNDS.x0, o.x))
      o.y = Math.min(BOUNDS.y1, Math.max(BOUNDS.y0, o.y))
    }
    const chaos = 1 - calmSum / N
    s.chaos = damp(s.chaos, chaos, 3, dt)
    // ---- the Pet: irregular kinematics (oscillation, hesitation), amplitude follows the disorder
    s.hesT -= dt
    if (s.hesT <= 0) {
      s.hes = 0.35 + rng.next() * 0.4
      s.hesT = 2.2 + rng.next() * 3
    }
    s.hes = Math.max(0, s.hes - dt)
    const amp = reduced ? 0 : (s.hes > 0 ? 3 : 10 + 16 * s.chaos)
    drive.current.x = PET_AT.x + amp * (Math.sin(s.t * 3.1) + 0.6 * Math.sin(s.t * 7.3 + 1))
    drive.current.y = PET_AT.y + amp * (Math.cos(s.t * 2.3) + 0.5 * Math.sin(s.t * 5.9))
    drive.current.size = 250
    // ---- hover feedback (the discoverable target) and light
    s.hover = input.seen ? nearest(input.x, input.y) : -1
    fieldState.energy = 0.3 + 0.5 * s.chaos
    fieldState.tension = 0.5 * s.chaos
    fieldState.mood = 'tense'
    fieldState.dim = 0.1
    if (s.t - s.lastLight > 0.3) {
      s.lastLight = s.t
      setRelational({ intensity: 0.5 + 0.45 * s.chaos })
    }
    ripples.update(reduced ? dt * 2 : dt)
    // ---- completion
    if (!s.done && ((s.t > MIN_TIME && s.acts >= MIN_ACTS) || s.t > MAX_TIME)) {
      s.done = true
      apiRef.current.setStage('consequence')
      apiRef.current.narrate(null)
      complete()
      // the unsteady Pet goes on to one last approach; the environment is about to fracture
      runProgress(fracP, FRACTURE_MS)
      apiRef.current.transition('fracture', FRACTURE_MS)
    }
    disturbance.current = s.chaos
    dbgB('overthinking', { t: s.t, acts: s.acts, chaos: s.chaos, calm: calmSum, grab: s.grab, hover: s.hover, done: s.done, orbs: orbs.current.map((o) => [Math.round(o.x), Math.round(o.y), Math.round(o.calm * 100) / 100]), ripples: ripples.total })
  })

  const fill = (put: (x: number, y: number, size: number, alpha: number, color?: string) => void) => {
    const s = S.current
    ripples.draw(put)
    orbs.current.forEach((o, i) => {
      const hot = i === s.hover || i === s.sel || i === s.grab
      const a = (0.2 + 0.3 * (1 - o.calm) + 0.3 * o.flare + (hot ? 0.25 : 0)) * (0.6 + 0.4 * Math.sin(s.t * (1.5 + 0.3 * i) + o.ph))
      put(o.x, o.y, o.size * (1 + 0.25 * o.flare), Math.max(0.1, a), o.calm > 0.5 ? '#cfe0ff' : '#a58cff')
      if (hot) put(o.x, o.y, o.size * 0.5, 0.55, '#ffffff')
    })
  }

  const first = orbs.current[0]
  return (
    <>
      <LightDisturbance amount={disturbance} centre={PET_AT} />
      <FractureTransition progress={fracP} centre={PET_AT} />
      <RelationalAura pet={() => drive.current} size={290} />
      <GlowLayer count={Ripples.CAPACITY + N * 2} fill={fill} renderOrder={4} />
      <Pet drive={drive} size={250} x={PET_AT.x} y={PET_AT.y} state={petStateOf('overthinking') ?? 'agitated'} />
      {cue && <TouchRing x={first.hx} y={first.hy} size={Math.max(150, 90 / getStage().scale)} opacity={0.5} pulse faded />}
    </>
  )
}

const mod: SceneModule = { id: 4, title: meta.title, figmaScene: meta.figmaScene, minDwellMs: meta.minDwellMs, Component: Overthinking }
export default mod
