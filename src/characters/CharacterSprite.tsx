import { useEffect, useImperativeHandle, useMemo, useRef, type Ref } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { getStage } from '../engine/metrics'
import { figmaToWorld } from '../engine/stage'
import type { Body } from '../physics/world'
import { useBreath, useGaze, useSquash } from '../motion'
import { useJourney } from '../state/store'
import { createGlassOrbMaterial } from '../shaders'
import { useLayers } from './useLayers'
import { fieldLights } from '../engine/field'
import { ART_SCALE } from './states'
import type { CharacterLook } from './states'

const PLANE = new THREE.PlaneGeometry(1, 1)

export interface CharacterHandle {
  /** Current position in Figma px. */
  readonly pos: { x: number; y: number }
  /** Kick squash/stretch (positive squashes). */
  impulse(strength: number): void
  /** Blink now. */
  blink(): void
  /** Force a gaze target in Figma px (null returns to pointer-follow). */
  lookAt(target: { x: number; y: number } | null): void
  /** Root group for custom motion layers. */
  readonly group: THREE.Group | null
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
}

interface Slot {
  body: THREE.MeshBasicMaterial
  eyes: THREE.MeshBasicMaterial
  bodyMesh: THREE.Mesh | null
  eyesMesh: THREE.Mesh | null
}

const mkMat = () => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, depthTest: false, toneMapped: false })

/** Layered, textured character built from the original SVG art (body + separate eyes). */
export function CharacterSprite(props: CharacterSpriteProps) {
  const { look, renderOrder = 10 } = props
  const loaded = useLayers(look.url)
  const group = useRef<THREE.Group>(null)
  const slots = useMemo<[Slot, Slot]>(
    () => [
      { body: mkMat(), eyes: mkMat(), bodyMesh: null, eyesMesh: null },
      { body: mkMat(), eyes: mkMat(), bodyMesh: null, eyesMesh: null },
    ],
    [],
  )
  const orbMat = useMemo(() => createGlassOrbMaterial(), [])
  const orbRef = useRef<THREE.Mesh>(null)
  const state = useRef({ cur: 0, fade: 1, hasCur: false, url: '' })
  const p = useRef(props)
  p.current = props
  const pos = useRef({ x: props.body?.pos.x ?? props.x ?? 720, y: props.body?.pos.y ?? props.y ?? 450, init: false })
  const vel = useRef({ x: 0, y: 0 })
  const eased = useRef({ size: props.size, opacity: props.opacity ?? 1 })
  const blinkT = useRef({ next: 1.5 + Math.random() * 3, phase: -1 })
  const forcedGaze = useRef<{ x: number; y: number } | null>(null)

  const breath = useBreath({ offset: Math.random() * 3 })
  const gaze = useGaze(() => pos.current, { target: () => forcedGaze.current })
  const squash = useSquash(() => vel.current)

  useImperativeHandle(
    props.handleRef,
    () => ({
      get pos() {
        return pos.current
      },
      impulse: (s: number) => squash.current.impulse(s),
      blink: () => {
        blinkT.current.phase = 0
      },
      lookAt: (t) => {
        forcedGaze.current = t
      },
      get group() {
        return group.current
      },
    }),
    [squash],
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
    },
    [slots, orbMat, lightId],
  )

  useFrame((_, dt) => {
    const g = group.current
    if (!g) return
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
    vel.current.x = dt > 0 ? (ps.x - ox) / dt : 0
    vel.current.y = dt > 0 ? (ps.y - oy) / dt : 0
    const w = figmaToWorld(ps.x, ps.y, m)
    g.position.set(w.x, w.y, 0)
    fieldLights.set(lightId, { x: w.x, y: w.y, s: cp.look.energy * (cp.opacity ?? 1) * cp.look.opacity, color: cp.look.glow })
    const br = cp.breath === false ? 1 : 1 + (breath.current.scale - 1) * cp.look.breath
    const sq = cp.squash === false ? null : squash.current
    const sc = (cp.scale ?? 1) * br
    g.scale.set(sc * (sq?.sx ?? 1), sc * (sq?.sy ?? 1), 1)
    g.rotation.z = (cp.rotation ?? 0) + cp.look.tilt
    const st = state.current
    st.fade = Math.min(1, st.fade + dt / 0.35)
    const base = eased.current.opacity * cp.look.opacity * (cp.breath === false ? 1 : breath.current.glow)
    const cur = slots[st.cur]
    const prev = slots[1 - st.cur]
    const ready = st.hasCur
    const e = st.fade * st.fade * (3 - 2 * st.fade)
    const curA = ready ? base * e : 0
    const prevA = ready && st.fade < 1 ? base * (1 - e) : 0
    cur.body.opacity = curA
    cur.eyes.opacity = curA
    prev.body.opacity = prevA
    prev.eyes.opacity = prevA
    if (orbRef.current) {
      orbRef.current.visible = !!cp.fallbackOrb && !ready
      orbMat.uniforms.uOpacity.value = base
      orbMat.uniforms.uMotion.value = reduced ? 0 : 1
    }
    // eyes: look + blink
    const useGazeFx = cp.gaze !== false && !reduced
    const gx = useGazeFx ? gaze.current.x * cp.look.gaze : 0
    const gy = useGazeFx ? gaze.current.y * cp.look.gaze * 0.6 : 0
    let blinkY = 1
    const bt = blinkT.current
    if (cp.blink !== false && !reduced) {
      bt.next -= dt
      if (bt.next <= 0 && bt.phase < 0) bt.phase = 0
    }
    if (bt.phase >= 0) {
      bt.phase += dt / 0.16
      blinkY = 1 - Math.sin(Math.min(1, bt.phase) * Math.PI) * 0.9
      if (bt.phase >= 1) {
        bt.phase = -1
        const [a, b] = cp.look.blink
        bt.next = a + Math.random() * (b - a)
      }
    }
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
  })

  return (
    <group ref={group} renderOrder={renderOrder}>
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
  )
}
