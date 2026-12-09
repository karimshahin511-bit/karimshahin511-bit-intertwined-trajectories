import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { GestureCue, OtherFigure, Pet, type CharacterHandle } from '../../characters'
import { Crowd } from '../../motion/crowd'
import { fieldPush, fieldRipple, fieldState } from '../../engine/field'
import { input, subscribeGesture, subscribeKeys, subscribePinch, subscribeWheel } from '../../engine/input'
import { GlowPoints } from '../../graph/GlowPoints'
import { getStage } from '../../engine/metrics'
import { figmaToWorld } from '../../engine/stage'
import { relational } from '../../engine/relational'
import { FLIGHT_K } from '../../motion/path'
import { createRng } from '../../motion/rng'
import { useJourney } from '../../state/store'
import { emitNarrative } from '../../narrative/events'
import { beginBeat, endBeat } from '../../narrative/useBeat'
import { dbgB } from '../kit'
import { stepTimeFlow } from '../kit/timeFlow'
import { TapZoomIntoLight } from '../../engine/optics'
import { BIG_PET, genesisShape } from './shape'
import { CrowdLayer } from './crowd'
import { crowdFx, setGenesisLine } from './hint'

const LN_MIN = Math.log(0.2)
const LN_CROWD = Math.log(0.24)
const DUST_N = 150

type StoryId = 'zoom' | 'crowd'
const lerp = (a: number, b: number, p: number) => a + (b - a) * p
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))

/** Where the other entity stands in the crowd (Figma px, centre) and the size of its figure. */
const OTHER_AT = { x: 1010, y: 300, size: 150 }
const OTHER_AT_PORTRAIT = { x: 900, y: 330, size: 190 }
/** Minimum hit radius in Figma px; on small screens it grows so the target stays >= 44 CSS px across. */
const HIT_R = 80

/**
 * Genesis steps zoom -> crowd on one Pet.
 * zoom: scroll / pinch / drag down / minus zooms out until the Pet is small among faint dust ("really lonely").
 * crowd: capsules of light stream past; hold (press, or Space) slows time and they turn into dim glass silhouettes.
 * One entity among them has its own luminous field in another colour (the other). Slowed time reveals it; once it has been
 * seen (or the pointer comes near it while time is slow) time STAYS slowed, and a tap on its light (or Enter) carries the
 * Pet toward it: the optical zoom into that light is the transition into Curiosity.
 * Reduced motion: no ambient drift, the zoom jumps in steps, the transition is a quick cross-fade.
 */
export function StoryLayer({ id }: { id: StoryId }) {
  const idRef = useRef(id)
  idRef.current = id
  const handle = useRef<CharacterHandle>(null)
  const drive = useRef({ x: 720, y: 450, size: BIG_PET, opacity: 1 })
  const squint = useRef<number | null>(null)
  const crowd = useMemo(() => new Crowd(23), [])
  const tsRef = useRef(1)
  const petR = useRef(0.38 * BIG_PET)
  const opacity = useRef(0)
  const centre = useMemo(() => ({ x: 720, y: 450 }), [])
  const dust = useMemo(() => new GlowPoints(DUST_N, 0.5), [])
  const halo = useMemo(() => new GlowPoints(3, 1), [])
  const dustPts = useMemo(() => {
    const r = createRng(77)
    return Array.from({ length: DUST_N }, () => {
      const a = r.next() * Math.PI * 2
      const rad = 300 + Math.pow(r.next(), 0.7) * 4200
      return { x: Math.cos(a) * rad, y: Math.sin(a) * rad, dp: 0.4 + r.next() * 0.6, rnd: r.next() }
    })
  }, [])
  useEffect(
    () => () => {
      dust.dispose()
      halo.dispose()
    },
    [dust, halo],
  )

  const otherLive = useRef({ x: OTHER_AT.x, y: OTHER_AT.y, size: OTHER_AT.size, op: 0, glow: 0, ring: 0, reveal: 0 })
  const S = useRef({
    t: 0,
    entered: '' as string,
    // zoom (log scale) spring: K 16, D 8 (GlowLab)
    Zl: 0,
    ZlV: 0,
    ZlT: 0,
    ts: { ts: 1, v: 0 },
    held: 0,
    // flow flags
    lonely: false,
    slowed: false,
    done: false,
    wheel: 0,
    dust: 0,
    idle: 0,
    lastP: { x: 0, y: 0 },
    advanceIn: -1,
    // the other entity: seen while slowed -> discovered (time stays slowed) -> tapped -> carried into its light
    seen: 0,
    discovered: false,
    tapped: false,
    dive: 0,
    nearOther: false,
    holdEmitted: false,
  })

  const next = () => {
    const c = S.current
    if (c.done) return
    c.done = true
    useJourney.getState().advanceGenesis()
  }

  useEffect(() => {
    const port = () => getStage().portrait
    const zoomBy = (dl: number) => {
      const c = S.current
      if (idRef.current !== 'zoom') return
      c.ZlT = clamp(c.ZlT + dl, port() ? Math.log(0.28) : LN_MIN, 0)
      c.idle = 0
    }
    /** Tap on the entity's light: hit area is generous (>= 44 CSS px across, never smaller than HIT_R). */
    const tapOther = (x: number, y: number) => {
      const c = S.current
      if (idRef.current !== 'crowd' || !c.discovered || c.tapped || useJourney.getState().paused) return
      const L = otherLive.current
      const r = Math.max(HIT_R, 30 / getStage().scale)
      if (Math.hypot(x - L.x, y - L.y) <= r) startDive()
    }
    const startDive = () => {
      const c = S.current
      if (c.tapped) return
      c.tapped = true
      emitNarrative({ type: 'tap', beat: 'crowd', target: 'other-light' })
      fieldRipple(otherLive.current.x, otherLive.current.y, 0.8)
    }
    let lastY = 0
    let downAt = { x: 0, y: 0 }
    const offG = subscribeGesture((e) => {
      const c = S.current
      if (useJourney.getState().paused) return
      c.idle = 0
      if (e.type === 'down') {
        lastY = e.y
        downAt = { x: e.x, y: e.y }
      } else if (e.type === 'move' && idRef.current === 'zoom') {
        zoomBy(-(e.y - lastY) * 0.006)
        lastY = e.y
      } else if (e.type === 'up' && Math.hypot(e.x - downAt.x, e.y - downAt.y) < 14 && !e.moved) tapOther(e.x, e.y)
    })
    const offW = subscribeWheel((e) => zoomBy(-e.dy * 0.0016))
    const offP = subscribePinch((e) => {
      if (e.type === 'move') zoomBy(Math.log(e.scale) * 1.6)
    })
    const offK = subscribeKeys((e) => {
      if (e.type !== 'down' || useJourney.getState().paused) return
      const c = S.current
      c.idle = 0
      const k = e.key
      if (idRef.current === 'zoom') {
        if (k === 'ArrowDown' || k === '-' || k === '_') zoomBy(-0.25)
        else if (k === 'ArrowUp' || k === '+' || k === '=') zoomBy(0.25)
      } else if (idRef.current === 'crowd' && k === 'Enter' && c.discovered) startDive()
    })
    return () => {
      offG()
      offW()
      offP()
      offK()
    }
  }, [])

  useFrame((_, dtRaw) => {
    const j = useJourney.getState()
    const reduced = j.settings.reducedMotion
    const dt = j.paused ? 0 : Math.min(dtRaw, 0.05)
    const c = S.current
    const cur = idRef.current
    const h = handle.current
    const portrait = getStage().portrait
    // on a narrow screen the world is half size: zoom out less so the Pet and the crowd keep their weight
    const lnCrowd = portrait ? Math.log(0.34) : LN_CROWD
    const loneZ = portrait ? 0.55 : 0.45
    c.t += dt
    c.idle += dt
    if (Math.hypot(input.x - c.lastP.x, input.y - c.lastP.y) > 4) {
      c.idle = 0
      c.lastP.x = input.x
      c.lastP.y = input.y
    }
    if (c.entered !== cur) {
      // step entry: reset the per-step flags (the Pet, the zoom and the crowd carry over)
      c.entered = cur
      c.t = 0
      c.done = false
      c.advanceIn = -1
      setGenesisLine(null)
      if (cur === 'crowd') {
        c.ZlT = Math.min(c.ZlT, lnCrowd)
        c.held = 0
        c.slowed = false
        c.seen = 0
        c.discovered = false
        c.tapped = false
        c.dive = 0
        c.holdEmitted = false
        crowd.start()
        // the crowd beat starts from the stored journey light (replays too)
        const s = useJourney.getState()
        beginBeat('crowd', s.replay)
      } else endBeat('crowd', false)
      if (cur === 'zoom') c.ZlT = 0
    }
    const pos = { x: 720, y: 450 }
    const O = otherLive.current
    const oAt = portrait ? OTHER_AT_PORTRAIT : OTHER_AT

    // ---- per-step behaviour
    if (cur === 'zoom') {
      h?.lookAt(null)
      if (c.t > 5 && c.ZlT > Math.log(0.5) && !c.lonely) c.ZlT = Math.max(lnCrowd, c.ZlT - dt * 0.5)
      if (c.lonely) squint.current = 0.7
      const Z = Math.exp(c.Zl)
      if (Z < loneZ && !c.lonely) {
        c.lonely = true
        h?.sigh(1.4)
        setGenesisLine('Really lonely.')
        c.advanceIn = 3.4
      }
    } else if (cur === 'crowd') {
      const holding = input.down || input.keys.has('Space')
      // once the other entity has been discovered time stays slowed: the player no longer has to hold
      const tsT = (holding || c.discovered) && !j.paused ? 0.07 : 1
      c.ZlT = lnCrowd + 0.16 * (1 - c.ts.ts)
      squint.current = 1 + 0.18 * (1 - c.ts.ts)
      if (holding) {
        if (!c.holdEmitted) {
          c.holdEmitted = true
          emitNarrative({ type: 'hold-start', beat: 'crowd', target: 'crowd' })
        }
        c.held += dt
        emitNarrative({ type: 'hold-progress', beat: 'crowd', target: 'crowd', progress: clamp(c.held / 0.8, 0, 1) })
      } else c.holdEmitted = false
      if (c.held > 0.8 && !c.slowed) {
        c.slowed = true
        emitNarrative({ type: 'hold-complete', beat: 'crowd', target: 'crowd' })
      }
      // the shared time flow (kit/timeFlow): here a hold slows the world; Rejection runs it the other way
      stepTimeFlow(c.ts, tsT, dt)
      // discovery: seen while time is slow (its light resolves), or the pointer comes close to it while slow
      const slow = 1 - c.ts.ts
      c.nearOther = input.seen && Math.hypot(input.x - O.x, input.y - O.y) < Math.max(HIT_R * 1.8, 40 / getStage().scale)
      if (!c.discovered) {
        if (slow > 0.7) c.seen += dt
        if (c.seen > 0.9 || (slow > 0.7 && c.nearOther)) c.discovered = true
      }
      // gaze: toward the other entity once found, otherwise the walker passing closest, otherwise a slow drift (GlowLab)
      const q = crowd.nearestAlong()
      if (c.discovered && h) h.lookAt({ x: O.x, y: O.y })
      else if (q && Math.abs(q.a) < 700 && h) h.lookAt({ x: pos.x + clamp(-q.l / 300, -1, 1) * 300, y: pos.y - 30 })
      else h?.lookAt({ x: pos.x + Math.sin(c.t) * 150, y: pos.y })
      const brush = crowd.update(dt, c.ts.ts, petR.current / FLIGHT_K)
      if (brush > 0.1) h?.impulse(0.4 * brush)

      // the transition: the camera dives into the other's light, then Curiosity begins
      if (c.tapped) {
        c.dive += dt / (reduced ? 0.25 : 1.5)
        if (c.dive >= 1 && !c.done) {
          c.done = true
          const s = useJourney.getState()
          s.completeScene(1)
          emitNarrative({ type: 'transition', from: 'crowd', to: 'curiosity', kind: 'tap-zoom-into-light' })
          s.enterScene(2)
        }
      }
    }
    if (c.advanceIn >= 0 && !c.done) {
      c.advanceIn -= dt
      if (c.advanceIn <= 0) next()
    }

    // ---- zoom spring (GlowLab: K 16, D 8; closed-form-ish with substeps) and the Pet's size
    const ZT = c.ZlT
    const sub = Math.max(1, Math.ceil(dt * 240))
    const hs = dt / sub
    if (reduced) {
      c.Zl = ZT
      c.ZlV = 0
    } else
      for (let k = 0; k < sub; k++) {
        c.ZlV += (16 * (ZT - c.Zl) - 8 * c.ZlV) * hs
        c.Zl += c.ZlV * hs
      }
    const Z = Math.exp(c.Zl)
    drive.current.x = 720
    drive.current.y = 450
    drive.current.opacity = 1
    drive.current.size = BIG_PET * Z
    petR.current = 0.38 * BIG_PET * Z
    tsRef.current = c.ts.ts
    opacity.current += ((cur === 'crowd' ? 1 : 0) - opacity.current) * (1 - Math.exp(-3 * dt))

    // dust of the wider world appears as the view pulls back
    const st = getStage()
    c.dust += ((cur === 'zoom' || cur === 'crowd' ? 1 : 0) - c.dust) * (1 - Math.exp(-1.5 * dt))
    for (let i = 0; i < DUST_N; i++) {
      const d = dustPts[i]
      const x = 720 + d.x * Z * d.dp * FLIGHT_K * 0.5
      const y = 450 + d.y * Z * d.dp * FLIGHT_K * 0.5
      const w = figmaToWorld(x, y, st)
      const on = x > -20 && x < 1460 && y > -20 && y < 920
      dust.set(i, w.x, -w.y, 2.4, on ? c.dust * (0.12 + 0.3 * d.rnd) * clamp((1 - Z) * 1.6, 0, 1) * 1.8 : 0, '#dce0ff')
    }
    dust.commit(st.scale)

    // ---- the other entity: its own luminous field in the accent colour (faint while time rushes, resolved when slowed)
    crowdFx.discovered = cur === 'crowd' && c.discovered
    const slow = 1 - c.ts.ts
    const inCrowd = cur === 'crowd' ? 1 : 0
    const bob = reduced ? 0 : Math.sin(c.t * 0.7) * 6
    const dive = clamp(c.dive, 0, 1)
    const ease = dive * dive * (3 - 2 * dive)
    O.x = lerp(oAt.x, 720, ease) + 0
    O.y = lerp(oAt.y + bob, 450, ease)
    O.size = oAt.size * (1 + 3.2 * ease)
    O.reveal += (slow * inCrowd - O.reveal) * (1 - Math.exp(-4 * dt))
    O.op = O.reveal * (c.discovered ? 1 : 0.85) * (1 - 0.9 * ease)
    const pulse = reduced ? 0.5 : 0.5 + 0.5 * Math.sin(c.t * 2.1)
    O.glow = inCrowd * (0.2 + 0.1 * pulse + 0.55 * O.reveal)
    // signifier ring: only on the discovered target, gone once it is used (it vanishes with the tap)
    O.ring += ((c.discovered && !c.tapped && cur === 'crowd' ? (c.nearOther ? 0.95 : 0.6) : 0) - O.ring) * (1 - Math.exp(-5 * dt))
    const ow = figmaToWorld(O.x, O.y, st)
    halo.set(0, ow.x, -ow.y, 360 + 90 * pulse + 1500 * ease, O.glow * 0.55 * (1 - 0.15 * ease), relational.accentColor)
    halo.set(1, ow.x, -ow.y, 150 + 40 * pulse + 700 * ease, O.glow * 0.8, '#f1e6ff')
    halo.set(2, ow.x, -ow.y, 2600, 0.95 * Math.max(0, ease - 0.35) * 1.5, '#ffffff')
    halo.commit(st.scale)
    // the accent state of the story: the other's colour is felt as soon as it is seen
    if (cur === 'crowd') fieldState.tension = 0.35 * c.ts.ts
    // ---- the optical field answers: wary when many pass fast, calm when time is held, withdrawn when alone
    if (cur === 'zoom') fieldState.mood = c.lonely ? 'withdrawn' : 'calm'
    else fieldState.mood = c.discovered ? 'curious' : c.ts.ts < 0.5 ? 'calm' : 'wary'
    if (cur === 'zoom') fieldState.tension = 0
    fieldState.energy = lerp(0.15, 0.5, cur === 'crowd' ? c.ts.ts : 0.3)
    if (cur === 'crowd' && !reduced) {
      // the three bodies nearest the Pet shear the light as they pass
      const p: [number, number] = [0, 0]
      const near = crowd.walkers
        .filter((q) => q.on)
        .sort((a, b) => Math.abs(a.a) - Math.abs(b.a))
        .slice(0, 3)
      for (const q of near) {
        crowd.position(q, petR.current / FLIGHT_K, p)
        const fx = 720 + p[0] * FLIGHT_K
        const fy = 450 + p[1] * FLIGHT_K
        const sp = q.v * c.ts.ts * FLIGHT_K
        fieldPush(fx, fy, 0.62 * sp, 0.785 * sp, 0.45)
      }
    }
    dbgB('story', {
      step: cur,
      Z,
      zl: c.Zl,
      zt: c.ZlT,
      ts: c.ts.ts,
      lonely: c.lonely,
      slowed: c.slowed,
      held: c.held,
      discovered: c.discovered,
      tapped: c.tapped,
      dive: c.dive,
      other: { x: O.x, y: O.y, ring: O.ring, glow: O.glow },
      crowdOn: crowd.walkers.filter((q) => q.on).length,
    })
  })

  const portrait = getStage().portrait
  const oAt = portrait ? OTHER_AT_PORTRAIT : OTHER_AT
  const zoomP = useMemo(() => ({ get current() { return S.current.dive } }), [])
  return (
    <>
      <TapZoomIntoLight progress={zoomP} centre={{ x: oAt.x, y: oAt.y }} />
      <primitive object={dust.points} renderOrder={2} />
      <primitive object={halo.points} renderOrder={5} />
      <CrowdLayer crowd={crowd} tsRef={tsRef} petR={petR} centre={centre} opacityRef={opacity} />
      {id === 'crowd' && <OtherEntity live={otherLive} at={oAt} />}
      <Pet contour={genesisShape.contour} handleRef={handle} state="neutral" x={720} y={450} size={BIG_PET} drive={drive} squintRef={squint} />
    </>
  )
}

/** The other's body (the existing violet figure) fades in as time slows; the ring is the tap signifier on its light. */
function OtherEntity({ live, at }: { live: { current: { x: number; y: number; size: number; op: number; ring: number } }; at: { x: number; y: number; size: number } }) {
  const drive = useRef({ x: at.x, y: at.y, size: at.size, opacity: 0 })
  useFrame(() => {
    const L = live.current
    drive.current.x = L.x
    drive.current.y = L.y
    drive.current.size = L.size
    drive.current.opacity = L.op
  })
  const [ringOn, setRingOn] = useState(false)
  useFrame(() => {
    const on = live.current.ring > 0.3
    if (on !== ringOn) setRingOn(on)
  })
  return (
    <>
      <OtherFigure variant="other-rejects-pet" state="present" size={at.size} x={at.x} y={at.y} drive={drive} ease={0} />
      <GestureCue gesture="tap" at={() => live.current} on={ringOn} size={Math.max(200, 120 / Math.max(0.2, getStage().scale))} />
    </>
  )
}
