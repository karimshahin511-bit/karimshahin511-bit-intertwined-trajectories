import { useEffect, useMemo, useRef, useState } from 'react'
import { useSceneBeats } from '../../narrative/useBeat'
import { useFrame } from '@react-three/fiber'
import { GestureCue, Partner, Pet, type CharacterHandle, type PartnerState, type PetState } from '../../characters'
import { SCENE_META } from '../../data/journey'
import { fieldState } from '../../engine/field'
import { input, subscribeGesture, subscribeKeys } from '../../engine/input'
import { usePhysics } from '../../physics'
import type { StageVariant } from '../../state/store'
import { useScene } from '../api'
import type { SceneModule, SceneProps } from '../types'
import { sound } from '../../sound/engine'
import { CommonLight, GlowDot, clamp01, damp, smooth, useBody, useRewindRef, useRewindState, GlowLayer, Ripples, dbgB, type QuadState } from '../kit'

const meta = SCENE_META[7]

type Phase = 'start' | 'call' | 'echo' | 'overlap' | 'consequence' | 'draw-start' | 'acting-1' | 'acting-2' | 'acting-3'
const STAGE_OF: Record<Phase, StageVariant> = {
  start: 'start',
  call: 'acting',
  echo: 'acting',
  overlap: 'acting',
  consequence: 'consequence',
  'draw-start': 'start',
  'acting-1': 'acting',
  'acting-2': 'acting',
  'acting-3': 'acting',
}

// Figma centres (frame px, exported frames sit 40px lower than raw layer data).
const PET_HOME = { x: 576, y: 405 }
const PARTNER_HOME = { x: 806, y: 405 }
const PET_END = { x: 600, y: 370 }
const PARTNER_END = { x: 780, y: 370 }
/** Rhythm beads: an arc over the pair. */
const BEADS_RHYTHM = [
  { x: 541, y: 258 },
  { x: 631, y: 214 },
  { x: 751, y: 214 },
  { x: 841, y: 258 },
]
/** Draw variant: the beads of the rising trajectory (scenes.json), the pair climbs along them. */
const BEADS_DRAW = [
  { x: 351, y: 540 },
  { x: 711, y: 449 },
  { x: 1071, y: 358 },
  { x: 1388, y: 304 },
]
const DRAW_START = { x: 190, y: 595 }
const CALL_EVERY = 2.8
const CALL_FIRST = 1.6
const WINDOW = [-0.3, 1.2] as const // seconds around a call in which a tap counts as "in time"
const HIT = 120

/**
 * Scene 8 · Shared moments (rhythm variant, default). The Partner calls softly; tap the Pet (pointer,
 * Enter or Space) in time with it and they echo. Each in-time answer sets one bead; four beads, then
 * "Moments, adding up." Dragging or pressing Right switches to the draw variant: the pair climbs a
 * rising path, setting a bead per step (also advances on its own every 4 s).
 *
 * Interaction layer: the beads are physical. They collide, a lit neighbour pair is tied by a springy chain of
 * light, an answer sends a shock through them, and you can grab a lit bead and fling it (the chain follows).
 * Mistakes are forgiving and reversible: a miss never costs a bead, the Partner calls again sooner and the timing
 * window widens after misses; Left / Backspace (or a tap on the last bead) takes the last bead back.
 */
function SharedMoments(_props: SceneProps) {
  const api = useScene(8)
  useSceneBeats(8, 'partner-moments')
  const world = usePhysics()
  const apiRef = useRef(api)
  apiRef.current = api
  const { narrate } = api

  const [phase, setPhaseState] = useState<Phase>('start')
  const phaseRef = useRef<Phase>('start')
  // narration + stage are pushed to the store synchronously (it re-renders the DOM on the sync lane), so a short
  // call/echo line is never skipped when the canvas frame loop starves React's scheduler on slow machines
  const setPhase = (p: Phase) => {
    if (phaseRef.current === p) return
    phaseRef.current = p
    setPhaseState(p)
    const a = apiRef.current
    a.narrate(meta.narrative[p] ?? meta.narrative.start)
    a.setStage(STAGE_OF[p])
    s.current.phaseT = 0
    if (p === 'consequence') {
      sound.cue('candle')
      s.current.done = true
      s.current.level = 1
      a.complete()
    }
  }
  const [petLook, setPetLook] = useState<PetState>('connected')
  const [partnerLook, setPartnerLook] = useState<PartnerState>('default')
  const [draw, setDraw] = useState(false)
  const [cue, setCue] = useState(false)
  /** The lit beads can be grabbed and flung: a flick cue on the last one says so, until the first fling. */
  const [flickAt, setFlickAt] = useState(-1)

  const pet = useBody(world, { id: 'pet', x: PET_HOME.x, y: PET_HOME.y, radius: 80, stiffness: 14, damping: 7, magnet: 0, collide: false })
  const partner = useBody(world, { id: 'partner', x: PARTNER_HOME.x, y: PARTNER_HOME.y, radius: 80, stiffness: 11, damping: 6.5, magnet: 0, collide: false })
  const b0 = useBody(world, { id: 'bead0', x: BEADS_RHYTHM[0].x, y: BEADS_RHYTHM[0].y + 30, radius: 9, stiffness: 18, damping: 5, drag: 0.8, magnet: 0, collide: false })
  const b1 = useBody(world, { id: 'bead1', x: BEADS_RHYTHM[1].x, y: BEADS_RHYTHM[1].y + 30, radius: 9, stiffness: 18, damping: 5, drag: 0.8, magnet: 0, collide: false })
  const b2 = useBody(world, { id: 'bead2', x: BEADS_RHYTHM[2].x, y: BEADS_RHYTHM[2].y + 30, radius: 9, stiffness: 18, damping: 5, drag: 0.8, magnet: 0, collide: false })
  const b3 = useBody(world, { id: 'bead3', x: BEADS_RHYTHM[3].x, y: BEADS_RHYTHM[3].y + 30, radius: 9, stiffness: 18, damping: 5, drag: 0.8, magnet: 0, collide: false })
  const beads = [b0, b1, b2, b3]
  const beadDots = useRef<QuadState[]>(BEADS_RHYTHM.map((b) => ({ x: b.x, y: b.y, w: 20, h: 20, opacity: 0 }))).current
  const lightDot = useRef<QuadState>({ x: 691, y: 380, w: 120, h: 120, opacity: 0 })
  const petHandle = useRef<CharacterHandle>(null)
  const ripples = useMemo(() => new Ripples(), [])
  const chainDots = useRef<Array<{ x: number; y: number; s: number; a: number }>>(Array.from({ length: 24 }, () => ({ x: 0, y: 0, s: 8, a: 0 })))
  const partnerHandle = useRef<CharacterHandle>(null)

  const s = useRef({
    t: 0,
    nextCall: CALL_FIRST,
    callAt: -10,
    lag: 0, // recent frame time: a sluggish device must not turn a timely answer into a miss
    callWall: -1e9, // performance.now() of the last call: in-time is judged on when the player acted
    count: 0, // beads set
    want: [false, false, false, false],
    lv: [0, 0, 0, 0],
    level: 0,
    petFlash: 0,
    partnerFlash: 0,
    echoAt: -1,
    phaseT: 0,
    drawK: 0,
    drawIdle: 0,
    misses: 0,
    undos: 0,
    grab: null as null | { i: number; moved: boolean },
    flings: 0,
    bumps: 0,
    links: 0,
    overlapAt: -1,
    cueOn: false,
    dragFrom: 0,
    done: false,
  })

  // rewind: the whole rhythm (call clock, beads set, flashes, phase and the looks derived from it)
  useRewindRef('s', s, { omit: ['grab', 'callWall'] })
  useRewindRef('beadDots', { current: beadDots })
  useRewindRef('lightDot', lightDot)
  useRewindState(
    'callAgo',
    () => performance.now() - s.current.callWall,
    (ago) => (s.current.callWall = performance.now() - ago),
  )
  useRewindState(
    'look',
    () => ({ phase: phaseRef.current, draw, cue, petLook, partnerLook }),
    (v) => {
      phaseRef.current = v.phase
      setPhaseState(v.phase)
      setDraw(v.draw)
      setCue(v.cue)
      setPetLook(v.petLook)
      setPartnerLook(v.partnerLook)
      apiRef.current.narrate(meta.narrative[v.phase] ?? meta.narrative.start)
    },
  )

  const setBead = (i: number) => {
    const st = s.current
    if (i < 0 || i > 3 || st.want[i]) return
    st.want[i] = true
    sound.cue('pop')
    if ((i > 0 && st.want[i - 1]) || (i < 3 && st.want[i + 1])) window.setTimeout(() => sound.cue('puzzle-click', { gain: 0.8 }), 180)
    beads[i].vel.y -= 260
    st.count = st.want.filter(Boolean).length
    // the shock of an answer runs through all the beads, softer the farther they are
    beads.forEach((b, k) => {
      if (k === i) return
      const dx = b.pos.x - beads[i].pos.x
      const dy = b.pos.y - beads[i].pos.y
      const d = Math.hypot(dx, dy) || 1
      b.vel.x += (dx / d) * 120 / (1 + d / 160)
      b.vel.y += (dy / d) * 120 / (1 + d / 160) - 40
    })
    ripples.spawn(beads[i].pos.x, beads[i].pos.y, 0.5, '#fff2d6', 110, 1.3)
  }

  const unsetBead = (i: number) => {
    const st = s.current
    if (i < 0 || i > 3 || !st.want[i] || st.done) return
    st.want[i] = false
    st.count = st.want.filter(Boolean).length
    st.undos++
    beads[i].vel.y += 180
    ripples.spawn(beads[i].pos.x, beads[i].pos.y, 0.3, '#a9c7e8', 90, 1.1)
  }
  const undo = () => {
    const st = s.current
    if (st.done || apiRef.current.paused) return
    if (draw) {
      if (st.drawK <= 0) return
      st.drawK--
      for (let i = st.drawK; i < 4; i++) unsetBead(i)
      st.drawIdle = 0
      setPhase((['draw-start', 'acting-1', 'acting-2', 'acting-3'] as const)[st.drawK])
    } else {
      const last = st.want.lastIndexOf(true)
      if (last < 0) return
      unsetBead(last)
      if (phaseRef.current === 'overlap' || phaseRef.current === 'echo') setPhase('start')
    }
  }

  const answer = (at?: number) => {
    const a = apiRef.current
    if (a.paused) return
    const st = s.current
    const p = phaseRef.current
    if (st.done || p === 'consequence') return
    if (draw) return
    // tap Pet = call back
    st.petFlash = 0.4
    petHandle.current?.impulse(0.9)
    // judged on the input event's own timestamp: a frame that runs late (slow GPU) must not turn a timely answer into a miss
    const since = at != null && st.callAt >= 0 ? (at - st.callWall) / 1000 : st.t - st.callAt
    const slack = Math.min(0.6, 0.3 * st.misses) + Math.min(1.5, st.lag * 2) // forgiving: the window opens a little after each miss, and by the device's own lag
    const inTime = since >= WINDOW[0] - slack && since <= WINDOW[1] + slack
    st.echoAt = st.t + 0.28
    if (inTime && st.want.some((w) => !w)) {
      st.callAt = -10 // the call is answered once
      setBead(st.want.findIndex((w) => !w))
      st.nextCall = st.t + CALL_EVERY
      st.misses = 0
    } else if (!inTime) {
      // a miss costs nothing: a soft cool ring, and the Partner calls again sooner
      st.misses++
      st.nextCall = Math.min(st.nextCall, st.t + 1.1)
      st.partnerFlash = Math.max(st.partnerFlash, 0.5)
      ripples.spawn(pet.pos.x, pet.pos.y, 0.3, '#a9c7e8', 100, 1.1)
    }
  }

  const startDraw = () => {
    const st = s.current
    if (draw || st.done || apiRef.current.paused) return
    if (st.count > 0) return // keep the rhythm run once started
    setDraw(true)
    st.drawK = 0
    st.drawIdle = 0
    setPhase('draw-start')
  }
  const stepDraw = (k: number) => {
    const st = s.current
    if (st.done) return
    st.drawK = Math.max(st.drawK, Math.min(4, k))
    st.drawIdle = 0
    const kk = st.drawK
    for (let i = 0; i < kk; i++) setBead(i)
    setPhase(kk >= 4 ? 'consequence' : (['draw-start', 'acting-1', 'acting-2', 'acting-3'] as const)[kk])
  }

  useEffect(() => {
    const offG = subscribeGesture((e) => {
      const sc = s.current
      if (e.type === 'down') {
        sc.dragFrom = e.x
        // a lit bead can be grabbed and flung
        if (!draw && !sc.done) {
          let bi = -1
          let bd = 52
          beads.forEach((b, i) => {
            const d = Math.hypot(e.x - b.pos.x, e.y - b.pos.y)
            if (sc.want[i] && d < bd) { bd = d; bi = i }
          })
          if (bi >= 0) {
            world.grab(beads[bi], e.x, e.y, performance.now() / 1000)
            sc.grab = { i: bi, moved: false }
            return
          }
        }
        if (!draw && Math.hypot(e.x - pet.pos.x, e.y - pet.pos.y) <= HIT) answer(e.t)
      } else if (sc.grab && e.type === 'move') {
        world.dragTo(e.x, e.y, performance.now() / 1000)
        if (e.moved) sc.grab.moved = true
      } else if (sc.grab && e.type === 'up') {
        world.release(performance.now() / 1000)
        const g = sc.grab
        sc.grab = null
        if (!g.moved && g.i === sc.want.lastIndexOf(true)) unsetBead(g.i)
        else if (g.moved) sc.flings++
      } else if (e.type === 'move' && input.down) {
        const dx = e.x - s.current.dragFrom
        if (!draw && dx > 70 && s.current.count === 0 && e.moved) startDraw()
        if (draw && e.moved) stepDraw(Math.floor(dx / 110) + 1)
      }
    })
    const offK = subscribeKeys((e) => {
      if (e.type !== 'down' || e.repeat) return
      if (e.key === 'Enter' || e.key === 'Space') {
        if (draw) stepDraw(s.current.drawK + 1)
        else answer(e.t)
      } else if (e.key === 'ArrowRight') {
        if (!draw) startDraw()
        else stepDraw(s.current.drawK + 1)
      } else if (e.key === 'ArrowLeft' || e.key === 'Backspace') undo()
    })
    return () => {
      offG()
      offK()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draw, pet])

  useEffect(() => {
    narrate(meta.narrative.start)
  }, [narrate])

  useEffect(
    () => () => {
      fieldState.energy = 0
    },
    [],
  )

  useFrame((_, dt) => {
    const a = apiRef.current
    if (a.paused || world.rewinding) return
    const st = s.current
    const reduced = a.reducedMotion
    st.t += dt
    st.phaseT += dt
    st.lag = Math.max(dt, st.lag - dt * 0.25)
    const p = phaseRef.current

    if (!draw && !st.done) {
      // the Partner calls on a gentle beat
      if (st.t >= st.nextCall) {
        st.callAt = st.t
        st.callWall = performance.now()
        st.nextCall = st.t + CALL_EVERY
        st.partnerFlash = 0.8
        if (p === 'start' || p === 'echo' || p === 'overlap') setPhase('call')
      }
      if (p === 'call' && st.phaseT > 1) setPhase(st.count > 1 ? 'overlap' : 'start')
      if (st.echoAt > 0 && st.t >= st.echoAt) {
        st.echoAt = -1
        st.partnerFlash = 0.9
        setPhase(st.count >= 2 ? 'overlap' : 'echo')
        if (st.count >= 4) st.overlapAt = st.t
      }
      if ((p === 'echo' || p === 'overlap') && st.phaseT > 3 && st.count < 4) setPhase('start')
      if (st.overlapAt > 0 && st.t - st.overlapAt > 1.2) {
        st.overlapAt = -1
        setPhase('consequence')
      }
      const cueNow = st.t - st.callAt < 1.2 && st.t - st.callAt >= 0
      if (cueNow !== st.cueOn) {
        st.cueOn = cueNow
        setCue(cueNow)
      }
      const fl = st.count >= 2 && st.flings === 0 && !st.done && !cueNow ? st.want.lastIndexOf(true) : -1
      if (fl !== flickAt) setFlickAt(fl)
    }
    if (draw && !st.done) {
      st.drawIdle += dt
      if (st.drawIdle > 4) stepDraw(st.drawK + 1)
    }

    // flashes -> character states
    st.petFlash = Math.max(0, st.petFlash - dt)
    st.partnerFlash = Math.max(0, st.partnerFlash - dt)
    const pl: PetState = st.petFlash > 0 ? 'excited' : p === 'consequence' ? 'connected' : 'connected'
    const ql: PartnerState = st.partnerFlash > 0 || p === 'consequence' ? 'pulse' : 'default'
    setPetLook((c) => (c === pl ? c : pl))
    setPartnerLook((c) => (c === ql ? c : ql))

    // ---- bodies ----
    const done = st.done
    let petT = done ? PET_END : PET_HOME
    let paT = done ? PARTNER_END : PARTNER_HOME
    if (draw && !done) {
      const k = st.drawK
      const c = k === 0 ? DRAW_START : BEADS_DRAW[Math.min(3, k - 1)]
      petT = { x: c.x - 42, y: c.y + 14 }
      paT = { x: c.x + 42, y: c.y - 14 }
    }
    // a pulse of the Partner nudges the Pet (and vice versa): bodies lean toward each other
    const lean = st.partnerFlash * 14
    pet.target = { x: petT.x + (done ? 0 : lean), y: petT.y }
    partner.target = { x: paT.x - (done ? 0 : st.petFlash * 28), y: paT.y }
    pet.stiffness = reduced ? 40 : 14
    partner.stiffness = reduced ? 40 : 11

    const homes = draw ? BEADS_DRAW : BEADS_RHYTHM
    beads.forEach((b, i) => {
      const home = homes[i]
      b.target = { x: home.x, y: home.y }
      st.lv[i] = damp(st.lv[i], st.want[i] ? 1 : 0, reduced ? 30 : 5, dt)
      const d = beadDots[i]
      d.x = b.pos.x
      d.y = b.pos.y
      const l = smooth(st.lv[i])
      const sz = 20 + 30 * l
      d.w = d.h = sz
      d.opacity = damp(d.opacity, 0.22 + 0.78 * l, 8, dt)
    })

    // ---- bead physics: collisions and the chain (velocity-level, after the fixed-step world) ----------------------
    for (let i = 0; i < 4; i++) {
      for (let j = i + 1; j < 4; j++) {
        const A = beads[i]
        const B = beads[j]
        const dx = B.pos.x - A.pos.x
        const dy = B.pos.y - A.pos.y
        const d = Math.hypot(dx, dy) || 0.001
        const min = 40
        if (d < min) {
          const nx = dx / d
          const ny = dy / d
          const push = (min - d) / 2
          A.pos.x -= nx * push
          A.pos.y -= ny * push
          B.pos.x += nx * push
          B.pos.y += ny * push
          const rv = (B.vel.x - A.vel.x) * nx + (B.vel.y - A.vel.y) * ny
          if (rv < 0) {
            A.vel.x += nx * rv * 0.8
            A.vel.y += ny * rv * 0.8
            B.vel.x -= nx * rv * 0.8
            B.vel.y -= ny * rv * 0.8
            if (-rv > 40) st.bumps++
          }
        }
      }
    }
    // lit neighbours are tied by a springy chain: pull one and the next follows
    let links = 0
    for (let i = 0; i < 3; i++) {
      if (!(st.want[i] && st.want[i + 1])) continue
      links++
      const A = beads[i]
      const B = beads[i + 1]
      const dx = B.pos.x - A.pos.x
      const dy = B.pos.y - A.pos.y
      const d = Math.hypot(dx, dy) || 0.001
      const rest = Math.hypot(homes[i + 1].x - homes[i].x, homes[i + 1].y - homes[i].y)
      const f = (d - rest) * 26 * dt
      A.vel.x += (dx / d) * f
      A.vel.y += (dy / d) * f
      B.vel.x -= (dx / d) * f
      B.vel.y -= (dy / d) * f
      // dots of the chain, sagging with the speed of its ends
      const sp = Math.hypot(A.vel.x - B.vel.x, A.vel.y - B.vel.y)
      const per = 8
      for (let k = 0; k < per; k++) {
        const u = (k + 0.5) / per
        const dd = chainDots.current[i * per + k]
        dd.x = A.pos.x + dx * u
        dd.y = A.pos.y + dy * u + Math.sin(Math.PI * u) * Math.min(24, 4 + sp * 0.04)
        dd.s = 6 + 5 * Math.sin(Math.PI * u)
        dd.a = 0.5 * Math.min(smooth(st.lv[i]), smooth(st.lv[i + 1]))
      }
    }
    for (let i = 0; i < 24; i++) if (Math.floor(i / 8) >= 3 || !(st.want[Math.floor(i / 8)] && st.want[Math.floor(i / 8) + 1])) chainDots.current[i].a = 0
    st.links = links
    ripples.update(reduced ? dt * 2 : dt)
    dbgB('shared', { beads: beads.map((b) => [b.pos.x, b.pos.y]), count: st.count, links, bumps: st.bumps, flings: st.flings, undos: st.undos, misses: st.misses, ripples: ripples.total })

    const lv = clamp01(st.lv.reduce((acc, l) => acc + smooth(l), 0) / 4)
    st.level = damp(st.level, done ? 1 : lv, 3, dt)
    const ld = lightDot.current
    ld.x = (pet.pos.x + partner.pos.x) / 2
    ld.y = (pet.pos.y + partner.pos.y) / 2
    ld.w = ld.h = 90 + 140 * st.level
    ld.opacity = st.level * 0.55
    fieldState.energy = damp(fieldState.energy, 0.25 + 0.5 * st.level + 0.25 * (st.petFlash + st.partnerFlash > 0 ? 1 : 0), 3, dt)
  })

  return (
    <>
      <GlowDot state={lightDot} renderOrder={6} />
      <GlowLayer count={Ripples.CAPACITY + 24} fill={(put) => ripples.draw(put)} renderOrder={6} />
      {beadDots.map((d, i) => (
        <GlowDot key={i} state={{ current: d }} renderOrder={7} />
      ))}
      <GestureCue gesture="tap" at={PET_HOME} on={!draw && phase !== 'consequence' && cue} />
      <GestureCue gesture="flick" size={170} dir={{ x: 0.4, y: -1 }} at={() => beads[Math.max(0, flickAt)].pos} on={!draw && phase !== 'consequence' && flickAt >= 0} />
      <CommonLight a={() => pet.pos} b={() => partner.pos} />
      <Partner body={partner} size={128} state={partnerLook} handleRef={partnerHandle} />
      <Pet body={pet} size={128} state={petLook} handleRef={petHandle} />
    </>
  )
}

const mod: SceneModule = { id: 8, title: meta.title, figmaScene: meta.figmaScene, minDwellMs: meta.minDwellMs, Component: SharedMoments }
export default mod
