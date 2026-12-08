import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Pet, type CharacterHandle } from '../../characters'
import { Crowd, stepTimeScale } from '../../motion/crowd'
import { fieldPush, fieldState } from '../../engine/field'
import { input, subscribeGesture, subscribeKeys, subscribePinch, subscribeWheel } from '../../engine/input'
import { GRAPH_NODES } from '../../graph/data'
import { GlowPoints } from '../../graph/GlowPoints'
import { getStage } from '../../engine/metrics'
import { figmaToWorld } from '../../engine/stage'
import { FLIGHT_K } from '../../motion/path'
import { createRng } from '../../motion/rng'
import { useJourney } from '../../state/store'
import { dbgB } from '../kit'
import { BIG_PET, genesisShape } from './shape'
import { CrowdLayer } from './crowd'
import { setGenesisLine } from './hint'

const LN_MIN = Math.log(0.2)
const LN_CROWD = Math.log(0.24)
const DUST_N = 150
const TRAIL_N = 760
const DAYS_TO_BLUR = 4
const hex = (c: [number, number, number]) => '#' + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')
const WARM: [number, number, number][] = [[241, 217, 174], [92, 64, 44]]
const COOL: [number, number, number][] = [[159, 180, 255], [47, 63, 128]]
const mixc = (a: [number, number, number], b: [number, number, number], k: number): [number, number, number] => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]

/** What the time step asks of the shared field (read by the genesis director): the light cycles warm -> cool once per day. */
export const timeFx = { active: false, mix: 0, ink: '#5c402c', lightCol: '#f1d9ae', lightOp: 0.3, blur: 0 }
void GRAPH_NODES

type StoryId = 'look' | 'zoom' | 'crowd' | 'time'
const lerp = (a: number, b: number, p: number) => a + (b - a) * p
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))

/**
 * Genesis steps look -> zoom -> crowd on one Pet.
 * look: the eyes follow the pointer (arrow keys look left / right); looking both ways moves on.
 * zoom: scroll / pinch / drag down / minus zooms out until the Pet is small among faint dust ("really lonely").
 * crowd: capsules of light stream past; hold (press, or Space) to slow time and they turn into dim glass silhouettes.
 * The crowd perturbs the optical field as it passes. Reduced motion: no ambient drift, the zoom jumps in steps.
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
  const dustPts = useMemo(() => {
    const r = createRng(77)
    return Array.from({ length: DUST_N }, () => {
      const a = r.next() * Math.PI * 2
      const rad = 300 + Math.pow(r.next(), 0.7) * 4200
      return { x: Math.cos(a) * rad, y: Math.sin(a) * rad, dp: 0.4 + r.next() * 0.6, rnd: r.next() }
    })
  }, [])
  useEffect(() => () => dust.dispose(), [dust])

  const S = useRef({
    t: 0,
    entered: '' as string,
    // zoom (log scale) spring: K 16, D 8 (GlowLab)
    Zl: 0,
    ZlV: 0,
    ZlT: 0,
    ts: { ts: 1, v: 0 },
    held: 0,
    // look
    L: false,
    R: false,
    looked: false,
    keyLook: 0,
    keyT: 0,
    lastLx: 0,
    // flow flags
    lonely: false,
    slowed: false,
    after: 0,
    done: false,
    wheel: 0,
    dust: 0,
    idle: 0,
    lastP: { x: 0, y: 0 },
    advanceIn: -1,
    // time: each press is one day (the light cycles warm -> cool, the crowd runs faster, the Pet's orbit leaves a trail)
    tm: { days: 0, ph: 0, phT: 0, phV: 0, dur: 1.3, lastDay: 0, auto: false, autoT: 0, blur: 0, speed: 1, amp: 0, fade: 1, trailN: 0, trailHead: 0, lx: 0, ly: 0, ended: false, enterAt: 0 },
  })
  const trail = useMemo(() => new GlowPoints(TRAIL_N, 0.5), [])
  const trailPts = useMemo(() => new Float32Array(TRAIL_N * 2), [])
  useEffect(() => () => trail.dispose(), [trail])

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
    const reducedNow = () => useJourney.getState().settings.reducedMotion
    let lastY = 0
    const offG = subscribeGesture((e) => {
      const c = S.current
      if (useJourney.getState().paused) return
      c.idle = 0
      if (e.type === 'down') lastY = e.y
      else if (e.type === 'move' && idRef.current === 'zoom') {
        zoomBy(-(e.y - lastY) * 0.006)
        lastY = e.y
      }
    })
    const day = () => {
      const c = S.current
      const T = c.tm
      if (idRef.current !== 'time' || c.entered !== 'time' || performance.now() - T.enterAt < 400 || T.blur > 0 || T.ended || useJourney.getState().paused) return
      const now = performance.now()
      if (now - T.lastDay < 160) return
      T.lastDay = now
      T.days++
      T.dur = Math.max(0.14, 1.3 * Math.pow(0.88, T.days - 1))
      T.phT += 1
    }
    const offDown = subscribeGesture((e) => {
      if (e.type === 'down') {
        S.current.idle = 0
        day()
      }
    })
    const offW = subscribeWheel((e) => zoomBy(-e.dy * 0.0016))
    const offP = subscribePinch((e) => {
      if (e.type === 'move') zoomBy(Math.log(e.scale) * (e.scale > 1 ? 1.6 : 1.6))
    })
    const offK = subscribeKeys((e) => {
      if (e.type !== 'down' || useJourney.getState().paused) return
      const c = S.current
      c.idle = 0
      const k = e.key
      if (idRef.current === 'zoom') {
        if (k === 'ArrowDown' || k === '-' || k === '_') zoomBy(-0.25)
        else if (k === 'ArrowUp' || k === '+' || k === '=') zoomBy(0.25)
      } else if (idRef.current === 'time') {
        if (!e.repeat && (k === 'Enter' || k === 'Space' || k === 'ArrowRight')) day()
      } else if (idRef.current === 'look') {
        if (k === 'ArrowLeft') {
          c.keyLook = -1
          c.keyT = 1.4
        } else if (k === 'ArrowRight') {
          c.keyLook = 1
          c.keyT = 1.4
        } else if (k === 'Enter' && c.looked) next()
      }
    })
    void reducedNow
    return () => {
      offG()
      offDown()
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
    const port = getStage().portrait
    // on a narrow screen the world is half size: zoom out less so the Pet and the crowd keep their weight
    const lnCrowd = port ? Math.log(0.34) : LN_CROWD
    const loneZ = port ? 0.55 : 0.45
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
      if (cur === 'look') c.ZlT = 0
      if (cur === 'crowd') {
        c.ZlT = Math.min(c.ZlT, lnCrowd)
        c.held = 0
        c.slowed = false
        c.after = 0
        crowd.start()
      }
      if (cur === 'zoom') c.ZlT = 0
      if (cur === 'time') {
        c.ZlT = lnCrowd
        if (!crowd.spawnOn) crowd.start()
        Object.assign(c.tm, { days: 0, ph: 0, phT: 0, phV: 0, dur: 1.3, lastDay: 0, auto: false, autoT: 0, blur: 0, speed: 1, amp: 0, fade: 1, trailN: 0, trailHead: 0, ended: false, enterAt: performance.now() })
        c.idle = 0
      }
    }
    const pos = { x: 720, y: 450 }

    // ---- per-step behaviour
    if (cur === 'look') {
      let tx = input.seen ? input.x : pos.x
      let ty = input.seen ? input.y : pos.y
      if (c.keyT > 0) {
        c.keyT -= dt
        tx = pos.x + c.keyLook * 420
        ty = pos.y
      }
      h?.lookAt({ x: tx, y: ty })
      const lx = clamp((tx - pos.x) / 330, -1, 1)
      if (lx < -0.62) c.L = true
      if (lx > 0.62) c.R = true
      if (Math.abs(lx - c.lastLx) > 0.85) h?.blink() // a big glance blinks
      c.lastLx = lx
      if (!c.looked && (c.L && c.R || c.t > 11)) {
        c.looked = true
        c.advanceIn = 2.6
      }
      squint.current = null
    } else if (cur === 'zoom') {
      h?.lookAt(null)
      if (c.t > 9 && c.ZlT > Math.log(0.5) && !c.lonely) c.ZlT = Math.max(lnCrowd, c.ZlT - dt * 0.5)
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
      const tsT = holding && !j.paused ? 0.07 : 1
      c.ZlT = lnCrowd + 0.16 * (1 - c.ts.ts)
      squint.current = 1 + 0.18 * (1 - c.ts.ts)
      if (c.ts.ts < 0.3) c.held += dt
      if (c.held > 0.8 && !c.slowed) c.slowed = true
      if (c.t > 11 && !c.slowed) c.slowed = true
      stepTimeScale(c.ts, tsT, dt)
      if (c.slowed && c.ts.ts > 0.85) {
        c.after += dt
        if (c.after > 2.4) next()
      }
      // gaze: toward the walker passing closest, otherwise a slow drift (GlowLab)
      const q = crowd.nearestAlong()
      if (q && Math.abs(q.a) < 700 && h) {
        h.lookAt({ x: pos.x + clamp(-q.l / 300, -1, 1) * 300, y: pos.y - 30 })
      } else h?.lookAt({ x: pos.x + Math.sin(c.t) * 150, y: pos.y })
      const brush = crowd.update(dt, c.ts.ts, petR.current / FLIGHT_K)
      if (brush > 0.1) h?.impulse(0.4 * brush)
    }
    const T = c.tm
    if (cur === 'time') {
      h?.lookAt(null)
      stepTimeScale(c.ts, 1, dt)
      squint.current = 1
      // the phase of the day follows its target with a spring whose speed grows each day (the prototype's 0.88 decay)
      if (reduced) {
        T.ph = T.phT
        T.phV = 0
      } else if (T.blur > 0) {
        T.blur += dt
        const rate = lerp(1 / T.dur, 9, clamp((T.blur - 0.1) / 1.4, 0, 1))
        T.ph += rate * dt
        T.phT = T.ph
      } else {
        const w = 4.5 / T.dur
        const sub = Math.max(1, Math.ceil(dt * 360))
        for (let k = 0; k < sub; k++) {
          T.phV += (w * w * (T.phT - T.ph) - 2 * w * T.phV) * (dt / sub)
          T.ph += T.phV * (dt / sub)
        }
      }
      // nobody presses: the days pass by themselves, then accelerate into the blur
      if (!T.ended && T.blur === 0 && c.idle > 4.5) T.auto = true
      if (T.auto && T.blur === 0 && !T.ended) {
        T.autoT -= dt
        if (T.autoT <= 0 && T.days < DAYS_TO_BLUR) {
          T.days++
          T.dur = Math.max(0.14, 1.3 * Math.pow(0.88, T.days - 1))
          T.phT += 1
          T.autoT = T.dur * 1.25
        }
      }
      if (T.blur === 0 && T.days >= DAYS_TO_BLUR && Math.abs(T.phT - T.ph) < 0.08 && !T.ended) {
        if (reduced) {
          T.ended = true
          c.advanceIn = 0.9
        } else T.blur = 0.001
      }
      if (T.blur > 2.6 && !T.ended) T.ended = true
      if (T.ended && !reduced) {
        T.fade = Math.max(0, T.fade - dt / 0.6)
        if (T.fade <= 0) next()
      }
      T.speed += ((T.blur > 0 ? 14 : 1 + 0.75 * T.days) - T.speed) * (1 - Math.exp(-2.2 * dt))
      T.amp += ((T.days > 0 ? 1 : 0) - T.amp) * (1 - Math.exp(-3 * dt))
      const brush = crowd.update(dt, c.ts.ts * T.speed, petR.current / FLIGHT_K)
      if (brush > 0.1) h?.impulse(0.3 * brush)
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
    } else for (let k = 0; k < sub; k++) {
      c.ZlV += (16 * (ZT - c.Zl) - 8 * c.ZlV) * hs
      c.Zl += c.ZlV * hs
    }
    const Z = Math.exp(c.Zl)
    {
      // the Pet circles in the time step (one orbit per day); elsewhere it rests in the centre
      const th = 2 * Math.PI * T.ph
      const k = cur === 'time' && !reduced ? T.amp : 0
      const ox = 92 * Math.cos(th) * k
      const oy = 58 * Math.sin(th) * k
      const ct = Math.cos(-0.45)
      const st2 = Math.sin(-0.45)
      drive.current.x = 720 + ox * ct - oy * st2
      drive.current.y = 450 + ox * st2 + oy * ct
      drive.current.opacity = cur === 'time' ? T.fade : 1
    }
    drive.current.size = BIG_PET * Z
    petR.current = 0.38 * BIG_PET * Z
    tsRef.current = c.ts.ts
    opacity.current += (((cur === 'crowd' ? 1 : cur === 'time' ? T.fade : 0)) - opacity.current) * (1 - Math.exp(-3 * dt))

    // dust of the wider world appears as the view pulls back
    const st = getStage()
    c.dust += (((cur === 'zoom' || cur === 'crowd' || cur === 'time') ? (cur === 'time' ? T.fade : 1) : 0) - c.dust) * (1 - Math.exp(-1.5 * dt))
    for (let i = 0; i < DUST_N; i++) {
      const d = dustPts[i]
      const x = 720 + d.x * Z * d.dp * FLIGHT_K * 0.5
      const y = 450 + d.y * Z * d.dp * FLIGHT_K * 0.5
      const w = figmaToWorld(x, y, st)
      const on = x > -20 && x < 1460 && y > -20 && y < 920
      dust.set(i, w.x, -w.y, 2.4, on ? c.dust * (0.12 + 0.3 * d.rnd) * clamp((1 - Z) * 1.6, 0, 1) * 1.8 : 0, '#dce0ff')
    }
    dust.commit(st.scale)

    // ---- the Pet's accumulating orbit trail (time step) and the light of the day
    {
      const ptsN = trailPts
      if (cur === 'time' && T.amp > 0.25) {
        if (Math.hypot(drive.current.x - T.lx, drive.current.y - T.ly) > 5) {
          const i = T.trailHead % TRAIL_N
          ptsN[2 * i] = drive.current.x
          ptsN[2 * i + 1] = drive.current.y
          T.trailHead++
          T.trailN = Math.min(TRAIL_N, T.trailN + 1)
          T.lx = drive.current.x
          T.ly = drive.current.y
        }
      }
      for (let i = 0; i < TRAIL_N; i++) {
        if (i >= T.trailN) {
          trail.set(i, 0, 0, 0, 0, '#dbe6ff')
          continue
        }
        const w = figmaToWorld(ptsN[2 * i], ptsN[2 * i + 1], st)
        // older points sit a little dimmer; the whole trail persists while the step lives
        const age = ((T.trailHead - 1 - i + TRAIL_N) % TRAIL_N) / TRAIL_N
        trail.set(i, w.x, -w.y, 4.5, (0.1 + 0.12 * (1 - age)) * (cur === 'time' ? T.fade : 0), '#dbe6ff')
      }
      trail.commit(st.scale)
      const mixv = 0.5 - 0.5 * Math.cos(2 * Math.PI * T.ph)
      timeFx.active = cur === 'time'
      timeFx.mix = mixv
      timeFx.blur = T.blur > 0 ? Math.min(1, T.blur) : 0
      timeFx.ink = hex(mixc(WARM[1], COOL[1], mixv))
      timeFx.lightCol = hex(mixc(WARM[0], COOL[0], mixv))
      timeFx.lightOp = (0.1 + 0.2 * (1 - mixv)) * (cur === 'time' ? T.fade : 1)
    }
    // ---- the optical field answers: wary when many pass fast, calm when time is held, withdrawn when alone
    if (cur === 'look') fieldState.mood = 'curious'
    else if (cur === 'zoom') fieldState.mood = c.lonely ? 'withdrawn' : 'calm'
    else if (cur === 'time') fieldState.mood = timeFx.mix < 0.5 ? 'warm' : 'calm'
    else fieldState.mood = c.ts.ts < 0.5 ? 'calm' : 'wary'
    fieldState.tension = cur === 'crowd' ? 0.35 * c.ts.ts : cur === 'time' ? Math.min(0.5, 0.08 * T.days) : 0
    fieldState.energy = lerp(0.15, 0.5, cur === 'crowd' ? c.ts.ts : 0.3)
    if ((cur === 'crowd' || cur === 'time') && !reduced) {
      // the three bodies nearest the Pet shear the light as they pass
      const p: [number, number] = [0, 0]
      const near = crowd.walkers.filter((q) => q.on).sort((a, b) => Math.abs(a.a) - Math.abs(b.a)).slice(0, 3)
      for (const q of near) {
        crowd.position(q, petR.current / FLIGHT_K, p)
        const fx = 720 + p[0] * FLIGHT_K
        const fy = 450 + p[1] * FLIGHT_K
        const sp = q.v * c.ts.ts * FLIGHT_K
        fieldPush(fx, fy, 0.62 * sp, 0.785 * sp, 0.45)
      }
    }
    dbgB('story', { step: cur, Z, zl: c.Zl, zt: c.ZlT, ts: c.ts.ts, looked: c.looked, L: c.L, R: c.R, lonely: c.lonely, slowed: c.slowed, held: c.held, after: c.after, crowdOn: crowd.walkers.filter((q) => q.on).length, days: T.days, ph: T.ph, blur: T.blur, speed: T.speed, trail: T.trailN })
  })

  return (
    <>
      <primitive object={dust.points} renderOrder={2} />
      <primitive object={trail.points} renderOrder={5} />
      <CrowdLayer crowd={crowd} tsRef={tsRef} petR={petR} centre={centre} opacityRef={opacity} />
      <Pet contour={genesisShape.contour} handleRef={handle} state="neutral" x={720} y={450} size={BIG_PET} drive={drive} squintRef={squint} />
    </>
  )
}
