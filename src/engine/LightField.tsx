import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { createOpticalFieldMaterial, FIELD_MODE, MAX_FIELD_CHARS, MAX_FIELD_DENTS, MAX_FIELD_RIPPLES, type FieldMode } from '../shaders'
import { loadImageTexture } from './textures'
import { backdropLook, dents, pointerSnap, fieldLights, fieldPush, fieldRipple, fieldState, ripples, RIPPLE_LIFE, type FieldMood } from './field'
import { input, subscribeGesture } from './input'
import { useRewind } from '../physics/rewind'
import { getStage } from './metrics'
import { screenToFigma, figmaToWorld } from './stage'
import { useJourney } from '../state/store'
import { opticsState, opticsUniforms, setOpticsBackdrop, updateOpticsUniforms } from './optics/uniforms'

interface MoodOptics {
  tint: [number, number, number]
  /** Lens: + bends the light toward characters, - away. */
  bend: number
  swirl: number
  /** Extra chromatic split. */
  ca: number
  /** Character glow gain. */
  glow: number
}

/** Optics per emotional state: how the field bends, tints and splits light. */
export const MOODS: Record<FieldMood, MoodOptics> = {
  neutral: { tint: [0, 0, 0], bend: 1, swirl: 0, ca: 0, glow: 1 },
  curious: { tint: [0.0, 0.02, 0.05], bend: 1.5, swirl: 0.3, ca: 0.0004, glow: 1.1 },
  connected: { tint: [0.05, 0.03, 0.0], bend: 2.2, swirl: 0, ca: 0.0002, glow: 1.5 },
  wary: { tint: [0.03, 0.0, 0.04], bend: -1.4, swirl: 0.6, ca: 0.0012, glow: 0.7 },
  tense: { tint: [0.05, 0.0, 0.02], bend: -0.4, swirl: 1.4, ca: 0.002, glow: 0.9 },
  calm: { tint: [0.02, 0.03, 0.05], bend: 1.2, swirl: 0.15, ca: 0, glow: 1.25 },
  withdrawn: { tint: [0.0, 0.0, 0.02], bend: -0.6, swirl: 0, ca: 0.0006, glow: 0.55 },
  warm: { tint: [0.06, 0.04, 0.0], bend: 1.8, swirl: 0, ca: 0.0003, glow: 1.4 },
}

export interface GenesisFieldParams {
  /** Light centre in Figma px. */
  cx: number
  cy: number
  voidOpacity: number
  lightOpacity: number
  /** Diameter in Figma px. */
  lightSize: number
  /** Optional colours (hex) of the void ink and the wake light; eased toward each frame (optical colour transitions). */
  ink?: string
  lightCol?: string
}

/** Mutable background source (BackgroundLayer writes it each frame): current texture, the one fading in, and the crossfade 0..1. */
export interface BackdropSource {
  a: THREE.Texture | null
  b: THREE.Texture | null
  mix: number
}

export interface LightFieldProps {
  /** Live backdrop (video / poster textures, crossfading). Overrides `poster`. */
  backdrop?: { current: BackdropSource }
  mode: FieldMode
  /** Poster URL for mode "poster". */
  poster?: string | null
  /** Live genesis params (mutable ref so the director can animate without re-rendering). */
  genesis?: { current: GenesisFieldParams }
  opacity?: number
}

/**
 * OpticalField host: a full-viewport quad (behind everything) running OpticalFieldMaterial.
 * Reactive to pointer, characters (via fieldLights), scene energy/emotion and reducedMotion.
 */
export function LightField({ mode, poster = null, genesis, opacity = 1, backdrop }: LightFieldProps) {
  const mat = useMemo(() => createOpticalFieldMaterial(), [])
  const mesh = useRef<THREE.Mesh>(null)
  const size = useThree((s) => s.size)
  const smooth = useRef({ energy: 0, emotion: 0.4, dim: 0, shadow: 0, pointer: new THREE.Vector2(), pStrength: 0, chars: Array.from({ length: MAX_FIELD_CHARS }, () => 0), t: 0, vel: Array.from({ length: MAX_FIELD_CHARS }, () => ({ x: 0, y: 0 })), prev: new Map<symbol, { x: number; y: number }>(), optics: { tint: [0, 0, 0], bend: 1, swirl: 0, ca: 0, glow: 1 } as MoodOptics, tension: 0, rewind: 0, pvel: 0, tmpInk: new THREE.Color(), tmpLight: new THREE.Color() })
  const propsRef = useRef({ mode, genesis, opacity })
  propsRef.current = { mode, genesis, opacity }

  useEffect(() => {
    let alive = true
    let tex: THREE.Texture | null = null
    if (mode === 'poster' && poster && !backdrop) {
      loadImageTexture(poster)
        .then((t) => {
          if (!alive) return t.dispose()
          tex = t
          mat.uniforms.uPoster.value = t
          mat.uniforms.uPosterReady.value = 1
        })
        .catch((e) => console.warn('[field] poster', e))
    } else {
      mat.uniforms.uPosterReady.value = 0
    }
    return () => {
      alive = false
      tex?.dispose()
    }
  }, [mode, poster, mat, backdrop])
  useEffect(() => () => mat.dispose(), [mat])
  // the glass of every character refracts the background this field shows; release it on unmount
  useEffect(() => () => setOpticsBackdrop(null), [])

  // Doherty: every touch/drag answers in the very next frame (ripple on press, a soft push of the light while dragging)
  useEffect(() => {
    if (mode !== 'poster' && mode !== 'prismatic') return
    let lx = 0
    let ly = 0
    let lt = 0
    return subscribeGesture((e) => {
      if (useJourney.getState().paused) return
      if (e.type === 'down') {
        fieldRipple(e.x, e.y, 0.55)
        lx = e.x
        ly = e.y
        lt = performance.now()
      } else if (e.type === 'move') {
        const now = performance.now()
        const dts = Math.max(0.008, (now - lt) / 1000)
        const vx = (e.x - lx) / dts
        const vy = (e.y - ly) / dts
        lx = e.x
        ly = e.y
        lt = now
        if (fieldState.sculpt > 0) fieldPush(e.x, e.y, vx, vy, fieldState.sculpt)
      } else if (e.type === 'up' && e.moved) fieldRipple(e.x, e.y, 0.3)
    })
  }, [mode])

  const gl = useThree((s) => s.gl)
  const u0 = mat.uniforms
  const lastBackdrop = useRef<THREE.Texture | null>(null)
  useFrame(({ clock }, dt) => {
    const m = mesh.current
    if (!m) return
    const st = getStage()
    const reduced = useJourney.getState().settings.reducedMotion
    const paused = useJourney.getState().paused
    // optics: quality (PerformanceMonitor drops the dpr to 1 on fallback) and the one-per-frame shared uniform block
    opticsState.reduced = reduced
    opticsState.low = gl.getPixelRatio() <= 1.01
    updateOpticsUniforms(clock.elapsedTime)
    const bd = backdrop?.current
    if (bd) {
      u0.uPoster.value = bd.a ?? u0.uPoster.value
      u0.uPosterReady.value = bd.a ? 1 : 0
      u0.uPosterB.value = bd.b ?? u0.uPosterB.value
      u0.uBackMix.value = bd.b ? bd.mix : 0
    }
    const showing = bd ? (bd.b && bd.mix > 0.5 ? bd.b : bd.a) : propsRef.current.mode === 'poster' && u0.uPosterReady.value > 0.5 ? (u0.uPoster.value as THREE.Texture) : null
    opticsUniforms.uBackdropView.value.set(st.visW, st.visH)
    if (showing !== lastBackdrop.current) {
      lastBackdrop.current = showing
      setOpticsBackdrop(showing, st.visW, st.visH)
    }
    const sm = smooth.current
    if (!paused) sm.t += dt * (reduced ? 0.15 : 1)
    const u = mat.uniforms
    const margin = 1.04
    m.scale.set(st.visW * margin, st.visH * margin, 1)
    u.uView.value.set(st.visW, st.visH)
    u.uTime.value = sm.t
    u.uMotion.value = reduced ? 0 : 1
    u.uMode.value = FIELD_MODE[propsRef.current.mode]
    u.uOpacity.value = propsRef.current.opacity
    u.uSimple.value = backdropLook.simple
    const k = 1 - Math.exp(-3 * dt)
    sm.energy += (fieldState.energy - sm.energy) * k
    sm.emotion += (fieldState.emotion - sm.emotion) * k
    sm.dim += (fieldState.dim - sm.dim) * k
    sm.shadow += (fieldState.shadow - sm.shadow) * k
    u.uEnergy.value = sm.energy
    u.uEmotion.value = sm.emotion
    u.uDim.value = sm.dim
    u.uShadow.value = sm.shadow
    // pointer in world units
    const pw = figmaToWorld(input.x + (pointerSnap.x - input.x) * pointerSnap.k, input.y + (pointerSnap.y - input.y) * pointerSnap.k, st)
    sm.pointer.lerp(new THREE.Vector2(pw.x, pw.y), 1 - Math.exp(-10 * dt))
    u.uPointer.value.copy(sm.pointer)
    const target = input.seen ? Math.min(1, 0.35 + input.speed / 1500 + (input.down ? 0.4 : 0)) : 0
    sm.pStrength += (target - sm.pStrength) * k
    u.uPointerStrength.value = sm.pStrength
    // character lights
    let i = 0
    const chars = u.uChars.value as THREE.Vector3[]
    const cols = u.uCharCol.value as THREE.Color[]
    const vels = u.uCharVel.value as THREE.Vector2[]
    const kv = 1 - Math.exp(-9 * dt)
    for (const [id, l] of fieldLights) {
      if (i >= MAX_FIELD_CHARS) break
      sm.chars[i] += (l.s - sm.chars[i]) * k
      chars[i].set(l.x, l.y, sm.chars[i])
      cols[i].set(l.color)
      // velocity (world units/s) -> a normalised shear for the lens
      const pv = sm.prev.get(id)
      if (pv && dt > 0) {
        sm.vel[i].x += ((l.x - pv.x) / dt - sm.vel[i].x) * kv
        sm.vel[i].y += ((l.y - pv.y) / dt - sm.vel[i].y) * kv
      }
      sm.prev.set(id, { x: l.x, y: l.y })
      const sp = Math.hypot(sm.vel[i].x, sm.vel[i].y)
      const nrm = Math.min(1, sp / 900) / (sp || 1)
      vels[i].set(reduced ? 0 : sm.vel[i].x * nrm, reduced ? 0 : sm.vel[i].y * nrm)
      i++
    }
    for (; i < MAX_FIELD_CHARS; i++) {
      sm.chars[i] += (0 - sm.chars[i]) * k
      chars[i].z = sm.chars[i]
      vels[i].set(0, 0)
    }
    // mood optics (eased) + tension + rewind
    const mo = MOODS[fieldState.mood] ?? MOODS.neutral
    const km = 1 - Math.exp(-2.4 * dt)
    const so = sm.optics
    for (let c = 0; c < 3; c++) so.tint[c] += (mo.tint[c] - so.tint[c]) * km
    so.bend += (mo.bend - so.bend) * km
    so.swirl += (mo.swirl - so.swirl) * km
    so.ca += (mo.ca - so.ca) * km
    so.glow += (mo.glow - so.glow) * km
    ;(u.uMoodTint.value as THREE.Color).setRGB(so.tint[0], so.tint[1], so.tint[2])
    ;(u.uMoodOpt.value as THREE.Vector4).set(so.bend, so.swirl, so.ca, so.glow)
    sm.tension += (fieldState.tension - sm.tension) * (1 - Math.exp(-4 * dt))
    u.uTension.value = sm.tension
    const rw = useRewind.getState().active ? 1 : 0
    sm.rewind += (rw - sm.rewind) * (1 - Math.exp(-(rw ? 14 : 6) * dt))
    u.uRewind.value = sm.rewind
    sm.pvel += (Math.min(1, input.speed / 1800) - sm.pvel) * k
    u.uPointerVel.value = reduced ? 0 : sm.pvel
    // ripples age; dents decay (both skip while paused)
    const ru = u.uRipples.value as THREE.Vector4[]
    if (!paused) for (const r of ripples) r.age += dt
    for (let r = ripples.length - 1; r >= 0; r--) if (ripples[r].age >= RIPPLE_LIFE) ripples.splice(r, 1)
    for (let r = 0; r < MAX_FIELD_RIPPLES; r++) {
      const rp = ripples[r]
      if (rp && !reduced) ru[r].set(rp.x, rp.y, rp.age / RIPPLE_LIFE, rp.strength)
      else ru[r].set(0, 0, 0, 0)
    }
    const du = u.uDents.value as THREE.Vector4[]
    if (!paused) for (const d of dents) d.amp *= Math.exp(-(input.down ? 0.5 : 1.1) * dt)
    for (let r = dents.length - 1; r >= 0; r--) if (dents[r].amp < 0.02) dents.splice(r, 1)
    for (let r = 0; r < MAX_FIELD_DENTS; r++) {
      const d = dents[r]
      if (d && !reduced) {
        const sp = Math.hypot(d.vx, d.vy) || 1
        const n = (Math.min(1, sp / 1400) * d.amp) / sp
        du[r].set(d.x, d.y, d.vx * n, d.vy * n)
      } else du[r].set(0, 0, 0, 0)
    }
    const g = propsRef.current.genesis?.current
    if (g) {
      const gw = figmaToWorld(g.cx, g.cy, st)
      u.uGenCentre.value.set(gw.x, gw.y)
      u.uGenVoid.value = g.voidOpacity
      u.uGenLight.value = g.lightOpacity
      u.uGenLightSize.value = g.lightSize
      const kc = 1 - Math.exp(-2.2 * dt)
      if (g.ink) u.uGenInk.value.lerp(sm.tmpInk.set(g.ink), kc)
      if (g.lightCol) u.uGenLightCol.value.lerp(sm.tmpLight.set(g.lightCol), kc)
    }
  })

  void size
  void screenToFigma
  return (
    <mesh ref={mesh} position={[0, 0, -50]} renderOrder={-100} frustumCulled={false}>
      <planeGeometry args={[1, 1]} />
      <primitive object={mat} attach="material" />
    </mesh>
  )
}
