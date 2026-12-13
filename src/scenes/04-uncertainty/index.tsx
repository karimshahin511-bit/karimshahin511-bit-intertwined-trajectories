import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { GestureCue, Pet } from '../../characters'
import { SCENE_META } from '../../data/journey'
import { fieldRipple, fieldState } from '../../engine/field'
import { input, subscribeGesture, subscribeKeys } from '../../engine/input'
import { getStage } from '../../engine/metrics'
import { screenToFigma } from '../../engine/stage'
import { FRACTURE_MS, FractureTransition, runProgress } from '../../engine/optics'
import { relational, setAnxiety, setRelational } from '../../engine/relational'
import { createRng } from '../../motion/rng'
import { emitNarrative } from '../../narrative/events'
import { petStateOf } from '../../narrative/compose'
import { useSceneBeats } from '../../narrative/useBeat'
import { usePhysics } from '../../physics'
import { useScene } from '../api'
import type { SceneModule, SceneProps } from '../types'
import { useJourney } from '../../state/store'
import { MemoryField, type Rect } from './memories'
import { sound } from '../../sound/engine'
import { CommonLight, Flick, GlowLayer, Ripples, dbgB, damp, useRewindState } from '../kit'

const meta = SCENE_META[3]

/**
 * Scene 4 - OVERTHINKING (storyboard "light, crisis and disorder"). The spiky Pet amid luminous disturbances: irregular
 * kinematics, oscillation, hesitation. The player tries to reorganise them by direct manipulation:
 *  - drag a disturbance: it follows the pointer 1:1; where it is let go it settles a moment, but its neighbours are jostled;
 *  - tap one (or Left / Right to choose + Enter): it calms with a pulse of light, and two others flare up in answer.
 * Each action answers locally (a ring of light at that disturbance). Full control is impossible by design: calm decays,
 * every calm one excites others, and the total never settles. Restrained: seven disturbances, one colour, no sound.
 * Hold-nothing, tap / drag only. Complete after enough attempts (or by itself), then the story moves on.
 * Memories (./memories.ts): coloured light fragments of the previous connection (the other's violet field, its personal
 * space, the follow, the shared orbit, the threads, the Pet's own light with the accent) recur around the Pet as brief,
 * overlapping afterimages, at most five at once. Tap one to dissipate it, or drag it off; most come back after a while.
 * Hierarchy: the Pet first, the memories second, the disturbances and the background last.
 * Group review (2026-12-12): everything is light on a dark stage. The process is made visible: a thought that flashes
 * sends a spark of light to another one, which flares when the spark lands (one thought lights another); calming one
 * sends two sparks out. No bokeh, no rings, no dotted shapes.
 * INTEGRATE(motion): the Pet's irregular kinematics are authored here with a few seeded sines; the 'fear' AffectMover profile
 * replaces them.
 */
const N = 7
const HOME_R = 300
const BOUNDS = { x0: 130, x1: 1310, y0: 110, y1: 790 }
const PET_AT = { x: 720, y: 450 }
const MIN_ACTS = 3
const MIN_TIME = 6
const MAX_TIME = 20 // owner review: the crisis says what it has to say quickly; it never drags on
/** Dots for the memory layer: 6 fragments x (pattern + 2 ghosts) x <= 37 dots. */
const MEMORY_DOTS = 6 * 3 + 6
/** Sparks in flight between thoughts (each drawn as a head and a short fading tail of light). */
const MAX_SPARKS = 10
const SPARK_TAIL = 5
const SPARK_S = 0.9
/** The scene's own words (clearer than the original 'ring' copy, which belonged to the retired tangle mechanic). */
const COPY = { first: 'One thought lights another.', many: 'Too many lights to see them.' }

interface Spark {
  from: number
  to: number
  u: number
}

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
  /** Seconds until this disturbance flashes on its own (thoughts flaring up uninvited). */
  next: number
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
      return { x: hx, y: hy, vx: 0, vy: 0, hx, hy, calm: 0, flare: 0, size: 150 + (i % 3) * 36, ph: i * 1.7, next: 1 + i * 0.9 }
    }),
  )
  // sel / hover / grab: 0..N-1 a disturbance, N + k memory fragment k
  const S = useRef({ t: 0, acts: 0, grab: -1, sel: -1, hover: -1, done: false, first: false, kick: 0, hesT: 0, hes: 0, discovered: false, lastLight: 0, chaos: 1, memTouched: false, idle: 0, letGo: 0 })
  const presses = useRef<number[]>([])
  // the narrative copy (DOM) in Figma px, refreshed a few times a second: memories keep their bright cores off the text
  const copy = useRef<{ rect: Rect | null; at: number }>({ rect: null, at: -1 })
  const mem = useMemo(() => new MemoryField(createRng(77), { pet: PET_AT, bounds: BOUNDS, rMin: 230, rMax: 400, avoid: () => copy.current.rect, compress: () => getStage().compress }), [])
  const [memCue, setMemCue] = useState(false)
  const memCueAt = useRef({ x: PET_AT.x + 300, y: PET_AT.y, dx: 1, dy: 0 })
  const ripples = useMemo(() => new Ripples(), [])
  const sparks = useRef<Spark[]>([])
  /** One thought lights another: a spark leaves `from` and makes `to` flare when it lands. */
  const sendSpark = (from: number, to: number) => {
    if (sparks.current.length >= MAX_SPARKS || from === to) return
    sparks.current.push({ from, to, u: 0 })
  }
  const fracP = useRef(0)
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
  useRewindState('memories', () => mem.snapshot(), (v) => mem.restore(v))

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
  /** Disturbance or memory under (x, y): 0..N-1 a disturbance, N + k memory k, -1 none. The nearer one wins. */
  const pick = (x: number, y: number): number => {
    const o = nearest(x, y)
    const st = getStage()
    const m = mem.hit(x, y, Math.max(84, 30 / st.scale), st.compress)
    if (m.i < 0) return o
    if (o < 0) return N + m.i
    const od = Math.hypot((orbs.current[o].x - x) * st.compress, orbs.current[o].y - y)
    return m.d <= od ? N + m.i : o
  }
  const noteAct = () => {
    const s = S.current
    s.acts++
    s.discovered = true
    s.idle = 0
    setCue(false)
    if (!s.first) {
      s.first = true
      apiRef.current.setStage('acting')
      apiRef.current.narrate(COPY.first)
    } else if (s.acts === 4) apiRef.current.narrate(COPY.many)
  }
  /** Dissipate memory k (tap: it scatters; drag / keys: carried off along (dx, dy)). It comes back later, most of the time. */
  const dispelMemory = (k: number, dx = 0, dy = 0, letGo = false) => {
    const s = S.current
    if (s.done) return
    const m = mem.list[k]
    if (!mem.dispel(k, dx, dy, letGo)) return
    if (letGo) {
      s.letGo++
      sound.cue('ui-close')
      dbgB('flick', { k, letGo: s.letGo })
    }
    noteAct()
    s.memTouched = true
    setMemCue(false)
    ripples.spawn(m.x, m.y, 0.45, '#cfc8ff', 140, 1.4)
    fieldRipple(m.x, m.y, 0.3)
    emitNarrative({ type: 'tap', beat: 'overthinking', target: 'disturbance' })
    // the mind does not quiet down: one disturbance stirs
    const q = orbs.current[Math.floor(rng.next() * N)]
    q.flare = Math.max(q.flare, 0.6)
    q.calm = Math.max(0, q.calm - 0.3)
  }
  const act = (i: number, kind: 'tap' | 'drop') => {
    const s = S.current
    if (s.done) return
    const o = orbs.current[i]
    noteAct()
    o.calm = kind === 'tap' ? 1 : 0.7
    o.flare = 0
    ripples.spawn(o.x, o.y, kind === 'tap' ? 0.6 : 0.4, '#cfc8ff', kind === 'tap' ? 170 : 120, 1.3)
    fieldRipple(o.x, o.y, 0.4)
    emitNarrative({ type: 'tap', beat: 'overthinking', target: 'disturbance' })
    // control is never gained: the calmed thought sends two sparks, and two others flare where they land
    const others = orbs.current.map((q, k) => ({ q, k })).filter((e) => e.k !== i)
    for (let n = 0; n < 2; n++) {
      const pick = others.splice(Math.floor(rng.next() * others.length), 1)[0]
      if (!pick) break
      pick.q.calm = Math.max(0, pick.q.calm - 0.6)
      if (reducedMotion) pick.q.flare = 1
      else sendSpark(i, pick.k)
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
    const fl = new Flick()
    const offG = subscribeGesture((e) => {
      const s = S.current
      if (apiRef.current.paused || s.done) return
      const now = e.t ?? performance.now()
      if (e.type === 'down') {
        fl.down(e.x, e.y, now)
        presses.current.push(performance.now())
      }
      else if (e.type === 'move') fl.move(e.x, e.y, now)
      if (e.type === 'down') {
        downAt = { x: e.x, y: e.y }
        s.grab = pick(e.x, e.y)
        s.sel = s.grab
        if (s.grab >= N) mem.grab(s.grab - N)
      } else if (e.type === 'move' && s.grab >= N) {
        if (Math.hypot(e.x - downAt.x, e.y - downAt.y) > 12) mem.dragTo(s.grab - N, e.x, e.y)
      } else if (e.type === 'up' && s.grab >= N) {
        const k = s.grab - N
        s.grab = -1
        const moved = Math.hypot(e.x - downAt.x, e.y - downAt.y) > 12
        // a flick (thrown, still moving fast as it is released) lets the memory go for good; a drag only puts it away
        const f = fl.up(e.x, e.y, now)
        if (moved && f.flick) dispelMemory(k, f.vx, f.vy, true)
        else dispelMemory(k, moved ? e.x - downAt.x : 0, moved ? e.y - downAt.y : 0)
        mem.release(k)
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
        // one ring of targets: the disturbances, then the memories on screen
        const ring = [...orbs.current.map((_, i) => i), ...mem.touchable().map((k) => N + k)]
        const at = ring.indexOf(s.sel)
        s.sel = ring[at < 0 ? 0 : (at + (e.key === 'ArrowRight' ? 1 : -1) + ring.length) % ring.length]
        s.discovered = true
        setCue(false)
      } else if (e.key === 'Enter' && s.sel >= N) dispelMemory(s.sel - N)
      else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && s.sel >= N) dispelMemory(s.sel - N, 0, e.key === 'ArrowUp' ? -1 : 1)
      else if (e.key === 'Enter' && s.sel >= 0) act(s.sel, 'tap')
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

  useFrame((state, dtRaw) => {
    if (paused || world.rewinding) return
    const dt = Math.min(dtRaw, 0.05)
    const s = S.current
    s.t += dt
    if (s.t - copy.current.at > 0.25 || s.t < copy.current.at) {
      copy.current.at = s.t
      const el = document.querySelector('[data-testid="narrative"]')
      if (el && el.textContent?.trim()) {
        const r = el.getBoundingClientRect()
        const c = state.gl.domElement.getBoundingClientRect()
        const st = getStage()
        const a = screenToFigma(r.left - c.left, r.top - c.top, st)
        const b = screenToFigma(r.right - c.left, r.bottom - c.top, st)
        copy.current.rect = { x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x), y0: Math.min(a.y, b.y), y1: Math.max(a.y, b.y) }
      } else copy.current.rect = null
    }
    const reduced = reducedMotion
    // ---- disturbances: restless drift around their homes; calm ones hold still for a moment, then decay
    let calmSum = 0
    for (let i = 0; i < N; i++) {
      const o = orbs.current[i]
      const held = s.grab === i
      o.calm = Math.max(0, o.calm - dt * (held ? 0 : 0.32))
      o.flare = Math.max(0, o.flare - dt * 0.9)
      // a restless one flashes now and then: a quick bright onset, a slow fade (>= 1 s). Seven of them at 2.5-6 s each stay
      // far below three flashes a second (WCAG 2.3.1); reduced motion keeps only the flares the player causes.
      o.next -= dt
      if (o.next <= 0) {
        o.next = 2.5 + rng.next() * 3.5
        if (!reducedMotion && o.calm < 0.5) {
          o.flare = Math.max(o.flare, 0.85)
          // the thought does not stay alone: it lights another one
          if (rng.next() < 0.7) sendSpark(i, (i + 1 + Math.floor(rng.next() * (N - 1))) % N)
        }
      }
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
    // sparks travel; where one lands, that thought flares
    for (let k = sparks.current.length - 1; k >= 0; k--) {
      const sp = sparks.current[k]
      sp.u += dt / SPARK_S
      if (sp.u >= 1) {
        const q = orbs.current[sp.to]
        q.flare = Math.max(q.flare, 1)
        q.calm = Math.max(0, q.calm - 0.4)
        ripples.spawn(q.x, q.y, 0.35, '#e2d6ff', 110, 1)
        sparks.current.splice(k, 1)
      }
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
    // ---- memories of the connection: recurring afterimages around the Pet
    mem.update(dt, reduced)
    if (s.sel >= N && mem.list[s.sel - N].vis <= 0.05) s.sel = -1
    // signifier: once the player has acted, show how to let a memory go (flick it away), until they do; again when idle
    s.idle += dt
    const showMemCue = !s.done && !s.memTouched && s.first && (s.acts < 2 || s.idle > 5)
    if (showMemCue) {
      const ks = mem.touchable().filter((k) => mem.list[k].phase === 'hold' || (mem.list[k].phase === 'in' && mem.list[k].vis > 0.6))
      if (ks.length) {
        const m = mem.list[ks[0]]
        const dx = m.x - PET_AT.x
        const dy = m.y - PET_AT.y
        const d = Math.hypot(dx, dy) || 1
        memCueAt.current = { x: m.x, y: m.y, dx: dx / d, dy: dy / d }
      }
      if (ks.length && !memCue) setMemCue(true)
    } else if (memCue) setMemCue(false)
    // ---- hover feedback (the discoverable target) and light
    s.hover = input.seen ? pick(input.x, input.y) : -1
    fieldState.energy = 0.3 + 0.5 * s.chaos
    fieldState.tension = 0.5 * s.chaos
    fieldState.mood = 'tense'
    // the heart races with the disorder (camera pulse and lean, heard on every beat)
    // frantic tapping feeds it (fast, jerky input = high arousal: Gao et al. 2012); slowing down lets it settle
    const nowMs = performance.now()
    while (presses.current.length && nowMs - presses.current[0] > 2500) presses.current.shift()
    const frenzy = Math.min(1, presses.current.length / 8)
    setAnxiety(Math.min(1, (s.done ? 0.5 : 0.35 + 0.35 * s.chaos) + 0.3 * frenzy))
    dbgB('frenzy', frenzy)
    fieldState.dim = 0.55 // the backdrop all but gone: only the thoughts' light
    fieldState.shadow = 0.95
    if (s.t - s.lastLight > 0.3) {
      s.lastLight = s.t
      setRelational({ intensity: Math.min(1, 0.45 + 0.3 * s.chaos + 0.25 * frenzy) })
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
    dbgB('memories', { visible: mem.visible, dispelled: mem.dispelled, returned: mem.returned, touched: s.memTouched, list: mem.list.map((m) => ({ kind: m.kind, phase: m.phase, vis: Math.round(m.vis * 100) / 100, x: Math.round(m.x), y: Math.round(m.y) })) })
    dbgB('overthinking', { t: s.t, acts: s.acts, chaos: s.chaos, calm: calmSum, grab: s.grab, hover: s.hover, done: s.done, orbs: orbs.current.map((o) => [Math.round(o.x), Math.round(o.y), Math.round(o.calm * 100) / 100]), ripples: ripples.total })
  })

  const fillMemories = (put: (x: number, y: number, size: number, alpha: number, color?: string) => void) => {
    const s = S.current
    const hot = [s.grab, s.sel, s.hover].find((v) => v >= N)
    mem.draw(put, {
      t: s.t,
      compress: getStage().compress,
      reduced: reducedMotion,
      colours: { own: useJourney.getState().petColor ?? relational.ownColor, accent: relational.accentColor },
      hot: hot == null ? -1 : hot - N,
    })
  }

  const fill = (put: (x: number, y: number, size: number, alpha: number, color?: string) => void) => {
    const s = S.current
    ripples.draw(put)
    // luminous disturbances (storyboard: light crisis), drawn as light: a halo and a bright core, both additive. A flash
    // swells the halo and whitens the core; a calmed one turns a quiet cool blue.
    orbs.current.forEach((o, i) => {
      const hot = i === s.hover || i === s.sel || i === s.grab
      const f = o.flare * o.flare
      const tw = 0.75 + 0.25 * Math.sin(s.t * (1.5 + 0.3 * i) + o.ph)
      const tint = o.calm > 0.5 ? '#9fc4ff' : '#b49cff'
      put(o.x, o.y, o.size * (1.1 + 0.5 * f), (0.16 + 0.16 * (1 - o.calm) + 0.4 * f + (hot ? 0.12 : 0)) * tw, tint)
      put(o.x, o.y, o.size * (0.32 + 0.12 * f), Math.min(1, 0.35 + 0.25 * (1 - o.calm) + 0.6 * f + (hot ? 0.2 : 0)), f > 0.3 ? '#ffffff' : '#efe6ff')
    })
    // sparks: a bright head and a short tail along a gentle curve (a thought jumping to the next)
    for (const sp of sparks.current) {
      const a = orbs.current[sp.from]
      const b = orbs.current[sp.to]
      const mx = (a.x + b.x) / 2 + (a.y - b.y) * 0.2
      const my = (a.y + b.y) / 2 + (b.x - a.x) * 0.2
      for (let j = 0; j < SPARK_TAIL; j++) {
        const u = Math.max(0, sp.u - j * 0.045)
        const iu = 1 - u
        const x = iu * iu * a.x + 2 * iu * u * mx + u * u * b.x
        const y = iu * iu * a.y + 2 * iu * u * my + u * u * b.y
        const k = 1 - j / SPARK_TAIL
        put(x, y, 70 * k + 20, 0.55 * k, j === 0 ? '#ffffff' : '#d9ccff')
      }
    }
  }

  const first = orbs.current[0]
  return (
    <>
      <FractureTransition progress={fracP} centre={PET_AT} />
      <GlowLayer count={Ripples.CAPACITY + N * 2 + MAX_SPARKS * SPARK_TAIL} fill={fill} renderOrder={4} additive />
      <GlowLayer count={MEMORY_DOTS} fill={fillMemories} renderOrder={6} additive />
      {/* what is left of their common light, still by the Pet's side */}
      <CommonLight a={() => drive.current} />
      <Pet drive={drive} size={250} x={PET_AT.x} y={PET_AT.y} state={petStateOf('overthinking') ?? 'agitated'} />
      <GestureCue gesture="tap" at={() => ({ x: first.x, y: first.y })} on={cue} />
      <GestureCue gesture="flick" at={() => memCueAt.current} dir={{ x: memCueAt.current.dx, y: memCueAt.current.dy }} size={240} on={memCue && !cue} />
    </>
  )
}

const mod: SceneModule = { id: 4, title: meta.title, figmaScene: meta.figmaScene, minDwellMs: meta.minDwellMs, Component: Overthinking }
export default mod
