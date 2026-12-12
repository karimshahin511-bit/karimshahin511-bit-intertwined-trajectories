import { useEffect, useImperativeHandle, useMemo, useRef, type Ref } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { getStage } from '../engine/metrics'
import { figmaToWorld } from '../engine/stage'
import type { Body } from '../physics/world'
import { CharacterMotion, newOut, registerCharacter, unregisterCharacter, userIdleSeconds, watchUserActivity, type CharacterKind, type MotionFrame } from '../motion'
import { input, subscribeGesture, subscribePointerMove } from '../engine/input'
import { sound } from '../sound/engine'
import { dbgB } from '../debug'
import { heartbeat, relational } from '../engine/relational'
import { heartbeatDeform, type HeartbeatDeform } from '../motion/affect/heartbeat'
import { Contour, CONTOUR_LIMITS, proximityDeform } from '../motion/contour'
import { ContourRenderer, defaultPaint } from './contourRender'
import { useJourney } from '../state/store'
import { createAuraMaterial, createGlassOrbMaterial, patchSpriteLight, type SpriteLightUniforms } from '../shaders'
import { lightReceived as lightReceivedAt, clamp01 } from '../engine/optics/math'
import { updateOpticsUniforms } from '../engine/optics/uniforms'
import { useLayers } from './useLayers'
import { fieldLights } from '../engine/field'
import { ART_SCALE } from './states'
import type { CharacterLook } from './states'

const PLANE = new THREE.PlaneGeometry(1, 1)
let SEED = 0

export interface CharacterHandle {
  /** Current position in Figma px. */
  readonly pos: { x: number; y: number }
  /** Kick squash/stretch (positive squashes). */
  impulse(strength: number): void
  /** Blink now. */
  blink(): void
  /** A sigh: the body sinks and widens, then settles. */
  sigh(strength?: number): void
  /** Force a gaze target in Figma px (null returns to pointer-follow). */
  lookAt(target: { x: number; y: number } | null): void
  /** Root group for custom motion layers. */
  readonly group: THREE.Group | null
  /** 0..1 light this character currently receives from the other entities (mutual illumination; softened inverse-square).
   *  The motion engineer maps it to a subtle surface deformation. */
  readonly lightReceived: number
}

export interface CharacterSpriteProps {
  look: CharacterLook
  /** Frame size in Figma px (art is scaled from it). */
  size: number
  /** Art box in design px; defaults to size * 1.3125 square. */
  art?: [number, number]
  /** Position in Figma px (frame centre). Ignored if `body` is set. */
  x?: number
  y?: number
  body?: Body
  opacity?: number
  scale?: number
  rotation?: number
  /** Positional easing rate (1/s). 0 = snap. */
  ease?: number
  renderOrder?: number
  handleRef?: Ref<CharacterHandle>
  breath?: boolean
  gaze?: boolean
  blink?: boolean
  squash?: boolean
  /** Per-frame driver (ref) that overrides x/y/size/opacity without re-rendering (genesis director). */
  drive?: { current: { x: number; y: number; size: number; opacity: number } }
  /** Show the procedural glass orb while the SVG layers rasterise. */
  fallbackOrb?: boolean
  /** Who this is (motion personality); set by Pet / Partner / OtherFigure. */
  kind?: CharacterKind
  /** Emotional state key (selects the motion signature); set by Pet / Partner / OtherFigure. */
  stateKey?: string
  /** Idle wander / notice / approach-retreat. Default on; always off for director-driven (`drive`) sprites. */
  autonomy?: boolean
  /**
   * A live, editable outline (Pet only): the shape step passes the Contour it is deforming. Without it, a Pet draws the
   * outline the player chose (store `petShape`) and the original SVG art when none was chosen.
   */
  contour?: Contour | null
  /** Overrides the emotional eye squint (see MotionFrame.squint). */
  squint?: number | null
  /** Same, as a per-frame ref (no re-render): the genesis steps drive the eyes with it. */
  squintRef?: { current: number | null }
  /** Extra phase-coupling (rad/s) a scene pushes (the soul flight). */
  syncBoost?: number
  /**
   * How brightly this character shines, read every frame (1 = its ordinary light). Affection is told by light intensity:
   * below 1 the body dims and lights the world less, above 1 it lights the world more (scenes add a halo for the glow).
   */
  light?: () => number
}

const PROX_TMP = new Float64Array(CONTOUR_LIMITS.n * 2)

interface Slot {
  body: THREE.MeshBasicMaterial
  eyes: THREE.MeshBasicMaterial
  light: SpriteLightUniforms
  bodyMesh: THREE.Mesh | null
  eyesMesh: THREE.Mesh | null
}

const mkMat = () => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, depthTest: false, toneMapped: false })
const mkSlot = (self: boolean): Slot => {
  const body = mkMat()
  return { body, eyes: mkMat(), light: patchSpriteLight(body, self), bodyMesh: null, eyesMesh: null }
}
const MUTUAL_COL = new THREE.Color()
const QUAD_RING = new THREE.PlaneGeometry(1, 1)

/** Layered, textured character built from the original SVG art (body + separate eyes). */
const HB: HeartbeatDeform = { sx: 1, sy: 1, uni: 1, light: 1 }

export function CharacterSprite(props: CharacterSpriteProps) {
  const { look, renderOrder = 10 } = props
  const loaded = useLayers(look.url)
  const group = useRef<THREE.Group>(null)
  const slots = useMemo<[Slot, Slot]>(
    () => [mkSlot(props.kind === 'pet'), mkSlot(props.kind === 'pet')],
    [], // eslint-disable-line react-hooks/exhaustive-deps
  )
  // the other's accent: a thin ring of its colour just outside the Pet's ORIGINAL aura, scaled by relational.accent
  const accentMat = useMemo(() => {
    const m = createAuraMaterial('#ffffff')
    m.uniforms.uPetAura.value = 0
    m.uniforms.uAccentRing.value = 1
    m.uniforms.uFill.value = 0
    m.uniforms.uRingAlpha.value = 0
    return m
  }, [])
  const accentRef = useRef<THREE.Mesh>(null)
  const received = useRef(0)
  const lit = useRef(1)
  const orbMat = useMemo(() => createGlassOrbMaterial(), [])
  const storeShape = useJourney((s) => (props.kind === 'pet' ? s.petShape : null))
  const ownContour = useMemo(() => {
    if (!storeShape) return null
    const c = new Contour()
    return c.load(storeShape) ? c : null
  }, [storeShape])
  const rend = useMemo(() => new ContourRenderer(CONTOUR_LIMITS.n, renderOrder), []) // eslint-disable-line react-hooks/exhaustive-deps
  const paint = useMemo(() => defaultPaint(), [])
  const sqC = useRef<THREE.Group>(null)
  const sqD = useRef<THREE.Group>(null)
  const orbRef = useRef<THREE.Mesh>(null)
  const state = useRef({ cur: 0, fade: 1, hasCur: false, url: '' })
  const p = useRef(props)
  p.current = props
  const pos = useRef({ x: props.body?.pos.x ?? props.x ?? 720, y: props.body?.pos.y ?? props.y ?? 450, init: false })
  const eased = useRef({ size: props.size, opacity: props.opacity ?? 1 })
  const forcedGaze = useRef<{ x: number; y: number } | null>(null)
  const sqA = useRef<THREE.Group>(null)
  const sqB = useRef<THREE.Group>(null)
  const seed = useMemo(() => ++SEED * 7919 + 13, [])
  const motion = useMemo(() => new CharacterMotion(props.kind ?? 'pet', seed, props.stateKey ?? ''), []) // eslint-disable-line react-hooks/exhaustive-deps
  const frame = useRef<MotionFrame>({
    dt: 0, x: 0, y: 0, vx: 0, vy: 0, size: props.size, presence: 1, reduced: false, paused: false,
    pointer: { x: 720, y: 450, seen: false, down: false }, idle: 0, forcedGaze: null, stateKey: props.stateKey ?? '',
    flags: { breath: true, gaze: true, blink: true, squash: true, autonomy: true },
  })
  const motionOut = useRef(newOut())

  /**
   * Touching the Pet (group review 2026-12-12: more gestures, the characters lead). Wherever it is:
   *  - STROKE it (move back and forth over it, with the mouse or a finger): it glows and its eyes close, content;
   *  - DOUBLE-TAP it: it hops with a burst of its own light.
   * Pure response of the character (light, eyes, squash, a sound): it never changes what the scene does with the input.
   */
  const touchFx = useRef({ lastX: 0, dir: 0, flips: 0, flipAt: 0, joy: 0, burst: 0, lastDown: -1e9, bursts: 0, strokes: 0 })
  useEffect(() => {
    if ((props.kind ?? 'pet') !== 'pet') return
    // stroking: back and forth over the Pet, three turns within a second, makes it content
    const offMove = subscribePointerMove((x, y, t) => {
      const T = touchFx.current
      const ddx = x - T.lastX
      T.lastX = x
      if (useJourney.getState().paused) return
      if (Math.hypot(x - pos.current.x, y - pos.current.y) > Math.max(70, p.current.size * 0.6) || Math.abs(ddx) < 2.5) return
      const d = Math.sign(ddx)
      if (T.dir !== 0 && d !== T.dir) {
        T.flips = t - T.flipAt < 1000 ? T.flips + 1 : 1
        T.flipAt = t
        if (T.flips >= 3) {
          if (T.joy < 0.2) {
            T.strokes++
            sound.cue('shimmer', { gap: 1.5, gain: 0.6 })
          }
          T.joy = Math.min(1, T.joy + 0.25)
        }
      }
      T.dir = d
    })
    const offG = subscribeGesture((e) => {
      if (e.type !== 'down' || useJourney.getState().paused) return
      const r = Math.max(70, p.current.size * 0.55)
      if (Math.hypot(e.x - pos.current.x, e.y - pos.current.y) > r) return
      const now = e.t ?? performance.now()
      const T = touchFx.current
      if (now - T.lastDown < 380) {
        T.burst = 1
        T.bursts++
        T.lastDown = -1e9
        motion.impulse(0.9)
        sound.cue('pop', { gap: 0.25 })
      } else T.lastDown = now
    })
    return () => {
      offMove()
      offG()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.kind])

  useEffect(() => {
    watchUserActivity()
    const e = registerCharacter(props.kind ?? 'pet')
    motion.self = e
    return () => {
      unregisterCharacter(e)
      motion.self = null
    }
  }, [motion, props.kind])

  useImperativeHandle(
    props.handleRef,
    () => ({
      get pos() {
        return pos.current
      },
      impulse: (s: number) => motion.impulse(s),
      blink: () => motion.blink(),
      sigh: (s?: number) => motion.sigh(s),
      lookAt: (t) => {
        forcedGaze.current = t
      },
      get group() {
        return group.current
      },
      get lightReceived() {
        return received.current
      },
    }),
    [motion],
  )

  // swap in newly loaded layers, cross-fading from the previous ones
  useEffect(() => {
    if (!loaded) return
    const s = state.current
    if (s.url === loaded.url) return
    const next = s.hasCur ? 1 - s.cur : s.cur
    const slot = slots[next]
    slot.body.map = loaded.layers.body
    slot.eyes.map = loaded.layers.eyes
    slot.body.needsUpdate = true
    slot.eyes.needsUpdate = true
    const img = loaded.layers.body.image as { width?: number; height?: number } | undefined
    if (img?.width) slot.light.uTexel.value.set(1 / img.width, 1 / (img.height || img.width))
    s.cur = next
    s.fade = s.hasCur ? 0 : 1
    s.hasCur = true
    s.url = loaded.url
  }, [loaded, slots])

  const lightId = useMemo(() => Symbol('light'), [])
  useEffect(
    () => () => {
      fieldLights.delete(lightId)
      slots.forEach((s) => {
        s.body.dispose()
        s.eyes.dispose()
      })
      orbMat.dispose()
      accentMat.dispose()
      rend.dispose()
    },
    [slots, orbMat, accentMat, lightId, rend],
  )

  useFrame(({ clock }, dt) => {
    const g = group.current
    if (!g) return
    updateOpticsUniforms(clock.elapsedTime)
    const cp = p.current
    const reduced = useJourney.getState().settings.reducedMotion
    const m = getStage()
    const dr = cp.drive?.current
    const tx = dr ? dr.x : cp.body ? cp.body.pos.x : (cp.x ?? 720)
    const ty = dr ? dr.y : cp.body ? cp.body.pos.y : (cp.y ?? 450)
    const ps = pos.current
    const ox = ps.x
    const oy = ps.y
    if (!ps.init || cp.body || dr || !cp.ease) {
      ps.x = tx
      ps.y = ty
      ps.init = true
    } else {
      const k = 1 - Math.exp(-(cp.ease ?? 8) * dt)
      ps.x += (tx - ps.x) * k
      ps.y += (ty - ps.y) * k
    }
    {
      const k2 = cp.ease && !dr ? 1 - Math.exp(-cp.ease * dt) : 1
      eased.current.size += ((dr ? dr.size : cp.size) - eased.current.size) * k2
      eased.current.opacity += ((dr ? dr.opacity : (cp.opacity ?? 1)) - eased.current.opacity) * k2
    }
    const fr = frame.current
    fr.dt = dt
    fr.x = ps.x
    fr.y = ps.y
    fr.vx = dt > 0 ? (ps.x - ox) / dt : 0
    fr.vy = dt > 0 ? (ps.y - oy) / dt : 0
    fr.size = cp.size
    fr.presence = eased.current.opacity * cp.look.opacity
    fr.reduced = reduced
    fr.paused = useJourney.getState().paused
    fr.pointer.x = input.x
    fr.pointer.y = input.y
    fr.pointer.seen = input.seen
    fr.pointer.down = input.down
    fr.idle = userIdleSeconds()
    fr.forcedGaze = forcedGaze.current
    fr.stateKey = cp.stateKey ?? ''
    fr.flags.breath = cp.breath !== false
    fr.flags.gaze = cp.gaze !== false
    fr.flags.blink = cp.blink !== false
    fr.flags.squash = cp.squash !== false
    fr.flags.autonomy = cp.autonomy !== false && !dr
    fr.squint = cp.squintRef ? cp.squintRef.current : (cp.squint ?? null)
    // touched: content while stroked, a burst when double-tapped (both decay)
    const T = touchFx.current
    if ((cp.kind ?? 'pet') === 'pet' && dt > 0) {
      T.joy = Math.max(0, T.joy - dt * 0.35)
      T.burst = Math.max(0, T.burst - dt * 1.6)
      if (T.joy > 0.25 && fr.squint == null) fr.squint = 1 - 0.55 * Math.min(1, T.joy * 1.5)
      if (T.joy > 0.01 || T.burst > 0.01) dbgB('petTouch', { joy: T.joy, strokes: T.strokes, bursts: T.bursts })
    }
    fr.syncBoost = cp.syncBoost ?? 0
    motion.blinkInterval = cp.look.blink
    const mo = motion.update(fr)
    motionOut.current = mo
    // the Pet's body pulses with the shared heartbeat when relational.intensity is high (bounded, area-preserving; none when reduced)
    const hb = (cp.kind ?? 'pet') === 'pet' ? heartbeatDeform(heartbeat.pulse, relational.intensity, reduced, HB) : heartbeatDeform(0, 0, true, HB)
    const w = figmaToWorld(ps.x, ps.y, m)
    g.position.set(w.x + mo.ox, w.y - mo.oy, 0)
    const lv = (cp.light ? Math.max(0, cp.light()) : 1) * (1 + 0.7 * touchFx.current.joy + 1.2 * touchFx.current.burst)
    lit.current += (lv - lit.current) * (1 - Math.exp(-4 * dt))
    fieldLights.set(lightId, { x: w.x, y: w.y, s: lit.current * cp.look.energy * (cp.opacity ?? 1) * cp.look.opacity * hb.light * (cp.kind === 'pet' ? relational.individual : 1), color: cp.look.glow })
    // mutual illumination: each other light tints the facing side of this surface (inverse-square softened, bounded)
    let mx = 0
    let my = 0
    let mAmt = 0
    let mBest = 0
    for (const [id, l] of fieldLights) {
      if (id === lightId) continue
      const dx = l.x - w.x
      const dy = l.y - w.y
      const lr = lightReceivedAt(Math.hypot(dx, dy), l.s)
      if (lr <= 0.001) continue
      const dl = Math.hypot(dx, dy) || 1
      mx += (dx / dl) * lr
      my += (dy / dl) * lr
      mAmt += lr
      if (lr > mBest) {
        mBest = lr
        MUTUAL_COL.set(l.color)
      }
    }
    mAmt = clamp01(mAmt)
    received.current += (mAmt - received.current) * (1 - Math.exp(-6 * dt))
    const ml = Math.hypot(mx, my) || 1
    const mdx = mx / ml
    const mdy = my / ml
    const sc = (cp.scale ?? 1) * mo.uni * hb.uni
    g.scale.set(sc * mo.vsx * hb.sx, sc * mo.vsy * hb.sy, 1)
    g.rotation.z = (cp.rotation ?? 0) + cp.look.tilt + mo.rot
    // oriented stretch: R(a) S(along, perp) R(-a) so stretch follows the velocity direction (volume preserving)
    const a = mo.angle - g.rotation.z
    if (sqA.current && sqB.current) {
      sqA.current.rotation.z = a
      sqA.current.scale.set(mo.along, mo.perp, 1)
      sqB.current.rotation.z = -a
    }
    // direction to the other in the sprite's local frame (the group may rotate)
    {
      const cr = Math.cos(g.rotation.z)
      const sr = Math.sin(g.rotation.z)
      for (const sl of slots) {
        sl.light.uMutual.value.set(mdx * cr + mdy * sr, -mdx * sr + mdy * cr, received.current)
        sl.light.uMutualCol.value.copy(MUTUAL_COL)
      }
    }
    const st = state.current
    st.fade = Math.min(1, st.fade + dt / 0.35)
    const base = eased.current.opacity * cp.look.opacity * (cp.breath === false ? 1 : mo.glow)
    const cur = slots[st.cur]
    const prev = slots[1 - st.cur]
    const ready = st.hasCur
    const e = st.fade * st.fade * (3 - 2 * st.fade)
    const curA = ready ? base * e : 0
    const prevA = ready && st.fade < 1 ? base * (1 - e) : 0
    cur.body.opacity = curA
    // dimmer light: the body darkens toward its own shadow (never below 35 %); brighter light is the scene's halo
    const dimK = 0.35 + 0.65 * Math.min(1, lit.current)
    for (const sl of slots) sl.body.color.setScalar(dimK)
    const eyeK = cp.kind === 'pet' ? 0.3 + 0.7 * relational.individual : 1
    cur.eyes.opacity = curA * eyeK
    prev.body.opacity = prevA
    prev.eyes.opacity = prevA * eyeK
    if (orbRef.current) {
      orbRef.current.visible = !!cp.fallbackOrb && !ready
      orbMat.uniforms.uOpacity.value = base
      orbMat.uniforms.uMotion.value = reduced ? 0 : 1
      orbMat.uniforms.uMutual.value.set(mdx, mdy, received.current)
      orbMat.uniforms.uMutualCol.value.copy(MUTUAL_COL)
    }
    // accent ring (Pet only): radius ~ 1.28 x the frame, a breath of heartbeat, nothing at accent 0
    if (accentRef.current) {
      // Owner review (2026-12-08): thin rings read as stray lines inside the scenes. The accent now lives only as the soft
      // colour glow of RelationalAura; this hard ring stays off.
      const show = false
      accentRef.current.visible = show
      if (show) {
        const q = cp.size * 3 * (eased.current.size / cp.size)
        accentRef.current.scale.set(q, q, 1)
        accentMat.uniforms.uRadius.value = 0.427 * (1 + 0.012 * heartbeat.pulse)
        accentMat.uniforms.uOpacity.value = base
      }
    }
    // eyes: look + blink (motion layer owns saccades, pursuit and natural blink timing)
    const gx = mo.gx * cp.look.gaze
    const gy = mo.gy * cp.look.gaze * 0.6
    const blinkY = 1 - mo.lid * 0.92
    const f = eased.current.size / cp.size
    const aw = (cp.art ? cp.art[0] : cp.size * ART_SCALE) * f
    const ah = (cp.art ? cp.art[1] : cp.size * ART_SCALE) * f
    for (const sl of slots) {
      sl.bodyMesh?.scale.set(aw, ah, 1)
      if (sl.eyesMesh) {
        sl.eyesMesh.position.set(gx * f, -gy * f, 0.01)
        sl.eyesMesh.scale.set(aw, ah * blinkY, 1)
      }
    }
    if (orbRef.current) orbRef.current.scale.set(aw, ah, 1)

    // ---- Pet with a chosen outline: the glass contour mesh replaces the SVG body + eyes (the motion above is shared)
    // The outline the player shaped is the neutral Pet's own (prologue, crowd, graph, peaceful ending). In every emotional
    // state the Pet takes its original Figma form instead (shy, happy cloud, spiky, sad triangle, hexagon): the story is
    // told by the change of shape, not only of colour.
    const shape = cp.contour ?? (!cp.stateKey || cp.stateKey === 'neutral' ? ownContour : null)
    if (shape) {
      for (const sl of slots) {
        sl.body.opacity = 0
        sl.eyes.opacity = 0
      }
      if (orbRef.current) orbRef.current.visible = false
      rend.setVisible(true)
      let pts: ArrayLike<number> = shape.disp
      if (!reduced && mo.prox.length) {
        proximityDeform(shape.disp, PROX_TMP, shape.n, shape.area0, mo.prox)
        pts = PROX_TMP
      }
      const look = cp.look
      paint.R = cp.size * 0.38 * f
      paint.opacity = base
      // the player's own Pet (its shaped outline) glows in the colour they chose for it
      const own = cp.kind === 'pet' && (shape === ownContour || shape === cp.contour) ? useJourney.getState().petColor : null
      paint.tint = own ?? look.glow
      paint.halo = own ?? look.glow
      paint.rim = '#d6e6f8'
      paint.haloAmount = Math.min(0.9, Math.max(0.12, look.energy * lit.current))
      paint.time = frame.current.dt ? paint.time + dt : paint.time
      paint.motion = reduced ? 0 : 1
      paint.gx = mo.gx * Math.min(1.4, look.gaze / 5)
      paint.gy = mo.gy * Math.min(1.4, look.gaze / 5) * 0.6
      paint.lid = mo.lid
      paint.squint = mo.squint
      paint.shear = mo.shear
      paint.eyeOpacity = 1
      paint.mutualX = mdx
      paint.mutualY = mdy
      paint.mutual = received.current
      paint.mutualColor = '#' + MUTUAL_COL.getHexString()
      rend.update(pts, paint)
    } else {
      rend.setVisible(false)
      // Partner / Other (and the round Pet): the affine counterpart of the contour micro-deformation, a small
      // area-preserving stretch toward (or squash away from) the nearest body / pointer
      if (sqC.current && sqD.current) {
        let sx = 0
        let sy = 0
        for (const pr of mo.prox) {
          const l = Math.hypot(pr.dx, pr.dy) || 1
          sx += (pr.sign * pr.strength * pr.dx) / l
          sy += (pr.sign * pr.strength * pr.dy) / l
        }
        const a = reduced ? 0 : Math.min(0.045, Math.hypot(sx, sy) * 0.045)
        const ang = Math.atan2(sy, sx)
        const k = 1 + a
        sqC.current.rotation.z = ang
        sqC.current.scale.set(k, 1 / k, 1)
        sqD.current.rotation.z = -ang
      }
    }
  })

  return (
    <group ref={group} renderOrder={renderOrder}>
      <group ref={sqA}>
      <group ref={sqB}>
      <group ref={sqC}>
      <group ref={sqD}>
      <primitive object={rend.group} />
      <mesh ref={accentRef} geometry={QUAD_RING} renderOrder={renderOrder - 0.5} visible={false}>
        <primitive object={accentMat} attach="material" />
      </mesh>
      <mesh ref={orbRef} geometry={PLANE} renderOrder={renderOrder} visible={false}>
        <primitive object={orbMat} attach="material" />
      </mesh>
      {slots.map((s, i) => (
        <group key={i}>
          <mesh
            ref={(m) => {
              s.bodyMesh = m
            }}
            geometry={PLANE}
            renderOrder={renderOrder + i * 0.01}
          >
            <primitive object={s.body} attach="material" />
          </mesh>
          <mesh
            ref={(m) => {
              s.eyesMesh = m
            }}
            geometry={PLANE}
            renderOrder={renderOrder + 0.005 + i * 0.01}
          >
            <primitive object={s.eyes} attach="material" />
          </mesh>
        </group>
      ))}
      </group>
      </group>
      </group>
      </group>
    </group>
  )
}
