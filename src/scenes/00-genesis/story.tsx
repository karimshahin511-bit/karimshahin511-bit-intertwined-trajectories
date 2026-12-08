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
void GRAPH_NODES

type StoryId = 'look' | 'zoom' | 'crowd'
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
  })

  const next = () => {
    const c = S.current
    if (c.done) return
    c.done = true
    useJourney.getState().advanceGenesis()
  }

  useEffect(() => {
    const zoomBy = (dl: number) => {
      const c = S.current
      if (idRef.current !== 'zoom') return
      c.ZlT = clamp(c.ZlT + dl, LN_MIN, 0)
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
        c.ZlT = Math.min(c.ZlT, LN_CROWD)
        c.held = 0
        c.slowed = false
        c.after = 0
        crowd.start()
      }
      if (cur === 'zoom') c.ZlT = 0
    }
    const pos = { x: drive.current.x, y: drive.current.y }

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
      if (c.t > 9 && c.ZlT > Math.log(0.5) && !c.lonely) c.ZlT = Math.max(LN_CROWD, c.ZlT - dt * 0.5)
      if (c.lonely) squint.current = 0.7
      const Z = Math.exp(c.Zl)
      if (Z < 0.45 && !c.lonely) {
        c.lonely = true
        h?.sigh(1.4)
        setGenesisLine('Really lonely.')
        c.advanceIn = 3.4
      }
    } else if (cur === 'crowd') {
      const holding = input.down || input.keys.has('Space')
      const tsT = holding && !j.paused ? 0.07 : 1
      c.ZlT = LN_CROWD + 0.16 * (1 - c.ts.ts)
      squint.current = 1 + 0.18 * (1 - c.ts.ts)
      if (c.ts.ts < 0.3) c.held += dt
      if (c.held > 0.8 && !c.slowed) c.slowed = true
      if (c.t > 16 && !c.slowed) c.slowed = true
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
    drive.current.size = BIG_PET * Z
    petR.current = 0.38 * BIG_PET * Z
    tsRef.current = c.ts.ts
    opacity.current += ((cur === 'crowd' ? 1 : 0) - opacity.current) * (1 - Math.exp(-3 * dt))

    // dust of the wider world appears as the view pulls back
    const st = getStage()
    c.dust += (((cur === 'zoom' || cur === 'crowd') ? 1 : 0) - c.dust) * (1 - Math.exp(-1.5 * dt))
    for (let i = 0; i < DUST_N; i++) {
      const d = dustPts[i]
      const x = 720 + d.x * Z * d.dp * FLIGHT_K * 0.5
      const y = 450 + d.y * Z * d.dp * FLIGHT_K * 0.5
      const w = figmaToWorld(x, y, st)
      const on = x > -20 && x < 1460 && y > -20 && y < 920
      dust.set(i, w.x, -w.y, 2.4, on ? c.dust * (0.12 + 0.3 * d.rnd) * clamp((1 - Z) * 1.6, 0, 1) * 1.8 : 0, '#dce0ff')
    }
    dust.commit(st.scale)

    // ---- the optical field answers: wary when many pass fast, calm when time is held, withdrawn when alone
    if (cur === 'look') fieldState.mood = 'curious'
    else if (cur === 'zoom') fieldState.mood = c.lonely ? 'withdrawn' : 'calm'
    else fieldState.mood = c.ts.ts < 0.5 ? 'calm' : 'wary'
    fieldState.tension = cur === 'crowd' ? 0.35 * c.ts.ts : 0
    fieldState.energy = lerp(0.15, 0.5, cur === 'crowd' ? c.ts.ts : 0.3)
    if (cur === 'crowd' && !reduced) {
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
    dbgB('story', { step: cur, Z, zl: c.Zl, zt: c.ZlT, ts: c.ts.ts, looked: c.looked, L: c.L, R: c.R, lonely: c.lonely, slowed: c.slowed, held: c.held, after: c.after, crowdOn: crowd.walkers.filter((q) => q.on).length })
  })

  return (
    <>
      <primitive object={dust.points} renderOrder={2} />
      <CrowdLayer crowd={crowd} tsRef={tsRef} petR={petR} centre={centre} opacityRef={opacity} />
      <Pet contour={genesisShape.contour} handleRef={handle} state="neutral" x={720} y={450} size={BIG_PET} drive={drive} squintRef={squint} />
    </>
  )
}
