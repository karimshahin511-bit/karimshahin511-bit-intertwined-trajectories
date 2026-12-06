import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { createOpticalFieldMaterial, FIELD_MODE, MAX_FIELD_CHARS, type FieldMode } from '../shaders'
import { loadImageTexture } from './textures'
import { fieldLights, fieldState } from './field'
import { input } from './input'
import { getStage } from './metrics'
import { screenToFigma, figmaToWorld } from './stage'
import { useJourney } from '../state/store'

export interface GenesisFieldParams {
  /** Light centre in Figma px. */
  cx: number
  cy: number
  voidOpacity: number
  lightOpacity: number
  /** Diameter in Figma px. */
  lightSize: number
}

export interface LightFieldProps {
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
export function LightField({ mode, poster = null, genesis, opacity = 1 }: LightFieldProps) {
  const mat = useMemo(() => createOpticalFieldMaterial(), [])
  const mesh = useRef<THREE.Mesh>(null)
  const size = useThree((s) => s.size)
  const smooth = useRef({ energy: 0, emotion: 0.4, dim: 0, pointer: new THREE.Vector2(), pStrength: 0, chars: Array.from({ length: MAX_FIELD_CHARS }, () => 0), t: 0 })
  const propsRef = useRef({ mode, genesis, opacity })
  propsRef.current = { mode, genesis, opacity }

  useEffect(() => {
    let alive = true
    let tex: THREE.Texture | null = null
    if (mode === 'poster' && poster) {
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
  }, [mode, poster, mat])
  useEffect(() => () => mat.dispose(), [mat])

  useFrame((_, dt) => {
    const m = mesh.current
    if (!m) return
    const st = getStage()
    const reduced = useJourney.getState().settings.reducedMotion
    const paused = useJourney.getState().paused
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
    const k = 1 - Math.exp(-3 * dt)
    sm.energy += (fieldState.energy - sm.energy) * k
    sm.emotion += (fieldState.emotion - sm.emotion) * k
    sm.dim += (fieldState.dim - sm.dim) * k
    u.uEnergy.value = sm.energy
    u.uEmotion.value = sm.emotion
    u.uDim.value = sm.dim
    // pointer in world units
    const pw = figmaToWorld(input.x, input.y, st)
    sm.pointer.lerp(new THREE.Vector2(pw.x, pw.y), 1 - Math.exp(-10 * dt))
    u.uPointer.value.copy(sm.pointer)
    const target = input.seen ? Math.min(1, 0.35 + input.speed / 1500 + (input.down ? 0.4 : 0)) : 0
    sm.pStrength += (target - sm.pStrength) * k
    u.uPointerStrength.value = sm.pStrength
    // character lights
    let i = 0
    const chars = u.uChars.value as THREE.Vector3[]
    const cols = u.uCharCol.value as THREE.Color[]
    for (const l of fieldLights.values()) {
      if (i >= MAX_FIELD_CHARS) break
      sm.chars[i] += (l.s - sm.chars[i]) * k
      chars[i].set(l.x, l.y, sm.chars[i])
      cols[i].set(l.color)
      i++
    }
    for (; i < MAX_FIELD_CHARS; i++) {
      sm.chars[i] += (0 - sm.chars[i]) * k
      chars[i].z = sm.chars[i]
    }
    const g = propsRef.current.genesis?.current
    if (g) {
      const gw = figmaToWorld(g.cx, g.cy, st)
      u.uGenCentre.value.set(gw.x, gw.y)
      u.uGenVoid.value = g.voidOpacity
      u.uGenLight.value = g.lightOpacity
      u.uGenLightSize.value = g.lightSize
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
