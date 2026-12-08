import { useEffect, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { create } from 'zustand'
import { Pet, type CharacterHandle } from '../../characters'
import { Contour, polyArea } from '../../motion/contour'
import { fieldPush, fieldState, fieldRipple } from '../../engine/field'
import { subscribeGesture, subscribeKeys, input } from '../../engine/input'
import { useJourney } from '../../state/store'
import { GlowLayer, dbgB } from '../kit'

/** The contour the genesis steps (shape, look, zoom, crowd) share. Loaded from the store when the flight starts. */
export const genesisShape: { contour: Contour } = { contour: new Contour() }

export function loadGenesisShape(): void {
  genesisShape.contour = new Contour()
  genesisShape.contour.load(useJourney.getState().petShape)
}

/** The size (frame px) of the big Pet in the shape / look / zoom / crowd steps: radius 0.38 * size. */
export const BIG_PET = 355
const R_BIG = 0.38 * BIG_PET

/** UI-facing state of the shape editor. */
export const useShape = create<{ shaped: boolean; anchor: number; grabbed: boolean }>()(() => ({ shaped: false, anchor: 0, grabbed: false }))

/** Keyboard / DOM entry points (the Done button and the focusable editor call these). Set by the mounted ShapeLayer. */
export const shapeBus: { confirm: (at?: number) => void; cycle: (d: number) => void; nudge: (dx: number, dy: number) => void } = {
  confirm: () => undefined,
  cycle: () => undefined,
  nudge: () => undefined,
}

const NUDGE = 0.085
/** Pull distance (rest radii) after which "click anywhere" confirms (GlowLab: pulled > 140 px of R 192). */
const SHAPED_AT = 0.5

/**
 * Genesis step "shape": the Pet is a deformable glass contour. Drag an edge (mouse, touch) or pick one of the 8 anchors
 * with Tab and move it with the arrow keys; Enter, the Done button, or a tap outside confirms. The shape is constrained
 * (src/motion/contour.ts: area, stretch, bending, self-intersection, eyes inside) and springs back elastically when
 * released. The chosen outline is saved to the store and drawn by every later Pet.
 */
/** Event timestamps from synthetic input may use another clock: fall back to now when it is not on the performance clock. */
const sane = (t?: number) => (t != null && t > 0 && t <= performance.now() + 50 ? t : performance.now())

export function ShapeLayer() {
  const contour = genesisShape.contour
  const handle = useRef<CharacterHandle>(null)
  const drive = useRef({ x: 720, y: 450, size: BIG_PET * 0.45, opacity: 0 })
  const s = useRef({ t: 0, grab: false, lx: 0, ly: 0, confirmed: false, vmax: 0, taps: 0, anchor: 0, kick: 0, born: performance.now(), act: performance.now(), downs: 0, lastU: 0, lastV: 0 })
  const [eyes, setEyes] = useState<number | null>(0.05)
  const [grabbed, setGrabbed] = useState(false)

  useEffect(() => {
    useShape.setState({ shaped: contour.pulled > SHAPED_AT, anchor: 0, grabbed: false })
    const t = window.setTimeout(() => setEyes(null), 950) // the eyes open a moment after the Pet is born (GlowLab: open spring at 0.95 s)
    return () => window.clearTimeout(t)
  }, [contour])

  useEffect(() => {
    const R = () => R_BIG * (drive.current.size / BIG_PET) / 0.38 * 0.38
    const toUnit = (x: number, y: number): [number, number] => [(x - drive.current.x) / R(), -(y - drive.current.y) / R()]
    const confirm = (at?: number) => {
      const c = s.current
      // the Enter that ended the flight must not confirm the shape: wait 0.7 s on the wall clock AND 0.7 s of the step's own
      // (frame) time, so a slow device that is still playing the Pet's birth does not let an early press skip the step
      if (c.confirmed || sane(at) - c.born < 700 || c.t < 0.7) return
      c.confirmed = true
      contour.release()
      contour.recenter()
      const j = useJourney.getState()
      j.setPetShape(contour.isDefault() ? null : contour.toArray())
      j.advanceGenesis()
    }
    shapeBus.confirm = confirm
    shapeBus.cycle = (d) => {
      const n = (((s.current.anchor + d) % Contour.ANCHORS) + Contour.ANCHORS) % Contour.ANCHORS
      s.current.anchor = n
      useShape.setState({ anchor: n })
    }
    shapeBus.nudge = (dx, dy) => {
      const c = s.current
      if (c.confirmed || useJourney.getState().paused) return
      contour.nudge(c.anchor, dx, dy)
      contour.wobble(0.5)
      fieldRipple(drive.current.x + dx * R() * 3, drive.current.y - dy * R() * 3, 0.25)
      if (contour.pulled > SHAPED_AT) useShape.setState({ shaped: true })
    }
    const offG = subscribeGesture((e) => {
      const c = s.current
      if (useJourney.getState().paused || c.confirmed) return
      c.act = performance.now()
      const [u, v] = toUnit(e.x, e.y)
      if (e.type === 'down') {
        c.downs++
        c.lastU = u
        c.lastV = v
        const [i, d] = contour.nearest(u, v)
        if (d < 0.5 || contour.inside(u, v)) {
          contour.grab(i)
          c.grab = true
          c.lx = e.x
          c.ly = e.y
          setGrabbed(true)
          useShape.setState({ grabbed: true, anchor: Math.round((i * Contour.ANCHORS) / contour.n) % Contour.ANCHORS })
          fieldRipple(e.x, e.y, 0.45)
        }
      } else if (e.type === 'move' && c.grab) {
        const dx = (e.x - c.lx) / R()
        const dy = -(e.y - c.ly) / R()
        c.lx = e.x
        c.ly = e.y
        contour.drag(dx, dy)
        fieldPush(e.x, e.y, (dx * R()) / 0.016, (-dy * R()) / 0.016, 0.7)
        if (contour.pulled > SHAPED_AT) useShape.setState({ shaped: true })
      } else if (e.type === 'up') {
        if (c.grab) {
          c.grab = false
          contour.release()
          contour.wobble(0.9 + Math.min(1.5, contour.pulled * 0.3))
          setGrabbed(false)
          useShape.setState({ grabbed: false })
        } else if (!e.moved && contour.pulled > SHAPED_AT) {
          c.taps++
          confirm(e.t)
        }
      }
    })
    const offK = subscribeKeys((e) => {
      if (e.type !== 'down' || useJourney.getState().paused) return
      s.current.act = performance.now()
      const k = e.key
      if (k === 'ArrowLeft') shapeBus.nudge(-NUDGE, 0)
      else if (k === 'ArrowRight') shapeBus.nudge(NUDGE, 0)
      else if (k === 'ArrowUp') shapeBus.nudge(0, NUDGE)
      else if (k === 'ArrowDown') shapeBus.nudge(0, -NUDGE)
      else if (k === 'Enter' && !e.repeat) confirm(e.t)
      else if (k === 'Space' && !e.repeat) shapeBus.cycle(1) // Space also walks the anchors for one-handed players
    })
    return () => {
      offG()
      offK()
      contour.release()
      shapeBus.confirm = () => undefined
      shapeBus.cycle = () => undefined
      shapeBus.nudge = () => undefined
    }
  }, [contour])

  useFrame((_, dtRaw) => {
    const j = useJourney.getState()
    const dt = j.paused ? 0 : Math.min(dtRaw, 0.05)
    const reduced = j.settings.reducedMotion
    const c = s.current
    c.t += dt
    // the Pet is born out of the moon: scale up and fade in over ~1.4 s (reduced motion: simply there)
    const b = reduced ? 1 : Math.min(1, c.t / 1.4)
    const e = 1 - Math.pow(1 - b, 3)
    drive.current.opacity = reduced ? 1 : Math.min(1, e * 1.6)
    drive.current.size = BIG_PET * (0.45 + 0.55 * e)
    contour.step(dt, reduced)
    // nobody shapes it: the Pet settles as it is (or as far as it was pulled) and the journey goes on
    if (!c.confirmed && !c.grab && c.t > 6 && performance.now() - c.act > 8000 && !j.paused) shapeBus.confirm()
    let vmax = 0
    let vi = 0
    for (let i = 0; i < contour.n; i++) {
      const sp = Math.hypot(contour.vel[2 * i], contour.vel[2 * i + 1])
      if (sp > vmax) {
        vmax = sp
        vi = i
      }
    }
    c.vmax = vmax
    // the outline perturbs the optical field: a moving edge pushes the light it passes through
    if (!reduced && vmax > 0.35) {
      const R = R_BIG * (drive.current.size / BIG_PET)
      fieldPush(drive.current.x + contour.disp[2 * vi] * R, drive.current.y - contour.disp[2 * vi + 1] * R, contour.vel[2 * vi] * R, -contour.vel[2 * vi + 1] * R, 0.6)
    }
    fieldState.mood = c.grab ? 'tense' : 'curious'
    fieldState.tension = Math.min(0.5, contour.pulled * 0.05)
    fieldState.energy = Math.min(0.7, 0.2 + contour.pulled * 0.1)
    dbgB('shape', {
      pulled: contour.pulled,
      rejected: contour.rejected,
      clipped: contour.clipped,
      area: polyArea(contour.rest, contour.n) / contour.area0,
      deviation: contour.deviation(),
      grabbed: c.grab,
      anchor: useShape.getState().anchor,
      shaped: useShape.getState().shaped,
      confirmed: c.confirmed,
      points: contour.n,
      downs: c.downs,
      lastU: c.lastU,
      lastV: c.lastV,
    })
  })

  const fillAnchors = (put: (x: number, y: number, size: number, alpha: number, color?: string) => void) => {
    const c = s.current
    const R = R_BIG * (drive.current.size / BIG_PET)
    const near = (x: number, y: number) => (input.seen ? Math.max(0, 1 - Math.hypot(x - input.x, y - input.y) / 140) : 0)
    const alive = drive.current.opacity
    for (let k = 0; k < Contour.ANCHORS; k++) {
      const v = contour.anchorVertex(k)
      // handles sit just outside the outline
      const px = contour.disp[2 * v]
      const py = contour.disp[2 * v + 1]
      const l = Math.hypot(px, py) || 1
      const x = drive.current.x + (px + (px / l) * 0.14) * R
      const y = drive.current.y - (py + (py / l) * 0.14) * R
      const sel = k === useShape.getState().anchor
      const nr = near(x, y)
      put(x, y, 12 + 10 * nr + (sel ? 6 : 0), alive * (0.16 + 0.5 * nr + (sel ? 0.55 : 0) + (c.grab && sel ? 0.2 : 0)), sel ? '#ffffff' : '#c8d6f0')
    }
  }

  return (
    <>
      <Pet contour={contour} handleRef={handle} state="neutral" x={720} y={450} size={BIG_PET} drive={drive} squint={grabbed ? 0.5 : eyes} />
      <GlowLayer count={Contour.ANCHORS} fill={fillAnchors} renderOrder={12} />
    </>
  )
}
